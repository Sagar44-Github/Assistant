import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { freeModels, type Slot } from '../packages/llm/src/index.ts';

const secret = fileURLToPath(new URL('../.env.local', import.meta.url));

/** The one model a test run asks. `--with=glm` takes the first one with that in its name, without it the one whose scores are kept. */
export function chosen(slot: Slot = 'main') {
  if (existsSync(secret)) process.loadEnvFile(secret);
  const env = process.env, name = process.argv.find((a) => a.startsWith('--with='))?.slice(7);
  const m = freeModels({ groq: env['AI_KEY'], openrouter: env['AI_KEY_OPENROUTER'], cloudflare: env['AI_KEY_CLOUDFLARE'], account: env['AI_ACCOUNT_CLOUDFLARE'] })[slot].find((x) => x.model.includes(name ?? (slot === 'main' ? 'openai/gpt-oss-120b' : 'qwen')));
  if (!m) throw new Error(`There is no model with "${name}" in its name.`);
  return { key: m.key, usual: !name, setup: { models: { main: [], vision: [], [slot]: [{ ...m, key: m.key ?? 'none' }] } } };
}
