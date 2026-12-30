import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONFIG, type DayInput, finishTimes, type ItemInput, type Overload, type Placed, plan, type PlanInput } from './index.ts';

// The worked examples of the specification. What they expect is never changed (test/fixtures/README.md).
const EXAMPLE = { ...CONFIG, loadFactor: 0.8, windDown: 60 };
type DaySpec = { free: number; wakeLen: number } & Partial<DayInput>;
type Row = [string, number, 'work' | 'revision', number];
type Fixture = {
  id: string; about: string; unit?: 'finishBy'; items: ItemInput[]; placed?: Row[]; frozen?: Row[]; previous?: Row[];
  days: { count: number; default: DaySpec; overrides?: Record<string, Partial<DaySpec>> };
  expect: { entries?: [string, number, string, number][]; finishBy?: Record<string, number[]>; finishByItem?: Record<string, number>; overflow?: [string, number][]; risks?: Record<string, number>; overload?: (Omit<Overload, 'deferred'> & { deferred: string[] }) | null; deferredItems?: string[]; reasonsInclude?: Record<string, string[]> };
};
const dir = new URL('../test/fixtures/', import.meta.url);
const fixtures = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as Fixture);
const day = (o: Partial<DaySpec> = {}, i = 0): DayInput => { const { free = 500, wakeLen = 960, ...rest } = o; return { day: i, wakeLen, blocks: wakeLen - free, fixed: [], events: [], exceptionFactor: 1, stretch: 0, ...rest }; };
const task = (o: Partial<ItemInput> = {}): ItemInput => ({ id: 'A', kind: 'deadline', remaining: 60, deadlineDay: 6, categoryRank: 1, categoriesTotal: 1, daysSinceProgress: 0, ...o });

const rows = (l: Row[] = []): Placed[] => l.map(([itemId, d, kind, minutes], i) => ({ itemId, day: d, kind, minutes, ordinal: l.slice(0, i).filter((x) => x[0] === itemId && x[2] === kind).length }));

describe('the worked examples', () => {
  it('are all there', () => expect(fixtures).toHaveLength(15));
  it.each(fixtures.map((f) => [`${f.id}: ${f.about}`, f] as const))('%s', (_name, f) => {
    const days = Array.from({ length: f.days.count }, (_, i) => day({ ...f.days.default, ...f.days.overrides?.[i] }, i));
    if (f.unit === 'finishBy') {
      return expect(Object.fromEntries(finishTimes(days[0]!, rows(f.placed), f.items, EXAMPLE).map((e) => [e.itemId, e.finishBy]))).toEqual(f.expect.finishByItem);
    }
    const r = plan({ days, items: f.items, config: EXAMPLE, frozen: rows(f.frozen), ...(f.previous && { previous: rows(f.previous) }) }), sorted = (l: unknown[]) => l.map((x) => JSON.stringify(x)).sort();
    expect(sorted(r.entries.map((e) => [e.itemId, e.day, e.kind, e.minutes]))).toEqual(sorted(f.expect.entries!));
    for (const [d, times] of Object.entries(f.expect.finishBy ?? {})) expect(r.entries.filter((e) => e.day === +d && e.finishBy !== null).map((e) => e.finishBy!).sort((a, b) => a - b)).toEqual(times);
    expect(r.overflow.map((o) => [o.itemId, o.minutes])).toEqual(f.expect.overflow);
    if (f.expect.risks) expect(r.risks).toEqual(f.expect.risks);
    if (f.expect.overload !== undefined) expect(r.overload && { ...r.overload, deferred: r.overload.deferred.map((e) => e.itemId) }).toEqual(f.expect.overload);
    for (const id of f.expect.deferredItems ?? []) expect(r.entries.some((e) => e.itemId === id && e.reason === 'OVERFLOW_DEFERRED')).toBe(true);
    for (const [k, codes] of Object.entries(f.expect.reasonsInclude ?? {})) expect(r.entries.filter((e) => `${e.itemId}@${e.day}` === k).map((e) => e.reason)).toEqual(expect.arrayContaining(codes));
  });
});

describe('the day grid (3.1)', () => {
  const caps = (d: Partial<DaySpec>) => { const [l] = plan({ days: [day(d)], items: [], config: CONFIG }).loads; return [l!.loadCap, l!.hardCap]; };
  it('keeps a part of the free time free', () => expect(caps({ free: 500 })).toEqual([425, 500]));
  it('takes fixed times and events off', () => expect(caps({ free: 500, fixed: [{ start: 60, end: 120 }], events: [{ id: 'e' }] })).toEqual([220, 260]));
  it('never goes below zero', () => expect(caps({ free: 100, events: [{ id: 'e', penalty: 360 }] })).toEqual([0, 0]));
  it('has less room on a hard day, and stretch adds fully', () => expect(caps({ free: 500, exceptionFactor: 0.5, stretch: 30 })).toEqual([240, 280]));
});

describe('slices and days (3.2 to 3.5)', () => {
  const run = (items: ItemInput[], n = 7) => plan({ days: Array.from({ length: n }, (_, i) => day({}, i)), items, config: CONFIG });
  it('cuts work into nearly equal parts of whole five minutes', () => expect(run([task({ remaining: 250 })]).entries.map((e) => e.minutes).sort()).toEqual([80, 85, 85]));
  it('leaves something small in one piece', () => expect(run([task({ remaining: 10 })]).entries.map((e) => e.minutes)).toEqual([10]));
  it('finishes a deadline at least a day early, but not something for today', () => {
    expect(run([task({ remaining: 400, deadlineDay: 1 })]).entries.every((e) => e.day === 0)).toBe(true);
    expect(run([task({ deadlineDay: 0 })]).entries[0]).toMatchObject({ day: 0 });
  });
  it('does something overdue today and calls it the highest risk', () => expect(run([task({ deadlineDay: -2 })])).toMatchObject({ entries: [{ day: 0 }], risks: { A: 3 } }));
  it('says what found no room', () => {
    const r = run([task({ remaining: 900, deadlineDay: 0 })]);
    expect(r.overflow[0]!.minutes + r.entries.reduce((s, e) => s + e.minutes, 0)).toBe(900);
    expect(r.overflow[0]!.minutes).toBeGreaterThan(0);
  });
  it('gives nothing new today to a task that already had its part today', () => {
    expect(run([task({ remaining: 360, notBefore: 1 })]).entries.every((e) => e.day > 0)).toBe(true);
    expect(run([task({ deadlineDay: 0, notBefore: 1 })]).entries[0]).toMatchObject({ day: 0 }); // it is for today, so it stays today
  });
  it('gives the same answer whatever the order of the tasks', () => {
    const items = ['a', 'b', 'c', 'd'].map((id, i) => task({ id, remaining: 200 + 70 * i, deadlineDay: 2 + i }));
    expect(run([...items].reverse())).toEqual(run(items));
  });
});

describe('edge cases (section 5)', () => {
  const run = (items: ItemInput[], o: Partial<DaySpec>[] = [], more: Partial<PlanInput> = {}) => plan({ days: Array.from({ length: 7 }, (_, i) => day(o[i], i)), items, config: CONFIG, ...more });
  it('EC3, EC5: nothing left makes no part, and a day without room gets none', () => {
    expect(run([task({ remaining: 0 })]).entries).toEqual([]);
    expect(run([task()], [{ free: 0 }]).entries[0]!.day).toBe(1);
  });
  it('EC8, EC15: says when a natural part is larger than any day, and when there is no day at all', () => {
    expect(run([task({ remaining: 700, parts: [600, 100] })]).overflow).toEqual([{ itemId: 'A', minutes: 600, note: 'PART_TOO_LARGE' }]);
    expect(run([task({ deadlineDay: 1 })], [{ free: 0 }]).overload).toMatchObject({ shortfallMin: 60, allDeadlines: true, stretchPlan: [{ day: 0, extra: 60 }], stretchSufficient: true });
  });
  it('EC14: a goal without room disappears without an error', () => expect(run([task({ id: 'G', kind: 'goal', remaining: 0 })], Array.from({ length: 7 }, () => ({ free: 0 }))).entries).toEqual([]));
  it('3.13: says why something is not on today', () => {
    const r = run([task({ id: 'big', remaining: 480, deadlineDay: 1 }), task({ id: 'small', kind: 'task', deadlineDay: 5 }), task({ id: 'mine', kind: 'task' })], [], { frozen: [{ itemId: 'big', day: 0, kind: 'work', ordinal: 0, minutes: 480 }, { itemId: 'mine', day: 2, kind: 'work', ordinal: 0, minutes: 60 }] });
    expect(r.notToday).toEqual([{ itemId: 'small', code: 'FULL', nextDay: 1, blockedBy: ['big'] }, { itemId: 'mine', code: 'PINNED', nextDay: 2, blockedBy: [] }]);
  });
});

describe('what was missed (3.14)', () => {
  it('learns for an exam in several sessions, apart from each other, and looks at it once more before it (3.17)', () => {
    const days = Array.from({ length: 30 }, (_, i) => day({ free: 300 }, i)), of = (minutes: number, deadlineDay: number) => plan({ days, items: [task({ kind: 'exam', remaining: minutes, total: minutes, deadlineDay })], config: { ...CONFIG, examParts: 3 } }).entries.map((e) => [e.day, e.minutes, e.kind]);
    expect(of(60, 10)).toEqual([[0, 20, 'work'], [4, 20, 'work'], [8, 20, 'revision']]);
    expect(of(600, 20)).toEqual([[0, 120, 'work'], [4, 120, 'work'], [8, 120, 'work'], [12, 120, 'work'], [17, 120, 'revision']]);
    expect(of(60, 2)).toEqual([[0, 40, 'work'], [1, 20, 'revision']]); expect(of(60, 1)).toEqual([[0, 60, 'work']]); expect(of(30, 10)).toHaveLength(1);
  });
  it('heavy work is finished while the head is fresh (3.18)', () => {
    const at = (items: ItemInput[], o: Partial<DaySpec> = {}) => Object.fromEntries(plan({ days: Array.from({ length: 12 }, (_, i) => day(i ? { free: 0 } : { free: 900, ...o }, i)), items, config: CONFIG }).entries.map((e) => [e.itemId, e.finishBy])), morning = { fresh: { start: 60, end: 240 } };
    const light = task({ id: 'light', remaining: 60, deadlineDay: 6 }), hard = task({ id: 'hard', remaining: 120, deadlineDay: 8, heavy: true });
    expect(at([light, hard])).toEqual({ light: 790, hard: 930 }); // 120 minutes with 15 % slack are 138, so what comes before ends at 792, rounded down
    expect(at([light, hard], morning)).toEqual({ light: 930, hard: 240 });
    expect(at([light, hard], { fresh: { start: 720, end: 900 } })).toEqual({ light: 760, hard: 900 }); // half an hour is left after it, too little for the light one
    expect(at([light, hard, task({ id: 'more', remaining: 120, deadlineDay: 9, heavy: true })], morning)).toEqual({ hard: 240, light: 790, more: 930 }); // only one of them fits, the more urgent one
    expect(at([task({ id: 'clock', remaining: 60, deadlineDay: 0, deadlineMin: 120 }), hard], morning)).toEqual({ clock: 100, hard: 240 }); // a real end wins
    expect(at([{ ...light, deadlineDay: 9, after: ['hard'] }, { ...hard, after: [] }], morning)).toEqual({ hard: 240, light: 930 });
    expect(at([light, { ...hard, after: ['light'] }], morning)).toEqual({ light: 100, hard: 240 }); // first this, then that
    expect(at([light, hard], { fresh: { start: 60, end: 240 }, fixed: [{ start: 90, end: 300 }] })).toEqual({ light: 790, hard: 930 }); // a class is there, no room
  });
  it('first this, then that (3.16)', () => {
    const days = Array.from({ length: 21 }, (_, i) => day({ free: 300 }, i)), order = (l: ItemInput[], more: Partial<PlanInput> = {}) => plan({ days, items: l, config: CONFIG, ...more }), on = (r: ReturnType<typeof order>, id: string) => r.entries.filter((e) => e.itemId === id).map((e) => e.day);
    // both get their share of the days, and the end of the first is the end of what follows it
    const r = order([task({ id: 'print', remaining: 600, deadlineDay: 9, after: ['write'] }), task({ id: 'write', kind: 'task', remaining: 600, deadlineDay: 15 })]);
    expect(r.overflow).toEqual([]); expect(Math.max(...on(r, 'write'))).toBeLessThanOrEqual(Math.min(...on(r, 'print'))); expect(r.notToday).toMatchObject([{ itemId: 'print', code: 'AFTER', blockedBy: ['write'] }]);
    // on the same day the clock follows the order, also when the other one is more urgent
    const s = order([task({ id: 'a', deadlineDay: 0, after: ['b'] }), task({ id: 'b', deadlineDay: 3 })]), by = (id: string) => s.entries.find((e) => e.itemId === id)!.finishBy!; expect(on(s, 'b')).toEqual([0]); expect(by('b')).toBeLessThan(by('a'));
    // a circle does no harm, and neither does something that is done
    expect(order([task({ id: 'a', after: ['b'] }), task({ id: 'b', after: ['a', 'gone'] })]).entries).toHaveLength(2);
  });
  it('keeps the order in a hundred random weeks, and loses nothing (3.16)', () => {
    let seed = 7; const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let k = 0; k < 100; k++) {
      const items = Array.from({ length: 2 + rnd(6) }, (_, i) => task({ id: `t${i}`, kind: (['exam', 'deadline', 'task'] as const)[rnd(3)]!, remaining: 5 * (4 + rnd(60)), deadlineDay: rnd(12), categoryRank: 1 + rnd(3), categoriesTotal: 3, ...(i && rnd(2) && { after: [`t${rnd(i)}`] }) }));
      const r = plan({ days: Array.from({ length: 22 }, (_, i) => day({ free: 120 + rnd(300) }, i)), items, config: k % 2 ? CONFIG : { ...CONFIG, examParts: 3 } }), of = (id: string) => r.entries.filter((e) => e.itemId === id);
      for (const i of items) {
        expect(of(i.id).reduce((s, e) => s + e.minutes, 0) + (r.overflow.find((o) => o.itemId === i.id)?.minutes ?? 0)).toBe(i.remaining);
        for (const b of i.after ?? []) for (const e of of(i.id)) for (const f of of(b)) expect(f.day < e.day || (f.day === e.day && f.finishBy! <= e.finishBy!), `${k}: ${b} before ${i.id}`).toBe(true);
      }
    }
  });
  it('asks for three longer days in a row at most, and counts the ones before today (OVL-3)', () => {
    const items: ItemInput[] = [{ id: 'a', kind: 'exam', remaining: 9000, deadlineDay: 6, categoryRank: 1, categoriesTotal: 1, daysSinceProgress: 0 }], days = Array.from({ length: 14 }, (_, i) => day({}, i));
    const of = (row?: number, stretched = 0) => { const { overload } = plan({ days, items, config: { ...CONFIG, ...(row && { stretchRow: row }) }, stretched }); return [overload!.stretchPlan.map((s) => s.day).sort(), overload!.resting] as const; };
    expect(of()[0]).toHaveLength(5); const [d, rest] = of(3); expect(rest).toBe(true); expect(d.some((x) => [1, 2, 3].every((k) => d.includes(x + k)))).toBe(false); expect(of(3, 3)[0]).not.toContain(0);
  });
  const run = (items: ItemInput[], today: Partial<DaySpec>, more: Partial<PlanInput> = {}) => plan({ days: Array.from({ length: 7 }, (_, i) => day(i ? {} : today, i)), items, config: CONFIG, ...more });
  const left = (itemId: string, minutes: number, d = 0): Placed => ({ itemId, day: d, kind: 'work', ordinal: -1, minutes, reason: 'CARRIED' }), on = (r: ReturnType<typeof plan>, d: number) => r.entries.filter((e) => e.day === d).map((e) => [e.itemId, e.minutes]).sort();
  const full = (o: Partial<ItemInput> = {}) => [task({ id: 'missed', remaining: 60, deadlineDay: 5, ...o }), task({ id: 'today', remaining: 120, deadlineDay: 0 })];
  it('comes on top of a full day, and the limit of that day grows by it', () => {
    const days = Array.from({ length: 7 }, (_, i) => ({ ...day({}, i), limit: 120 })), r = plan({ days, items: full(), config: CONFIG, frozen: [left('missed', 60)] });
    expect(on(r, 0)).toEqual([['missed', 60], ['today', 120]]);
    expect(r.loads[0]).toMatchObject({ used: 180, loadCap: 180 });
    expect(r.loads[1]).toMatchObject({ loadCap: 120 });
  });
  it('leaves the limit as it is when the day has room anyway', () => {
    const days = Array.from({ length: 7 }, (_, i) => ({ ...day({}, i), limit: 300 }));
    expect(plan({ days, items: full(), config: CONFIG, frozen: [left('missed', 60)] }).loads[0]).toMatchObject({ used: 180, loadCap: 300 });
  });
  it('never takes more than the time that is really there: then the next day takes it', () => {
    const r = run(full(), { free: 40 }, { frozen: [left('missed', 60)] });
    expect(on(r, 1)).toEqual([['missed', 60]]);
    expect(r.entries.find((e) => e.itemId === 'missed')!.reason).toBe('CARRIED');
  });
  it('what is held stays on a day whose time is nearly over, takes no more room than it needs, and is no alarm (3.15)', () => {
    const items = [task({ id: 'old', remaining: 240, deadlineDay: 5 }), task({ id: 'new', remaining: 40, deadlineDay: 5 })], days = Array.from({ length: 7 }, (_, i) => (i ? day({}, i) : { ...day({ free: 50 }, i), least: 240 }));
    const r = plan({ days, items, config: CONFIG, frozen: [0, 1].map((ordinal) => ({ itemId: 'old', day: 0, kind: 'work' as const, ordinal, minutes: 120, reason: 'HELD' })) });
    expect(on(r, 0)).toEqual([['old', 120], ['old', 120]]);
    expect(r.loads[0]).toMatchObject({ used: 240, loadCap: 240 });
    expect(r.risks['old']).toBe(0);
  });
  it('the gentle way: it leaves a day that is too full, but never too late', () => {
    const tight = { free: 200 };
    expect(on(run(full(), tight), 0)).toEqual([['missed', 60], ['today', 120]]);
    expect(on(run(full({ spread: true }), tight), 0)).toEqual([['today', 120]]);
    expect(on(run(full({ spread: true, deadlineDay: 0 }), tight), 0)).toEqual([['missed', 60], ['today', 120]]);
  });
});

// Section 6, on many made-up lives. The numbers come from a fixed seed, so a failure can be repeated.
it('keeps its promises in 1500 random schedules', () => {
  let seed = 7;
  const any = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n; }, one = <T>(...l: T[]) => l[any(l.length)]!;
  const show = (r: ReturnType<typeof plan>) => r.entries.map((e) => [e.itemId, e.kind, e.ordinal, e.piece, e.day, e.minutes, e.finishBy]);
  for (let round = 0; round < 1500; round++) {
    const heavy = one(1, 1, 3), n = 2 + any(12), days = Array.from({ length: n + 8 }, (_, i) => day({ free: any(9) * 60, fixed: one([], [], [{ start: 200, end: 290 }]), events: one([], [], [], [{ id: `event${i}` }]), exceptionFactor: one(1, 1, 1, 0.5) }, i));
    const items = Array.from({ length: 1 + any(7) }, (_, i) => task({ id: `i${i}`, kind: one('exam', 'deadline', 'task', 'task', 'goal'), remaining: 5 * (1 + any(60)) * heavy, deadlineDay: any(n + 1) - 1, ...(any(3) === 0 && { deadlineMin: 5 * any(180) }), categoryRank: 1 + any(3), categoriesTotal: 3, daysSinceProgress: any(9), ...(any(6) === 0 && { missedMin7d: 60 }) }));
    const pinned = items.find((i) => i.kind !== 'goal'), frozen: Placed[] = pinned && any(3) === 0 ? [{ itemId: pinned.id, day: any(n), kind: 'work', ordinal: 0, minutes: Math.min(pinned.remaining, 60) }] : [];
    const input = { days, items, config: CONFIG, frozen }, r = plan(input), work = r.entries.filter((e) => e.kind === 'work' || e.kind === 'revision'), id = `round ${round}`;
    expect(plan({ ...input, items: [...items].reverse() }), id).toEqual(r); // 1
    for (const i of items.filter((x) => x.kind !== 'goal')) { // 2 and 5
      const mine = work.filter((e) => e.itemId === i.id), over = r.overflow.find((o) => o.itemId === i.id)?.minutes ?? 0;
      expect(mine.reduce((s, e) => s + e.minutes, over), id).toBe(i.remaining);
      for (const e of mine) if (!frozen.length && e.day > Math.max(0, i.deadlineDay)) expect([i.kind, e.reason], id).toEqual(['task', 'OVERFLOW_DEFERRED']); // 8
      if (i.deadlineMin !== undefined) for (const e of mine) if (e.day === i.deadlineDay) expect(e.finishBy, id).toBeLessThanOrEqual(i.deadlineMin);
    }
    for (const l of r.loads) { // 3
      const here = work.filter((e) => e.day === l.day);
      if (!frozen.some((f) => f.day === l.day)) { expect(l.used, id).toBeLessThanOrEqual(l.hardCap); if (l.used > l.loadCap) expect(here.some((e) => 'ADF'.includes(e.stage)), id).toBe(true); }
      for (const e of here) for (const f of days[l.day]!.fixed) expect(e.finishBy! > f.start && e.finishBy! < f.end && e.finishBy !== items.find((i) => i.id === e.itemId)!.deadlineMin, id).toBe(false); // 4
    }
    expect(r.entries.filter((e) => e.itemId.startsWith('event')), id).toHaveLength(days.flatMap((d) => d.events).length); // 7
    expect(show(plan({ ...input, previous: r.entries })), id).toEqual(show(r)); // 9
    for (const f of frozen) expect(r.entries, id).toContainEqual(expect.objectContaining(f)); // 12
    const o = r.overload;
    if (o?.stretchSufficient) expect(plan({ ...input, days: days.map((d) => ({ ...d, stretch: o.stretchPlan.find((s) => s.day === d.day)?.extra ?? 0 })) }).overflow, id).toEqual([]); // 11
    const open = items.filter((i) => i.kind !== 'goal'), today = new Set(work.filter((e) => e.day === 0).map((e) => e.itemId));
    expect([...today, ...r.notToday.map((x) => x.itemId)].sort(), id).toEqual(open.map((i) => i.id).sort()); // 3.13
  }
});
it('plans 300 things over 60 days in under half a second', () => {
  const items = Array.from({ length: 300 }, (_, i) => task({ id: `i${i}`, kind: (['exam', 'deadline', 'task'] as const)[i % 3]!, remaining: 60 + (i % 7) * 30, deadlineDay: 1 + (i % 58) })), days = Array.from({ length: 67 }, (_, i) => day({ free: 700 }, i)), t = performance.now();
  plan({ days, items, config: CONFIG });
  expect(performance.now() - t).toBeLessThan(500);
});
