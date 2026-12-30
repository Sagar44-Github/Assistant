import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Answers of the AI, kept as files. A test plays them back and never asks the provider (slice 6.2).
 * With `live` a question without an answer is really asked, once, and kept. So a run that stopped at the free limit goes on where it stopped.
 * The name of a file is made from the whole question: a changed prompt or model asks again. The question itself is not kept.
 */
export function recorded(dir: string, live?: typeof fetch): typeof fetch {
  return async (url, init) => {
    const file = join(dir, `${createHash('sha256').update(String(init?.body)).digest('hex').slice(0, 20)}.json`);
    if (existsSync(file)) { const text = readFileSync(file, 'utf8'); return new Response(text, { status: 'error' in (JSON.parse(text) as object) ? 400 : 200 }); }
    if (!live) return Response.json({ error: 'not recorded' }, { status: 404 });
    const r = await live(url, init);
    if (!r.ok) { // an answer with one word that is not on the list is an answer too
      const { error } = await r.clone().json().catch(() => ({})) as { error?: { failed_generation?: string } };
      if (r.status === 400 && error?.failed_generation) { mkdirSync(dir, { recursive: true }); writeFileSync(file, `${JSON.stringify({ error: { failed_generation: error.failed_generation } }, null, 1)}\n`); }
      return r;
    }
    const { choices, usage } = await r.json() as { choices: { message: { content: string }; finish_reason: string }[]; usage: { prompt_tokens: number; completion_tokens: number } };
    const text = JSON.stringify({ choices: choices.map((c) => ({ message: { content: c.message.content }, finish_reason: c.finish_reason })), usage: { prompt_tokens: usage.prompt_tokens, completion_tokens: usage.completion_tokens } }, null, 1);
    mkdirSync(dir, { recursive: true }); writeFileSync(file, `${text}\n`);
    return new Response(text);
  };
}
