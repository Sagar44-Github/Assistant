import { describe, expect, it, test } from 'vitest';
import type { Item, Plan } from './plan.ts';
import { answers, find, understand } from './talk.ts';

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`, today = '2026-12-30'; // a Wednesday
const thing = (n: number, title: string, day = '2027-01-08', type: Item['type'] = 'work') => ({ id: id(n), type, title, day, scene: 'desk' }) as unknown as Item;
const part = (n: number, day: string) => ({ id: id(n), itemId: id(n), day, by: null, done: false, kind: 'work' });
const plan = { day: today, items: [thing(1, 'Maths problem set'), thing(2, 'Chemistry report'), thing(3, 'Biology notes'), thing(4, 'Chemistry reading'), thing(5, 'Physics exam', '2027-01-08', 'event')], entries: [part(1, today), part(2, today), part(3, '2026-12-31'), part(4, '2027-01-02')], routine: null, folders: [{ id: id(8), up: null, name: 'Chemistry project' }] } as unknown as Plan;
const act = (s: string, topic?: string) => understand(s, plan, topic);

describe('simple sentences, without AI (7.1)', () => {
  test.each([
    ['done with maths', { do: 'done', id: id(1) }], ['Finished the chemistry report!', { do: 'done', id: id(2) }], ['maths is done', { do: 'done', id: id(1) }], ['I finished the biolgy notes', { do: 'done', id: id(3) }], ['/done report', { do: 'done', id: id(2) }], ['completely done with the maths set', { do: 'done', id: id(1), all: true }],
    ['half of the biology notes', { do: 'progress', id: id(3), percent: 50 }], ['report is 40% done', { do: 'progress', id: id(2), percent: 40 }], ['/progress maths 73', { do: 'progress', id: id(1), percent: 75 }],
    ['undo', { do: 'undo' }], ['Undo that please', { do: 'undo' }], ['/undo', { do: 'undo' }],
    ["what's my day?", { do: 'day', day: today, days: 1 }], ['What’s tomorrow?', { do: 'day', day: '2026-12-31', days: 1 }], ['/day friday', { do: 'day', day: '2027-01-01', days: 1 }], ['how is my week', { do: 'day', day: today, days: 7 }], ['what is next week', { do: 'day', day: '2027-01-04', days: 7 }], ["what's left today", { do: 'day', day: today, days: 1 }],
    ['why is the report today?', { do: 'why', id: id(2) }], ['when is the physics exam', { do: 'when', id: id(5) }], ['this is too much', { do: 'fits' }], ['How is the chemistry project going?', { do: 'folder', id: id(8) }], ['status of chemistry', { do: 'folder', id: id(8) }],
    ["I'm unwell today", { do: 'ops', ops: [{ op: 'day.change', change: { kind: 'less', from: today, to: today, percent: 0, ease: 0 } }], and: 'Take care.' }], ['Going out tonight at 8', { do: 'ops', ops: [{ op: 'day.change', change: { kind: 'away', day: today, from: '20:00', to: '23:00' } }] }],
  ])('%s', (s, is) => expect(act(s)).toEqual(is));
  // "chemistry" is the report, because that one is on today. Two that fit equally well are asked about.
  test('it asks when two things fit, and "it" is what was talked about', () => {
    expect(act('done with chemistry')).toEqual({ do: 'done', id: id(2) });
    expect(find('chemistry', { ...plan, entries: [] } as Plan)).toHaveLength(2);
    expect(act('finished it', id(3))).toEqual({ do: 'done', id: id(3) });
    expect(act('finished it')).toMatchObject({ do: 'ask', picks: [{ act: { do: 'done', id: id(1) } }, { act: { do: 'done', id: id(2) } }] });
  });
  // Never act on half of a sentence. The AI reads these, or nobody does.
  test.each(["I'm not done with maths", 'maths is almost done', 'finish maths by tomorrow', 'done with maths and going out at 8', 'delete the report', 'if I finish maths can I go out', 'when I am done with maths remind me', 'finished history', 'essay due friday', 'move the report to friday', "I couldn't finish the report", 'should I have finished maths', 'is maths done', 'feeling off tomorrow, might be sick', 'why not', 'done with 3 of 5 maths'])('left alone: %s', (s) => expect(act(s)).toBeNull());
  test('yes, no, and what comes after it', () => {
    const picks = [{ label: 'Yes, do it', is: 'yes' as const, act: { do: 'undo' as const } }, { label: 'Leave it', is: 'no' as const, act: { do: 'say' as const, words: '' } }];
    expect([answers('yes', picks), answers('ok, do it', picks), answers("Nah. Actually I'm going out from 8", picks), answers('leave it', picks), answers('what is tomorrow', picks), answers('nothing planned', picks)]).toEqual([{ n: 0, rest: '' }, { n: 0, rest: '' }, { n: 1, rest: "I'm going out from 8" }, { n: 1, rest: '' }, null, null]);
    expect(answers('report', [{ label: 'Maths', act: { do: 'undo' } }, { label: 'Chemistry report', act: { do: 'undo' } }])).toEqual({ n: 1, rest: '' });
  });
});

describe('first this, then that, said in one line (PLN-10)', () => {
  const thing = (id: string, title: string, after: string[] = []) => ({ id, title, type: 'work', kind: 'deadline', left: 60, minutes: 60, day: '2027-01-08', after }), plan = { day: '2026-12-29', items: [thing('w', 'Write the report'), thing('p', 'Print the report', ['x']), thing('s', 'Slides'), thing('x', 'Buy paper')], entries: [], folders: [], areas: [], missed: [], overflow: [] } as unknown as Plan;
  it('knows both ways to say it', () => {
    for (const t of ['First write the report, then print the report.', 'Print the report after write the report', 'write the report before print the report', 'Write the report comes before print the report', 'print the report only when write the report is done']) expect(understand(t, plan), t).toEqual({ do: 'ops', ops: [{ op: 'item.after', id: 'p', after: ['x', 'w'] }] });
    expect(understand('slides after the report', plan)).toMatchObject({ do: 'ask', words: 'What comes first?', picks: [{ label: 'Write the report' }, { label: 'Print the report' }] });
  });
  it('leaves days, questions and unknown things alone', () => { for (const t of ['slides before Friday', 'what comes before the slides?', 'slides after dinner', 'move the slides after Friday', 'I finished the slides before the report']) { const a = understand(t, plan); expect(a?.do === 'ops' && a.ops[0]?.op === 'item.after', t).toBe(false); } });
});
describe('what comes again, said in one line (RPT-1)', () => {
  const plan = { day: '2026-12-29', items: [], entries: [], folders: [], areas: [], missed: [], overflow: [] } as unknown as Plan, made = (t: string) => { const a = understand(t, plan); return a?.do === 'ops' && a.ops[0]?.op === 'item.create' ? a.ops[0].item : null; };
  it('makes it without the AI when it is simple, and leaves the rest alone', () => {
    expect(made('laundry every 10 days')).toMatchObject({ type: 'work', title: 'Laundry', day: '2026-12-30', again: { n: 10, unit: 'day' } });
    expect(made('Pay the rent every month on the 1st.')).toMatchObject({ title: 'Pay the rent', day: '2027-01-01', again: { n: 1, unit: 'month' } });
    expect(made('Birthday of A every year on 5 March')).toMatchObject({ type: 'event', day: '2027-03-05', again: { n: 1, unit: 'year' } });
    for (const t of ['what do I do every day?', 'pay the rent every month', 'I am ill every month until May', 'gym every Monday']) expect(made(t), t).toBeNull();
  });
});
