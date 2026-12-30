import { expect, it } from 'vitest';
import type { Llm } from '@app/llm';
import { findsIn } from './finds.ts';
import { read } from './read.ts';

const today = '2026-12-30', book = { used: async () => ({ requests: 0, tokens: 0 }), add: async () => undefined };
/** What is made of a text, and what an AI would have been asked */
async function all(text: string) {
  const asked: string[] = [], llm = { on: true, complete: async ({ text: t }: { text: string }) => { asked.push(t); return { ok: true, data: { things: [] }, prompt: 'x' }; } } as unknown as Llm, r = await read(llm, book, { text, today, areas: [] });
  return { asked, items: r.ok ? r.data.map((c) => c.item) : [], checks: r.ok ? r.data.flatMap((c) => c.check) : [] };
}

it('a table of exams needs no AI, and the line below it belongs to all of them', async () => {
  const r = await all('# End semester exams, January 2027\n| Code | Subject | Date | Time | Room |\n| CS21 | Maths | 18 January 2027 | 09:30 - 12:30 | Hall 4 |\n| PH11 | Physics | 20 January 2027 | 2 - 5 pm | 12 |\nBring your identity card.');
  expect(r.asked).toEqual([]); expect(r.checks).toEqual([]);
  expect(r.items).toEqual([
    { type: 'work', kind: 'exam', title: 'Maths', scene: 'maths', notes: 'Hall 4\nCode: CS21\nBring your identity card.', minutes: 60, guessed: true, day: '2027-01-18', time: '09:30' },
    { type: 'work', kind: 'exam', title: 'Physics', scene: 'board', notes: 'Room: 12\nCode: PH11\nBring your identity card.', minutes: 60, guessed: true, day: '2027-01-20', time: '14:00' }]);
});
it('a table with weights is due when it says so, and the AI only reads the rest', async () => {
  const r = await all('| No | Assignment | Released | Due | Weight |\n| 1 | Sets | 4 Jan 2027 | 11 Jan 2027 | 20 % |\n\nPay the lab fee by 5 January 2027.');
  expect(r.items).toEqual([{ type: 'work', kind: 'deadline', title: 'Sets', scene: 'desk', notes: 'No: 1\nWeight: 20 %', minutes: 60, guessed: true, day: '2027-01-11' }]);
  expect(r.asked).toHaveLength(1); expect(r.asked[0]).toContain('Pay the lab fee'); expect(r.asked[0]).not.toContain('Sets');
});
it('a timetable is every week, breaks are no classes, and the term says from when', async () => {
  const r = await all('# Timetable\nClasses begin on 11 January 2027.\nMonday, 09:00 to 09:50: Maths, C301\nMonday, 12:00 to 13:00: Lunch\nTuesday, 09:00 to 10:50: Physics Lab, L3 (Week A)\nFriday, 14:00 to 14:50: Sports');
  expect(r.asked).toEqual([]);
  expect(r.items.map((i) => ({ ...i, scene: 0 }))).toMatchObject([{ title: 'Maths', weekdays: [1], from: '09:00', to: '09:50', day: '2027-01-11', notes: 'C301' }, { weekdays: [2], every: 2 }, { title: 'Sports', weekdays: [5] }]);
});
it('a calendar is exact: ends, every second week, whole days, things to do', async () => {
  const r = await all('Every second Tuesday from 1 December 2026 until 2 March 2027, 10:00 to 11:00: Choir, Hall 1\n- Bring notes\nDue 10 January 2027, 17:00: Report\n5 February 2027 to 7 February 2027: Trip\n18 January 2027, 09:30 to 11:00: Dentist\nTo do: Tidy up\nEvery Monday from 1 June 2026 until 1 July 2026, 08:00 to 09:00: Old');
  expect(r.asked).toEqual([]); expect(r.checks).toEqual([]);
  expect(r.items).toMatchObject([{ type: 'fixed', title: 'Choir', weekdays: [2], every: 2, day: '2026-12-29', until: '2027-03-02', notes: 'Hall 1\nBring notes' }, { kind: 'deadline', time: '17:00', day: '2027-01-10' }, { type: 'event', day: '2027-02-05', notes: 'Until 7 February 2027' }, { type: 'fixed', from: '09:30', to: '11:00', scene: 'quiet' }, { type: 'later', title: 'Tidy up' }]);
});
it('whatever is not certain goes to the AI as it is', () => {
  for (const t of ['| Subject | Date |\n| Maths | 3/4/2027 |\n| Art | soon |', '| Subject | Date |\n| Maths | 18 January 2027 |', '| A | B |\n| 1 May 2027 | 2 May 2027 |', 'Buy milk', 'Monday, 09:00 to 10:00: Dentist']) expect(findsIn(t, today)).toEqual({ things: [], rest: t });
});
