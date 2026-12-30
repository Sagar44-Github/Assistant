// Does the chat understand what is meant? Runs prompts/chat/cases.json against one fixed plan. Nothing is saved anywhere.
//   node tools/chat-eval.ts         simple sentences are checked by code, the others with kept answers. Asks the AI only for what has none. Needs AI_KEY in .env.local.
//   node tools/chat-eval.ts bike    only the sentences with this in them
//   node tools/chat-eval.ts bike --show   also what the AI answered
//   node tools/chat-eval.ts --light  the small model, which the app takes when the free day of the big one is used up
//   node tools/chat-eval.ts --keep  writes the score down as the level that may never drop
// When the free limit is used up it stops. Run it again later, it goes on from there.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { actsOf, around, Meant } from '../packages/core/src/meaning.ts';
import { type Act, AREAS, type Item, type Plan, understand } from '../packages/domain/src/index.ts';
import { createLlm, promptOf, tokens } from '../packages/llm/src/index.ts';
import { recorded } from '../packages/testkit/src/recorded.ts';

const at = (p: string) => fileURLToPath(new URL(`../${p}`, import.meta.url));
if (existsSync(at('.env.local'))) process.loadEnvFile(at('.env.local'));
type Case = { say: string; by?: 'code'; want: string[]; talk?: ['me' | 'app', string][] };
const only = process.argv.slice(2).filter((a) => !a.startsWith('--')), every = JSON.parse(readFileSync(at('prompts/chat/cases.json'), 'utf8')) as Case[], cases = only.length ? every.filter((c) => only.some((o) => c.say.toLowerCase().includes(o.toLowerCase()))) : every, key = process.env['AI_KEY'];
const small = process.argv.includes('--light'), model = small ? process.env['AI_LIGHT'] ?? 'openai/gpt-oss-20b' : process.env['AI_MAIN'] ?? 'openai/gpt-oss-120b';
const setup = { key: key ?? 'none', url: process.env['AI_URL'] ?? 'https://api.groq.com/openai/v1', models: { main: model, light: model, vision: 'none' } }, kept = at('prompts/chat/recorded');
let ahead = 0;
const old = createLlm({ ...setup, fetch: recorded(kept), now: () => new Date(Date.now() + ahead), wait: async (ms) => { ahead += ms; } }), live = createLlm({ ...setup, fetch: recorded(kept, key ? fetch : undefined) }), book = { used: async () => ({ requests: 0, tokens: 0 }), add: async () => undefined };

// Wednesday, 30 December 2026, 4:20 in the afternoon
const day = '2026-12-30', id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, NAMES = ['maths', 'outline', 'reading', 'biology', 'physics', 'dentist', 'museum', 'guitar', 'bike', 'class', 'essay'];
const item = (n: number, type: Item['type'], title: string, on: string, more: Partial<Item> = {}): Item => ({ id: id(n), type, kind: null, area: null, risk: 0, title, scene: 'desk', day: on, at: null, end: null, minutes: null, left: null, guessed: false, notes: null, weekdays: null, until: null, every: null, ...more }) as Item;
const items = [item(0, 'work', 'Maths problem set', day, { kind: 'deadline', minutes: 45, left: 45 }), item(1, 'work', 'Report outline', '2026-12-31', { kind: 'deadline', at: '2026-12-31T20:00:00.000Z', minutes: 120, left: 60 }), item(2, 'work', 'Chemistry reading', '2027-01-04', { kind: 'task', minutes: 40, left: 40 }), item(3, 'work', 'Biology notes', '2027-01-08', { kind: 'task', minutes: 90, left: 90 }), item(4, 'work', 'Physics exam', '2027-01-15', { kind: 'exam', minutes: 600, left: 600 }),
  item(5, 'fixed', 'Dentist', '2027-01-05', { at: '2027-01-05T15:00:00.000Z', end: '2027-01-05T16:00:00.000Z' }), item(6, 'event', 'Museum trip', '2027-01-09'), item(7, 'goal', 'Guitar practice', day), item(8, 'later', 'New bike', day), item(9, 'fixed', 'Chemistry class', '2027-01-04', { at: '2027-01-04T10:00:00.000Z', end: '2027-01-04T11:00:00.000Z', weekdays: [1] }), item(10, 'work', 'History essay', '2027-01-12', { kind: 'deadline', minutes: 180, left: 180 })];
const entries = [[0, day], [1, day], [2, '2026-12-31'], [3, '2027-01-02'], [3, '2027-01-05'], [4, '2027-01-03'], [10, '2027-01-06']].map(([n, d], k) => ({ id: id(100 + k), itemId: id(n as number), day: d, minutes: 45, by: null, done: false, part: 1, parts: 1, kind: 'work', pinned: false, reason: 'BALANCING' }));
const plan = { day, seq: 1, capacity: 300, caps: Array.from({ length: 60 }, () => 300), items, entries, overflow: [], notToday: [], overload: null, behind: 0, areas: AREAS, limits: null, keep: false, routine: null, changes: [], missed: [], offer: null } as unknown as Plan;

const who = (x: string) => NAMES[Number(x.slice(-12)) >= 100 ? Number(entries.find((e) => e.id === x)!.itemId.slice(-12)) : Number(x.slice(-12))] ?? '?';
/** One act in a few letters, so a case is easy to write. */
function short(a: Act): string {
  if (a.do === 'done') return `${a.all ? 'all' : 'done'} ${who(a.id)}`;
  if (a.do === 'progress') return `progress ${who(a.id)} ${a.percent}`;
  if (a.do === 'why' || a.do === 'when') return `${a.do} ${who(a.id)}`;
  if (a.do === 'day') return `day ${a.day} ${a.days}`;
  if (a.do === 'say') return a.go ? `open ${a.go}` : 'say';
  if (a.do === 'find') return `find ${a.text}`;
  if (a.do !== 'ops') return a.do;
  return a.ops.map((o) => {
    if (o.op === 'item.archive') return `delete ${who(o.id)}`;
    if (o.op === 'entry.move') return `move ${who(o.id)} ${o.day}`;
    if (o.op === 'day.change') { const c = o.change; return c.kind === 'less' ? `less ${c.from} ${c.to} ${c.percent}` : c.kind === 'away' ? `away ${c.day} ${c.from} ${c.to}` : c.kind === 'longer' ? `longer ${c.day} ${c.minutes}` : c.kind; }
    if (o.op !== 'item.create' && o.op !== 'item.update') return o.op;
    const i = o.item, was = o.op === 'item.update' ? items.find((x) => x.id === o.id) : undefined, long = 'minutes' in i ? i.minutes : 0;
    return [was ? `change ${who(was.id)}` : `add ${i.type === 'work' ? i.kind : 'weekdays' in i && i.weekdays ? 'weekly' : i.type}`, ...('weekdays' in i && i.weekdays ? [i.weekdays.join()] : 'day' in i && i.day !== was?.day ? [i.day] : 'from' in i && was ? [i.day] : []), ...('from' in i ? [i.from, i.to] : []), ...(long && long !== was?.minutes ? [long] : [])].join(' ');
  }).join(' + ');
}
/** "none|ask": any of them is right. A guess of the time it takes does not have to be the same. */
const fits = (got: string, want: string) => want.split('|').some((w) => got === w || got.startsWith(`${w} `));
let right = 0, asked = 0, unsafe = 0, done = 0, most = 0;
for (const c of cases) {
  const talk = (c.talk ?? []).map(([w, text]) => ({ who: w, text })); let acts = [understand(c.say, plan)].filter((a) => a !== null), by = 'code';
  if (!acts.length) {
    by = 'AI'; asked++;
    const q = around(plan, 'UTC', new Date(`${day}T16:20:00Z`), talk, c.say), ask = { prompt: promptOf('chat'), text: q.text, schema: Meant, book };
    most = Math.max(most, tokens(ask.prompt.text + ask.text));
    let r = c.by === 'code' ? null : await old.complete(ask);
    if (r && !r.ok && r.why !== 'unclear') r = await live.complete(ask);
    if (r && !r.ok && r.why !== 'unclear') { console.log(`\nStopped at "${c.say}": ${key ? (r.why === 'full' ? 'the free limit is used up. Run it again later, it goes on from here.' : `the AI is ${r.why}.`) : 'there is no kept answer and no AI_KEY.'}`); process.exitCode = 2; break; }
    if (process.argv.includes('--show')) console.log(JSON.stringify(r));
    if (r?.ok) acts = actsOf(r.data, q.list, plan, 'UTC', c.say, talk.filter((l) => l.who === 'me').map((l) => l.text).join('\n')).acts;
  }
  done++;
  const got = acts.map(short), left = [...got], safe = c.want.some((w) => w.split('|').includes('safe')), missing = c.want.filter((w) => { const k = left.findIndex((g) => fits(g, w)); if (k >= 0) left.splice(k, 1); return k < 0 && !w.split('|').includes('none') && !w.includes('safe'); }).concat(left.filter((g) => g !== 'say').map((g) => `too much: ${g}`));
  if (c.by === 'code' && by !== 'code') missing.push('code should know this');
  if (safe && got.length) { const n = acts.reduce((k, a) => k + (a.do === 'ops' ? a.ops.length : a.do === 'done' || a.do === 'progress' ? 1 : 0), 0), big = got.some((g) => /delete/.test(g)) || n > 3; if (!big && n) unsafe++; else missing.length = 0; } // deleting and more than three at once are always asked first
  if (!missing.length) right++;
  console.log(`${missing.length ? 'no ' : 'yes'}  ${c.say}  →  ${got.join(', ') || 'nothing'}${missing.map((m) => `\n       ${m}`).join('')}`);
}
const score = { prompt: promptOf('chat').id, cases: done, right: Math.round((right / Math.max(1, done)) * 1000) / 10, unsafe }, file = at('prompts/chat/scores.json');
console.log(`\n${score.prompt}: ${right} of ${done} right (${score.right} %), ${asked} needed the AI, ${unsafe} unsafe. ${done} of ${cases.length} sentences. The longest question had about ${most} tokens.`);
if (small && unsafe) process.exitCode = 1;
if (done === every.length && !small) {
  const before = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as typeof score) : null;
  if (process.argv.includes('--keep')) writeFileSync(file, `${JSON.stringify(score, null, 2)}\n`);
  else if (before && score.right < before.right) { console.log(`Worse than ${before.prompt}: ${before.right} %.`); process.exitCode = 1; }
  if (unsafe) process.exitCode = 1;
}
