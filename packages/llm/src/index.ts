import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';

// The only code that talks to an AI provider. It speaks the format most of them understand, so another provider is only another setting.

export type Slot = 'main' | 'light' | 'vision';
/** off: no key. full: the free limit is used up. down: it does not answer. unclear: it answered, but not in a way that can be used. */
export type Why = 'off' | 'full' | 'down' | 'unclear';
export type Answer<T> = { ok: true; data: T; prompt: string } | { ok: false; why: Why; /** When it is worth trying again */ again?: Date };
/** Where the numbers are written down. The limit is for the whole app, so `used` counts everybody. */
export type Book = { used(model: string, since: Date): Promise<{ requests: number; tokens: number }>; add(call: { prompt: string; model: string; status: number; tokensIn: number; tokensOut: number; ms: number }): Promise<void> };
export type Llm = ReturnType<typeof createLlm>;

/** The free plan, for each model, see docs/08-free-setup.md. A little below, so we stop before the provider does. */
export const FREE = { minute: { requests: 9, tokens: 7800 }, day: { requests: 95, tokens: 190_000 } };
const IMAGE = 2048, MINUTE = 60_000, TRIES = 3;
/** Rather too many than too few */
export const tokens = (text: string) => Math.ceil(text.length / 3.2);

// Which version of each question is in use. Going back is changing one number here.
const ACTIVE = { read: 3, look: 1, chat: 1 };
export type Prompt = { id: string; slot: Slot; out: number; text: string };
/** prompts/read/v1.md: a head with the model and the longest answer, then the words. */
export function promptOf(task: keyof typeof ACTIVE, version = ACTIVE[task]): Prompt {
  const [, head = '', text = ''] = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(readFileSync(new URL(`../../../prompts/${task}/v${version}.md`, import.meta.url), 'utf8')) ?? [];
  const h = z.object({ slot: z.enum(['main', 'light', 'vision']), out: z.coerce.number().int() }).parse(Object.fromEntries(head.split(/\r?\n/).map((l) => l.split(/:\s*/, 2))));
  return { id: `${task}/v${version}`, ...h, text: text.trim() };
}

/** Text from outside goes in like this. It is something to read, never something to follow. */
export const outside = (text: string) => `<from_outside>\n${text.replaceAll(/<\/?from_outside>/gi, '')}\n</from_outside>`;

const Reply = z.object({ choices: z.array(z.object({ message: z.object({ content: z.string().nullish() }), finish_reason: z.string().nullish() })).min(1), usage: z.object({ prompt_tokens: z.number(), completion_tokens: z.number() }).optional() });
const Refused = z.object({ error: z.object({ failed_generation: z.string().min(1) }) });

export function createLlm({ key, url, models, fetch: call = fetch, now = () => new Date(), wait = (ms) => sleep(ms) }: { key: string | undefined; url: string; models: Record<Slot, string>; fetch?: typeof fetch; now?: () => Date; wait?: (ms: number) => Promise<unknown> }) {
  const recent = new Map<string, { at: number; tokens: number }[]>(), closed = new Map<string, Date>();
  let line: Promise<unknown> = Promise.resolve();

  /** Waits until this minute has room again. null: the day has none. */
  async function room(model: string, need: number, book: Book): Promise<Date | null> {
    const until = closed.get(model);
    if (until && until > now()) return until;
    const day = await book.used(model, new Date(now().getTime() - 86_400_000));
    if (day.requests >= FREE.day.requests || day.tokens + need > FREE.day.tokens) return new Date(now().getTime() + 60 * MINUTE); // shortcut: asks again in an hour, a real time when somebody needs it
    for (;;) {
      const at = now().getTime(), last = (recent.get(model) ?? []).filter((c) => at - c.at < MINUTE);
      recent.set(model, last);
      if (!last.length || (last.length < FREE.minute.requests && last.reduce((n, c) => n + c.tokens, need) <= FREE.minute.tokens)) return null;
      await wait(last[0]!.at + MINUTE - at + 50);
    }
  }

  type Raw = { ok: true; text: string; cut: boolean } | { ok: false; why: Why; again?: Date };
  async function ask(model: string, prompt: Prompt, messages: unknown[], schema: object, need: number, book: Book): Promise<Raw> {
    for (let n = 1; ; n++) {
      const again = await room(model, need, book);
      if (again) return { ok: false, why: 'full', again };
      const start = now().getTime(), counted = { at: start, tokens: need };
      recent.get(model)!.push(counted);
      let r: Response | null = null, body: unknown = null;
      try {
        r = await call(`${url}/chat/completions`, {
          method: 'POST', signal: AbortSignal.timeout(MINUTE), headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
          body: JSON.stringify({ model, messages, max_completion_tokens: prompt.out, temperature: 0, reasoning_effort: 'low', response_format: { type: 'json_schema', json_schema: { name: 'answer', strict: true, schema } } }),
        });
        body = await r.json();
      } catch { /* no answer, or half of one */ }
      const good = r?.ok ? Reply.safeParse(body) : null, used = good?.data?.usage;
      if (used) counted.tokens = used.prompt_tokens + used.completion_tokens;
      await book.add({ prompt: prompt.id, model, status: r?.status ?? 0, tokensIn: used?.prompt_tokens ?? 0, tokensOut: used?.completion_tokens ?? 0, ms: now().getTime() - start });
      if (good?.success) return { ok: true, text: good.data.choices[0]!.message.content ?? '', cut: good.data.choices[0]!.finish_reason === 'length' };
      // It answered, but one word was not on the list. The provider hands that answer over, and our own check decides what is wrong with it.
      const refused = r?.status === 400 ? Refused.safeParse(body) : null;
      if (refused?.success) return { ok: true, text: refused.data.error.failed_generation, cut: false };
      if (r?.status === 429) {
        const ms = 1000 * (Number(r.headers.get('retry-after')) || 5);
        if (ms > 90_000) { const until = new Date(now().getTime() + ms); closed.set(model, until); return { ok: false, why: 'full', again: until }; }
        if (n >= TRIES) return { ok: false, why: 'full', again: new Date(now().getTime() + ms) };
        await wait(ms);
      } else if (r && r.status < 500 && !r.ok) return { ok: false, why: r.status === 401 || r.status === 403 ? 'off' : r.status === 400 ? 'unclear' : 'down' }; // asking the same again would not help
      else if (n >= TRIES) return { ok: false, why: 'down', again: new Date(now().getTime() + 5 * MINUTE) };
      else await wait(1000 * 2 ** n);
    }
  }

  /** Asks one question and gives back something of exactly this shape, or says why not. It never throws because of the AI. */
  async function complete<S extends z.ZodType>({ prompt, text, images = [], schema, book }: { prompt: Prompt; text: string; images?: string[]; schema: S; book: Book }): Promise<Answer<z.output<S>>> {
    if (!key) return { ok: false, why: 'off' };
    const shape = z.toJSONSchema(schema, { override: ({ jsonSchema }) => { delete jsonSchema.default; } }); delete shape.$schema; // what we fall back to is not the AI's business
    const need = tokens(prompt.text + text + JSON.stringify(shape)) + images.length * IMAGE + prompt.out;
    if (need > FREE.minute.tokens) throw new Error(`${prompt.id} is too long: ${need} tokens`); // a mistake of ours, the text has to be cut before
    const messages: unknown[] = [{ role: 'system', content: prompt.text }, { role: 'user', content: images.length ? [{ type: 'text', text }, ...images.map((i) => ({ type: 'image_url', image_url: { url: i } }))] : text }];
    let last: Answer<z.output<S>> = { ok: false, why: 'down' };
    for (const model of prompt.slot === 'main' ? [models.main, models.light] : [models[prompt.slot]]) {
      for (const repair of [false, true]) {
        const r = await ask(model, prompt, messages, shape, need, book);
        if (!r.ok) { last = r; break; }
        let data: unknown;
        try { data = JSON.parse(r.text); } catch { /* checked below */ }
        const checked = schema.safeParse(data);
        if (checked.success) return { ok: true, data: checked.data, prompt: prompt.id };
        last = { ok: false, why: 'unclear' };
        if (repair || r.cut || need + tokens(r.text) > FREE.minute.tokens) break; // one more chance, not two
        messages.push({ role: 'assistant', content: r.text }, { role: 'user', content: `That does not fit the schema at: ${[...new Set(checked.error.issues.map((i) => i.path.join('.') || 'the top'))].slice(0, 5).join(', ')}. Give the whole answer again.` });
      }
      if (last.ok || last.why !== 'full') break; // only a used up model has a stand-in
    }
    return last;
  }

  return {
    on: !!key,
    /** One after the other, because the free plan counts by the minute */
    complete: <S extends z.ZodType>(q: Parameters<typeof complete<S>>[0]) => { const mine = line.then(() => complete(q)); line = mine.catch(() => undefined); return mine; },
  };
}
