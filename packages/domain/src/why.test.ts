import { expect, it } from 'vitest';
import { decided, type Entry, type Item, type Plan, whyNotToday, whyToday } from './index.ts';

const day = '2026-12-30', item = (more: Partial<Item>) => ({ id: 'a', type: 'work', kind: 'deadline', title: 'Essay', day: '2027-01-02', left: 120, waited: 0, ...more }) as Item;
const entry = (more: Partial<Entry>) => ({ itemId: 'a', day, kind: 'work', done: false, pinned: false, reason: 'BALANCING', ...more }) as Entry, plan = (...entries: Entry[]) => ({ day, entries }) as Plan;

it('says why something is on today', () => {
  expect(whyToday(item({}), plan(entry({}), entry({ day: '2026-12-31' })))).toEqual(['It is due on Saturday.', 'This day has the most room for it.', 'One more part follows after this one.']);
  expect(whyToday(item({ day }), plan(entry({})))).toEqual(['It is due today.']);
  expect(whyToday(item({ kind: 'exam', day: '2026-12-31' }), plan(entry({ pinned: true })))).toEqual(['The exam is tomorrow.', 'You put it here, so it stays here.']);
  expect(whyToday(item({ day: '2026-12-29' }), plan(entry({})))).toEqual(['It was due yesterday.']);
});
it('says why something is not on today, and never that a day with free time is full', () => {
  const later = entry({ day: '2026-12-31', minutes: 120 }), bank = entry({ itemId: 'b', minutes: 15 }), x = { itemId: 'a', code: 'FULL', day: later.day, by: ['b'] };
  const say = (capacity: number) => whyNotToday(x, { ...plan(bank, later), capacity, items: [item({ id: 'b', title: 'Bank' })] } as Plan).replaceAll('\u00a0', ' ');
  expect(say(60)).toBe('The next part takes 2 h, and after Bank only 45 min are left today.');
  expect(say(15)).toBe('Today is full with Bank.');
});
it('says what decided it', () => {
  const p = { day, areas: ['Studies', 'Health'] };
  expect(decided(item({ kind: 'task', waited: 1, area: 'Studies' }), p).map((d) => d[1].replace('\u00a0', ' '))).toEqual(['It may wait a few days', 'Studies, first on your board', '3 days left', '2 h left', '1 day']);
  expect(decided(item({ day: '2026-12-29' }), p)[2]).toEqual(['How close', '1 day late', 1]);
});
