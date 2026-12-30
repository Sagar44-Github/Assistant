import { fileURLToPath } from 'node:url';
import { createLlm, freeModels } from '@app/llm';
import { recorded } from '@app/testkit/recorded';
import { worthReading } from '@app/domain';
import { describe, expect, it } from 'vitest';
import { candidatesOf, type Found, read } from './read.ts';

const today = '2026-12-30', areas = ['Studies', 'Health'];
type Thing = Found['things'][number];
const thing = (t: Partial<Thing>): Thing => ({ title: 'x', kind: 'task', day_words: null, day_guess: null, from_words: null, to_words: null, minutes: null, minutes_said: false, scene: 'desk', area: null, parts: [], quote: t.title ?? 'x', unclear: 'no', ...t });
const one = (text: string, t: Partial<Thing>) => candidatesOf({ things: [thing(t)] }, { text, today, areas })[0];

describe('what the AI found is checked by code', () => {
  it('the words decide the day, not the sums of the AI', () => {
    expect(one('Essay due Friday 5 pm', { title: 'Essay', kind: 'deadline', day_words: 'Friday', day_guess: '2027-01-08', from_words: '5 pm', minutes: 118, area: 'studies' }))
      .toEqual({ item: { type: 'work', kind: 'deadline', title: 'Essay', scene: 'desk', area: 'Studies', minutes: 120, guessed: true, day: '2027-01-01', time: '17:00' }, check: [], quote: 'Essay', unclear: 'no' });
  });
  it('words that are not in the text do not count, and a guess says that it is one', () => {
    const c = one('Essay soon', { title: 'Essay', kind: 'deadline', day_words: 'Friday', day_guess: '2027-01-04', quote: 'Essay on Friday' });
    expect(c?.item).toMatchObject({ day: '2027-01-04' }); expect(c?.check).toEqual(['I cannot find these words in your text.']); expect(c?.ask?.answers.map((a) => a.label)).toEqual(['Monday 4 January', 'Another day', 'No date yet']);
    expect(one('Essay', { title: 'Essay', kind: 'exam', day_guess: '2099-01-01' })).toMatchObject({ item: { type: 'later' }, ask: { words: 'When is it?', answers: [{ open: true, item: { type: 'work', kind: 'exam' } }, { item: { type: 'later' } }] } });
  });
  it('one question, only when it is really unclear, and every answer is the finished thing', () => {
    expect(one('Form by 3/4', { title: 'Form', kind: 'deadline', day_words: '3/4', unclear: 'kind' })?.ask).toMatchObject({ words: 'Is it Saturday 3 April or Thursday 4 March?', answers: [{ item: { day: '2027-04-03' } }, { item: { day: '2027-03-04' } }] });
    expect(one('Maths 8 Jan', { title: 'Maths', day_words: '8 Jan', unclear: 'kind' })?.ask?.answers.map((a) => a.item.type)).toEqual(['work', 'event']);
    expect(one('Maths 8 Jan', { title: 'Maths', day_words: '8 Jan' })?.ask).toBeUndefined(); expect(one('Photos', { title: 'Photos', kind: 'later' })?.ask).toBeUndefined();
  });
  it('a class every week, an appointment, and a doctor in the quiet room', () => {
    expect(one('Physics Mon and Wed 10-11:30 am', { title: 'Physics', kind: 'weekly', day_words: 'Mon and Wed', from_words: '10', to_words: '11:30 am' })?.item).toMatchObject({ type: 'fixed', weekdays: [1, 3], from: '10:00', to: '11:30' });
    expect(one('Dr. Rao 4pm tomorrow', { title: 'Dr. Rao', kind: 'appointment', day_words: 'tomorrow', from_words: '4pm', scene: 'chem' })).toMatchObject({ item: { type: 'fixed', scene: 'quiet', from: '16:00', to: '17:00' }, check: ['I guessed when it ends.'] });
    expect(one('7 pm at lena', { title: 'lena', kind: 'event', day_guess: '2027-01-02', from_words: '7 pm' })?.item).toMatchObject({ type: 'fixed', title: 'Lena', from: '19:00' });
    expect(one('Fishing on the 12th', { title: 'Fishing', kind: 'appointment', day_words: 'the 12th' })?.item).toEqual({ type: 'event', title: 'Fishing', scene: 'desk', day: '2027-01-12' });
  });
  it('a class has no question about its day, and counts from the day the classes begin', () => {
    const c = one('Classes begin on 11 January 2027\nWed 9:00 - 10:00 Maths', { title: 'Maths', kind: 'weekly', day_words: 'Wed', from_words: '9:00', to_words: '10:00' });
    expect(c).toMatchObject({ item: { day: '2027-01-11', weekdays: [3], from: '09:00', to: '10:00' }, check: [] }); expect(c?.ask).toBeUndefined();
    expect(one('Class starts at 9 on the ground floor\nWed 9-10 Maths', { title: 'Maths', kind: 'weekly', day_words: 'Wed', from_words: '9', to_words: '10' })?.item).toMatchObject({ day: today });
  });
  it('the end of the term and every second week are found, and week B comes a week after week A', () => {
    const text = 'Classes begin on 11 January 2027. The term ends on 30 April 2027\nWeek A: Tue 2:00 - 4:00 pm Physics Lab\nWeek B: Tue 2:00 - 4:00 pm Chemistry Lab\nMon 9:00 - 10:00 Maths', at = (title: string, quote: string) => one(text, { title, kind: 'weekly', day_words: 'Tue', from_words: '2:00', to_words: '4:00 pm', quote });
    expect(at('Physics Lab', 'Week A: Tue 2:00 - 4:00 pm Physics Lab')).toMatchObject({ item: { day: '2027-01-11', until: '2027-04-30', every: 2 }, check: [expect.stringContaining('11 January')] });
    expect(at('Chemistry Lab', 'Week B: Tue 2:00 - 4:00 pm Chemistry Lab')).toMatchObject({ item: { day: '2027-01-18', every: 2 } });
    expect(one('The class lasts until 3 pm\nMon 2:00 - 3:00 pm Maths', { title: 'Maths', kind: 'weekly', day_words: 'Mon', from_words: '2:00', to_words: '3:00 pm' })?.item).not.toHaveProperty('until');
  });
  it('nothing twice, nothing empty, and never more than a page of it', () => {
    const many = Array.from({ length: 90 }, (_, n) => thing({ title: `Task ${n}` }));
    expect(candidatesOf({ things: [thing({}), thing({}), thing({ title: '  ' })] }, { text: 'x', today, areas })).toHaveLength(1);
    expect(candidatesOf({ things: many }, { text: '', today, areas })).toHaveLength(60);
  });
  it('of a long text the AI only gets the parts that can hold something to do, under their headings', () => {
    const fill = (n: number) => `Quiet words about nothing ${n}. `.repeat(60).trim(), text = Array.from({ length: 40 }, (_, n) => `# Chapter ${n}\n${fill(n)}${n === 7 ? '\nHand in the essay by 26 February 2027.' : ''}${n === 30 ? '\n\n| Test | Date |\n| Two | 20 April 2027 |' : ''}`).join('\n\n'), { asks, skipped } = worthReading(text);
    expect(asks).toHaveLength(1); expect(skipped).toBe(0); expect(asks[0]).toContain('# Chapter 7\n'); expect(asks[0]).toContain('# Chapter 30\n| Test | Date |\n| Two |'); expect(asks[0]!.length).toBeLessThan(3000);
    expect(worthReading('Buy milk')).toEqual({ asks: ['Buy milk'], skipped: 0 }); expect(worthReading(' ').asks).toEqual([]);
    const full = worthReading(Array.from({ length: 900 }, (_, n) => `Task ${n} is due on 3 May 2027, and here is why it matters to all of us.`).join('\n\n'));
    expect(full.asks.length).toBeLessThan(4); expect(full.asks.every((x) => x.length <= 7000)).toBe(true); expect(full.skipped).toBeGreaterThan(500);
    const long = Array.from({ length: 900 }, (_, n) => `Task ${n} is due on 3 May 2027, and here is why it matters to all of us.`).join('\n\n'), next = worthReading(long, 1); expect(next.asks[0]).not.toBe(full.asks[0]); expect(next.skipped).toBeLessThan(full.skipped); expect(worthReading('Buy milk', 1)).toEqual({ asks: [], skipped: 0 });
  });
  it('without a kept answer a test does not ask the AI', async () => {
    const llm = createLlm({ models: freeModels({ groq: 'k', openrouter: undefined, cloudflare: undefined, account: undefined }), fetch: recorded(fileURLToPath(new URL('./nothing-here', import.meta.url))) });
    expect(await read(llm, { used: async () => ({ requests: 0, tokens: 0 }), add: async () => undefined }, { text: 'Essay', today, areas })).toEqual({ ok: false, why: 'down' });
  });
});
