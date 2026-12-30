import { hullOf, type Pixels } from './picture.ts';
import { type Box, median, type Rule, type Sheet, type Word } from './word.ts';

// What stands between a picture and the two small models that see where writing is and which letters it has (6.19). The models themselves run in apps/web/src/reading.

/** A line of writing: its middle, its size and how it leans. In points of the picture. `bend`: how far its middle sinks. */
export type Strip = { cx: number; cy: number; w: number; h: number; a: number; bend: number; sure: number };

/** The picture as the first model wants it. Always one of the same few sizes with white around it: for every new size the graphics chip keeps its own memory. `k`: how much smaller it became. */
export function seenBy(p: Pixels, long: number): { data: Float32Array; w: number; h: number; k: number } {
  const short = Math.round((long * 0.767) / 32) * 32, flat = p.w > p.h, [w, h] = Math.min(p.w, p.h) > 0.8 * Math.max(p.w, p.h) ? [long, long] : flat ? [long, short] : [short, long], k = Math.min(1, w / p.w, h / p.h), W = Math.floor(p.w * k), H = Math.floor(p.h * k), n = w * h, data = new Float32Array(3 * n), s = 1 / k, f = Math.max(1, Math.round(s)), M = [0.485, 0.456, 0.406], S = [0.229, 0.224, 0.225];
  for (let c = 0; c < 3; c++) data.fill((1 - M[c]!) / S[c]!, c * n, (c + 1) * n);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const X = Math.min(p.w - f, Math.floor(x * s)), Y = Math.min(p.h - f, Math.floor(y * s)); let r = 0, g = 0, b = 0;
    for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) { const at = ((Y + j) * p.w + X + i) * 4; r += p.d[at]!; g += p.d[at + 1]!; b += p.d[at + 2]!; }
    const c = 255 * f * f, at = y * w + x; data[at] = (b / c - M[0]!) / S[0]!; data[at + n] = (g / c - M[1]!) / S[1]!; data[at + 2 * n] = (r / c - M[2]!) / S[2]!;
  }
  return { data, w, h, k };
}
/** The first model says for every point how likely it is writing. Points that touch are one line. `sx`, `sy`: back to the size of the picture. */
export function stripsOf(p: ArrayLike<number>, w: number, h: number, sx: number, sy: number): Strip[] {
  const seen = new Uint8Array(w * h), out: Strip[] = [];
  for (let s = 0; s < seen.length; s++) {
    if (seen[s] || p[s]! <= 0.2) continue;
    const part = [s]; seen[s] = 1; let sum = 0;
    for (let k = 0; k < part.length; k++) { const q = part[k]!, x = q % w, y = (q / w) | 0; sum += p[q]!; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy, n = Y * w + X; if (X >= 0 && Y >= 0 && X < w && Y < h && !seen[n] && p[n]! > 0.2) { seen[n] = 1; part.push(n); } } }
    if (part.length < 12 || sum / part.length < 0.45) continue;
    const rows = new Map<number, [number, number]>(); for (const q of part) { const y = (q / w) | 0, x = q % w, r = rows.get(y); if (r) { r[0] = Math.min(r[0], x); r[1] = Math.max(r[1], x); } else rows.set(y, [x, x]); }
    const hull = hullOf([...rows].flatMap(([y, [a, b]]): [number, number][] => [[a, y], [b + 1, y], [a, y + 1], [b + 1, y + 1]])).map(([x, y]): [number, number] => [x * sx, y * sy]);
    let best: { cx: number; cy: number; w: number; h: number; a: number } | null = null; // the smallest box around it, one side lies along an edge
    hull.forEach((a, k) => { const b = hull[(k + 1) % hull.length]!, t = Math.atan2(b[1] - a[1], b[0] - a[0]), c = Math.cos(t), z = Math.sin(t); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const [x, y] of hull) { const u = x * c + y * z, v = y * c - x * z; x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); } const W = x1 - x0, H = y1 - y0, u = (x0 + x1) / 2, v = (y0 + y1) / 2; if (!best || W * H < best.w * best.h) best = { cx: u * c - v * z, cy: u * z + v * c, w: W, h: H, a: t }; });
    if (!best) continue;
    const b: { cx: number; cy: number; w: number; h: number; a: number } = best;
    b.a = Math.atan(Math.tan(b.a)); // between -90 and 90 degrees
    if (Math.abs(b.a) > Math.PI / 4) { [b.w, b.h] = [b.h, b.w]; b.a += b.a > 0 ? -Math.PI / 2 : Math.PI / 2; }
    // a line on a page that is not flat: how far its middle hangs below its ends
    let bend = 0; if (b.w > 8 * b.h) { const c = Math.cos(b.a), z = Math.sin(b.a), y: number[][] = [[], [], []]; for (const q of part) { const X = ((q % w) + 0.5) * sx - b.cx, Y = (((q / w) | 0) + 0.5) * sy - b.cy, u = (X * c + Y * z) / b.w, v = Y * c - X * z; if (u < -0.36) y[0]!.push(v); else if (Math.abs(u) < 0.08) y[1]!.push(v); else if (u > 0.36) y[2]!.push(v); } if (y.every((l) => l.length > 2)) { const m = y.map((l) => l.reduce((s2, v) => s2 + v, 0) / l.length); bend = (m[1]! - (m[0]! + m[2]!) / 2) * 1.25; } }
    const flat = bend ? Math.max(b.h * 0.4, b.h - Math.abs(bend) * 0.9) : b.h, grow = (b.w * flat * 1.4) / (2 * (b.w + flat));
    out.push({ ...b, w: b.w + 2 * grow, h: flat + 2 * grow, bend: Math.abs(bend) > 0.08 * flat ? bend : 0, sure: sum / part.length });
  }
  return out;
}

export const HIGH = 48;
/** Cuts a line out and lays it flat, 48 points high, the way the second model wants it. `down`: the writing goes from top to bottom or the other way. */
export function flatOf(p: Pixels, s: Strip, down?: 'left' | 'right'): { w: number; d: Float32Array } {
  const [len, high] = down ? [s.h, s.w] : [s.w, s.h], w = Math.max(16, Math.min(2400, Math.round((len * HIGH) / high))), d = new Float32Array(3 * HIGH * w), n = HIGH * w, a = s.a + (down === 'left' ? -Math.PI / 2 : down === 'right' ? Math.PI / 2 : 0), c = Math.cos(a), z = Math.sin(a), mx = p.w - 1, my = p.h - 1, src = p.d, step = high / HIGH, many = Math.max(1, Math.min(3, Math.round(step)));
  for (let x = 0; x < w; x++) {
    const u0 = ((x + 0.5) / w - 0.5) * len, sink = s.bend * (0.5 - 4 * (u0 / len) ** 2);
    for (let y = 0; y < HIGH; y++) {
      let r = 0, g = 0, b = 0;
      for (let k = 0; k < many; k++) { // when it gets smaller, points in between count too
        const off = ((k + 0.5) / many - 0.5) * step, v = ((y + 0.5) / HIGH - 0.5) * high + off + sink, u = u0 + off, fx = Math.max(0, Math.min(mx, s.cx + u * c - v * z - 0.5)), fy = Math.max(0, Math.min(my, s.cy + u * z + v * c - 0.5)), x0 = fx | 0, y0 = fy | 0, tx = fx - x0, ty = fy - y0, i = (y0 * p.w + x0) * 4, j = x0 < mx ? i + 4 : i, e = y0 < my ? p.w * 4 : 0, k0 = (1 - tx) * (1 - ty), k1 = tx * (1 - ty), k2 = (1 - tx) * ty, k3 = tx * ty;
        r += src[i]! * k0 + src[j]! * k1 + src[i + e]! * k2 + src[j + e]! * k3; g += src[i + 1]! * k0 + src[j + 1]! * k1 + src[i + e + 1]! * k2 + src[j + e + 1]! * k3; b += src[i + 2]! * k0 + src[j + 2]! * k1 + src[i + e + 2]! * k2 + src[j + e + 2]! * k3;
      }
      const at = y * w + x, q = 127.5 * many; d[at] = b / q - 1; d[at + n] = g / q - 1; d[at + 2 * n] = r / q - 1;
    }
  }
  return { w, d };
}
/** Only a few different widths: for each one the graphics chip gets ready anew and keeps memory for it */
const WIDE = [200, 400, 600, 800, 1000, 1240, 1520, 1840, 2400], SHORT = 600;
/** So many short lines are read at once, long ones one by one */
export const BESIDE = 4, short = (w: number) => w <= SHORT;
/** Several lines at once, side by side as one block for the model */
export function pile(l: { w: number; d: Float32Array }[]): { data: Float32Array; dims: [number, number, number, number] } {
  const least = Math.max(...l.map((x) => x.w)), w = WIDE.find((x) => x >= least) ?? least, n = w > SHORT ? l.length : BESIDE, data = new Float32Array(n * 3 * HIGH * w);
  l.forEach((x, k) => { for (let c = 0; c < 3; c++) for (let y = 0; y < HIGH; y++) data.set(x.d.subarray((c * HIGH + y) * x.w, (c * HIGH + y + 1) * x.w), (k * 3 * HIGH + c * HIGH + y) * w); });
  return { data, dims: [n, 3, HIGH, w] };
}

/** A letter, where it stands in the strip (0 to 1), and how sure it is */
export type Letter = { c: string; at: number; sure: number };
/** The second model gives for every small step the best letter and how sure it is. 0 means nothing, 1 is the first letter of the list. `wide`: how much of the block the line fills. */
export function lettersOf(best: ArrayLike<number>, sure: ArrayLike<number>, letters: string[], wide = 1): Letter[] {
  const out: Letter[] = [], steps = best.length; let last = 0, sum = 0, n = 0;
  for (let t = 0; t < steps; t++) {
    const b = Math.round(best[t]!), l = out.at(-1);
    if (b && b === last && l) { l.sure = Math.max(l.sure, sure[t]!); sum += t; n++; l.at = (sum / n + 0.5) / steps / wide; }
    else if (b) { sum = t; n = 1; out.push({ c: letters[b - 1] ?? ' ', at: (t + 0.5) / steps / wide, sure: sure[t]! }); }
    last = b;
  }
  return out;
}

/** Letters that look like another one. A wrong one here is a wrong date, so more is asked of them. */
const TWINS = /[0OoQD1lI|i75S8B36G2Z9g4]/;
/** The words of one line, each with its place. A letter that could well be another one is marked. */
export function wordsIn(line: Letter[], s: Strip, page: number, down?: 'left' | 'right'): Word[] {
  const len = down ? s.h : s.w, high = down ? s.w : s.h, size = high / 1.42;
  const gaps = line.slice(1).map((l, k) => (l.at - line[k]!.at) * len), usual = median(gaps) || size * 0.5;
  const cutAt = (wide: number) => { const out: Letter[][] = []; let open: Letter[] = []; line.forEach((l, k) => { if (l.c === ' ' || l.c === '\u3000') { if (open.length) out.push(open); open = []; return; } if (open.length && gaps[k - 1]! > wide) { out.push(open); open = []; } open.push(l); }); if (open.length) out.push(open); return out; };
  let words = cutAt(Math.max(1.5 * size, 3 * usual));
  if (words.length && line.length / words.length > 10) words = cutAt(1.6 * usual); // narrow handwriting: the model does not see the gaps, but they are there
  words = words.flatMap((l) => (l.length > 1 && /[-–]/.test(l.at(-1)!.c) && /\d/.test(l.at(-2)!.c) ? [l.slice(0, -1), l.slice(-1)] : [l])); // "14:00-" is a time and a dash
  /** How wide a gap has to be here: "12Jan" is two words soon, "B204" hardly ever */
  const least = (p: string, q: string) => (/\d/.test(p) && /\p{L}/u.test(q)) || (/\p{Ll}/u.test(p) && /\d/.test(q)) || /[,;]/.test(p) ? 1.6 : /\p{Lu}/u.test(p) && /\d/.test(q) ? 2.1 : Infinity;
  words = words.flatMap((l) => l.reduce<Letter[][]>((out, q, k) => { if (k && (q.at - l[k - 1]!.at) * len > least(l[k - 1]!.c, q.c) * usual) out.push([q]); else out.at(-1)!.push(q); return out; }, [[]]));
  // a round letter between digits is a zero, but it stays marked
  for (const l of words) if (l.length > 2 && l.every((q, k) => /\d/.test(q.c) || (/[oO]/.test(q.c) && k > 0))) for (const q of l) if (/[oO]/.test(q.c)) { q.c = '0'; q.sure = Math.min(q.sure, 0.6); }
  return words.map((l): Word => {
    const half = Math.min(usual, size) / 2, x0 = Math.max(0, l[0]!.at * len - half), x1 = Math.min(len, l.at(-1)!.at * len + half), mid = (x0 + x1) / 2 - len / 2, a = s.a + (down === 'left' ? -Math.PI / 2 : down === 'right' ? Math.PI / 2 : 0), sink = s.bend * (0.5 - 4 * (mid / len) ** 2), cx = s.cx + mid * Math.cos(a) - sink * Math.sin(a), cy = s.cy + mid * Math.sin(a) + sink * Math.cos(a), wide = x1 - x0;
    const odd = l.flatMap((q, k) => (q.sure < (TWINS.test(q.c) ? 0.85 : 0.72) ? [k] : []));
    return { t: l.map((q) => q.c).join(''), ...(down ? { x: cx - size / 2, y: cy - wide / 2, w: size, h: wide, turned: true as const } : { x: cx - wide / 2, y: cy - size / 2, w: wide, h: size }), page, by: 'ocr', sure: Math.min(...l.map((q) => q.sure)), ...(odd.length && { odd }) };
  });
}
/** Too many letters are only guessed: it is handwriting, or there is nothing to read */
export const poor = (s: Sheet): boolean => { const n = s.words.reduce((k, w) => k + w.t.length, 0), odd = s.words.reduce((k, w) => k + (w.odd?.length ?? 0), 0); return n < 3 || odd > 0.14 * n; };
/** What was read in a picture inside a page, put where the picture is */
export const placed = (s: Sheet, box: Box): Pick<Sheet, 'words' | 'rules'> => { const kx = box.w / s.w, ky = box.h / s.h, put = (b: Box): Box => ({ x: box.x + b.x * kx, y: box.y + b.y * ky, w: b.w * kx, h: b.h * ky }); return { words: s.words.map((w) => ({ ...w, ...put(w), ...(w.seen && { seen: put(w.seen) }) })), rules: s.rules.map((r) => ({ x1: box.x + r.x1 * kx, x2: box.x + r.x2 * kx, y1: box.y + r.y1 * ky, y2: box.y + r.y2 * ky })) }; };
/** A page that is bent or still leans a little: the lines themselves tell how. Gives for every place how far it hangs below where it would be on a flat page. */
export function hangOf(strips: Strip[], w: number, h: number): (x: number, y: number) => number {
  const N = 7, terms = (X: number, Y: number) => [1, X, X * X, X ** 3, Y, X * Y, Y * Y], A = Array.from({ length: N }, (_, r) => Array.from({ length: N + 1 }, (_, c) => (r === c ? (r ? 0.03 : 0.001) : 0)));
  for (const s of strips) if (s.w > 3 * s.h && Math.abs(s.a) < 0.4) for (const u of [-0.35, 0, 0.35]) { const t = terms(((s.cx + u * s.w) / w) * 2 - 1, (s.cy / h) * 2 - 1), slope = Math.tan(s.a) - (8 * u * s.bend) / s.w, k = (s.w / w) ** 2; for (let r = 0; r < N; r++) { for (let c = 0; c < N; c++) A[r]![c]! += k * t[r]! * t[c]!; A[r]![N]! += k * t[r]! * slope; } }
  for (let r = 0; r < N; r++) for (let q = 0; q < N; q++) if (q !== r) { const f = A[q]![r]! / A[r]![r]!; for (let c = r; c <= N; c++) A[q]![c]! -= f * A[r]![c]!; }
  const [a, b, c, d, e, f, g] = A.map((l, r) => l[N]! / l[r]!) as [number, number, number, number, number, number, number];
  return (x, y) => { const X = (x / w) * 2 - 1, Y = (y / h) * 2 - 1; return (w / 2) * X * (a + (b * X) / 2 + (c * X * X) / 3 + (d * X ** 3) / 4 + Y * (e + (f * X) / 2 + g * Y)); };
}
/** A photo becomes a page like any other. Its sizes are the ones of a sheet of paper. */
export function sheetFrom(page: number, w: number, h: number, words: Word[], rules: Rule[], hang: (x: number, y: number) => number = () => 0): Sheet {
  const k = 842 / Math.max(w, h);
  return { page, w: w * k, h: h * k, words: words.map((q) => { const b = { x: q.x * k, y: q.y * k, w: q.w * k, h: q.h * k }, off = hang(q.x + q.w / 2, q.y + q.h / 2) * k; return { ...q, ...b, y: b.y - off, ...(Math.abs(off) > 1 && { seen: b }) }; }), rules: rules.map((r) => { const flat = r.x2 - r.x1 > r.y2 - r.y1, mid = hang((r.x1 + r.x2) / 2, r.y1), up = flat ? mid : hang(r.x1, r.y1), low = flat ? mid : hang(r.x1, r.y2); return { x1: r.x1 * k, x2: r.x2 * k, y1: (r.y1 - up) * k, y2: (r.y2 - low) * k }; }), holes: [] };
}
