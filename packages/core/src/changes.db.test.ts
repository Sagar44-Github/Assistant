import { randomUUIDv7 } from 'node:crypto';
import { devices, eq, notifications, planEntries, users } from '@app/db';
import type { NewItem, Op, Plan } from '@app/domain';
import { fakeClock, testDatabase } from '@app/testkit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createChanges, createNotifications } from './index.ts';
import { seal } from './seal.ts';

let t: Awaited<ReturnType<typeof testDatabase>>;
beforeAll(async () => { t = await testDatabase(); });
afterAll(() => t.close());

const work = (title: string, day: string, minutes: number, time?: string): NewItem => ({ type: 'work', title, scene: 'desk', day, minutes, ...(time && { time }) });
const plain = (s: string) => s.replaceAll('\u00a0', ' ');

/** A new user on Tuesday, 29 December 2026, at 8 in the morning. */
async function person({ start = '2026-12-29T08:00:00Z', timezone = 'UTC' } = {}) {
  const id = randomUUIDv7(), clock = fakeClock(start), changes = createChanges({ db: t.db, now: clock.now }), pushed: string[] = [], dataKey = Buffer.alloc(32, 7);
  await t.db.asUser(id, async (tx) => {
    await tx.insert(users).values({ id, email: `${id}@example.com`, displayName: 'Someone', timezone });
    await tx.insert(devices).values({ id: randomUUIDv7(), userId: id, label: 'x', pushEndpoint: `https://fcm.googleapis.com/${id}`, pushKeys: seal(dataKey, '{}', id) });
  });
  const bell = createNotifications({ db: t.db, now: clock.now, dataKey, push: async (to, message) => { if (to.endpoint.endsWith(id)) pushed.push((JSON.parse(message) as { title: string }).title); return 'sent'; } });
  const send = (...ops: Op[]) => changes.apply(id, randomUUIDv7(), ops), reminders = (status: 'pending' | 'cancelled') => t.db.asUser(id, (tx) => tx.select({ at: notifications.scheduledFor, payload: notifications.payload }).from(notifications).where(eq(notifications.status, status)));
  return {
    id, clock, changes, pushed, send, reminders, plan: () => changes.plan(id), undo: (c: { id: string }) => changes.undo(id, c.id),
    add: (item: NewItem) => send({ op: 'item.create', item }), tick: (p: Plan, title: string, done = true) => { const i = p.items.find((x) => x.title === title)!; return send({ op: 'entry.done', id: p.entries.find((e) => e.itemId === i.id && e.day === p.day)!.id, done }); },
    minute: async () => { await changes.followDays(); await bell.dispatchDue(); },
    /** Everything this person has and sees */
    all: async () => ({ plan: await changes.plan(id), waiting: (await reminders('pending')).map((r) => JSON.stringify(r)).sort(), ...await t.db.asUser(id, async (tx) => ({ zone: (await tx.select({ tz: users.timezone }).from(users))[0], missed: await tx.select({ id: planEntries.id }).from(planEntries).where(eq(planEntries.status, 'missed')) })) }),
  };
}

describe('adding', () => {
  it('an event is one thing on its day, and nothing before it', async () => {
    const u = await person(), r = await u.add({ type: 'event', title: 'Fishing', scene: 'friends', day: '2027-01-12' });
    expect(r.summary).toBe('Fishing is on 12 January.');
    expect(r.plan.items).toMatchObject([{ title: 'Fishing', day: '2027-01-12' }]);
    expect(r.plan.entries).toEqual([]);
  });
  it('work for today gets a time to finish by, before its deadline', async () => {
    const u = await person(), r = await u.add(work('Essay', '2026-12-29', 60, '17:00'));
    expect(plain(r.summary)).toBe('Essay is today, by 5 PM.');
    expect(r.plan.entries).toMatchObject([{ day: '2026-12-29', minutes: 60, by: '2026-12-29T17:00:00.000Z', part: 1, parts: 1 }]);
  });
  it('big work is spread over the days before its deadline', async () => {
    const u = await person(), r = await u.add(work('Report', '2027-01-04', 600)), days = r.plan.entries.map((e) => e.day);
    expect(plain(r.summary)).toBe('Report is in 5 parts, the first today, by 10:30 PM.');
    expect(new Set(days).size).toBe(5);
    expect(days.every((d) => d < '2027-01-04')).toBe(true);
  });
  it('a fixed time takes its room out of the day, and the times to finish by go around it', async () => {
    const u = await person(), free = (await u.add(work('Essay', '2026-12-29', 60))).plan.capacity;
    const r = await u.add({ type: 'fixed', title: 'Dentist', scene: 'quiet', day: '2026-12-29', from: '20:00', to: '22:30' });
    expect(plain(r.summary)).toBe('Dentist is today, 8 PM to 10:30 PM.');
    expect(r.plan.capacity).toBeLessThan(free);
  });
  it('says what finds no room, also when it was there first', async () => {
    const u = await person();
    await u.add(work('Essay', '2026-12-29', 600));
    const r = await u.add(work('Exam sheets', '2026-12-29', 600, '20:00'));
    expect(r.plan.overflow.length).toBeGreaterThan(0);
    expect(r.summary).toMatch(/found no room in time|too little room/);
  });
  it('refuses a day or a time that is over, and changes nothing', async () => {
    const u = await person();
    for (const item of [work('A', '2026-12-28', 30), work('A', '2026-12-29', 30, '07:00'), work('A', '2030-01-01', 30), { type: 'fixed', title: 'A', scene: 'desk', day: '2026-12-29', from: '06:00', to: '07:30' } as const]) await expect(u.add(item)).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    expect((await u.plan()).items).toEqual([]);
  });
});

describe('ticking', () => {
  it('ends the task, and its reminder never comes', async () => {
    const u = await person(), { plan } = await u.add(work('Essay', '2026-12-29', 60, '17:00'));
    expect(await u.reminders('pending')).toMatchObject([{ at: new Date('2026-12-29T16:15:00Z'), payload: { title: 'Essay' } }]);
    const r = await u.tick(plan, 'Essay');
    expect(r.summary).toBe('Essay is done.');
    expect(r.plan.entries).toMatchObject([{ done: true }]);
    u.clock.add({ hours: 9 }); await u.minute();
    expect(u.pushed).toEqual([]);
  });
  it('without a tick the reminder comes once, before the time', async () => {
    const u = await person();
    await u.add(work('Essay', '2026-12-29', 60, '17:00'));
    u.clock.add({ hours: 8 }); await u.minute();
    expect(u.pushed).toEqual([]);
    u.clock.add({ minutes: 16 }); await u.minute(); await u.minute();
    expect(u.pushed).toEqual(['Essay']);
  });
  it('ends only the part of today, and today gets no new part because something else changes', async () => {
    const u = await person(), { plan } = await u.add(work('Report', '2027-01-04', 600)), r = await u.tick(plan, 'Report');
    expect(plain(r.summary)).toBe('This part of Report is done. 8 h to go.');
    const { plan: after } = await u.add(work('Gift', '2026-12-29', 30)), report = after.items.find((i) => i.title === 'Report')!;
    expect(after.entries.filter((e) => e.itemId === report.id && e.day === after.day)).toMatchObject([{ done: true, part: 1, parts: 5 }]);
    expect(after.entries.filter((e) => e.itemId === report.id && !e.done).reduce((s, e) => s + e.minutes, 0)).toBe(480);
  });
  it('says so when the plan was made new in the meantime', async () => {
    const u = await person(), { plan } = await u.add(work('Essay', '2026-12-29', 60));
    await u.add(work('Gift', '2026-12-29', 30));
    await expect(u.tick(plan, 'Essay')).rejects.toMatchObject({ code: 'CHANGED_MEANWHILE' });
  });
});

describe('taking back', () => {
  /** Some life: a done part, an open one, an event and a fixed time. */
  const busy = async () => {
    const u = await person();
    await u.add(work('Report', '2027-01-04', 600)); await u.add({ type: 'event', title: 'Fishing', scene: 'friends', day: '2026-12-31' }); await u.add({ type: 'fixed', title: 'Dentist', scene: 'quiet', day: '2026-12-30', from: '15:00', to: '16:00' });
    const { plan } = await u.add(work('Essay', '2026-12-29', 60, '17:00'));
    await u.tick(plan, 'Report');
    return u;
  };
  const id = (p: Plan, title: string) => p.items.find((i) => i.title === title)!.id, entry = (p: Plan, title: string) => p.entries.find((e) => e.itemId === id(p, title) && e.day === p.day)!.id;
  it.each<[string, (p: Plan) => Op[]]>([
    ['adding work', () => [{ op: 'item.create', item: work('Gift', '2026-12-30', 45) }]],
    ['adding an event', () => [{ op: 'item.create', item: { type: 'event', title: 'Trip', scene: 'travel', day: '2026-12-30' } }]],
    ['deleting something open', (p) => [{ op: 'item.archive', id: id(p, 'Essay') }]],
    ['deleting something half done', (p) => [{ op: 'item.archive', id: id(p, 'Report') }]],
    ['a tick', (p) => [{ op: 'entry.done', id: entry(p, 'Essay'), done: true }]],
    ['taking a tick away', (p) => [{ op: 'entry.done', id: entry(p, 'Report'), done: false }]],
    ['another time zone', () => [{ op: 'settings.update', timezone: 'Asia/Kolkata' }]],
    ['several at once', (p) => [{ op: 'entry.done', id: entry(p, 'Essay'), done: true }, { op: 'item.archive', id: id(p, 'Essay') }, { op: 'item.create', item: work('Gift', '2026-12-30', 45) }]],
  ])('%s leaves everything exactly as before', async (_name, ops) => {
    const u = await busy(), before = await u.all(), c = await u.send(...ops(before.plan));
    expect(await u.all()).not.toEqual(before);
    u.clock.add({ seconds: 5 });
    expect((await u.undo(c)).summary).toMatch(/^Taken back: /);
    expect(await u.all()).toEqual(before);
  });
  it('works only for the last change, and only once', async () => {
    const u = await person(), first = await u.add(work('Essay', '2026-12-29', 60)), second = await u.add(work('Gift', '2026-12-29', 30));
    await expect(u.undo(first)).rejects.toMatchObject({ code: 'CHANGED_MEANWHILE' });
    await u.undo(second);
    await expect(u.undo(second)).rejects.toMatchObject({ code: 'CHANGED_MEANWHILE' });
    expect((await u.undo(first)).plan.items).toEqual([]);
  });
  it('still works on the next day, and the plan is then the one of that day', async () => {
    const u = await person(), { plan } = await u.add(work('Report', '2027-01-04', 600)), c = await u.tick(plan, 'Report');
    u.clock.add({ days: 1 });
    const r = await u.undo(c);
    expect(r.plan).toMatchObject({ day: '2026-12-30', items: [{ left: 600 }] });
    expect(r.plan.entries.reduce((s, e) => s + e.minutes, 0)).toBe(600);
  });
});

describe('twice and at once', () => {
  it('the same change sent twice happens once', async () => {
    const u = await person(), key = randomUUIDv7(), op: Op = { op: 'item.create', item: work('Essay', '2026-12-29', 60) };
    const [a, b] = await Promise.all([u.changes.apply(u.id, key, [op]), u.changes.apply(u.id, key, [op])]);
    expect(a.id).toBe(b.id);
    expect((await u.plan()).items).toHaveLength(1);
    await expect(u.changes.apply(u.id, key, [{ op: 'item.create', item: work('Other', '2026-12-29', 60) }])).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });
  it('two different changes at the same moment both count', async () => {
    const u = await person();
    await Promise.all(['A', 'B', 'C'].map((title) => u.add(work(title, '2026-12-29', 30))));
    expect((await u.plan()).entries).toHaveLength(3);
  });
});

describe('the day', () => {
  it('at 1 AM it is still the day the user is in', async () => {
    const u = await person({ start: '2026-12-29T19:00:00Z', timezone: 'Asia/Kolkata' }); // half past midnight on the 30th
    expect((await u.plan()).day).toBe('2026-12-29');
    u.clock.add({ hours: 3 });
    expect((await u.plan()).day).toBe('2026-12-30');
  });
  it('what was not done is planned again when the next day begins, also when nobody opens the app', async () => {
    const u = await person();
    await u.add(work('Report', '2027-01-04', 600));
    u.clock.add({ hours: 20 }); await u.minute();
    expect(await t.db.asUser(u.id, (tx) => tx.select({ on: planEntries.planDate }).from(planEntries).where(eq(planEntries.status, 'missed')))).toEqual([{ on: '2026-12-29' }]);
    const p = await u.plan();
    expect(p).toMatchObject({ day: '2026-12-30', items: [{ left: 600 }] });
    expect(p.entries.reduce((s, e) => s + e.minutes, 0)).toBe(600);
    expect((await u.reminders('pending')).map((r) => r.at.toISOString().slice(0, 10))).toEqual(['2026-12-30']);
  });
  it('late in the evening nothing more is put into today', async () => {
    const u = await person({ start: '2026-12-29T23:30:00Z' }), r = await u.add(work('Report', '2027-01-04', 60));
    expect(r.plan).toMatchObject({ day: '2026-12-29', capacity: 0, entries: [{ day: '2026-12-30' }] });
  });
});
