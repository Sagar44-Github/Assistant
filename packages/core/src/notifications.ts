import { randomUUIDv7 } from 'node:crypto';
import { and, asc, type Db, desc, devices, eq, inArray, isNull, lt, lte, notifications, or, type PushPayload, sql, type Tx } from '@app/db';
import { AppError, type Device, type NewDevice, type TestReminder } from '@app/domain';
import { isPushService, type Pusher, type Subscription } from '@app/notify';
import { seal, unseal } from './seal.ts';

const TRIES = 8, STUCK = 2 * 60_000, AT_ONCE = 100;
// after a failed try it waits longer each time: 30 seconds, 2 minutes, 4 and a half ... about an hour in all
const waited = (at: Date) => and(eq(notifications.status, 'pending'), or(isNull(notifications.claimedAt), sql`${notifications.claimedAt} <= ${at.toISOString()}::timestamptz - interval '30 seconds' * ${notifications.attempts} * ${notifications.attempts}`));
const iso = (d: Date | null) => d?.toISOString() ?? null;
const asDevice = (d: typeof devices.$inferSelect): Device => ({ id: d.id, label: d.label, endpoint: d.pushEndpoint, addedAt: d.createdAt.toISOString(), lastSuccessAt: iso(d.lastSuccessAt) });
const asTest = (n: typeof notifications.$inferSelect): TestReminder => ({ id: n.id, at: n.scheduledFor.toISOString(), status: n.status, sentAt: iso(n.sentAt), error: n.error });

export function createNotifications({ db, now, push, dataKey }: { db: Db; now: () => Date; push: Pusher; dataKey: Buffer }) {
  const activeDevices = (tx: Tx) => tx.select().from(devices).where(isNull(devices.revokedAt)).orderBy(asc(devices.createdAt));

  /** Sends what is due for one user. Rows are claimed first, so two runs at the same time never send the same one. */
  async function dispatchFor(userId: string) {
    const at = now();
    const { due, to } = await db.asUser(userId, async (tx) => {
      const due = await tx.select().from(notifications)
        .where(and(lte(notifications.scheduledFor, at), or(waited(at), and(eq(notifications.status, 'sending'), lt(notifications.claimedAt, new Date(at.getTime() - STUCK))))))
        .orderBy(asc(notifications.scheduledFor)).limit(AT_ONCE).for('update', { skipLocked: true });
      if (due.length) await tx.update(notifications).set({ status: 'sending', claimedAt: at, attempts: sql`${notifications.attempts} + 1` }).where(inArray(notifications.id, due.map((n) => n.id)));
      return { due, to: due.length ? await activeDevices(tx) : [] };
    });

    let sent = 0;
    for (const n of due) {
      const save = (row: Partial<typeof notifications.$inferInsert>) => db.asUser(userId, (tx) => tx.update(notifications).set(row)
        .where(and(eq(notifications.id, n.id), eq(notifications.status, 'sending'), eq(notifications.claimedAt, at)))); // moved or cancelled meanwhile: then that counts
      const has = [...n.deliveredTo], over = (status: 'suppressed' | 'failed', error: string) => save(has.length ? { status: 'sent', sentAt: now(), error: null } : { status, error });
      // Too old to help, or tried often enough: say so in the history, send nothing
      if (at.getTime() > n.scheduledFor.getTime() + n.ttlS * 1000) { await over('suppressed', 'TOO_OLD'); continue; }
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
