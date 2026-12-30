import { describe, expect, it } from 'vitest';
import { againOf, againWords, type Chain, comes, early, nextOne } from './again.ts';

describe('what comes again (RPT-1)', () => {
  const rent: Chain = { n: 1, unit: 'month', first: '2026-12-31' }, wash: Chain = { n: 10, unit: 'day', first: '2026-12-29' };
  it('the 31st stays the 31st after a short month', () => {
    expect(['2027-01-01', '2027-02-01', '2027-03-01', '2027-04-01'].map((d) => comes(rent, d))).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
    expect(comes({ n: 1, unit: 'year', first: '2024-02-29' }, '2027-01-01')).toBe('2027-02-28'); expect(comes(wash, '2027-12-01')).toBe('2027-12-04'); expect(comes(rent, '2026-01-01')).toBe('2026-12-31');
  });
  it('done early or late: a payment is never left out, a chore that is over is', () => {
    expect(nextOne(rent, '2026-12-31', '2026-12-20')).toBe('2027-01-31'); expect(nextOne(rent, '2026-12-31', '2027-02-10')).toBe('2027-02-10'); // January was not paid yet
    expect(nextOne(wash, '2026-12-29', '2026-12-29')).toBe('2027-01-08'); expect(nextOne(wash, '2026-12-29', '2027-01-10')).toBe('2027-01-18'); expect(nextOne({ ...wash, after: true }, '2026-12-29', '2027-01-10')).toBe('2027-01-20');
    expect(nextOne({ ...wash, until: '2027-01-05' }, '2026-12-29', '2026-12-29')).toBeNull();
  });
  it('is not planned again right after it was done', () => { expect([early(wash, 60), early({ n: 1, unit: 'day' }, 30), early(rent, 600), early({ n: 1, unit: 'week' }, 60)]).toEqual([3, 0, 10, 2]); });
  it('reads and says it', () => {
    expect(['laundry every 10 days', 'pay the rent every month on the 1st', 'every other week', 'yearly', 'every Monday'].map((w) => { const a = againOf(w); return a && againWords(a); })).toEqual(['every 10 days', 'every month', 'every second week', 'every year', null]);
  });
});
