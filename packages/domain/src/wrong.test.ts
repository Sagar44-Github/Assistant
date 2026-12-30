import { expect, it } from 'vitest';
import { bare, wrongText } from './index.ts';

it('what the app did stays, what it is about does not', () => {
  const id = '019b6c1e-0000-7000-8000-000000000001', acts = [
    { do: 'ops', ops: [{ op: 'item.create', item: { type: 'work', kind: 'exam', title: 'dentist', notes: 'secret', area: 'health', scene: 'quiet', day: '2027-01-08', minutes: 90 } }, { op: 'entry.move', id, day: '2027-01-01' }, { op: 'day.change', change: { kind: 'less', from: '2026-12-30', to: '2027-01-01', percent: 0 } }], and: 'Get well soon' },
    { do: 'find', text: 'my diary' }, { do: 'ask', words: 'Which day for dentist?', picks: [{ label: 'dentist', act: { do: 'done', id, all: true } }] }, { do: 'say', words: 'x', day: 'the day of my dentist' },
  ];
  expect(bare(acts)).toEqual([
    { do: 'ops', ops: [{ op: 'item.create', item: { type: 'work', kind: 'exam', day: '2027-01-08', minutes: 90 } }, { op: 'entry.move', day: '2027-01-01' }, { op: 'day.change', change: { kind: 'less', from: '2026-12-30', to: '2027-01-01', percent: 0 } }] },
    { do: 'find' }, { do: 'ask', picks: [{ act: { do: 'done', all: true } }] }, { do: 'say' },
  ]);
});
it('my sentence is only in the text when I want that', () => {
  const w = { id: '019b6c1e-0000-7000-8000-000000000001', at: 'chat' as const, why: 'time', when: '2026-12-30T10:00:00.000Z', said: 'sick until friday', data: { by: 'code' } };
  expect(wrongText([w])).not.toContain('sick');
  expect(wrongText([w], true)).toContain('I said: "sick until friday"');
});
