import { BESIDE, flatOf, hangOf, HIGH, lettersOf, pile, type Pixels, rulesIn, grayOf, seenBy, sheetFrom, short, type Sheet, type Strip, stripsOf, turnedBy, wordsIn } from '@app/reader';
import type * as Ort from 'onnxruntime-web/wasm';

// Reads writing in a picture, here on the device (6.19). Runs in the worker only.

const HF = 'https://huggingface.co/PaddlePaddle';
/** PP-OCRv6, Apache 2.0: tiny finds the lines, small reads them. A fixed state each, and what does not have this fingerprint is not used. */
const FILES = {
  see: { url: `${HF}/PP-OCRv6_tiny_det_onnx/resolve/2ba1506c0380b8f0b03dd142459aac66d4421f6c/inference.onnx`, size: 1_780_590, hash: '193bab7a04fca699a6c82e6abb5b81bdb28177f0abd4062552b04908dafb19f8' },
  spell: { url: `${HF}/PP-OCRv6_small_rec_onnx/resolve/b8f84f0b80c529de40b4fbb3544b84fa7233a513/inference.onnx`, size: 21_159_378, hash: '5435fd747c9e0efe15a96d0b378d5bd157e9492ed8fd80edf08f30d02fa24634' },
  letters: { url: `${HF}/PP-OCRv6_small_rec_onnx/resolve/b8f84f0b80c529de40b4fbb3544b84fa7233a513/inference.yml`, size: 150_579, hash: 'ab078671bb49f06228eadccd34f1bb501e157f7a047095ffb943ba81512c77d1' },
} as const;
const SHELF = 'reader-models-1';

/** From the shelf on this device, or once from outside. Wrong fingerprint: thrown away. */
async function fetched(file: (typeof FILES)[keyof typeof FILES], tell: (bytes: number) => void): Promise<ArrayBuffer> {
  const shelf = await caches.open(SHELF), here = await shelf.match(file.url);
  if (here) { const data = await here.arrayBuffer(); tell(data.byteLength); return data; }
  const r = await fetch(file.url, { credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!r.ok || !r.body) throw new Error('models');
  const data = new Uint8Array(file.size), reader = r.body.getReader(); let at = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) { if (at + part.value.length > file.size) throw new Error('models'); data.set(part.value, at); at += part.value.length; tell(part.value.length); }
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (at !== file.size || hash !== file.hash) throw new Error('models');
  await shelf.put(file.url, new Response(data));
  return data.buffer;
}
export const MEGABYTES = Math.round((FILES.see.size + FILES.spell.size + FILES.letters.size) / 1e6);
/** Are they all here already? */
export const shelved = async () => { const shelf = await caches.open(SHELF); return (await Promise.all(Object.values(FILES).map((f) => shelf.match(f.url)))).every(Boolean); };

export type Engine = { gpu: boolean; ort: typeof Ort; see: Ort.InferenceSession; spell: Ort.InferenceSession; letters: string[] };
let engine: Promise<Engine> | null = null;
export function engineOf(tell: (share: number) => void = () => undefined): Promise<Engine> {
  return engine ??= (async () => {
    let bytes = 0; const all = Object.values(FILES).reduce((n, f) => n + f.size, 0), count = (n: number) => { bytes += n; tell(Math.min(1, bytes / all)); };
    // a graphics chip that is only played by the processor is slower than the processor itself
    type Chip = { info?: { isFallbackAdapter?: boolean; architecture?: string }; isFallbackAdapter?: boolean } | null;
    const chip = 'gpu' in navigator ? await (navigator as unknown as { gpu: { requestAdapter(): Promise<Chip> } }).gpu.requestAdapter().catch(() => null) : null, gpu = !!chip && !chip.isFallbackAdapter && !chip.info?.isFallbackAdapter && chip.info?.architecture !== 'swiftshader';
    const [see, spell, list, ort] = await Promise.all([fetched(FILES.see, count), fetched(FILES.spell, count), fetched(FILES.letters, count), (gpu ? import('onnxruntime-web/webgpu') : import('onnxruntime-web/wasm')) as Promise<typeof Ort>]);
    ort.env.wasm.numThreads = 1; ort.env.logLevel = 'error'; // more need a page that is shut off from others, and that breaks the sign-in
    const make = (data: Uint8Array) => ort.InferenceSession.create(data, { executionProviders: gpu ? ['webgpu', 'wasm'] : ['wasm'], graphOptimizationLevel: 'all', enableCpuMemArena: false, enableMemPattern: false });
    return { gpu, ort, see: await make(new Uint8Array(see)), spell: await make(shorter(spell, 'fetch_name_0')), letters: lettersIn(new TextDecoder().decode(list)) };
  })().catch((e: unknown) => { engine = null; throw e; });
}
/** The list of letters stands in the settings of the model, one per line */
const lettersIn = (yml: string) => yml.slice(yml.indexOf('character_dict:')).split('\n').slice(1).flatMap((l) => { const m = /^\s+- (.*)$/.exec(l.replace(/\r$/, '')); return m ? [m[1]!.startsWith("'") ? m[1]!.slice(1, -1).replace(/''/g, "'") : m[1]!.startsWith('"') ? JSON.parse(m[1]!) as string : m[1]!] : []; });

/** Whatever comes out is used at once and given back, a phone has no memory to waste */
async function run<T>(e: Engine, model: Ort.InferenceSession, data: Float32Array, dims: number[], names: string[], take: (out: Float32Array[], dims: readonly number[]) => T): Promise<T> {
  const give = new e.ort.Tensor('float32', data, dims), all = await model.run({ [model.inputNames[0]!]: give }, names);
  try { const l: Float32Array[] = []; for (const n of names) l.push(await all[n]!.getData(true) as Float32Array); return take(l, all[names[0]!]!.dims); } finally { give.dispose(); for (const t of Object.values(all)) t.dispose(); }
}
async function strips(e: Engine, p: Pixels, long: number): Promise<Strip[]> {
  const q = seenBy(p, long);
  return run(e, e.see, q.data, [1, 3, q.h, q.w], [e.see.outputNames[0]!], ([map]) => stripsOf(map!, q.w, q.h, 1 / q.k, 1 / q.k));
}
/** The model says for each small step how likely every one of 18,710 letters is. That fills the memory of a phone, so two steps are added at its end: the best letter, and how sure it is.
 *  The file is a protobuf, and two of them one after the other are read as one, so nothing has to be taken apart. */
function shorter(model: ArrayBuffer, out: string): Uint8Array {
  const num = (n: number): number[] => (n > 127 ? [(n & 127) | 128, ...num(n >>> 7)] : [n]), put = (field: number, v: number[] | string): number[] => { const b = typeof v === 'string' ? [...new TextEncoder().encode(v)] : v; return [...num((field << 3) | 2), ...num(b.length), ...b]; }, whole = (field: number, v: number) => [...num(field << 3), ...num(v)];
  const attr = (name: string, v: number) => put(5, [...put(1, name), ...whole(3, v), ...whole(20, 2)]), list = (name: string, v: number) => put(5, [...put(1, name), ...whole(8, v), ...whole(20, 7)]), node = (from: string, to: string, op: string, attrs: number[]) => put(1, [...put(1, from), ...put(2, to), ...put(4, op), ...attrs]), result = (name: string, kind: number) => put(12, [...put(1, name), ...put(2, put(1, whole(1, kind)))]);
  const more = put(7, [...node(out, 'best_long', 'ArgMax', [...attr('axis', 2), ...attr('keepdims', 0)]), ...node('best_long', 'best', 'Cast', attr('to', 1)), ...node(out, 'sure', 'ReduceMax', [...list('axes', 2), ...attr('keepdims', 0)]), ...result('best', 1), ...result('sure', 1)]), all = new Uint8Array(model.byteLength + more.length);
  all.set(new Uint8Array(model)); all.set(more, model.byteLength);
  return all;
}
type Line = { strip: Strip; down?: 'left' | 'right' | undefined; letters: ReturnType<typeof lettersOf> };
async function spelled(e: Engine, p: Pixels, all: { strip: Strip; down?: 'left' | 'right' | undefined }[]): Promise<Line[]> {
  const cut = all.map((l) => ({ l, f: flatOf(p, l.strip, l.down) })).sort((a, b) => a.f.w - b.f.w), out: Line[] = [];
  for (let k = 0; k < cut.length;) {
    let n = 1; while (n < BESIDE && k + n < cut.length && short(cut[k + n]!.f.w)) n++;
    const part = cut.slice(k, k + n), { data, dims } = pile(part.map((c) => c.f));
    await run(e, e.spell, data, dims, ['best', 'sure'], ([best, sure], [, steps]) => part.forEach((c, j) => out.push({ ...c.l, letters: lettersOf(best!.subarray(j * steps!, (j + 1) * steps!), sure!.subarray(j * steps!, (j + 1) * steps!), e.letters, c.f.w / dims[3]) })));
    k += n;
  }
  return out;
}
const sureness = (l: Line[]) => { const all = l.flatMap((x) => x.letters.map((q) => q.sure)); return all.length ? all.reduce((a, b) => a + b, 0) / all.length : 0; };

export type Seen = { sheet: Sheet; /** Turned upright if it had to be */ page: Pixels };
export async function readPicture(e: Engine, first: Pixels, n: number): Promise<Seen> {
  let page = first, found = await strips(e, page, 960);
  const small = (l: Strip[]) => { const h = l.map((s) => Math.min(s.w, s.h)).sort((a, b) => a - b); return (h[h.length >> 1] ?? 99) * (960 / Math.max(page.w, page.h)); };
  // lying on its side: the lines are high instead of wide
  const lying = found.filter((s) => s.h > 1.8 * s.w).length > found.length * 0.6 && found.length > 2; if (lying) { page = turnedBy(page, 1); found = await strips(e, page, 960); }
  if (found.length > 2 && small(found) < 17 && Math.max(page.w, page.h) > 1100) found = await strips(e, page, 1600); // small print needs a closer look
  // upside down: a few lines are read both ways
  const probe = [...found].filter((s) => s.w > 3 * s.h).sort((a, b) => Math.abs(a.w / a.h - 9) - Math.abs(b.w / b.h - 9)).slice(0, 4);
  if (probe.length) { const up = sureness(await spelled(e, page, probe.map((strip) => ({ strip })))), down = up > 0.93 ? 0 : sureness(await spelled(e, page, probe.map((s) => ({ strip: { ...s, a: s.a + Math.PI, bend: -s.bend } })))); if (down > up + 0.05) { page = turnedBy(page, 2); found = found.map((s) => ({ ...s, cx: page.w - s.cx, cy: page.h - s.cy, bend: -s.bend })); } }
  const tall = found.filter((s) => s.h > 1.8 * s.w), flat = found.filter((s) => s.h <= 1.8 * s.w), lines = await spelled(e, page, flat.map((strip) => ({ strip })));
  if (tall.length) { const [l, r] = [await spelled(e, page, tall.map((strip) => ({ strip, down: 'left' as const }))), await spelled(e, page, tall.map((strip) => ({ strip, down: 'right' as const })))]; lines.push(...(sureness(l) >= sureness(r) ? l : r)); }
  const words = lines.filter((l) => l.letters.length && sureness([l]) > 0.4).flatMap((l) => wordsIn(l.letters, l.strip, n, l.down));
  return { page, sheet: sheetFrom(n, page.w, page.h, words, rulesIn(grayOf(page, 4000)), hangOf(flat, page.w, page.h)) };
}
export { HIGH };
