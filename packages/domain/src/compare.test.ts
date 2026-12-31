import { expect, it } from 'vitest';
import { compare } from './compare.ts';
import { changeWords, type Plan } from './plan.ts';

it('says on which day something new lands first, and nothing when nothing is new or it finds no room', () => {
  const plan = (ids: string[], entries: [string, string][]) => ({ items: ids.map((id) => ({ id, title: id, type: 'work' })), entries: entries.map(([itemId, day]) => ({ itemId, day, kind: 'work', done: false })), overflow: [] }) as unknown as Plan;
  const now = plan(['a'], [['a', '2027-01-02']]);
  expect(compare(now, plan(['a', 'b'], [['a', '2027-01-02'], ['b', '2027-01-04'], ['b', '2027-01-03']])).lands).toBe('2027-01-03');
  expect(compare(now, plan(['a'], [['a', '2027-01-05']])).lands).toBeNull();
  expect(compare(now, plan(['a', 'b'], [['a', '2027-01-02']])).lands).toBeNull();
});

it('says from when until when in plain words', () => {
  const words = (from: string, to: string, ease = 0) => changeWords({ kind: 'less', from, to, percent: 0, ease }, '2026-12-31');
  expect(words('2027-01-02', '2027-01-03')).toBe('I plan nothing from Saturday until Sunday.');
  expect(words('2026-12-31', '2027-01-01')).toBe('I plan nothing from today until tomorrow.');
  expect(words('2027-01-02', '2027-01-02')).toBe('I plan nothing on Saturday.');
  expect(words('2027-01-01', '2027-01-01', 1)).toBe('I plan nothing tomorrow. After that it gets more again, slowly, until Sunday.');
});
