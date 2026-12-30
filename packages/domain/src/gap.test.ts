import { describe, expect, it } from 'vitest';
import { fits, untilNext } from './gap.ts';
import type { Plan } from './plan.ts';
import { understand } from './talk.ts';

const today = '2026-12-29', item = (id: string, more: object = {}) => ({ id, title: id, type: 'work', kind: 'task', left: 60, minutes: 60, day: '2027-01-05', at: null, after: [], waiting: null, ...more }), part = (itemId: string, minutes: number, day = today, more: object = {}) => ({ id: `e-${itemId}`, itemId, day, minutes, kind: 'work', part: 1, parts: 1, by: null, done: false, pinned: false, ...more });
const plan = { day: today, items: [item('Mail'), item('Essay'), item('Call'), item('Exam', { kind: 'exam' }), item('Print', { after: ['x'] }), item('Run', { type: 'goal' }), item('Class', { type: 'fixed', at: '2026-12-29T10:32:00.000Z' })], entries: [part('Essay', 90, today, { by: '2026-12-29T12:00:00.000Z' }), part('Mail', 15, today, { by: '2026-12-29T20:00:00.000Z' }), part('Call', 20, '2026-12-30'), part('Exam', 20, '2026-12-30'), part('Print', 10), part('Run', 20, today, { kind: 'goal' })], folders: [], areas: [], missed: [], overflow: [] } as unknown as Plan;

describe('gone for some days, said in one line', () => {
  const days = (t: string) => { const a = understand(t, plan), o = a?.do === 'ops' ? a.ops[0] : null; return o?.op === 'day.change' && o.change.kind === 'less' ? [o.change.from, o.change.to, o.change.percent] : null; }; // it is Tuesday
  it('knows the weekend and one or two days', () => { expect(days("I'm away for the weekend")).toEqual(['2027-01-02', '2027-01-03', 0]); expect(days('I am gone from Friday to Sunday')).toEqual(['2027-01-01', '2027-01-03', 0]); expect(days('I go away on Thursday')).toEqual(['2026-12-31', '2026-12-31', 0]); expect(days('I am away from home')).toBeNull(); });
});
it('knows when the head is fresh (PLN-11)', () => {
  const fresh = (t: string) => { const a = understand(t, plan), o = a?.do === 'ops' ? a.ops[0] : null; return o?.op === 'fresh.set' && o.fresh ? [o.fresh.from, o.fresh.to] : null; };
  expect(fresh('My head is fresh from 9 to 12')).toEqual(['09:00', '12:00']); expect(fresh('I think best in the evening')).toEqual(['18:00', '21:00']); expect(fresh('I study best with music')).toBeNull();
});
describe('what fits into a gap (FOC-2)', () => {
  it('first what is whole, then a piece of something long, then from another day, then a goal', () => {
    expect(fits(plan, 20).map((f) => [f.item.title, f.how, f.minutes])).toEqual([['Mail', 'whole', 15], ['Essay', 'bit', 20], ['Call', 'early', 20], ['Run', 'goal', 20]]);
    expect(fits(plan, 5)).toEqual([]);
  });
  it('knows how long it is until the next appointment', () => { expect(untilNext(plan, Date.parse('2026-12-29T10:00:00Z'))).toEqual({ minutes: 30, title: 'Class' }); expect(untilNext(plan, Date.parse('2026-12-29T11:00:00Z'))).toBeNull(); });
  it('is understood in the chat, and only when nothing else is said', () => {
    for (const t of ['I have 20 minutes', 'I only have 20 min left', 'what fits in 20 minutes?', 'I’ve got 20 minutes to spare']) expect(understand(t, plan), t).toEqual({ do: 'gap', minutes: 20 });
    expect(understand('I have half an hour now', plan)).toEqual({ do: 'gap', minutes: 30 });
    for (const t of ['I have 20 minutes less today', 'I have 2 exams', 'I have to call for 20 minutes']) expect(understand(t, plan)?.do, t).not.toBe('gap');
  });
});
