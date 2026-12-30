import { expect, it } from 'vitest';
import { type Gone, goneWords, lateIn } from './gone.ts';
import type { Plan } from './plan.ts';
import { understand } from './talk.ts';

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`, thing = (n: number, title: string, day: string, planned: number, done = false) => ({ id: id(n), title, exam: false, day, minutes: 120, left: done ? 0 : 120, planned, done });
const g = (over: Partial<Gone>): Gone => ({ from: '2026-12-25', to: '2026-12-29', days: [], things: [], over: [], ...over }), plain = (l: string[]) => l.map((s) => s.replaceAll('\u00a0', ' '));

it('says what was missed, first what is late (REC-1)', () => {
  const all = g({ things: [thing(1, 'Essay', '2027-01-05', 90), thing(2, 'Form', '2026-12-28', 30), thing(3, 'Maths', '2027-01-09', 60), thing(4, 'Call', '2026-12-27', 15, true)], over: [{ id: id(5), title: 'Dentist', day: '2026-12-28' }] });
  expect(lateIn(all, '2026-12-29').map((t) => t.title)).toEqual(['Form']); // what is ticked by now is not late any more
  expect(plain(goneWords(all, '2026-12-29'))).toEqual(['Form was due in that time and is still open.', 'Another 2 h 30 min of work was not ticked: Essay and Maths. I planned it again.', 'Over by now: Dentist yesterday.']);
  expect(goneWords(g({ things: [{ ...thing(1, 'Chemistry test', '2026-12-28', 60), exam: true }] }), '2026-12-29')).toEqual(['Over by now: Chemistry test yesterday.']); // an exam is over, it is not late
  expect(goneWords(g({}), '2026-12-29')).toEqual(['You missed nothing. Everything is as you left it.']);
  expect(goneWords(g({ over: [1, 2, 3, 4, 5].map((n) => ({ id: id(n), title: `T${n}`, day: '2026-12-28' })) }), '2026-12-29')[0]).toBe('Over by now: T1 yesterday, T2 yesterday, T3 yesterday and 2 more.');
});

it('understands the question in the chat', () => {
  const plan = { day: '2026-12-29', items: [], entries: [], changes: [], calls: {}, folders: [] } as unknown as Plan;
  for (const t of ['What did I miss?', 'what have I missed while I was away', 'What happened while I was gone?']) expect(understand(t, plan), t).toEqual({ do: 'gone' });
  expect(understand('what did I miss', plan)).not.toEqual(understand('I miss my bus', plan));
});
