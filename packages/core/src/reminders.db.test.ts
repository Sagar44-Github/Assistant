import { randomUUIDv7 } from 'node:crypto';
import { devices, eq, notifications, users } from '@app/db';
import { type Calls, type Changed, type NewItem, type Op, type Plan, USUAL_CALLS } from '@app/domain';
import { fakeClock, testDatabase } from '@app/testkit';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createChanges, createNotifications } from './index.ts';
import { seal } from './seal.ts';

// Whole days with a fake clock (slice 5.12). The usual day: up at 7, to bed at 11 PM. It is Tuesday, 29 December 2026.
let t: Awaited<ReturnType<typeof testDatabase>>;
beforeAll(async () => { t = await testDatabase(); });
afterAll(() => t.close());

const work = (title: string, day: string, minutes: number, time?: string): NewItem => ({ type: 'work', title, scene: 'desk', day, minutes, ...(time && { time }) });
async function person(phones = 1, start = '2026-12-29T06:50:00Z') {
  const id = randomUUIDv7(), clock = fakeClock(start), changes = createChanges({ db: t.db, now: clock.now }), dataKey = Buffer.alloc(32, 7), rang: { at: string; phone: number; title: string; body: string }[] = [], state = { online: true };
  await t.db.asUser(id, async (tx) => {
    await tx.insert(users).values({ id, email: `${id}@example.com`, displayName: 'Someone', timezone: 'UTC' });
    for (let i = 0; i < phones; i++) await tx.insert(devices).values({ id: randomUUIDv7(), userId: id, label: 'x', pushEndpoint: `https://fcm.googleapis.com/${id}/${i}`, pushKeys: seal(dataKey, '{}', id) });
  });
  const bell = createNotifications({ db: t.db, now: clock.now, dataKey, push: async (to, message) => {
    if (!to.endpoint.includes(id)) return 'sent';
    if (!state.online) return 'retry';
    const m = JSON.parse(message) as { title: string; body: string };
    rang.push({ at: clock.now().toISOString().slice(8, 16), phone: +to.endpoint.at(-1)!, title: m.title, body: m.body.replaceAll('\u00a0', ' ') });
    return 'sent';
  } });
  const send = async (...ops: Op[]) => { const r = await changes.apply(id, randomUUIDv7(), ops); return ('ask' in r ? await changes.apply(id, randomUUIDv7(), ops, r.seq) : r) as Changed; };
  const minute = async () => { await changes.followDays(); await bell.dispatchDue(); };
  return {
    clock, bell, rang, state, send, id, minute, plan: () => changes.plan(id), add: (item: NewItem) => send({ op: 'item.create', item }), calls: (c: Partial<Calls>) => send({ op: 'calls.set', calls: { ...USUAL_CALLS, ...c } }),
    done: (p: Plan, title: string) => send({ op: 'entry.done', id: p.entries.find((e) => e.itemId === p.items.find((i) => i.title === title)!.id && e.day === p.day)!.id, done: true }),
    /** The timer runs every five minutes until then. `asleep`: the server does not. */
    until: async (iso: string, asleep = false) => { while (clock.now() < new Date(iso)) { clock.add({ minutes: 5 }); if (!asleep) await minute(); } if (asleep) await minute(); },
    heard: () => rang.map((r) => `${r.at.slice(3)} ${r.title}`),
  };
}

it('a normal day: morning, before the end, at the end, the evening before, and the evening', async () => {
  const u = await person();
  await u.add(work('Essay', '2026-12-29', 60, '17:00')); await u.add({ type: 'event', title: 'Fishing', scene: 'friends', day: '2026-12-30' }); await u.add({ type: 'fixed', title: 'Dentist', scene: 'call', day: '2026-12-29', from: '10:00', to: '10:30' });
  await u.until('2026-12-29T23:00:00Z');
  expect(u.heard()).toEqual(['07:30 Good morning', '09:30 Dentist', '16:15 Essay', '17:00 Essay', '19:00 Fishing is tomorrow', '21:00 How did today go?']);
  expect(u.rang[0]!.body).toBe('One fixed thing and one task today. The first one should be done by 5 PM. Fishing is tomorrow.');
  expect(u.rang[5]!.body).toBe('Essay is still open. What stays open comes on top of tomorrow.');
});
it('without finish-by times: only before a real end, and once in the evening (D48)', async () => {
  const u = await person();
  await u.add(work('Form', '2026-12-29', 60, '17:00')); await u.add(work('Essay', '2026-12-29', 90)); await u.send({ op: 'times.set', show: false });
  await u.until('2026-12-29T23:00:00Z');
  expect(u.heard().map((h) => h.replaceAll('\u00a0', ' '))).toEqual(['07:30 Good morning', '16:15 Form', '21:00 2 h 30 min of work is still open']);
  expect(u.rang[1]!.body.replaceAll('\u00a0', ' ')).toBe('It has to be done by 5 PM. It takes 1 h.');
  expect(u.rang[2]!.body).toBe('Form and Essay. Finish them today, or they come on top of tomorrow.');
});
it('what is done is never mentioned again, and the evening knows it', async () => {
  const u = await person(), { plan } = await u.add(work('Essay', '2026-12-29', 60, '17:00'));
  await u.until('2026-12-29T16:30:00Z'); await u.done(plan, 'Essay'); await u.until('2026-12-29T22:00:00Z');
  expect(u.heard()).toEqual(['07:30 Good morning', '16:15 Essay', '21:00 All lights are off']);
});
it('a moved time does not ring twice within the hour, and an empty app says nothing', async () => {
  const u = await person(), nobody = await person(), { plan } = await u.add(work('Essay', '2026-12-29', 60, '17:00'));
  await u.until('2026-12-29T16:20:00Z');
  await u.send({ op: 'item.update', id: plan.items[0]!.id, item: work('Essay', '2026-12-29', 60, '17:30') as NewItem }); await u.until('2026-12-29T18:00:00Z');
  expect(u.heard()).toEqual(['07:30 Good morning', '16:15 Essay', '17:30 Essay']);
  await nobody.until('2026-12-29T23:00:00Z');
  expect(nobody.rang).toEqual([]);
});
it('after 20 minutes without a server everything that still helps comes once, and one line says that it was late', async () => {
  const u = await person();
  await u.add(work('Essay', '2026-12-29', 60, '17:00'));
  await u.until('2026-12-29T16:10:00Z'); await u.until('2026-12-29T16:30:00Z', true); await u.until('2026-12-29T16:55:00Z');
  expect(u.heard()).toEqual(['07:30 Good morning', '16:30 Essay', '16:35 I was late']);
  expect(u.rang[2]!.body).toBe('My clock stood still for a while. A message that should have come at 4:15 PM came late.');
});
it('a server that slept through the night still says good morning, but nothing of yesterday', async () => {
  const u = await person();
  await u.add(work('Essay', '2026-12-29', 60)); await u.add(work('Report', '2027-01-04', 60));
  await u.until('2026-12-29T20:00:00Z'); const before = u.rang.length;
  await u.until('2026-12-30T08:00:00Z', true);
  expect(u.heard().slice(before)).toEqual(['08:00 Good morning']);
});
it('a phone without a connection gets it later, two phones both get it, and never twice', async () => {
  const u = await person(2);
  await u.add(work('Essay', '2026-12-29', 60, '17:00'));
  u.state.online = false; await u.until('2026-12-29T07:40:00Z'); expect(u.rang).toEqual([]);
  u.state.online = true; await u.until('2026-12-29T08:30:00Z'); await Promise.all([u.minute(), u.minute()]);
  expect(u.rang.map((r) => [r.title, r.phone]).sort()).toEqual([['Good morning', 0], ['Good morning', 1]]);
});
it('while the user sleeps it waits for the morning. Something urgent does not.', async () => {
  const u = await person(1, '2026-12-29T22:30:00Z'), row = (level: number, kind: string, ttlS: number) => t.db.asUser(u.id, (tx) => tx.insert(notifications).values({ id: randomUUIDv7(), userId: u.id, kind, level, dedupeKey: kind, scheduledFor: new Date('2026-12-29T23:30:00Z'), ttlS, payload: { title: kind, body: '', tag: kind, url: '/today' } }));
  await row(3, 'urgent', 3600); await row(0, 'short', 3600); await row(0, 'long', 12 * 3600);
  u.clock.add({ minutes: 61 }); await u.bell.dispatchDue();
  expect(u.heard()).toEqual(['23:31 urgent']);
  expect(await t.db.asUser(u.id, (tx) => tx.select({ status: notifications.status, error: notifications.error, at: notifications.scheduledFor }).from(notifications).where(eq(notifications.level, 0)).orderBy(notifications.kind))).toMatchObject([{ status: 'pending', at: new Date('2026-12-30T07:00:00Z') }, { status: 'suppressed', error: 'ASLEEP' }]);
});
it('falling behind is said with what it means, day after day, until it is better', async () => {
  const u = await person();
  await u.add(work('Report', '2027-01-01', 900));
  await u.until('2026-12-31T12:00:00Z');
  const said = u.rang.filter((r) => /behind|will not fit|at risk/.test(r.title));
  expect(said.map((r) => r.title)).toEqual(expect.arrayContaining(['You are falling behind', 'Report will not fit']));
  expect(said.find((r) => r.title === 'You are falling behind')!.body).toMatch(/^\d+ h( \d+ min)? of work was not done in the last days\. (At this pace|If today slips too)/);
  expect(new Set(said.map((r) => `${r.at.slice(0, 2)} ${r.title}`)).size).toBe(said.length); // each one once a day
  expect(said.every((r) => r.at.slice(3) >= '07:00')).toBe(true);
});
it('the user decides which kinds come, when, and in which tone', async () => {
  const u = await person(), r = await u.calls({ off: ['finish'], morning: 60, evening: 60, tone: 'gentle' });
  expect(r.summary.replaceAll('\u00a0', ' ')).toBe('Before each finish-by time: I stay silent. I talk gently now. The morning message comes 1 h after you wake up. The evening check-in comes 1 h before you sleep.');
  await u.add(work('Essay', '2026-12-29', 60, '17:00')); await u.until('2026-12-29T23:00:00Z');
  expect(u.heard()).toEqual(['08:00 Good morning', '22:00 How did today go?']);
  const firm = await person(); await firm.calls({ tone: 'firm', off: ['morning', 'evening'] }); await firm.add(work('Essay', '2026-12-29', 60, '17:00')); await firm.until('2026-12-29T19:00:00Z');
  expect(firm.heard()).toEqual(['16:15 Essay', '17:00 Essay', '18:00 Essay']);
});
it('good night: nothing more today, the rest moves, and undo brings it back', async () => {
  const u = await person(), { plan } = await u.add(work('Report', '2027-01-04', 120));
  expect(plan.entries[0]!.day).toBe('2026-12-29');
  await u.until('2026-12-29T18:00:00Z'); const before = u.rang.length, r = await u.send({ op: 'day.change', change: { kind: 'over', day: '2026-12-29', from: '18:00' } });
  expect(r.summary.replaceAll('\u00a0', ' ')).toMatch(/^You call it a day at 6 PM\..*Tomorrow has 2 h of /);
  expect(r.plan.entries.some((e) => e.day === '2026-12-29')).toBe(false);
  await u.until('2026-12-29T23:00:00Z'); expect(u.rang.length).toBe(before);
});
it('on a journey the day keeps its messages, and none comes twice', async () => {
  const u = await person();
  await u.add(work('Essay', '2026-12-29', 60)); await u.until('2026-12-29T08:00:00Z');
  await u.send({ op: 'settings.update', timezone: 'America/New_York' }); await u.until('2026-12-30T03:00:00Z');
  expect(u.heard().filter((x) => x.includes('Good morning'))).toEqual(['07:30 Good morning']);
  expect(u.heard()).toContain('02:00 How did today go?'); // 9 PM in New York
});
it('the board lists what was said, new until it was seen', async () => {
  const u = await person();
  await u.add(work('Essay', '2026-12-29', 60, '17:00')); await u.until('2026-12-29T17:00:00Z');
  const { list, sent, onTime } = await u.bell.list(u.id);
  expect([sent, onTime]).toEqual([3, 3]);
  expect(list.map((x) => [x.title, x.isNew, !!x.entryId])).toEqual([['Essay', true, true], ['Essay', true, true], ['Good morning', true, false]]);
  await u.bell.read(u.id, list[0]!.id); expect((await u.bell.list(u.id)).list.filter((x) => x.isNew)).toHaveLength(2);
  await u.bell.read(u.id); expect((await u.bell.list(u.id)).list.some((x) => x.isNew)).toBe(false);
});
