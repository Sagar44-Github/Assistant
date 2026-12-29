import { randomUUIDv7 } from 'node:crypto';
import { and, asc, type Db, desc, devices, eq, gte, inArray, isNull, items, lt, lte, ne, notifications, or, planEntries, type PushPayload, sql, type Tx } from '@app/db';
import { addDays, AppError, type CallList, clock, type Device, moment, type NewDevice, type TestReminder, usual, wall } from '@app/domain';
import { isPushService, type Pusher, type Subscription } from '@app/notify';
import { here } from './planning.ts';
import { seal, unseal } from './seal.ts';

const TRIES = 8, STUCK = 2 * 60_000, AT_ONCE = 100, LATE = 5 * 60_000, WEEK = 7 * 86_400_000;
const ends = (n: { scheduledFor: Date; ttlS: number }) => n.scheduledFor.getTime() + n.ttlS * 1000;
// after a failed try it waits longer each time: 30 seconds, 2 minutes, 4 and a half ... about an hour in all
const waited = (at: Date) => and(eq(notifications.status, 'pending'), or(isNull(notifications.claimedAt), sql`${notifications.claimedAt} <= ${at.toISOString()}::timestamptz - interval '30 seconds' * ${notifications.attempts} * ${notifications.attempts}`));
const iso = (d: Date | null) => d?.toISOString() ?? null;
const asDevice = (d: typeof devices.$inferSelect): Device => ({ id: d.id, label: d.label, endpoint: d.pushEndpoint, addedAt: d.createdAt.toISOString(), lastSuccessAt: iso(d.lastSuccessAt) });
const asTest = (n: typeof notifications.$inferSelect): TestReminder => ({ id: n.id, at: n.scheduledFor.toISOString(), status: n.status, sentAt: iso(n.sentAt), error: n.error });

export function createNotifications({ db, now, push, dataKey }: { db: Db; now: () => Date; push: Pusher; dataKey: Buffer }) {
  const activeDevices = (tx: Tx) => tx.select().from(devices).where(isNull(devices.revokedAt)).orderBy(asc(devices.createdAt));

  /** Sends what is due for one user. Rows are claimed first, so two runs at the same time never send the same one. What waits for the morning or is not true any more is taken out before. */
  async function dispatchFor(userId: string) {
    const at = now();
    const { due, to } = await db.asUser(userId, async (tx) => {
      const rows = await tx.select().from(notifications)
        .where(and(lte(notifications.scheduledFor, at), or(waited(at), and(eq(notifications.status, 'sending'), lt(notifications.claimedAt, new Date(at.getTime() - STUCK))))))
        .orderBy(asc(notifications.scheduledFor)).limit(AT_ONCE).for('update', { skipLocked: true });
      if (!rows.length) return { due: rows, to: [] };
      const n = await here(tx, userId, at), { wake, sleep } = usual(n.routine, n.today), next = addDays(n.today, 1), up = n.minute < wake ? moment(n.today, wake, n.tz) : moment(next, usual(n.routine, next).wake, n.tz);
      const parts = rows.flatMap((r) => r.payload.entryId ?? []), open = parts.length ? (await tx.select({ id: planEntries.id }).from(planEntries).innerJoin(items, eq(items.id, planEntries.itemId)).where(and(inArray(planEntries.id, parts), eq(planEntries.status, 'planned'), eq(items.status, 'open')))).map((e) => e.id) : [];
      const due: typeof rows = [], off = (id: string, error: string) => tx.update(notifications).set({ status: 'suppressed', error }).where(eq(notifications.id, id));
      for (const r of rows) {
        if (r.payload.entryId && !open.includes(r.payload.entryId)) await off(r.id, 'NOT_TRUE');
        else if (!n.calls.quiet || r.level > 2 || r.kind === 'test' || (n.minute >= wake && n.minute < sleep)) due.push(r);
        else if (ends(r) <= up.getTime()) await off(r.id, 'ASLEEP');
        else await tx.update(notifications).set({ status: 'pending', scheduledFor: up, ttlS: Math.round((ends(r) - up.getTime()) / 1000) }).where(eq(notifications.id, r.id));
      }
      if (due.length) await tx.update(notifications).set({ status: 'sending', claimedAt: at, attempts: sql`${notifications.attempts} + 1` }).where(inArray(notifications.id, due.map((n) => n.id)));
      return { due, to: due.length ? await activeDevices(tx) : [] };
    });

    let sent = 0;
    for (const n of due) {
      const save = (row: Partial<typeof notifications.$inferInsert>) => db.asUser(userId, (tx) => tx.update(notifications).set(row)
        .where(and(eq(notifications.id, n.id), eq(notifications.status, 'sending'), eq(notifications.claimedAt, at)))); // moved or cancelled meanwhile: then that counts
      const has = [...n.deliveredTo], over = (status: 'suppressed' | 'failed', error: string) => save(has.length ? { status: 'sent', sentAt: now(), error: null } : { status, error });
      // Too old to help, or tried often enough: say so in the history, send nothing
      if (at.getTime() > ends(n)) { await over('suppressed', 'TOO_OLD'); continue; }
      if (n.attempts >= TRIES) { await over('failed', 'GAVE_UP'); continue; }
      const left = Math.max(1, n.ttlS - Math.floor((at.getTime() - n.scheduledFor.getTime()) / 1000));
      const results = await Promise.all(to.filter((d) => !has.includes(d.id)).map(async (d) => {
        const keys = unseal(dataKey, d.pushKeys, userId);
        const result = keys === null ? 'failed' as const : await push({ endpoint: d.pushEndpoint, keys: JSON.parse(keys) as Subscription['keys'] }, JSON.stringify(n.payload), { ttlS: left, urgent: true });
        await db.asUser(userId, (tx) => tx.update(devices).set(result === 'sent' ? { lastSuccessAt: now(), failedCount: 0 } : { failedCount: sql`${devices.failedCount} + 1`, ...(result === 'gone' && { revokedAt: now() }) }).where(eq(devices.id, d.id)));
        if (result === 'sent') has.push(d.id);
        return result;
      }));
      if (results.includes('sent')) sent++;
      if (results.includes('retry')) await save({ status: 'pending', error: 'TRY_AGAIN', deliveredTo: has });
      else await over('failed', to.length ? 'REFUSED' : 'NO_DEVICE');
    }
    // The server slept, so the user gets to know it. Once a day is enough.
    const late = due.filter((n) => !n.attempts && !['test', 'late'].includes(n.kind) && at.getTime() - n.scheduledFor.getTime() > LATE);
    if (late.length) await db.asUser(userId, async (tx) => {
      const n = await here(tx, userId, at), key = `late:${n.today}`, [known] = await tx.select({ id: notifications.id }).from(notifications).where(eq(notifications.dedupeKey, key)).limit(1);
      const payload: PushPayload = { title: 'I was late', body: `My clock stood still for a while. ${late.length === 1 ? 'A message that should have come' : `${late.length} messages came late, the first one should have come`} at ${clock(wall(late[0]!.scheduledFor, n.tz).minute)}${late.length === 1 ? ' came late' : ''}.`, tag: 'late', url: '/calls' };
      if (!known) await tx.insert(notifications).values({ id: randomUUIDv7(), userId, kind: 'late', dedupeKey: key, scheduledFor: at, ttlS: 6 * 3600, payload });
    });
    return { due: due.length, sent };
  }

  return {
    addDevice: (userId: string, d: NewDevice) => {
      if (!isPushService(d.endpoint)) throw new AppError('VALIDATION_FAILED', 'This browser uses a message service the app does not know.');
      const row = { label: d.label, pushKeys: seal(dataKey, JSON.stringify(d.keys), userId), revokedAt: null, failedCount: 0 };
      return db.asUser(userId, async (tx) => {
        const [r] = await tx.insert(devices).values({ id: randomUUIDv7(), userId, pushEndpoint: d.endpoint, ...row })
          .onConflictDoUpdate({ target: [devices.userId, devices.pushEndpoint], set: row }).returning();
        return asDevice(r!);
      });
    },
    removeDevice: (userId: string, id: string) => db.asUser(userId, async (tx) => {
      const gone = await tx.delete(devices).where(eq(devices.id, id)).returning({ id: devices.id });
      if (!gone.length) throw new AppError('NOT_FOUND');
    }),
    devices: (userId: string) => db.asUser(userId, async (tx): Promise<Device[]> => (await activeDevices(tx)).map(asDevice)),

    /** The call board: what was said in the last week, also what no phone could show. */
    list: (userId: string) => db.asUser(userId, async (tx): Promise<CallList> => {
      const rows = await tx.select().from(notifications).where(and(ne(notifications.kind, 'test'), gte(notifications.scheduledFor, new Date(now().getTime() - WEEK)), or(inArray(notifications.status, ['sent', 'failed']), eq(notifications.error, 'TOO_OLD')))).orderBy(desc(notifications.scheduledFor), desc(notifications.id));
      const sent = rows.filter((n) => n.sentAt);
      return { sent: sent.length, onTime: sent.filter((n) => n.sentAt!.getTime() - n.scheduledFor.getTime() <= 90_000).length, list: rows.slice(0, 60).map((n) => ({ id: n.id, kind: n.kind, title: n.payload.title, body: n.payload.body, url: n.payload.url, at: (n.sentAt ?? n.scheduledFor).toISOString(), isNew: !n.readAt, missed: !n.sentAt, entryId: n.payload.entryId ?? null })) };
    }),
    /** Seen: this one, or all of them */
    read: (userId: string, id?: string) => db.asUser(userId, (tx) => tx.update(notifications).set({ readAt: now() }).where(and(isNull(notifications.readAt), inArray(notifications.status, ['sent', 'failed', 'suppressed']), id ? eq(notifications.id, id) : undefined))).then(() => undefined),

    /** Only one test waits at a time. A second tap moves it. */
    test: (userId: string, inSeconds: number) => db.asUser(userId, async (tx) => {
      const scheduledFor = new Date(now().getTime() + inSeconds * 1000), id = randomUUIDv7();
      const payload: PushPayload = { title: 'It works', body: 'This is your test reminder. Real ones will look like this.', tag: 'test', url: '/settings' };
      const [r] = await tx.insert(notifications).values({ id, userId, kind: 'test', dedupeKey: 'test', scheduledFor, ttlS: 3600, payload })
        .onConflictDoUpdate({ target: [notifications.userId, notifications.dedupeKey], targetWhere: sql`${notifications.status} in ('pending','sending')`, set: { scheduledFor, status: 'pending', attempts: 0, claimedAt: null, deliveredTo: [], error: null } })
        .returning();
      return asTest(r!);
    }),
    lastTest: (userId: string) => db.asUser(userId, async (tx): Promise<TestReminder | null> => {
      const [n] = await tx.select().from(notifications).where(eq(notifications.kind, 'test')).orderBy(desc(notifications.createdAt)).limit(1);
      return n ? asTest(n) : null;
    }),

    async dispatchDue() {
      const total = { due: 0, sent: 0 };
      for (const userId of await db.system.dueUsers(now())) {
        const r = await dispatchFor(userId);
        total.due += r.due; total.sent += r.sent;
      }
      return total;
    },
  };
}
export type Notifications = ReturnType<typeof createNotifications>;
