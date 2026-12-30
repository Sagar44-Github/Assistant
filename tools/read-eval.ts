/// <reference lib="dom" />
// How well does the app read? Opens every document of the measuring set in a real browser, the way the app does, and compares with the truth.
//   node tools/read-eval.ts                 everything, against the goals (about a minute)
//   node tools/read-eval.ts timetable       only documents with this word in the name (or "one,two"), with what went wrong
//   node tools/read-eval.ts --keep=6.16     writes the numbers down in tools/read-scores.json
// No AI is asked. The table says how many requests would have been made.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium, type Page } from 'playwright';
import { createServer } from '../apps/web/node_modules/vite/dist/node/index.js';
import { read } from '../packages/core/src/read.ts';
import type { Candidate } from '../packages/domain/src/index.ts';
import type { Llm } from '../packages/llm/src/index.ts';
import { SURE } from '../packages/reader/src/index.ts';
import { type Doc, readSet, TODAY, type Want } from './read-set.ts';

type Got = { pages: { text?: string; from?: number[][]; picture?: string }[]; note?: string; error?: string; ms: number; block: number };
type Score = { name: string; words: number | null; cells: number | null; letters: number | null; finds: number | null; wrong: string[]; lost: string[]; ai: number; aiMost: number; ms: number; block: number; said: string };
const at = (p: string) => fileURLToPath(new URL(`../${p}`, import.meta.url)), args = process.argv.slice(2), only = args.find((a) => !a.startsWith('--')), keep = args.find((a) => a.startsWith('--keep='))?.slice(7), SCORES = at('tools/read-scores.json');

// ---------- comparing ----------
const plain = (s: string) => s.replace(/^#+ /gm, '').replace(/[|]/g, ' ').replace(/[–—−]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/^[•▪◦*] /gm, '- ').replace(/\s+/g, ' ').trim(), split = (s: string) => plain(s).split(' ').filter((w) => w && w !== '-');
/** The longest row of words that both have in the same order, as pairs of places */
export function common(a: string[], b: string[]): [number, number][] {
  const where = new Map<string, number[]>(); b.forEach((w, k) => { const l = where.get(w); if (l) l.push(k); else where.set(w, [k]); });
  type Step = { a: number; b: number; before: Step | undefined }; const ends: Step[] = [];
  a.forEach((w, i) => { const l = where.get(w); if (l) for (let k = l.length - 1; k >= 0; k--) { const j = l[k]!; let lo = 0, hi = ends.length; while (lo < hi) { const m = (lo + hi) >> 1; if (ends[m]!.b < j) lo = m + 1; else hi = m; } ends[lo] = { a: i, b: j, before: ends[lo - 1] }; } });
  const out: [number, number][] = []; for (let s = ends.at(-1); s; s = s.before) out.push([s.a, s.b]);
  return out.reverse();
}
/** Wrong letters for each right one */
function letters(want: string, got: string) {
  const a = plain(want).replace(/ /g, ''), b = plain(got).replace(/ /g, ''); let row = Uint32Array.from({ length: b.length + 1 }, (_, k) => k);
  for (let i = 1; i <= a.length; i++) { const next = new Uint32Array(b.length + 1); next[0] = i; for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1]! + 1, row[j]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
  return Math.min(1, row[b.length]! / a.length);
}
const rowsOf = (text: string) => text.split('\n').filter((l) => /^\|.*\|$/.test(l.trim())).map((l) => l.trim().slice(1, -1).split('|').map((c) => plain(c)));
function cells({ cells: want, lines }: Doc['truth'], text: string) {
  if (lines) { const got = text.split('\n').map(plain); return lines.filter((l) => got.includes(plain(l))).length / lines.length; }
  if (!want) return null;
  const got = rowsOf(text), all = want.length * want[0]!.length;
  return want.reduce((n, r) => n + Math.max(0, ...got.map((g) => r.filter((c, k) => plain(c) === g[k]).length)), 0) / all;
}
const near = (a: string, b: string) => { const x = split(a.toLowerCase()), y = split(b.toLowerCase()); return x.length > 0 && common(x, y).length >= Math.min(x.length, y.length) * 0.6; };
const facts = (c: Candidate) => { const i = c.item, w = i as { day?: string; weekdays?: number[]; from?: string; to?: string; time?: string }; return { title: i.title, notes: `${i.title} ${('notes' in i && i.notes) || ''} ${c.quote}`, ...w, from: w.from ?? w.time }; };
const fits = (w: Want, c: Candidate) => { const f = facts(c); return near(w.title, f.title) && (w.weekdays ? w.weekdays.every((d) => f.weekdays?.includes(d)) : f.day === w.day) && f.from === w.from && (!w.to || !f.to || f.to === w.to) && (!w.room || f.notes.includes(w.room)); };

// ---------- opening the documents in a browser ----------
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : 'chrome' });
const docs = (await readSet(browser)).filter((d) => !only || only.toLowerCase().split(',').some((w) => d.name.toLowerCase().includes(w)));
const bytes = new Map(docs.map((d, k) => [`/doc/${k}`, d]));
const vite = await createServer({ root: at('apps/web'), configFile: false, logLevel: 'silent', cacheDir: at('.cache/vite-read'), server: { port: 0, host: 'localhost', hmr: false, watch: null }, worker: { format: 'es' }, optimizeDeps: { include: ['pdfjs-dist'], entries: [], exclude: ['onnxruntime-web'] }, plugins: [{ name: 'set', configureServer(s) { s.middlewares.use((req, res, next) => {
  const d = bytes.get(req.url ?? '');
  if (d) { res.end(readFileSync(d.file)); return; }
  if (req.url === '/read.html') { res.setHeader('content-type', 'text/html'); res.end('<!doctype html><title>read</title>'); return; }
  next();
}); } }] });
await vite.listen();
const url = `http://localhost:${(vite.httpServer!.address() as { port: number }).port}/read.html`;
// The models come from .cache/models, so nobody outside is asked
const context = await browser.newContext(), MODELS = existsSync(at('.cache/models/small_rec.onnx')) && !args.includes('--no-models');
await context.route('https://huggingface.co/**', (r) => { const u = r.request().url(); return r.fulfill({ body: readFileSync(at(`.cache/models/${u.includes('_det_') ? 'tiny_det' : 'small_rec'}.${u.endsWith('yml') ? 'yml' : 'onnx'}`)), headers: { 'access-control-allow-origin': '*' } }); });
async function open(models = MODELS) { const page = await context.newPage(); page.on('pageerror', (e) => console.error('  in the page:', e.message)); await page.goto(url); await page.evaluate(async (u) => { await import(/* @vite-ignore */ u); }, '/src/files.ts'); if (models) await page.evaluate(async (u) => (await import(/* @vite-ignore */ u) as { learnToRead(f: () => void): Promise<boolean> }).learnToRead(() => undefined), '/src/reading/eyes.ts').then((ok) => { if (!ok) console.error('  The models did not start.'); }); return page; }
const run = (page: Page, k: number) => page.evaluate(async ([path, name, type]) => {
  const { partOf } = await import(/* @vite-ignore */ '/src/files.ts' as string) as { partOf(f: File): Promise<{ pages: Got['pages']; note?: string }> };
  const file = new File([await (await fetch(path!)).arrayBuffer()], name!, { type: type! }); let block = 0;
  const seen = new PerformanceObserver((l) => { for (const e of l.getEntries()) block = Math.max(block, e.duration); }); seen.observe({ type: 'longtask' });
  const start = performance.now();
  try { const p = await partOf(file), ms = performance.now() - start; await new Promise((r) => setTimeout(r, 60)); return { pages: p.pages, ...(p.note && { note: p.note }), ms, block }; }
  catch (e) { return { pages: [], error: (e as Error).message, ms: performance.now() - start, block }; } finally { seen.disconnect(); }
}, [`/doc/${k}`, docs[k]!.name, docs[k]!.type] as const) as Promise<Got>;

// ---------- measuring one ----------
async function measure(d: Doc, g: Got): Promise<Score> {
  const t = d.truth, text = g.pages.flatMap((p) => p.text ?? []).join('\n'), pictures = g.pages.filter((p) => p.picture).length; let asked = 0;
  const llm = { on: true, complete: async () => { asked++; return { ok: true, data: { things: [] }, prompt: 'none' }; } } as unknown as Llm;
  const r = text.trim() ? await read(llm, { used: async () => ({ requests: 0, tokens: 0 }), add: async () => undefined }, { text, today: TODAY, areas: [] }) : null, found = r?.ok ? r.data : [];
  const want = split(t.text), got = split(text), pairs = common(want, got), right = new Set(pairs.map(([, b]) => b)), here = new Set(pairs.map(([a]) => a));
  const hidden = new Set(split(t.unseen ?? '')), doubtful = new Set(g.pages.flatMap((p) => (p.from ?? []).filter((s) => s[8]! < SURE * 100).flatMap((s) => split(p.text!.slice(s[0], s[1]))))), wrong = got.filter((w, k) => /\d/.test(w) && !right.has(k) && !want.includes(w) && !doubtful.has(w)), lost = pictures || g.error || !t.text ? [] : want.filter((w, k) => /\d/.test(w) && !here.has(k) && !got.includes(w));
  if (t.unseen && plain(text).includes(plain(t.unseen))) wrong.push(`hidden: ${[...hidden].slice(0, 4).join(' ')}`);
  for (const c of found) if (!c.check.length && !c.ask && t.finds && !t.finds.some((w) => fits(w, c))) { const f = facts(c); wrong.push(`${f.title} ${f.day ?? ''} ${f.weekdays ?? ''} ${f.from ?? ''}-${f.to ?? ''}`); }
  const photo = t.kind === 'photo' || t.kind === 'hand';
  return { name: d.name, words: t.text && !photo && t.kind !== 'bad' ? pairs.length / Math.max(want.length, got.length) : null, cells: cells(t, text), letters: photo ? letters(t.text, text) : null, finds: t.finds ? t.finds.filter((w) => found.some((c) => fits(w, c))).length / t.finds.length : null, wrong, lost, ai: pictures + asked, aiMost: t.ai, ms: g.ms, block: g.block, said: g.error ?? g.note ?? '' };
}

// ---------- all of them, a few at a time ----------
// One page has all the pictures: the models need a lot of memory, and four times that is too much for a small computer
const seen = (k: number) => ['photo', 'hand', 'bad'].includes(docs[k]!.truth.kind) || /scan|broken|hidden/.test(docs[k]!.name), scores: Score[] = [], texts = new Map<string, string>(), pictures = docs.map((_, k) => k).filter(seen), others = docs.map((_, k) => k).filter((k) => !seen(k));
let eyes: Page | undefined; // the page with the models stays open for the speed test, two of them do not fit into a small computer
await Promise.all([pictures, others, others].filter((q) => q.length).map(async (queue) => { const page = await open(MODELS && queue === pictures); for (let k = queue.shift(); k !== undefined; k = queue.shift()) { const g = await run(page, k); if (args.includes('--slow')) console.log(docs[k]!.name, Math.round(g.ms), 'ms'); texts.set(docs[k]!.name, g.pages.map((p) => p.text ?? '[picture]').join('\n---\n')); scores[k] = await measure(docs[k]!, g); } if (queue === pictures) eyes = page; else await page.close(); }));
// Speed, alone and slowed down four times, the slowest of three
const speed: Record<string, { ms: number; block: number }> = {};
for (const [what, name] of [['20 pages', '20 pages.pdf'], ['photo', 'photo, tilted.jpg']] as const) {
  const k = docs.findIndex((d) => d.name === name); if (k < 0) continue;
  const page = what === 'photo' && eyes ? eyes : await open(false), cdp = await page.context().newCDPSession(page); await run(page, k); // the first one loads the readers
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const three: Got[] = []; for (let n = 0; n < 3; n++) three.push(await run(page, k));
  speed[what] = { ms: Math.max(...three.map((g) => g.ms)), block: Math.max(...three.map((g) => g.block)) }; await page.close();
}
await Promise.all([browser.close(), vite.close()]);

// ---------- the table ----------
const pct = (n: number | null) => (n === null ? '' : `${(n * 100).toFixed(1)}`), mean = (l: (number | null)[]) => { const n = l.filter((x) => x !== null); return n.length ? n.reduce((a, b) => a + b, 0) / n.length : null; };
const kind = (k: string) => scores.filter((_, i) => docs[i]!.truth.kind === k), most = (l: Score[]) => l.filter((s) => s.ai > s.aiMost).length;
if (only) for (const s of scores) { console.log(`\n===== ${s.name}\n${texts.get(s.name)!.slice(0, 2500)}`); if (s.wrong.length) console.log('WRONG:', s.wrong.slice(0, 12).join(' | ')); if (s.lost.length) console.log('LOST:', s.lost.slice(0, 12).join(' | ')); }
console.log(`\n${'document'.padEnd(38)}  words  cells  letters  finds  wrong  lost   AI     ms`);
for (const s of scores) console.log(`${s.name.padEnd(38)} ${pct(s.words).padStart(6)} ${pct(s.cells).padStart(6)} ${(s.letters === null ? '' : pct(s.letters)).padStart(8)} ${pct(s.finds).padStart(6)} ${String(s.wrong.length || '').padStart(6)} ${String(s.lost.length || '').padStart(5)} ${`${s.ai}/${s.aiMost}`.padStart(4)} ${String(Math.round(s.ms)).padStart(6)}  ${s.said.slice(0, 70)}`);
const printed = kind('photo'), now: Record<string, string> = {
  'Numbers that are wrong and not marked': String(scores.reduce((n, s) => n + s.wrong.length, 0)),
  'Numbers that got lost without a word': String(scores.reduce((n, s) => n + s.lost.length, 0)),
  'Words of a PDF in the right order, %': pct(mean(kind('pdf').map((s) => s.words))),
  'Words of other files, %': pct(mean([...kind('file'), ...kind('text')].map((s) => s.words))),
  'Table cells in the right place, %': pct(mean(scores.map((s) => s.cells))),
  'Things code finds alone, %': pct(mean(scores.map((s) => s.finds))),
  'Wrong letters on printed photos, %': pct(mean(printed.map((s) => s.letters))),
  'Wrong letters in handwriting, no AI, %': pct(mean(kind('hand').map((s) => s.letters))),
  'Documents that need too many AI requests': String(most(scores)),
  'AI requests for all documents': String(scores.reduce((n, s) => n + s.ai, 0)),
  '20 pages of PDF, seconds': ((speed['20 pages']?.ms ?? 0) / 1000).toFixed(1),
  'One printed photo, seconds': ((speed['photo']?.ms ?? 0) / 1000).toFixed(1),
  'Longest stop of the page, ms': String(Math.round(Math.max(...Object.values(speed).map((s) => s.block), 0))),
};
const goals: Record<string, string> = { 'Numbers that are wrong and not marked': '0', 'Numbers that got lost without a word': '0', 'Words of a PDF in the right order, %': '99.5', 'Table cells in the right place, %': '98', 'Wrong letters on printed photos, %': '< 2', 'Documents that need too many AI requests': '0', '20 pages of PDF, seconds': '< 3', 'One printed photo, seconds': '< 6', 'Longest stop of the page, ms': '< 50' };
const kept = existsSync(SCORES) ? JSON.parse(readFileSync(SCORES, 'utf8')) as Record<string, Record<string, string>> : {}, names = Object.keys(kept), first = names[0], last = names.at(-1);
if (!only) { console.log(`\n${''.padEnd(42)} ${(first ?? '').padStart(8)} ${(last ?? '').padStart(8)} ${'now'.padStart(8)} ${'goal'.padStart(8)}`); for (const [k, v] of Object.entries(now)) console.log(`${k.padEnd(42)} ${(first ? kept[first]![k] ?? '' : '').padStart(8)} ${(last ? kept[last]![k] ?? '' : '').padStart(8)} ${v.padStart(8)} ${(goals[k] ?? '').padStart(8)}`); }
if (keep && !only) { kept[keep] = now; writeFileSync(SCORES, `${JSON.stringify(kept, null, 2)}\n`); console.log(`\nKept as "${keep}".`); }
process.exit(0);
