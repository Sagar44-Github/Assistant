import { createHash, createHmac, randomUUIDv7, timingSafeEqual } from 'node:crypto';
import { and, authIdentities, type Db, eq, users } from '@app/db';
import { z } from 'zod';
import type { Inbox } from './inbox.ts';
import { seal, unseal } from './seal.ts';

// The user forwards a message to the number of this app, and Meta passes it on (CAP-5, D49). It only receives: that is free, and nothing is ever sent.

const WHO = 'whatsapp', WAIT = 15 * 60_000;
const caption = z.object({ caption: z.string().optional() }).optional();
const Passed = z.object({ entry: z.array(z.object({ changes: z.array(z.object({ value: z.object({ messages: z.array(z.unknown()).optional() }) })) })) });
/** `from_user_id` is made up by Meta for this app only. The telephone number is not kept. */
const Message = z.object({ id: z.string().min(1), from_user_id: z.string().min(1), type: z.string(), text: z.object({ body: z.string() }).optional(), image: caption, video: caption, document: caption });
const FILES = ['image', 'video', 'document', 'audio'];

export type WhatsappSettings = { number: string; /** What Meta signs with */ secret: string; /** What Meta says once, to prove that the address belongs to us */ word: string };
export function createWhatsapp({ db, inbox, settings, dataKey, allowed, now }: { db: Db; inbox: Pick<Inbox, 'pass' | 'lost'>; settings: WhatsappSettings | undefined; dataKey: Buffer; allowed: string[]; now: () => Date }) {
  const digest = (s: string) => createHash('sha256').update(s).digest();
  // shortcut: only in memory, keep them in a table if a message ever comes twice after a restart
  const seen = new Set<string>();
  const mine = (userId: string) => and(eq(authIdentities.userId, userId), eq(authIdentities.provider, WHO));

  /** The sentence that the app wrote for the user came back from their WhatsApp. So the two belong together. */
  async function connect(sender: string, pass: string) {
    const [userId, until] = (unseal(dataKey, Buffer.from(pass, 'base64url'), WHO) ?? '').split(' ');
    if (!userId || !(Number(until) > now().getTime())) return false;
    const before = await db.system.identityUser(WHO, sender);
    if (before) await db.asUser(before, (tx) => tx.delete(authIdentities).where(and(mine(before), eq(authIdentities.subject, sender))));
    await db.asUser(userId, async (tx) => { await tx.delete(authIdentities).where(mine(userId)); await tx.insert(authIdentities).values({ id: randomUUIDv7(), userId, provider: WHO, subject: sender }); });
    return true;
  }
  async function one(m: z.infer<typeof Message>): Promise<'kept' | 'connected' | 'stranger' | 'empty'> {
    const said = (m.text ?? m.image ?? m.video ?? m.document) as { body?: string; caption?: string } | undefined, text = (said?.body ?? said?.caption ?? '').trim(), pass = /^Connect ([\w-]{60,300})$/.exec(text)?.[1];
    if (pass) return (await connect(m.from_user_id, pass)) ? 'connected' : 'stranger';
    const userId = await db.system.identityUser(WHO, m.from_user_id), [u] = userId ? await db.asUser(userId, (tx) => tx.select({ email: users.email }).from(users)) : [];
    if (!userId || !u || !allowed.includes(u.email.toLowerCase())) return 'stranger';
    if (text) await inbox.pass(userId, text);
    if (FILES.includes(m.type)) await inbox.lost(userId); // only words come this way. The user is told, and shares the file instead.
    return text || FILES.includes(m.type) ? 'kept' : 'empty';
  }

  return {
    knows: (word: unknown) => !!settings && typeof word === 'string' && timingSafeEqual(digest(word), digest(settings.word)),
    /** Did Meta send exactly this? */
    signed: (raw: Buffer, header: unknown) => !!settings && typeof header === 'string' && timingSafeEqual(digest(header), digest(`sha256=${createHmac('sha256', settings.secret).update(raw).digest('hex')}`)),
    /** Comes back when everything is safe. If it fails, Meta sends it again, for up to seven days. */
    async take(raw: Buffer) {
      const count = { kept: 0, connected: 0, stranger: 0, empty: 0 }, body = Passed.safeParse((() => { try { return JSON.parse(raw.toString('utf8')); } catch { return null; } })());
      for (const x of body.success ? body.data.entry.flatMap((e) => e.changes.flatMap((c) => c.value.messages ?? [])) : []) {
        const m = Message.safeParse(x);
        if (!m.success) { count.empty++; continue; }
        if (seen.has(m.data.id)) continue;
        seen.add(m.data.id);
        try { count[await one(m.data)]++; } catch (e) { seen.delete(m.data.id); throw e; }
        if (seen.size > 500) seen.delete(seen.values().next().value!);
      }
      return count;
    },
    async state(userId: string) {
      const [i] = settings ? await db.asUser(userId, (tx) => tx.select({ id: authIdentities.id }).from(authIdentities).where(mine(userId))) : [];
      return { on: !!settings, connected: !!i };
    },
    /** A link that opens WhatsApp with a sentence only this app can have written. It counts for 15 minutes. */
    link(userId: string) {
      if (!settings) return null;
      const words = `Connect ${seal(dataKey, `${userId} ${now().getTime() + WAIT}`, WHO).toString('base64url')}`;
      return { url: `https://wa.me/${settings.number}?text=${encodeURIComponent(words)}`, words };
    },
    leave: (userId: string) => db.asUser(userId, (tx) => tx.delete(authIdentities).where(mine(userId))).then(() => undefined),
  };
}
export type Whatsapp = ReturnType<typeof createWhatsapp>;
