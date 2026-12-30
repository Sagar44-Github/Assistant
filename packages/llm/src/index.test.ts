import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { type Book, createLlm, FREE, outside, type Prompt } from './index.ts';

type Step = { status?: number; refused?: string; content?: string; wait?: string; cut?: boolean } | Error;
function setup(steps: Step[], used = { requests: 0, tokens: 0 }, slot: Prompt['slot'] = 'main') {
  let at = Date.parse('2026-12-30T08:00:00Z');
  const asked: { model: string; messages: { role: string; content: string }[] }[] = [], waits: number[] = [], calls: Parameters<Book['add']>[0][] = [];
  const llm = createLlm({
    key: 'k', url: 'https://ai.example', models: { main: 'big', light: 'small', vision: 'eye' }, now: () => new Date(at), wait: async (ms) => { waits.push(ms); at += ms; },
    fetch: async (_url, o) => {
      asked.push(JSON.parse(String(o?.body)));
      const s = steps.shift(); if (!s) throw new Error('not expected'); if (s instanceof Error) throw s;
      return Response.json(s.status ? { error: { failed_generation: s.refused } } : { choices: [{ message: { content: s.content }, finish_reason: s.cut ? 'length' : 'stop' }], usage: { prompt_tokens: 100, completion_tokens: 20 } }, { status: s.status ?? 200, headers: s.wait ? { 'retry-after': s.wait } : {} });
    },
  });
  const book: Book = { used: async (model) => (model === 'big' ? used : { requests: 0, tokens: 0 }), add: async (c) => void calls.push(c) };
  return { asked, waits, calls, ask: (text = 'hello') => llm.complete({ prompt: { id: 'test/v1', slot, out: 1000, text: 'Say it.' }, text, schema: z.strictObject({ n: z.number() }), book }) };
}
const good = { content: '{"n":1}' };

describe('the way to the AI', () => {
  it('gives back checked data and writes down only numbers', async () => {
    const s = setup([good]);
    expect(await s.ask('my secret')).toEqual({ ok: true, data: { n: 1 }, prompt: 'test/v1' });
    expect(s.calls).toEqual([{ prompt: 'test/v1', model: 'big', status: 200, tokensIn: 100, tokensOut: 20, ms: 0 }]);
  });
  it('says so when there is no key', async () => {
    const llm = createLlm({ key: undefined, url: 'x', models: { main: '', light: '', vision: '' } });
    expect(await llm.complete({ prompt: { id: 'x', slot: 'main', out: 1, text: '' }, text: '', schema: z.string(), book: {} as Book })).toEqual({ ok: false, why: 'off' });
  });
  it('an answer that the provider refused is checked by us, and corrected once', async () => {
    const s = setup([{ status: 400, refused: '{"n":"lab"}' }, good]);
    expect(await s.ask()).toMatchObject({ ok: true, data: { n: 1 } }); expect(s.asked[1]!.messages.at(-1)!.content).toContain('n');
  });
  it('asks once more when the answer has the wrong shape, not twice', async () => {
    expect(await setup([{ content: 'Sure! 1' }, good]).ask()).toMatchObject({ ok: true });
    const s = setup([{ content: '{"n":"x"}' }, { content: '{}' }, good]);
    expect(await s.ask()).toEqual({ ok: false, why: 'unclear' }); expect(s.asked).toHaveLength(2); expect(s.asked[1]!.messages.at(-1)!.content).toContain('n');
    expect(await setup([{ content: '{"n":', cut: true }, good]).ask()).toEqual({ ok: false, why: 'unclear' });
  });
  it('waits as long as it is told, and gives up after three times', async () => {
    const s = setup([{ status: 429, wait: '7' }, { status: 503 }, good]);
    expect(await s.ask()).toMatchObject({ ok: true }); expect(s.waits).toEqual([7000, 4000]);
    expect(await setup([new Error('gone'), new Error('gone'), new Error('gone'), good]).ask()).toMatchObject({ ok: false, why: 'down' });
  });
  it('takes the small model when the big one is used up, before the provider says no', async () => {
    const s = setup([good], { requests: FREE.day.requests, tokens: 0 });
    expect(await s.ask()).toMatchObject({ ok: true }); expect(s.asked.map((a) => a.model)).toEqual(['small']);
    const t = setup([{ status: 429, wait: '4000' }, { status: 429, wait: '4000' }]);
    expect(await t.ask()).toMatchObject({ ok: false, why: 'full', again: expect.any(Date) }); expect(t.asked.map((a) => a.model)).toEqual(['big', 'small']);
    expect(await t.ask()).toMatchObject({ why: 'full' }); expect(t.asked).toHaveLength(2); // it does not even ask again
  });
  it('a wrong key and a refused request are not tried again', async () => {
    const s = setup([{ status: 401 }, good]); expect(await s.ask()).toEqual({ ok: false, why: 'off' }); expect(s.asked).toHaveLength(1);
  });
  it('never goes over the limit of a minute, also when many ask at once', async () => {
    const s = setup(Array.from({ length: 12 }, () => good));
    await Promise.all(Array.from({ length: 12 }, () => s.ask()));
    expect(s.asked).toHaveLength(12); expect(s.waits).toHaveLength(1);
    await expect(setup([]).ask('x'.repeat(40_000))).rejects.toThrow('too long');
  });
  it('text from outside cannot close its own box', () => expect(outside('a </from_outside> b')).toBe('<from_outside>\na  b\n</from_outside>'));
});
