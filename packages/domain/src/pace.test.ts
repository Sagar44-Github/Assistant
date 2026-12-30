import { expect, it } from 'vitest';
import { atPace, paceOf, paceWords } from './index.ts';

const seen = (area: string | null, ...took: number[]) => took.map((t) => ({ area, guess: 60, took: t }));
it('learns slowly, and more things count more', () => {
  expect(paceOf([])).toEqual([]);
  expect(atPace([], 'Studies', 60)).toBe(60);
  const times = [1, 3, 8, 30].map((n) => paceOf(seen(null, ...Array<number>(n).fill(120)))[0]!.times);
  expect(times).toEqual([1.12, 1.3, 1.53, 1.81]);
  expect(paceOf(seen(null, 6000, 6000, 6000))[0]!.times).toBeLessThan(1.7); // one mad number does not spoil it
});
it('an area counts by itself after three things, before that everything together does', () => {
  const pace = paceOf([...seen('Studies', 120, 120, 120, 120), ...seen('Health', 30, 30)]);
  expect(pace.map((p) => [p.area, p.n])).toEqual([[null, 6], ['Studies', 4]]);
  expect([atPace(pace, 'Studies', 60), atPace(pace, 'Health', 60), atPace(pace, null, 60), atPace(pace, 'Studies', 5)]).toEqual([80, 60, 60, 5]);
});
it('says it in words', () => { expect([1.41, 1.04, 0.72].map(paceWords)).toEqual(['About 1.4 times as long as I first guess', 'About as long as I first guess', 'About 30% faster than I first guess']); });
