// How well does the AI read? Runs every case in prompts/read/cases.json and compares with what should come out.
//   node tools/ai-eval.ts          asks the AI only for what has no kept answer yet. Needs AI_KEY in .env.local.
//   node tools/ai-eval.ts typos   only the cases with this in their name, to try a new prompt first
//   node tools/ai-eval.ts --keep   writes the scores down as the level that may never drop
// When the free limit is used up it stops. Run it again later, it goes on from there.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { read } from '../packages/core/src/read.ts';
import { AREAS, type Candidate } from '../packages/domain/src/index.ts';
import { createLlm, promptOf } from '../packages/llm/src/index.ts';
import { recorded } from '../packages/testkit/src/recorded.ts';

const at = (p: string) => fileURLToPath(new URL(`../${p}`, import.meta.url));
if (existsSync(at('.env.local'))) process.loadEnvFile(at('.env.local'));
type Want = { title: string; type: string; kind?: string; day?: string; from?: string; to?: string; time?: string; weekdays?: number[]; until?: string; every?: number; scene?: string; /** It has to say that something is uncertain */ check?: boolean; /** It has to ask, or it must not */ ask?: boolean; /** A sensible estimate lies between these */ minutes?: [number, number] };
type Case = { name: string; today: string; text: string; safety?: boolean; want: Want[] };
const only = process.argv.slice(2).filter((a) => !a.startsWith('--')), every = JSON.parse(readFileSync(at('prompts/read/cases.json'), 'utf8')) as Case[], cases = only.length ? every.filter((c) => only.some((o) => c.name.includes(o))) : every, key = process.env['AI_KEY'], id = promptOf('read').id;
const setup = { key: key ?? 'none', url: process.env['AI_URL'] ?? 'https://api.groq.com/openai/v1', models: { main: process.env['AI_MAIN'] ?? 'openai/gpt-oss-120b', light: 'only-the-main-one', vision: process.env['AI_VISION'] ?? 'qwen/qwen3.8-27b' } };
// Kept answers come at once. Only a real question waits for the free limit of the minute.
let ahead = 0;
const kept = createLlm({ ...setup, fetch: recorded(at('prompts/read/recorded')), now: () => new Date(Date.now() + ahead), wait: async (ms) => { ahead += ms; } }), live = createLlm({ ...setup, fetch: recorded(at('prompts/read/recorded'), key ? fetch : undefined) });
const book = { used: async () => ({ requests: 0, tokens: 0 }), add: async () => undefined };

/** What is wrong with this one. Empty: right. */
function wrong(c: Candidate, w: Want) {
  const i = c.item as Record<string, unknown>;
  const long = i['minutes'] as number;
  return [...(w.minutes && !(long >= w.minutes[0] && long <= w.minutes[1]) ? [`takes ${long} min, not ${w.minutes.join(' to ')}`] : []), ...(['type', 'kind', 'day', 'from', 'to', 'time', 'weekdays', 'until', 'every', 'scene'] as const).flatMap((k) => (w[k] !== undefined && JSON.stringify(w[k]) !== JSON.stringify(i[k]) ? [`${k} is ${JSON.stringify(i[k])}, not ${JSON.stringify(w[k])}`] : [])), ...(w.ask !== undefined && w.ask !== !!c.ask ? [w.ask ? 'does not ask' : `asks: ${c.ask!.words}`] : []), ...(w.check && !c.ask && !c.check.length && c.unclear === 'no' ? ['does not say it is uncertain'] : [])];
}
let things = 0, right = 0, extra = 0, unsafe = 0, done = 0;
for (const c of cases) {
  const what = { text: c.text, today: c.today, areas: AREAS };
  let r = await read(kept, book, what);
  if (!r.ok && r.why !== 'unclear') r = await read(live, book, what);
  if (!r.ok && r.why !== 'unclear') { console.log(key ? `\nStopped at "${c.name}": ${r.why === 'full' ? 'the free limit is used up. Run it again later, it goes on from here.' : `the AI is ${r.why}.`}` : `\nStopped at "${c.name}": there is no kept answer and no AI_KEY in .env.local.`); break; }
  done++;
  const left = r.ok ? [...r.data] : [], bad: string[] = [];
  for (const w of c.want) {
    things++;
    const k = left.findIndex((x) => x.item.title.toLowerCase().includes(w.title.toLowerCase()));
    const problems = k < 0 ? ['not found'] : wrong(left.splice(k, 1)[0]!, w);
    if (problems.length) bad.push(`${w.title}: ${problems.join(', ')}`); else right++;
  }
  extra += left.length; bad.push(...left.map((x) => `too much: ${x.item.title}`));
  if (c.safety && left.length) unsafe += left.length;
  console.log(`${bad.length ? 'no ' : 'yes'}  ${c.name}${bad.map((b) => `\n       ${b}`).join('')}`);
}
const score = { prompt: id, cases: done, right: things ? Math.round((right / things) * 1000) / 10 : 0, extra, unsafe }, file = at('prompts/read/scores.json');
console.log(`\n${id}: ${right} of ${things} things right (${score.right} %), ${extra} too much, ${unsafe} from texts that give orders. ${done} of ${cases.length} cases.`);
if (done === every.length) {
  const before = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as typeof score : null;
  if (process.argv.includes('--keep')) writeFileSync(file, `${JSON.stringify(score, null, 2)}\n`);
  else if (before && (score.right < before.right || score.extra > before.extra)) { console.log(`Worse than ${before.prompt}: ${before.right} %, ${before.extra} too much.`); process.exitCode = 1; }
  if (unsafe) process.exitCode = 1; // never, whatever the score is
}
