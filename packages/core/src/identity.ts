import { createHash, randomBytes, randomUUIDv7 } from 'node:crypto';
import { auditLog, authIdentities, type Db, desc, eq, sessions, type Tx, users } from '@app/db';
import { AppError, NEW } from '@app/domain';

const DAY = 86_400_000, SLIDING = 30 * DAY, LONGEST = 90 * DAY, HOUR = 3_600_000;
const hash = (token: string) => createHash('sha256').update(token).digest();

export type Person = { provider: string; subject: string; email: string; emailVerified: boolean; name: string };
export type Session = { userId: string; sessionId: string; email: string; name: string; timezone: string; expiresAt: Date };

/** The user is here. After two days or more without them it is noted when they left and when they came back. On any device: the last one counts.
 *  shortcut: only the newest absence is kept, a list when somebody goes away twice in a few days and misses the first one. */
async function back(tx: Tx, userId: string, at: Date) {
  const [last] = await tx.select({ at: sessions.lastSeenAt }).from(sessions).orderBy(desc(sessions.lastSeenAt)).limit(1);
  if (last && at.getTime() - last.at.getTime() > 2 * DAY) await tx.update(users).set({ away: { from: last.at.toISOString(), to: at.toISOString() } }).where(eq(users.id, userId));
}

export function createIdentity({ db, now, allowed }: { db: Db; now: () => Date; allowed: string[] }) {
  const may = (email: string) => allowed.includes(email.toLowerCase());
  const end = (created: Date, at: Date) => new Date(Math.min(at.getTime() + SLIDING, created.getTime() + LONGEST));

  async function look(token: string): Promise<Session | null> {
    const at = now(), tokenHash = hash(token), [s] = await db.lookBySession(tokenHash, at, (tx) => tx.select({ userId: sessions.userId, id: sessions.id, createdAt: sessions.createdAt, lastSeenAt: sessions.lastSeenAt, expiresAt: sessions.expiresAt, email: users.email, name: users.displayName, timezone: users.timezone })
      .from(sessions).innerJoin(users, eq(users.id, sessions.userId)).where(eq(sessions.tokenHash, tokenHash)));
    if (!s || !may(s.email)) return null;
    let { expiresAt } = s;
    if (at.getTime() - s.lastSeenAt.getTime() > HOUR) { // once an hour is enough, every write costs traffic
      expiresAt = end(s.createdAt, at);
      await db.asUser(s.userId, async (tx) => { await back(tx, s.userId, at); await tx.update(sessions).set({ lastSeenAt: at, expiresAt }).where(eq(sessions.id, s.id)); });
    }
    return { userId: s.userId, sessionId: s.id, email: s.email, name: s.name, timezone: s.timezone, expiresAt };
  }
  const looking = new Map<string, Promise<Session | null>>();

  return {
    /** Who comes from the sign-in service gets a session, if the address is on the list. The first time, the user is created. */
    async signIn(p: Person, userAgent: string): Promise<{ token: string; expiresAt: Date }> {
      if (!p.emailVerified || !may(p.email)) throw new AppError('NOT_ALLOWED', 'This account is not on the list of this app. Choose the right account and try again.');
      const at = now(), token = randomBytes(32).toString('base64url'), expiresAt = end(at, at);
      const known = await db.system.identityUser(p.provider, p.subject), userId = known ?? randomUUIDv7();
      await db.asUser(userId, async (tx) => {
        if (known) { await tx.update(users).set({ email: p.email, displayName: p.name }).where(eq(users.id, userId)); await back(tx, userId, at); }
        else {
          await tx.insert(users).values({ id: userId, email: p.email, displayName: p.name, hints: { tour: NEW } });
          await tx.insert(authIdentities).values({ id: randomUUIDv7(), userId, provider: p.provider, subject: p.subject });
        }
        await tx.insert(sessions).values({ id: randomUUIDv7(), userId, tokenHash: hash(token), userAgent: userAgent.slice(0, 300), createdAt: at, lastSeenAt: at, expiresAt });
        await tx.insert(auditLog).values({ id: randomUUIDv7(), userId, action: known ? 'signed_in' : 'account_created' });
      });
      return { token, expiresAt };
    },

    /** The session behind a cookie, or null. Taking an address off the list also ends its open sessions. */
    session(token: string): Promise<Session | null> {
      // The app asks for many things at once when it opens. They share one look at the key. The answer is never kept for later, so signing out counts at once.
      const l = looking.get(token) ?? look(token).finally(() => looking.delete(token));
      looking.set(token, l);
      return l;
    },

    signOut: (s: Session) => db.asUser(s.userId, async (tx) => {
      await tx.update(sessions).set({ revokedAt: now() }).where(eq(sessions.id, s.sessionId));
    }),
  };
}
export type Identity = ReturnType<typeof createIdentity>;
