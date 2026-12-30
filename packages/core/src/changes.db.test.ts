import { randomUUIDv7 } from 'node:crypto';
import { and, devices, eq, notifications, planEntries, users } from '@app/db';
import type { Changed, NewItem, Op, Plan, Proposal } from '@app/domain';
import { addDays, askNow, compare, missedWords, reviewWords, whyNotToday } from '@app/domain';
import { fakeClock, testDatabase } from '@app/testkit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createChanges, createHistory, createIdentity, createNotifications, createWeather } from './index.ts';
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
  /** Sends it, and says yes when it is asked. */
  const ask = (ops: Op[], yes?: number) => changes.apply(id, randomUUIDv7(), ops, yes), send = async (...ops: Op[]) => { const r = await ask(ops); return ('ask' in r ? await ask(ops, r.seq) : r) as Changed; };
  const reminders = (status: 'pending' | 'cancelled', kind = 'pre_deadline') => t.db.asUser(id, (tx) => tx.select({ at: notifications.scheduledFor, payload: notifications.payload }).from(notifications).where(and(eq(notifications.status, status), eq(notifications.kind, kind))));
  return {
    id, clock, changes, pushed, send, ask, reminders, plan: () => changes.plan(id), undo: (c: { id: string }) => changes.undo(id, c.id),
    add: (item: NewItem) => send({ op: 'item.create', item }), tick: (p: Plan, title: string, done = true) => { const i = p.items.find((x) => x.title === title)!; return send({ op: 'entry.done', id: p.entries.find((e) => e.itemId === i.id && e.day === p.day)!.id, done }); },
    minute: async () => { await changes.followDays(); await bell.dispatchDue(); },
    /** Everything this person has and sees */
    all: async () => ({ plan: { ...(await changes.plan(id)), seq: 0 }, waiting: (await reminders('pending')).map((r) => JSON.stringify(r)).sort(), ...await t.db.asUser(id, async (tx) => ({ zone: (await tx.select({ tz: users.timezone }).from(users))[0], missed: await tx.select({ id: planEntries.id }).from(planEntries).where(eq(planEntries.status, 'missed')) })) }),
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
  it('from a screen that is a little old still finds its part, but never counts twice', async () => {
    const u = await person(), { plan } = await u.add(work('Essay', '2026-12-29', 60));
    await u.add(work('Gift', '2026-12-29', 30));
    await u.tick(plan, 'Essay');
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
    ['a new estimate and another day', (p) => [{ op: 'item.update', id: id(p, 'Report'), item: work('Report', '2027-01-02', 300) }]],
    ['work that turns out to be an event', (p) => [{ op: 'item.update', id: id(p, 'Essay'), item: { type: 'event', title: 'Essay', scene: 'desk', day: '2027-01-03' } }]],
    ['a note, another name and another window', (p) => [{ op: 'item.update', id: id(p, 'Report'), item: { ...work('My report', '2027-01-04', 600), scene: 'report', notes: 'Ask for the numbers' } }]],
    ['a part of the work', (p) => [{ op: 'item.progress', id: id(p, 'Report'), percent: 60 }]],
    ['moving a part', (p) => [{ op: 'entry.move', id: p.entries.find((e) => e.itemId === id(p, 'Report') && !e.done)!.id, day: '2027-01-04' }]],
    ['a sick day', () => [{ op: 'day.change', change: { kind: 'less', from: '2026-12-29', to: '2026-12-30', percent: 0, ease: 2 } }]],
    ['going out', () => [{ op: 'day.change', change: { kind: 'away', day: '2026-12-29', from: '12:00', to: '23:00' } }]],
    ['another usual day', () => [{ op: 'routine.set', part: 'week', day: { wake: 600, sleep: 1560, blocks: [{ id: 'job', name: 'Job', kind: 'away', at: 720, len: 240 }] } }]],
    ['a class every week', () => [{ op: 'item.create', item: { type: 'fixed', title: 'Class', scene: 'board', day: '2026-12-29', from: '09:00', to: '11:00', weekdays: [1, 2, 3] } }]],
    ['a goal', () => [{ op: 'item.create', item: { type: 'goal', title: 'Guitar', scene: 'music' } }]],
  ])('%s leaves everything exactly as before', async (_name, ops) => {
    const u = await busy(), before = await u.all(), c = await u.send(...ops(before.plan));
    expect(await u.all()).not.toEqual(before);
    u.clock.add({ seconds: 5 });
    expect((await u.undo(c)).summary).toMatch(/^Taken back: /);
    expect(await u.all()).toEqual(before);
  });
  it('changes one fact and says only that. What is not mentioned stays.', async () => {
    const u = await person(), essay = { ...work('Essay', '2026-12-30', 60), guessed: true } as NewItem, { plan } = await u.add(essay), one = plan.items[0]!.id, edit = async (more: object) => { const r = await u.send({ op: 'item.update', id: one, item: { ...essay, ...more } as NewItem }); return [plain(r.summary), r.plan.items[0]!] as const; };
    expect(plan.items[0]).toMatchObject({ guessed: true, notes: null });
    expect(plan.caps[0]).toBe(plan.capacity);
    expect(plan.caps).toHaveLength(14); // two weeks for the Week page, although the plan ends earlier
    expect(Math.min(...plan.caps)).toBeGreaterThan(0);
    expect((await edit({ notes: 'Two pages' }))[0]).toBe('The note on Essay is saved.');
    expect((await edit({ guessed: false }))).toMatchObject(['Essay takes 1 h.', { guessed: false, notes: 'Two pages' }]);
    expect((await edit({ guessed: false, scene: 'write' }))[0]).toBe('In the window of Essay: Writing.');
    expect((await edit({ guessed: false, scene: 'write', title: 'Long essay' }))[0]).toBe('Essay is called Long essay now.');
    expect((await edit({ guessed: false, scene: 'write', title: 'Long essay', minutes: 90 }))).toMatchObject([expect.stringMatching(/^Long essay is /) as string, { minutes: 90, notes: 'Two pages' }]);
    expect((await edit({ guessed: false, scene: 'write', title: 'Long essay', minutes: 90, notes: '' }))).toMatchObject(['The note on Long essay is gone.', { notes: null }]);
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
    const [a, b] = (await Promise.all([u.changes.apply(u.id, key, [op]), u.changes.apply(u.id, key, [op])])) as [Changed, Changed];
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
    expect((await u.reminders('pending')).map((r) => r.at.toISOString().slice(0, 10))).toEqual(['2026-12-30', '2026-12-30']); // the part of this day, and the missed one on top (D47)
  });
  it('late in the evening nothing more is put into today', async () => {
    const u = await person({ start: '2026-12-29T23:30:00Z' }), r = await u.add(work('Report', '2027-01-04', 60));
    expect(r.plan).toMatchObject({ day: '2026-12-29', capacity: 0, entries: [{ day: '2026-12-30' }] });
  });
});

describe('the usual day', () => {
  const day = (wake: number, sleep: number, blocks: Extract<Op, { op: 'routine.set' }>['day']['blocks'] = []) => ({ wake, sleep, blocks });
  it('asks first, and then the plan lives by it', async () => {
    const u = await person(), p = (await u.add(work('Essay', '2026-12-29', 60))).plan, ops: Op[] = [{ op: 'routine.set', part: 'week', day: day(600, 1620) }];
    expect(plain((await u.ask(ops) as Proposal).ask)).toBe('Your weekdays go from 10 AM to 3 AM. Everything stays on its day.');
    expect((await u.plan()).routine).toBeNull();
    const c = await u.send(...ops);
    expect(c.plan.entries[0]!.by! > p.entries[0]!.by!).toBe(true); // awake until 3 AM, so there is time after midnight (RTN-3)
    u.clock.add({ hours: 18 }); // 2 AM, still Tuesday for somebody who is awake
    expect((await u.plan()).day).toBe('2026-12-29');
    u.clock.add({ hours: 5 });
    expect((await u.plan()).day).toBe('2026-12-30');
  });
  it('the weekend is its own day', async () => {
    const u = await person({ start: '2027-01-02T08:00:00Z' }), free = (await u.plan()).capacity || (await u.add(work('A', '2027-01-02', 30))).plan.capacity; // a Saturday
    expect((await u.send({ op: 'routine.set', part: 'week', day: day(600, 900) })).plan.capacity).toBe(free);
    expect((await u.send({ op: 'routine.set', part: 'weekend', day: day(600, 900) })).plan.capacity).toBeLessThan(free);
  });
  it('refuses a day that cannot be', async () => {
    const u = await person(), lunch = { id: 'a', name: 'Lunch', kind: 'meal' as const, at: 720, len: 60 };
    for (const d of [day(600, 660), day(780, 1380, [lunch]), day(420, 1380, [lunch, { ...lunch, id: 'b', at: 765 }]), day(420, 1380, [lunch, { ...lunch, at: 900 }])]) await expect(u.ask([{ op: 'routine.set', part: 'week', day: d }])).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });
  it('something every week is there on its days only, takes its room, and counts once with lunch', async () => {
    const u = await person(), free = (await u.add(work('Report', '2027-01-08', 600))).plan.capacity, weekly = (weekdays: number[], from: string, to: string): NewItem => ({ type: 'fixed', title: 'Class', scene: 'board', day: '2026-12-29', from, to, weekdays });
    const c = await u.add(weekly([4, 1], '10:00', '12:00'));
    expect(plain(c.summary)).toMatch(/^Class is every Monday and Thursday, 10 AM to 12 noon\./);
    expect(c.plan.items.find((i) => i.title === 'Class')).toMatchObject({ day: '2026-12-31', at: '2026-12-31T10:00:00.000Z', weekdays: [1, 4] });
    expect(c.plan.capacity).toBe(free);
    u.clock.add({ hours: 48 });
    const thursday = await u.plan();
    expect(thursday.items.find((i) => i.title === 'Class')!.day).toBe(thursday.day);
    expect(thursday.capacity).toBeLessThan(free);
    u.clock.add({ hours: 24 });
    expect((await u.plan()).items.find((i) => i.title === 'Class')!.day).toBe('2027-01-04');
    // a class over the whole lunch takes no more than its own time
    const v = await person(), w = await person();
    await v.add(work('A', '2026-12-29', 30)); await w.add(work('A', '2026-12-29', 30));
    expect((await v.add(weekly([2], '12:30', '14:00'))).plan.capacity).toBeGreaterThan((await w.add(weekly([2], '14:00', '15:30'))).plan.capacity);
  });
  it('asks when something is at the same time as a class, in any week', async () => {
    const u = await person(); await u.add({ type: 'fixed', title: 'Class', scene: 'board', day: '2026-12-29', from: '10:00', to: '12:00', weekdays: [4] });
    const fixed = (day: string, from: string, to: string, weekdays?: number[]): Op[] => [{ op: 'item.create', item: { type: 'fixed', title: 'Other', scene: 'quiet', day, from, to, ...(weekdays && { weekdays }) } }], asks = { ask: expect.stringContaining('at the same time as Class') as string };
    expect(await u.ask(fixed('2027-02-11', '11:00', '13:00'))).toMatchObject(asks);
    expect(await u.ask(fixed('2026-12-29', '11:00', '13:00', [1, 4]))).toMatchObject(asks);
    expect(await u.ask([{ op: 'item.create', item: { type: 'event', title: 'Trip', scene: 'travel', day: '2027-02-11' } }])).toMatchObject(asks);
    expect(await u.ask(fixed('2027-02-12', '11:00', '13:00'))).not.toHaveProperty('ask');
    expect(await u.ask(fixed('2026-12-29', '12:00', '13:00', [4]))).not.toHaveProperty('ask');
  });
});

describe('when life changes', () => {
  const minutes = (p: Plan, day: string) => p.entries.filter((e) => e.day === day && e.kind !== 'goal').reduce((s, e) => s + e.minutes, 0);
  it('asks before something big, and changes nothing until then', async () => {
    const u = await person(), { plan } = await u.add(work('Essay', '2026-12-29', 60)), op: Op = { op: 'item.archive', id: plan.items[0]!.id }, r = (await u.ask([op])) as Proposal;
    expect(r.ask).toBe('Essay is deleted.');
    expect((await u.plan()).items).toHaveLength(1);
    await u.add({ type: 'goal', title: 'Guitar', scene: 'music' });
    expect(await u.ask([op], r.seq)).toHaveProperty('ask'); // the plan is another one now, so the old yes does not count
  });
  it('a clash is never booked silently', async () => {
    const u = await person();
    await u.add({ type: 'fixed', title: 'Dentist', scene: 'quiet', day: '2026-12-30', from: '15:00', to: '16:00' });
    expect(await u.ask([{ op: 'item.create', item: { type: 'fixed', title: 'Class', scene: 'board', day: '2026-12-30', from: '15:30', to: '17:00' } }])).toMatchObject({ ask: expect.stringContaining('at the same time as Dentist') });
  });
  it('a sick day is empty, the days after it get fuller slowly, and it says what moved', async () => {
    const u = await person(), { plan } = await u.add(work('Essay', '2027-01-08', 300));
    expect(minutes(plan, '2026-12-29')).toBeGreaterThan(0);
    const r = await u.send({ op: 'day.change', change: { kind: 'less', from: '2026-12-29', to: '2026-12-29', percent: 0, ease: 1 } });
    expect(minutes(r.plan, '2026-12-29')).toBe(0);
    expect(minutes(r.plan, '2026-12-29') + r.plan.entries.reduce((s, e) => s + e.minutes, 0)).toBe(300);
    expect(plain(r.summary)).toMatch(/^I plan nothing today\. .*Because of that, Essay moves to/);
  });
  it('a part that was put on a day stays there, also when everything else changes', async () => {
    const u = await person(), { plan } = await u.add(work('Essay', '2027-01-08', 300)), part = plan.entries[0]!, moved = await u.send({ op: 'entry.move', id: part.id, day: '2027-01-06' });
    expect(moved.plan.entries.find((e) => e.id === part.id)).toMatchObject({ day: '2027-01-06', pinned: true });
    const r = await u.add(work('Report', '2027-01-06', 900));
    expect(r.plan.entries.find((e) => e.id === part.id)).toMatchObject({ day: '2027-01-06', minutes: part.minutes });
    // after its end is possible, but never without a question
    const late: Op = { op: 'entry.move', id: part.id, day: '2027-01-09' }, asked = await u.ask([late]);
    expect('ask' in asked && plain(asked.ask)).toMatch(/and stays there\. That is too late: it is due /);
    const after = await u.send(late);
    expect(after.plan.entries.find((e) => e.id === part.id)).toMatchObject({ day: '2027-01-09', pinned: true });
    expect(after.plan.items.find((i) => i.title === 'Essay')!.risk).toBe(2); // at risk, 07 section 3.9
  });
  it('a part of the work done means only the rest is planned', async () => {
    const u = await person(), { plan } = await u.add(work('Chemistry', '2027-01-08', 300)), r = await u.send({ op: 'item.progress', id: plan.items[0]!.id, percent: 40 });
    expect(plain(r.summary)).toBe('Chemistry is 40% done, 3 h to go.');
    expect(r.plan.entries.reduce((s, e) => s + e.minutes, 0)).toBe(180);
  });
  it('finished early: the next part is offered, and comes only when it is taken', async () => {
    const u = await person(), { plan } = await u.add(work('Essay', '2027-01-08', 300)), r = await u.tick(plan, 'Essay');
    expect(r.plan.offer).toBe(r.plan.entries.find((e) => !e.done)!.id);
    expect((await u.send({ op: 'entry.move', id: r.plan.offer!, day: r.plan.day })).plan.entries.filter((e) => e.day === r.plan.day && !e.done)).toHaveLength(1);
  });
  it('says what was not done after days without the app, and plans it again', async () => {
    const u = await person(); await u.add(work('Essay', '2027-01-08', 300));
    u.clock.add({ days: 3 });
    const p = await u.plan();
    expect(p.missed).toEqual([p.items[0]!.id]);
    expect(p.entries.reduce((s, e) => s + e.minutes, 0)).toBe(300);
  });
  describe('what was missed (D47)', () => {
    /** Tuesday holds 1 hour, every other day 2. The essay is for Tuesday, the report fills Wednesday to the line. */
    const full = async (...first: Op[]) => {
      const u = await person(); await u.send({ op: 'limits.set', limits: [120, 120, 60, 120, 120, 120, 120] }, ...first);
      await u.add(work('Essay', '2027-01-08', 60)); await u.add(work('Report', '2027-01-04', 120));
      return u;
    }, on = (p: Plan, day: string) => p.entries.filter((e) => e.day === day).map((e) => `${p.items.find((i) => i.id === e.itemId)!.title} ${e.minutes}`).sort();
    it('comes on top of the next day, also when it is full, and the day says so', async () => {
      const u = await full(); expect([on(await u.plan(), '2026-12-29'), on(await u.plan(), '2026-12-30')]).toEqual([['Essay 60'], ['Report 120']]);
      u.clock.add({ hours: 20 }); await u.minute();
      let p = await u.plan();
      expect(on(p, '2026-12-30')).toEqual(['Essay 60', 'Report 120']);
      expect(p).toMatchObject({ capacity: 180, longer: 60, overflow: [] });
      expect(plain(missedWords(p))).toBe('Essay was not done before today. It comes on top of today, so today holds 3 h instead of 2 h.');
      // It stays so after other changes, and when it is done nothing else has to go
      await u.add(work('Later', '2027-01-20', 60)); expect(on(await u.plan(), '2026-12-30')).toEqual(['Essay 60', 'Report 120']);
      await u.tick(await u.plan(), 'Essay'); p = (await u.add(work('More', '2027-01-21', 60))).plan;
      expect(on(p, '2026-12-30')).toEqual(['Essay 60', 'Report 120']); expect(p).toMatchObject({ capacity: 180, longer: 60 });
    });
    it('calling it a day, or a late change in the evening, is no way around it', async () => {
      const a = await full(); a.clock.add({ hours: 13 });
      expect(on((await a.send({ op: 'day.change', change: { kind: 'over', day: '2026-12-29', from: '21:00' } })).plan, '2026-12-30')).toEqual(['Essay 60', 'Report 120']);
      const b = await full(); b.clock.add({ hours: 15, minutes: 20 }); // 11:20 PM, too late for an hour of work
      expect(on((await b.add(work('Later', '2027-01-20', 60))).plan, '2026-12-30')).toEqual(['Essay 60', 'Report 120']);
    });
    it('whoever is ill does not have to catch up', async () => {
      const u = await full(); u.clock.add({ hours: 20 }); await u.minute();
      const { plan } = await u.send({ op: 'day.change', change: { kind: 'less', from: '2026-12-30', to: '2026-12-30', percent: 30, ease: 0 } });
      expect(plan.longer).toBe(0); expect(plan.entries.filter((e) => e.day === plan.day).reduce((s, e) => s + e.minutes, 0)).toBeLessThanOrEqual(60);
    });
    it('without finish-by times: today stays today until the night, and only a real end has a time (D48)', async () => {
      const u = await full(), shown = (p: Plan) => p.entries.filter((e) => e.day === p.day).map((e) => e.by?.slice(11, 16) ?? null), off = await u.send({ op: 'times.set', show: false });
      expect(shown(off.plan)).toEqual([null]); expect(off.plan.times).toBe(false);
      await u.send({ op: 'limits.set', limits: null }); const { plan } = await u.add(work('Form', '2026-12-29', 60, '17:00'));
      expect(shown(plan)).toContain('17:00');
      const today = on(plan, '2026-12-29'); u.clock.add({ hours: 15, minutes: 20 }); // 11:20 PM, nothing is done
      const late = await u.add(work('Later', '2027-01-20', 60));
      expect(plain(late.summary)).not.toContain('as soon as'); expect(on(late.plan, '2026-12-29')).toEqual(today);
      u.clock.add({ hours: 8 }); await u.minute(); // now it is missed, and comes on top. What had its real end yesterday too
      expect(on(await u.plan(), '2026-12-30')).toEqual(expect.arrayContaining(today));
      const before = await u.all(), again = await u.send({ op: 'times.set', show: true }); expect(shown(again.plan)).not.toContain(null);
      await u.undo(again); expect(await u.all()).toEqual(before);
    });
    it('with the switch off it goes to a day with room, and undo puts the switch back', async () => {
      const u = await full(); u.clock.add({ hours: 20 }); await u.minute();
      const before = await u.all(), off = await u.send({ op: 'missed.set', top: false });
      expect(off.plan).toMatchObject({ onTop: false, longer: 0, capacity: 120 }); expect(on(off.plan, '2026-12-30')).toHaveLength(1);
      await u.undo(off); expect(await u.all()).toEqual(before);
    });
  });
  it('when it does not fit, the longer days it asks for are really enough', async () => {
    const u = await person(); let p = (await u.add(work('Essay', '2026-12-31', 1700))).plan;
    expect(p.overload).toMatchObject({ enough: true });
    p = (await u.send(...p.overload!.days.map((d): Op => ({ op: 'day.change', change: { kind: 'longer', ...d } })))).plan;
    expect(p.overflow).toEqual([]);
  });
  it('when it does not fit, one thing gets a later end, or the one that is not protected, and undo brings the old ends back', async () => {
    const u = await person(); await u.add(work('Essay', '2026-12-30', 500)); await u.add({ ...work('Exam', '2026-12-30', 120), kind: 'exam' } as NewItem);
    const { plan } = await u.add(work('Report', '2026-12-30', 500)), end = (p: Plan, title: string) => p.items.find((i) => i.title === title)!.day, essay = plan.items.find((i) => i.title === 'Essay')!.id, report = plan.items.find((i) => i.title === 'Report')!.id;
    expect(plan.overflow.length).toBeGreaterThan(0);
    for (const [keep, stays, waits] of [[[essay], 'Essay', 'Report'], [[report], 'Report', 'Essay']] as const) {
      const before = await u.all(), op: Op = { op: 'ends.later', keep: [...keep] }, asked = await u.ask([op]) as Proposal;
      expect(asked).toMatchObject({ left: 0 });
      expect(plain(asked.ask)).toMatch(new RegExp(`^${waits} gets until `));
      expect(await u.all()).toEqual(before); // asking changes nothing
      const r = await u.send(op);
      expect(r.plan.overflow).toEqual([]);
      expect([end(r.plan, stays), end(r.plan, 'Exam')]).toEqual(['2026-12-30', '2026-12-30']);
      expect(end(r.plan, waits) > '2026-12-30').toBe(true);
      await u.undo(r);
      expect((await u.all()).plan.items).toEqual(before.plan.items);
    }
    await expect(u.ask([{ op: 'ends.later', keep: [essay, report] }])).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });
  it('the board decides who gives way, but only from the next change on', async () => {
    const u = await person(), essay = work('Essay', '2026-12-30', 480), report = work('Report', '2026-12-30', 480);
    await u.add({ ...essay, area: 'Studies' }); await u.add({ ...report, area: 'Hobbies' });
    const p = await u.plan(), short = (x: Plan) => Object.fromEntries(x.items.map((i) => [i.title, x.overflow.find((o) => o.itemId === i.id)?.minutes ?? 0])), was = short(p);
    expect(was['Report']!).toBeGreaterThan(was['Essay']!);
    const turned = await u.send({ op: 'areas.set', areas: ['Hobbies', 'Studies'] });
    expect(turned).toMatchObject({ summary: 'Health, Family, Money and Errands are off the board.', plan: { seq: p.seq, entries: p.entries } });
    const now = short((await u.add({ type: 'goal', title: 'Guitar', scene: 'music' })).plan);
    expect(now['Essay']!).toBeGreaterThan(now['Report']!);
  });
  it('a line gets another name, or goes, and its things go with it. Undo brings all of it back.', async () => {
    const u = await person(), areas = ['Studies', 'Health', 'Family', 'Money', 'Errands', 'Hobbies'], where = async () => (await u.plan()).items.map((i) => i.area);
    await u.add({ type: 'later', title: 'Bike', scene: 'repair', area: 'Hobbies' }); await u.add({ ...work('Essay', '2026-12-30', 30), area: 'Studies' });
    const named = await u.send({ op: 'areas.set', areas: ['University', ...areas.slice(1)], renamed: ['Studies', 'University'] });
    expect([named.summary, await where()]).toEqual(['Studies is called University now.', ['Hobbies', 'University']]);
    const less = await u.send({ op: 'areas.set', areas: ['University', ...areas.slice(1, 5)] });
    expect([less.summary, await where()]).toEqual(['Hobbies is off the board. What belonged there belongs to Errands now.', ['Errands', 'University']]);
    await u.undo(less);
    expect([(await u.plan()).areas.at(-1), await where()]).toEqual(['Hobbies', ['Hobbies', 'University']]);
    expect((await u.send({ op: 'areas.set', areas: ['Health', 'University', ...areas.slice(2)] })).summary).toBe('Health comes before University now.');
    await expect(u.add({ ...work('Trip', '2026-12-30', 30), area: 'Nowhere' })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });
  it('something without a date waits outside of the plan until it gets one', async () => {
    const u = await person(), made = await u.add({ type: 'later', title: 'Fix the bike', scene: 'repair' }), id = made.plan.items[0]!.id;
    expect(made).toMatchObject({ summary: 'Fix the bike waits without a date.', plan: { entries: [], overflow: [] } });
    u.clock.add({ days: 4 });
    expect((await u.plan()).items[0]!.waited).toBe(4);
    const given = await u.send({ op: 'item.update', id, item: { ...work('Fix the bike', '2027-01-03', 60), scene: 'repair' } });
    expect(plain(given.summary)).toMatch(/^Fix the bike is /);
    expect(given.plan.entries).toHaveLength(1);
    await u.undo(given);
    expect(await u.plan()).toMatchObject({ entries: [], items: [{ type: 'later' }] });
  });
  it('a day never holds more than the user said, and what is done today counts', async () => {
    const u = await person(); await u.add(work('Essay', '2027-01-04', 600));
    const set = await u.send({ op: 'limits.set', limits: [null, 120, 120, 120, 120, 120, null] });
    expect(plain(set.summary)).toMatch(/^Monday, Tuesday, Wednesday, Thursday and Friday hold 2 h at most\./);
    expect(set.plan.caps.slice(0, 4)).toEqual([120, 120, 120, 120]);
    const done = await u.tick(set.plan, 'Essay'), more = await u.add(work('Call', '2027-01-04', 30));
    expect([done.plan.capacity, more.plan.capacity]).toEqual([120, 120]);
    // a lighter day makes the limit smaller too
    expect((await u.send({ op: 'day.change', change: { kind: 'less', from: '2026-12-31', to: '2026-12-31', percent: 50, ease: 0 } })).plan.caps[2]).toBe(60);
  });
  it('guesses follow the pace of the user. What the user said stays as it was said.', async () => {
    const u = await person(), guess = (title: string, minutes = 60): NewItem => ({ ...work(title, '2027-01-20', minutes), guessed: true, area: 'Studies' } as NewItem), of = (p: Plan, title: string) => p.items.find((i) => i.title === title)!;
    for (const n of [1, 2, 3]) { const { plan } = await u.add(guess(`Essay ${n}`)); await u.send({ op: 'item.update', id: of(plan, `Essay ${n}`).id, item: { ...work(`Essay ${n}`, '2027-01-20', 180), guessed: false } as NewItem }); }
    const before = await u.plan(); expect(before.pace).toEqual([{ area: null, times: 1.51, n: 3 }, { area: 'Studies', times: 1.51, n: 3 }]);
    const r = await u.add(guess('Essay 4')); expect(of(r.plan, 'Essay 4')).toMatchObject({ minutes: 90, guess: 60, guessed: true });
    expect(of((await u.add({ ...work('Mine', '2027-01-20', 60), area: 'Studies' } as NewItem)).plan, 'Mine')).toMatchObject({ minutes: 60, guess: null });
    // another name changes no number, and the first guess is not forgotten
    expect(of((await u.send({ op: 'item.update', id: of(r.plan, 'Essay 4').id, item: { ...work('Essay four', '2027-01-20', 90), guessed: true } as NewItem })).plan, 'Essay four')).toMatchObject({ minutes: 90, guess: 60 });
    // it was done, and it really took longer
    const id = of(r.plan, 'Essay 4').id; await expect(u.send({ op: 'item.took', id, minutes: 240 })).rejects.toThrow();
    await u.send({ op: 'item.progress', id, percent: 100 });
    const took = await u.send({ op: 'item.took', id, minutes: 240 }); expect(plain(took.summary)).toBe('Essay four took 4 h. I guess better next time.'); expect(took.plan.pace[0]).toMatchObject({ n: 4 }); expect(took.plan.pace[0]!.times).toBeGreaterThan(1.5);
    expect((await u.undo(took)).plan.pace[0]!.times).toBeLessThan(1.5);
  });
  it('another kind of day counts only while it lasts, and a free day holds nothing, not even what was missed', async () => {
    const u = await person(), day = { wake: 420, sleep: 1380, blocks: [] }, usual = (await u.add(work('Essay', '2027-01-08', 600))).plan, cap = (p: Plan, d: number) => p.caps[d];
    const exam = { id: randomUUIDv7(), name: 'Exam weeks', day: { wake: 360, sleep: 1500, blocks: [] }, from: '2026-12-31', to: '2027-01-02' }, r = await u.send({ op: 'routine.kind', kind: exam });
    expect(plain(r.summary)).toContain('Exam weeks, Thursday, 31 December to Saturday, 2 January: your day goes from 6 AM to 1 AM.');
    expect([0, 1, 5].map((d) => cap(r.plan, d) === cap(usual, d))).toEqual([true, true, true]); expect(cap(r.plan, 2)).toBeGreaterThan(cap(usual, 2)!); expect(r.plan.routine).toMatchObject({ week: { wake: 420 }, kinds: [exam] });
    await expect(u.send({ op: 'routine.kind', kind: { ...exam, id: randomUUIDv7(), name: 'Holiday', from: '2027-01-02', to: '2027-01-05' } })).rejects.toMatchObject({ message: expect.any(String) });
    const free = await u.send({ op: 'routine.kind', kind: { id: randomUUIDv7(), name: 'My day', day, weekdays: [3], most: 0 } });
    expect(cap(free.plan, 1)).toBe(0); expect(free.plan.entries.some((e) => e.day === '2026-12-30')).toBe(false); // a Wednesday
    u.clock.add({ days: 1 }); expect((await u.plan()).entries.filter((e) => e.day === '2026-12-30')).toEqual([]); // Tuesday was missed
    expect((await u.send({ op: 'routine.drop', id: exam.id })).plan.routine!.kinds).toHaveLength(1);
  });
  it('somebody who is up much later than they said is asked once, and a no counts for a month', async () => {
    const u = await person({ start: '2026-11-30T08:00:00Z' }), usual = { wake: 420, sleep: 1380, blocks: [] };
    await u.send({ op: 'routine.set', part: 'week', day: usual }); const id = (await u.add(work('Essay', '2027-02-08', 600))).plan.items[0]!.id;
    for (let d = 0; d < 14; d++) { u.clock.add({ minutes: d ? 1440 : 16 * 60 + 40 }); await u.send({ op: 'item.progress', id, percent: 5 + d * 5 }); } // each night at 0:40
    const { habit } = await u.plan(); expect(habit).toMatchObject({ part: 'week', late: true, day: { wake: 420, sleep: 1485 } }); expect(habit!.days).toBeGreaterThanOrEqual(10);
    expect((await u.send({ op: 'hint.seen', what: 'habit' })).plan.habit).toBeNull();
    u.clock.add({ days: 31 }); expect((await u.plan()).habit).toBeNull(); // nothing new was seen
  });
  it('a part of a day that is over was done after all, and that can be taken back (10.5)', async () => {
    const u = await person(), { plan } = await u.add(work('Essay', '2027-01-08', 300)), part = plan.entries.find((e) => e.day === plan.day)!; await expect(u.send({ op: 'entry.late', id: part.id })).rejects.toThrow(); // it is still planned, so it is only ticked
    u.clock.add({ days: 1 }); await u.plan(); await expect(u.send({ op: 'entry.done', id: part.id, done: true })).rejects.toThrow();
    const before = await u.all(), r = await u.send({ op: 'entry.late', id: part.id }); expect(plain(r.summary)).toContain('Essay was done yesterday.'); expect(r.plan.items[0]!.left).toBe(300 - part.minutes); expect(r.plan.missed).toEqual([]);
    await u.undo(r); expect(await u.all()).toEqual(before);
  });
  it('looks back at a week, and lists what is finished (NTF-7)', async () => {
    const u = await person(), box = createHistory({ db: t.db, now: u.clock.now }), a = (await u.add(work('Essay', '2027-01-08', 60))).plan; await u.add({ ...work('Maths', '2026-12-30', 60), kind: 'exam' } as NewItem); // it is Tuesday
    await u.send({ op: 'entry.done', id: a.entries[0]!.id, done: true }); u.clock.add({ days: 2 }); await u.plan();
    const r = await box.review(u.id, 0); expect(r).toMatchObject({ from: '2026-12-28', things: [{ title: 'Essay', day: '2026-12-29', minutes: 60 }], missed: [{ title: 'Maths' }] }); expect(r.days[1]!.done).toHaveLength(1); expect(r.weeks.at(-1)).toMatchObject({ from: '2026-12-28', done: 60 });
    expect(plain(reviewWords(r)[0]!)).toBe('1 h of work done, on Tuesday.'); expect((await box.review(u.id, 1)).weeks.at(-1)!.done).toBe(0); expect((await box.finished(u.id)).map((i) => i.title)).toEqual(['Essay']);
  });
  it('what comes again: done, and the next one is planned; open again, and it is gone (RPT-1)', async () => {
    const u = await person(), a = (await u.add({ ...work('Laundry', '2026-12-29', 60), again: { n: 10, unit: 'day' } } as NewItem)).plan, before = await u.all(), r = await u.tick(a, 'Laundry'), next = (p: Plan) => p.items.filter((i) => i.title === 'Laundry' && i.left);
    expect(plain(r.summary)).toBe('Laundry is done. The next time is on 8 January.'); expect(next(r.plan)).toMatchObject([{ day: '2027-01-08', left: 60, again: { n: 10, unit: 'day' } }]);
    expect(r.plan.entries.find((e) => !e.done)!.day >= '2027-01-05').toBe(true); expect(r.plan.notToday[0]?.code).toBe('AGAIN');
    await u.undo(r); expect(await u.all()).toEqual(before);
    const b = await u.tick(await u.plan(), 'Laundry'), open = await u.send({ op: 'entry.done', id: b.plan.entries.find((e) => e.done)!.id, done: false }); expect(next(open.plan)).toMatchObject([{ day: '2026-12-29' }]);
    const c = await u.tick(open.plan, 'Laundry'), took = await u.send({ op: 'item.took', id: c.plan.items.find((i) => !i.left)!.id, minutes: 90 }); expect(next(took.plan)).toMatchObject([{ left: 90 }]);
    // a birthday is always its next time, and a date with a time every month too
    await u.add({ type: 'event', title: 'Birthday of A', scene: 'friends', day: '2026-12-30', again: { n: 1, unit: 'year' } }); const m = (await u.add({ type: 'fixed', title: 'Haircut', scene: 'quiet', day: '2026-12-31', from: '17:00', to: '18:00', again: { n: 1, unit: 'month' } })); expect(plain(m.summary)).toContain('It comes every month.');
    u.clock.add({ days: 4 }); const p = await u.plan(); expect(p.items.find((i) => i.title === 'Birthday of A')).toMatchObject({ day: '2027-12-30' }); expect(p.items.find((i) => i.title === 'Haircut')).toMatchObject({ day: '2027-01-31', at: '2027-01-31T17:00:00.000Z' });
    const named = await u.send({ op: 'item.update', id: p.items.find((i) => i.title === 'Haircut')!.id, item: { type: 'fixed', title: 'Hair', scene: 'quiet', day: '2027-01-31', from: '17:00', to: '18:00', again: { n: 1, unit: 'month' } } }); expect(named.summary).toBe('Haircut is called Hair now.');
  });
  it('waits for somebody: on no day, asked again, and back in the plan (WAI-1); the focus room only counts (FOC-1)', async () => {
    const u = await person(), a = (await u.add(work('Report', '2027-01-08', 60))).plan, id = a.items[0]!.id, before = await u.all(), r = await u.send({ op: 'item.wait', id, waiting: { for: 'the answer of R', ask: '2027-01-01' } });
    expect(plain(r.summary)).toBe('Report waits for the answer of R. I ask you again on Friday.'); expect(r.plan.entries).toEqual([]); expect(r.plan.overflow).toEqual([]); expect(r.plan.items[0]).toMatchObject({ waiting: { for: 'the answer of R' }, left: 60 });
    await u.undo(r); expect(await u.all()).toEqual(before);
    await u.send({ op: 'item.wait', id, waiting: { for: 'R', ask: '2027-01-01' } }); u.clock.add({ days: 3 }); const p = await u.plan(); expect(askNow(p).map((i) => i.title)).toEqual(['Report']); expect(p.entries).toEqual([]); expect(p.missed).toEqual([]);
    expect((await u.send({ op: 'item.wait', id, waiting: null })).plan.entries).toMatchObject([{ minutes: 60 }]);
    await u.send({ op: 'item.spent', id, minutes: 25 }); const t2 = await u.send({ op: 'item.spent', id, minutes: 10 }); expect(t2.plan.items[0]).toMatchObject({ spent: 35, left: 60 }); await u.undo(t2); expect((await u.plan()).items[0]!.spent).toBe(25);
  });
  it('keeps the study days for an exam apart, also when they are ticked one by one, and the last one is right before it (PLN-12)', async () => {
    const studied: Record<number, number[]> = {};
    for (const [minutes, ahead] of [[60, 10], [300, 20]] as const) {
      const u = await person(), end = addDays('2026-12-29', ahead); let p = (await u.add({ ...work('Exam', end, minutes), kind: 'exam' } as NewItem)).plan; const days: number[] = [];
      for (let d = 0; d < ahead; d++) { for (const e of p.entries.filter((x) => x.day === p.day && !x.done)) { days.push(d); await u.send({ op: 'entry.done', id: e.id, done: true }); } u.clock.add({ days: 1 }); p = await u.plan(); }
      studied[minutes] = days; expect(p.items).toEqual([]);
    }
    expect(studied).toEqual({ 60: [0, 4, 9], 300: [0, 8, 19] });
  });
  it('first this, then that (PLN-10): in this order in the plan, never in a circle, and back again', async () => {
    const u = await person(); await u.add(work('Print', '2026-12-31', 60)); await u.add(work('Extra', '2027-01-20', 30)); const p = (await u.add({ ...work('Write', '2027-01-15', 120), kind: 'task' } as NewItem)).plan, id = (t: string) => p.items.find((i) => i.title === t)!.id, before = await u.all();
    const r = await u.send({ op: 'item.after', id: id('Print'), after: [id('Write')] }), days = (t: string) => r.plan.entries.filter((e) => e.itemId === id(t)).map((e) => `${e.day} ${e.by}`);
    expect(r.summary).toMatch(/^First Write, then Print\./); expect(days('Write').at(-1)! < days('Print')[0]!).toBe(true); expect(r.plan.items.find((i) => i.title === 'Print')!.after).toEqual([id('Write')]); expect(r.plan.overflow).toEqual([]);
    await u.undo(r); expect(await u.all()).toEqual(before);
    await u.send({ op: 'item.after', id: id('Print'), after: [id('Write')] }); await u.send({ op: 'item.after', id: id('Extra'), after: [id('Print')] });
    await expect(u.send({ op: 'item.after', id: id('Write'), after: [id('Extra')] })).rejects.toThrow('VALIDATION_FAILED'); await expect(u.send({ op: 'item.after', id: id('Write'), after: [id('Write')] })).rejects.toThrow('VALIDATION_FAILED');
    // what comes first waits for somebody: the others wait with it, and say so
    const w = (await u.send({ op: 'item.wait', id: id('Write'), waiting: { for: 'R', ask: '2026-12-30' } })).plan; expect(w.entries).toEqual([]); expect(w.notToday.map((x) => whyNotToday(x, w))).toEqual(['Write comes first.', 'Write comes first.']);
    // it is done: nothing holds the others any more
    await u.send({ op: 'item.wait', id: id('Write'), waiting: null }); const d = (await u.send({ op: 'item.progress', id: id('Write'), percent: 100 })).plan; expect(d.items.find((i) => i.title === 'Print')!.after).toEqual([]); expect(d.entries.some((e) => e.itemId === id('Print') && !e.done)).toBe(true);
  });
  it('tries it first (TRY-1): the plan as it would be, and nothing is changed', async () => {
    const u = await person(); await u.add(work('Essay', '2027-01-04', 600)); const before = await u.all(), r = await u.changes.apply(u.id, crypto.randomUUID(), [{ op: 'day.change', change: { kind: 'less', from: '2026-12-30', to: '2026-12-31', percent: 0, ease: 0 } }], undefined, true);
    if (!('ask' in r)) throw new Error('it was done'); expect(await u.all()).toEqual(before);
    const { moved, short } = compare(before.plan, r.plan!); expect(r.plan!.entries.some((e) => ['2026-12-30', '2026-12-31'].includes(e.day))).toBe(false); expect(moved.map((m) => m.title)).toEqual(['Essay']); expect(short).toEqual([]);
  });
  it('puts hard work where the head is fresh, and gives it another time when that is over (PLN-11)', async () => {
    const u = await person({ start: '2026-12-29T08:00:00Z' }); await u.add(work('Emails', '2026-12-29', 30)); await u.add({ ...work('Essay', '2026-12-29', 60), scene: 'write' } as NewItem);
    const by = (p: Plan, t: string) => p.entries.find((e) => e.itemId === p.items.find((i) => i.title === t)!.id)!.by?.slice(11, 16), before = await u.all(), plain = await u.plan(); expect(by(plain, 'Essay')! > '18:00' && by(plain, 'Emails')! > '18:00').toBe(true);
    const r = await u.send({ op: 'fresh.set', fresh: { from: '09:00', to: '12:00' } }); expect(by(r.plan, 'Essay')).toBe('12:00'); expect(by(r.plan, 'Emails')! > '18:00').toBe(true);
    await u.undo(r); expect(await u.all()).toEqual(before);
    await u.send({ op: 'fresh.set', fresh: { from: '09:00', to: '12:00' } }); const id = r.plan.items.find((i) => i.title === 'Essay')!.id, easy = await u.send({ op: 'item.heavy', id, heavy: false }); expect(by(easy.plan, 'Essay')! > '18:00').toBe(true); await u.undo(easy); expect(by(await u.plan(), 'Essay')).toBe('12:00');
    u.clock.add({ hours: 4, minutes: 1 }); const later = await u.plan(); expect(by(later, 'Essay')! > '18:00').toBe(true); expect(later.entries.every((e) => e.day === '2026-12-29')).toBe(true);
  });
  it('any change and its undo give back exactly the same plan, in a random life', async () => {
    const u = await person(); await u.add(work('First', '2027-01-20', 120)); let seed = 11;
    const any = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n; }, day = (n: number) => `2027-01-${String(1 + any(n)).padStart(2, '0')}`;
    for (let i = 0; i < 30; i++) {
      const before = await u.all(), p = before.plan, item = p.items[any(p.items.length || 1)], part = p.entries.filter((e) => !e.done && e.kind !== 'goal')[any(3)];
      const ops: (Op | undefined)[] = [
        { op: 'item.create', item: { type: 'work', title: `Thing ${i}`, scene: 'desk', day: day(20), minutes: 30 * (1 + any(12)), kind: (['exam', 'deadline', 'task'] as const)[any(3)]! } }, { op: 'day.change', change: { kind: 'less', from: day(9), to: '2027-01-10', percent: 10 * any(9), ease: any(4) } },
        item && { op: 'item.archive', id: item.id }, item?.type === 'work' ? { op: 'item.progress', id: item.id, percent: 10 * any(10) } : undefined, part && { op: 'entry.done', id: part.id, done: true }, part && { op: 'entry.move', id: part.id, day: '2027-01-01' }, { op: 'item.create', item: work(`More ${i}`, day(20), 240) },
        { op: 'areas.set', areas: [...p.areas.slice(1), p.areas[0]!].slice(0, 2 + any(5)) }, { op: 'limits.set', limits: Array.from({ length: 7 }, () => (any(2) ? 30 * any(12) : null)) },
        item?.type === 'work' ? { op: 'item.after', id: item.id, after: [p.items[any(p.items.length)]!.id] } : undefined,
      ];
      const op = ops[any(ops.length)] ?? ops[0]!, c = await u.send(op).catch(() => null); // a part cannot move behind its end
      if (!c) continue;
      await u.undo(c);
      expect(await u.all(), `step ${i}: ${op.op}`).toEqual(before);
      await u.send(op).catch(() => null);
    }
  });

  it('keeps the city and asks for its weather once an hour (WEA-1)', async () => {
    const u = await person(), asked: string[] = []; let code = 63, down = false;
    const box = createWeather({ db: t.db, now: u.clock.now, onError: () => {}, load: async (url) => { asked.push(url); if (down) throw new Error('down'); return url.includes('geocoding') ? { results: [{ name: 'Berlin', latitude: 52.52437, longitude: 13.41053, admin1: 'State of Berlin', country: 'Germany' }] } : { current: { time: '2026-12-29T10:00', weather_code: code, cloud_cover: 90, temperature_2m: 3.2, snow_depth: null } }; } });
    expect(await box.sky(u.id)).toBeNull(); expect(asked).toEqual([]); // no city, nobody is asked
    const [city] = await box.places('Berlin'), was = (await u.add(work('Essay', '2027-01-08', 60))).plan; expect(city).toEqual({ name: 'Berlin, State of Berlin, Germany', lat: 52.5, lon: 13.4 });
    const r = await u.send({ op: 'city.set', city: { ...city!, lat: 52.52437 } }); expect(r.plan).toEqual({ ...was, city, seq: r.plan.seq }); // rounded, and the plan stays as it is
    expect(await box.sky(u.id)).toMatchObject({ rain: 0.75, words: 'Rain, 3 °C' }); expect(asked[1]).toContain('latitude=52.5&longitude=13.4&');
    code = 0; u.clock.add({ minutes: 59 }); expect((await box.sky(u.id))!.rain).toBe(0.75); expect(asked).toHaveLength(2);
    u.clock.add({ minutes: 2 }); expect((await box.sky(u.id))!.rain).toBe(0);
    down = true; u.clock.add({ minutes: 61 }); expect(await box.sky(u.id)).toBeNull(); expect(await box.sky(u.id)).toBeNull(); expect(asked).toHaveLength(4); // not again for five minutes
    await expect(box.places('Berlin')).rejects.toThrow('NOT_READY');
    await u.undo(r); expect((await u.plan()).city).toBeNull();
  });
  it('notes that nobody was here, and says once what was missed (REC-1)', async () => {
    const u = await person(), door = createIdentity({ db: t.db, now: u.clock.now, allowed: ['back@example.com'] }), who = { provider: 'test', subject: u.id, email: 'back@example.com', emailVerified: true, name: 'B' };
    const { token } = await door.signIn(who, 'phone'), id = (await door.session(token))!.userId, changes = createChanges({ db: t.db, now: u.clock.now }), box = createHistory({ db: t.db, now: u.clock.now });
    const send = async (...ops: Op[]) => (await changes.apply(id, randomUUIDv7(), ops)) as Changed, essay = (await send({ op: 'item.create', item: work('Essay', '2027-01-08', 300) })).plan.items[0]!;
    await send({ op: 'item.create', item: work('Form', '2026-12-31', 30) }); await send({ op: 'item.create', item: { type: 'event', title: 'Birthday', scene: 'friends', day: '2026-12-30' } as NewItem });
    u.clock.add({ days: 1 }); await door.session(token); expect((await changes.plan(id)).away).toBeNull(); // one day is nothing
    u.clock.add({ days: 4 }); await door.session(token); const plan = await changes.plan(id); // the 30th to the 3rd: four nights, three whole days
    expect(plan.away).toEqual({ from: '2026-12-30', to: '2027-01-03', days: 3 });
    const g = await box.gone(id); expect(g.things.map((x) => [x.title, x.day, x.done])).toEqual([['Form', '2026-12-31', false], ['Essay', '2027-01-08', false]]); expect(g.over.map((x) => x.title)).toEqual(['Birthday']); expect(g.days).toHaveLength(7);
    expect(g.things[1]!.planned).toBeLessThanOrEqual(300); expect(g.things[1]!.planned).toBeGreaterThan(0);
    await send({ op: 'item.progress', id: essay.id, percent: 100 }); expect((await box.gone(id)).things.find((x) => x.id === essay.id)).toMatchObject({ done: true, left: 0 }); // it stays in the list with its light off
    const seen = await send({ op: 'hint.seen', what: 'away' }); expect(seen.plan.away).toBeNull(); expect((await changes.undo(id, seen.id)).plan.away).not.toBeNull();
    u.clock.add({ days: 3 }); await door.session(token); expect((await changes.plan(id)).away?.from).toBe('2027-01-03'); // away again: a new one
  });
});
