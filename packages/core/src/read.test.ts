import { fileURLToPath } from 'node:url';
import { createLlm } from '@app/llm';
import { recorded } from '@app/testkit/recorded';
import { describe, expect, it } from 'vitest';
import { candidatesOf, type Found, pieces, read } from './read.ts';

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
    expect(c?.item).toMatchObject({ day: '2027-01-04' }); expect(c?.check).toEqual(['I cannot find these words in your text.', 'I guessed the day.']);
    expect(one('Essay', { title: 'Essay', kind: 'exam', day_guess: '2099-01-01' })).toMatchObject({ item: { type: 'later' }, check: ['I found no day for it.'] });
  });
  it('a class every week, an appointment, and a doctor in the quiet room', () => {
    expect(one('Physics Mon and Wed 10-11:30 am', { title: 'Physics', kind: 'weekly', day_words: 'Mon and Wed', from_words: '10', to_words: '11:30 am' })?.item).toMatchObject({ type: 'fixed', weekdays: [1, 3], from: '10:00', to: '11:30' });
    expect(one('Dr. Rao 4pm tomorrow', { title: 'Dr. Rao', kind: 'appointment', day_words: 'tomorrow', from_words: '4pm', scene: 'chem' })).toMatchObject({ item: { type: 'fixed', scene: 'quiet', from: '16:00', to: '17:00' }, check: ['I guessed when it ends.'] });
    expect(one('7 pm at lena', { title: 'lena', kind: 'event', day_guess: '2027-01-02', from_words: '7 pm' })?.item).toMatchObject({ type: 'fixed', title: 'Lena', from: '19:00' });
    expect(one('Fishing on the 12th', { title: 'Fishing', kind: 'appointment', day_words: 'the 12th' })?.item).toEqual({ type: 'event', title: 'Fishing', scene: 'desk', day: '2027-01-12' });
  });
  it('nothing twice, nothing empty, and never more than a page of it', () => {
    const many = Array.from({ length: 90 }, (_, n) => thing({ title: `Task ${n}` }));
    expect(candidatesOf({ things: [thing({}), thing({}), thing({ title: '  ' })] }, { text: 'x', today, areas })).toHaveLength(1);
    expect(candidatesOf({ things: many }, { text: '', today, areas })).toHaveLength(60);
  });
  it('long texts are cut between paragraphs and nothing gets lost', () => {
    const text = Array.from({ length: 40 }, (_, n) => `Line ${n} ${'word '.repeat(40)}`.trim()).join('\n'), p = pieces(text, 1000);
    expect(p.every((x) => x.length <= 1000)).toBe(true); expect(p.join('\n')).toBe(text); expect(pieces('  ')).toEqual([]); expect(pieces('y'.repeat(2500), 1000)).toHaveLength(3);
  });
  it('without a kept answer a test does not ask the AI', async () => {
    const llm = createLlm({ key: 'k', url: 'https://ai.invalid', models: { main: 'a', light: 'b', vision: 'c' }, fetch: recorded(fileURLToPath(new URL('./nothing-here', import.meta.url))) });
    expect(await read(llm, { used: async () => ({ requests: 0, tokens: 0 }), add: async () => undefined }, { text: 'Essay', today, areas })).toEqual({ ok: false, why: 'down' });
  });
});
