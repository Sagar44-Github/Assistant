import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONFIG, type DayInput, finishTimes, type ItemInput, plan } from './index.ts';

// The worked examples of the specification. What they expect is never changed (test/fixtures/README.md).
const READY = ['e01', 'e04', 'e08', 'ec19']; // the others need the steps of Phase 3. `overload` is compared from there on, too.
const EXAMPLE = { ...CONFIG, loadFactor: 0.8, windDown: 60 };
type DaySpec = { free: number; wakeLen: number } & Partial<DayInput>;
type Fixture = {
  id: string; about: string; unit?: 'finishBy'; items: ItemInput[]; placed?: [string, number, 'work', number][];
  days: { count: number; default: DaySpec; overrides?: Record<string, Partial<DaySpec>> };
  expect: { entries?: [string, number, string, number][]; finishBy?: Record<string, number[]>; finishByItem?: Record<string, number>; overflow?: [string, number][]; risks?: Record<string, number> };
};
const dir = new URL('../test/fixtures/', import.meta.url);
const fixtures = readdirSync(dir).filter((f) => READY.some((r) => f.startsWith(`${r}-`))).map((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as Fixture);
const day = (o: Partial<DaySpec> = {}, i = 0): DayInput => { const { free = 500, wakeLen = 960, ...rest } = o; return { day: i, wakeLen, blocks: wakeLen - free, fixed: [], events: [], exceptionFactor: 1, stretch: 0, ...rest }; };
const task = (o: Partial<ItemInput> = {}): ItemInput => ({ id: 'A', kind: 'deadline', remaining: 60, deadlineDay: 6, categoryRank: 1, categoriesTotal: 1, daysSinceProgress: 0, ...o });

describe('the worked examples', () => {
  it('are all there', () => expect(fixtures).toHaveLength(READY.length));
  it.each(fixtures.map((f) => [`${f.id}: ${f.about}`, f] as const))('%s', (_name, f) => {
    const days = Array.from({ length: f.days.count }, (_, i) => day({ ...f.days.default, ...f.days.overrides?.[i] }, i));
    if (f.unit === 'finishBy') {
      const placed = f.placed!.map(([itemId, d, kind, minutes], ordinal) => ({ itemId, day: d, kind, minutes, ordinal, stage: 'C' as const }));
      return expect(Object.fromEntries(finishTimes(days[0]!, placed, f.items, EXAMPLE).map((e) => [e.itemId, e.finishBy]))).toEqual(f.expect.finishByItem);
    }
    const r = plan({ days, items: f.items, config: EXAMPLE }), sorted = (l: unknown[]) => l.map((x) => JSON.stringify(x)).sort();
    expect(sorted(r.entries.map((e) => [e.itemId, e.day, e.kind, e.minutes]))).toEqual(sorted(f.expect.entries!));
    for (const [d, times] of Object.entries(f.expect.finishBy ?? {})) expect(r.entries.filter((e) => e.day === +d).map((e) => e.finishBy!).sort((a, b) => a - b)).toEqual(times);
    expect(r.overflow.map((o) => [o.itemId, o.minutes])).toEqual(f.expect.overflow);
    expect(r.risks).toEqual(f.expect.risks);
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
