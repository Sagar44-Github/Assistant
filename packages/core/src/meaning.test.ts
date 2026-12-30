import type { Item, Plan } from '@app/domain';
import { expect, it } from 'vitest';
import { actsOf, type Meant } from './meaning.ts';

// Wednesday, 30 December 2026. The answers are the ones the big model really gave.
const work = (n: string, title: string, kind: string, day: string) => ({ id: `item-${n}`, type: 'work', kind, area: null, risk: 0, title, scene: 'desk', day, at: null, end: null, minutes: 60, left: 60, guessed: false, notes: null, weekdays: null, until: null, every: null }) as unknown as Item;
const items = [work('reading', 'Chemistry reading', 'task', '2027-01-04'), work('essay', 'History essay', 'deadline', '2027-01-12'), work('exam', 'Physics exam', 'exam', '2027-01-15')];
const plan = { day: '2026-12-30', caps: [300], items, areas: [], entries: items.map((i) => ({ id: `part-${i.id}`, itemId: i.id, day: '2026-12-31', done: false })) } as unknown as Plan;
const act = (a: Partial<Meant['acts'][number]>) => ({ do: 'change', thing: null, or: null, day: null, until: null, from: null, to: null, amount: null, name: null, maybe: false, ...a }) as Meant['acts'][number];
const hear = (text: string, ...acts: Meant['acts']) => actsOf({ acts, add: [], say: null }, items, plan, 'UTC', text, '').acts;

it('moving a thing changes when I work on it, not when it is due', () => {
  for (const [text, day] of [['move the chemistry reading to friday', 'Friday'], ["I'd rather do the reading on friday", 'friday']] as const) expect(hear(text, act({ thing: 1, day }))).toEqual([{ do: 'ops', ops: [{ op: 'entry.move', id: 'part-item-reading', day: '2027-01-01' }] }]);
  for (const [text, thing, day] of [['the essay is due on the 20th now', 2, 'the 20th'], ['the essay is on the 20th now', 2, 'the 20th'], ['physics exam got moved to 20 January', 3, '20 January'], ['move the exam to 20 January', 3, '20 January'], ['they moved the essay deadline to 20 January', 2, '20 January']] as const) expect(hear(text, act({ thing, day }))).toMatchObject([{ ops: [{ op: 'item.update', item: { day: '2027-01-20' } }] }]);
});
it('until friday begins today, on friday is only friday', () => {
  const less = (text: string, a: Partial<Meant['acts'][number]>) => hear(text, act({ do: 'less_time', ...a })), days = (from: string, to: string) => [{ ops: [{ op: 'day.change', change: { kind: 'less', from, to, percent: 0 } }] }];
  expect(less('I have a fever and will stay in bed until friday', { day: 'friday', until: 'friday' })).toMatchObject(days('2026-12-30', '2027-01-01'));
  expect(less('fever, in bed till friday', { day: 'friday' })).toMatchObject(days('2026-12-30', '2027-01-01'));
  expect(less('I am sick on friday', { day: 'friday' })).toMatchObject(days('2027-01-01', '2027-01-01'));
  expect(less('sick from tomorrow until friday', { day: 'tomorrow', until: 'friday' })).toMatchObject(days('2026-12-31', '2027-01-01'));
});
it('an hour longer is an hour, also when the AI leaves the time out', () => {
  const longer = (text: string) => hear(text, act({ do: 'more_time', day: 'tonight' }));
  expect(longer('I can work an hour longer tonight')).toMatchObject([{ ops: [{ change: { kind: 'longer', minutes: 60 } }] }]);
  expect(longer('I can work longer tonight')).toMatchObject([{ ops: [{ change: { minutes: 30 } }] }]);
});
it('a question about another day gets no advice for now', () => {
  expect(hear('how much is on tomorrow, can I still go to the cinema', act({ do: 'show_day', day: 'tomorrow' }), act({ do: 'have_time' }))).toEqual([{ do: 'day', day: '2026-12-31', days: 1 }]);
  expect(hear('what is on today and what can I do now', act({ do: 'show_day', day: 'today' }), act({ do: 'have_time' }))).toHaveLength(2);
});
