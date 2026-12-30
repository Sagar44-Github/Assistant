import { type Box, median, type Rule } from './word.ts';

// Makes a photo of a page look like a scan: finds the page, straightens it, takes the shadow away, and says if it is too bad to read (6.18). Only numbers in and numbers out.

/** Four numbers per point: red, green, blue, and one that is not used */
export type Pixels = { w: number; h: number; d: Uint8ClampedArray };
export type Gray = { w: number; h: number; d: Uint8Array };
type Spot = [number, number];
/** Upper left, upper right, lower right, lower left */
export type Quad = [Spot, Spot, Spot, Spot];

/** Smaller and without color. Ink of every color becomes dark, because the darkest of the three colors counts most. */
export function grayOf(p: Pixels, long: number): Gray {
  const k = Math.max(1, Math.max(p.w, p.h) / long), w = Math.max(1, Math.round(p.w / k)), h = Math.max(1, Math.round(p.h / k)), sum = new Float32Array(w * h), n = new Uint32Array(w * h), X = Uint32Array.from({ length: p.w }, (_, x) => Math.min(w - 1, Math.floor(x / k)));
  for (let y = 0, i = 0; y < p.h; y++) { const row = Math.min(h - 1, Math.floor(y / k)) * w; for (let x = 0; x < p.w; x++, i += 4) { const r = p.d[i]!, g = p.d[i + 1]!, b = p.d[i + 2]!, at = row + X[x]!; sum[at]! += 0.18 * r + 0.32 * g + 0.1 * b + 0.4 * Math.min(r, g, b); n[at]!++; } }
  return { w, h, d: Uint8Array.from(sum, (s, i) => Math.round(s / Math.max(1, n[i]!))) };
}
const smaller = (g: Gray, long: number): Gray => { const k = Math.max(1, Math.max(g.w, g.h) / long), w = Math.max(1, Math.round(g.w / k)), h = Math.max(1, Math.round(g.h / k)), sum = new Float32Array(w * h), n = new Uint16Array(w * h); for (let y = 0, i = 0; y < g.h; y++) { const row = Math.min(h - 1, Math.floor(y / k)) * w; for (let x = 0; x < g.w; x++, i++) { const at = row + Math.min(w - 1, Math.floor(x / k)); sum[at]! += g.d[i]!; n[at]!++; } } return { w, h, d: Uint8Array.from(sum, (s, i) => Math.round(s / Math.max(1, n[i]!))) }; };
const share = (d: ArrayLike<number>, q: number) => { const n = new Uint32Array(256); for (let i = 0; i < d.length; i++) n[d[i]!]!++; let left = q * d.length; for (let v = 0; v < 256; v++) { left -= n[v]!; if (left <= 0) return v; } return 255; };
/** The brightness that parts light and dark best */
function otsu(d: Uint8Array): number {
  const n = new Uint32Array(256); let all = 0; for (const v of d) { n[v]!++; all += v; }
  let best = 0, at = 127, low = 0, lowSum = 0;
  for (let v = 0; v < 255; v++) { low += n[v]!; lowSum += v * n[v]!; const high = d.length - low; if (!low || !high) continue; const between = low * high * (lowSum / low - (all - lowSum) / high) ** 2; if (between > best) { best = between; at = v; } }
  return at;
}
/** The largest or smallest value around every point */
function spread(g: Gray, r: number, max: boolean): Gray {
  const pass = (src: Uint8Array, step: number, lines: number, len: number, jump: number) => { const out = new Uint8Array(src.length); for (let l = 0; l < lines; l++) for (let i = 0; i < len; i++) { let v = max ? 0 : 255; for (let j = Math.max(0, i - r); j <= Math.min(len - 1, i + r); j++) { const s = src[l * jump + j * step]!; if (max ? s > v : s < v) v = s; } out[l * jump + i * step] = v; } return out; };
  return { ...g, d: pass(pass(g.d, 1, g.h, g.w, g.w), g.w, g.w, g.h, 1) };
}

/** Where the page lies in the photo. `null`: it fills the photo, or it cannot be told from the table. */
export function pageIn(small: Gray): Quad | null {
  const g = spread(spread(small, 3, true), 3, false), { w, h } = g, t = otsu(g.d); let best: { quad: Quad; score: number } | null = null;
  for (const cut of [t, t * 0.8, t * 0.62, t * 1.15]) {
    const seen = new Uint8Array(w * h); let most: number[] = [];
    for (let i = 0; i < seen.length; i++) { if (seen[i] || g.d[i]! <= cut) continue; const part = [i]; seen[i] = 1; for (let k = 0; k < part.length; k++) { const q = part[k]!, x = q % w; for (const n of [x ? q - 1 : -1, x < w - 1 ? q + 1 : -1, q - w, q + w]) if (n >= 0 && n < seen.length && !seen[n] && g.d[n]! > cut) { seen[n] = 1; part.push(n); } } if (part.length > most.length) most = part; }
    if (most.length < 0.15 * w * h) continue;
    const edge = new Map<number, [number, number]>(); for (const q of most) { const y = Math.floor(q / w), x = q % w, e = edge.get(y); if (e) { e[0] = Math.min(e[0], x); e[1] = Math.max(e[1], x); } else edge.set(y, [x, x]); }
    const quad = corners([...edge].flatMap(([y, [a, b]]): Spot[] => [[a, y], [b + 1, y], [a, y + 1], [b + 1, y + 1]])), size = quad ? area(quad) : 0;
    if (!quad || size < 0.15 * w * h) continue;
    const score = Math.min(1, most.length / size); // how well four corners describe it
    if (score > 0.9 && (!best || score * Math.sqrt(size) > best.score)) best = { quad, score: score * Math.sqrt(size) };
  }
  if (!best || best.quad.every(([x, y]) => Math.min(x, w - x) < 0.025 * w && Math.min(y, h - y) < 0.025 * h)) return null;
  return best.quad.map(([x, y]) => [x / w, y / h]) as Quad;
}
const cross = (a: Spot, b: Spot, c: Spot) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const area = (p: Spot[]) => Math.abs(p.reduce((s, [x, y], k) => { const [a, b] = p[(k + 1) % p.length]!; return s + x * b - a * y; }, 0)) / 2;
/** The outer points, one after the other */
export function hullOf(pts: Spot[]): Spot[] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = (l: Spot[]) => { const out: Spot[] = []; for (const q of l) { while (out.length > 1 && cross(out.at(-2)!, out.at(-1)!, q) <= 0) out.pop(); out.push(q); } return out.slice(0, -1); };
  return [...half(p), ...half(p.reverse())];
}
/** The four points that cover most of it */
function corners(pts: Spot[]): Quad | null {
  let hull = hullOf(pts);
  while (hull.length > 26) { let least = Infinity, at = 0; hull.forEach((q, k) => { const a = Math.abs(cross(hull.at(k - 1)!, q, hull[(k + 1) % hull.length]!)); if (a < least) { least = a; at = k; } }); hull = hull.filter((_, k) => k !== at); }
  let best = 0, quad: Spot[] | null = null; const n = hull.length;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++) { const half = Math.abs(cross(hull[a]!, hull[b]!, hull[c]!)); for (let d = c + 1; d < n; d++) { const s = half + Math.abs(cross(hull[a]!, hull[c]!, hull[d]!)); if (s > best) { best = s; quad = [hull[a]!, hull[b]!, hull[c]!, hull[d]!]; } } }
  if (!quad) return null;
  const first = quad.map((q, k) => [q[0] + q[1], k] as const).sort((a, b) => a[0] - b[0])[0]![1]; // the hull goes round the way the clock does, as the picture is seen
  return [0, 1, 2, 3].map((k) => quad[(first + k) % 4]!) as Quad;
}

/** From a place on the straight page (0 to 1) to the place in the photo */
function mapOf([p0, p1, p2, p3]: Quad): (u: number, v: number) => Spot {
  const a1 = p1[0] - p2[0], a2 = p3[0] - p2[0], b1 = p1[1] - p2[1], b2 = p3[1] - p2[1], sx = p0[0] - p1[0] + p2[0] - p3[0], sy = p0[1] - p1[1] + p2[1] - p3[1], det = a1 * b2 - a2 * b1 || 1e-9, g = (sx * b2 - a2 * sy) / det, h = (a1 * sy - sx * b1) / det;
  return (u, v) => { const n = g * u + h * v + 1; return [((p1[0] - p0[0] + g * p1[0]) * u + (p3[0] - p0[0] + h * p3[0]) * v + p0[0]) / n, ((p1[1] - p0[1] + g * p1[1]) * u + (p3[1] - p0[1] + h * p3[1]) * v + p0[1]) / n]; };
}
/** Pulls the four corners straight. `angle`: turned by so many degrees on top of it. */
export function straight(p: Pixels, quad: Quad, w: number, h: number, angle = 0): Pixels {
  const at = mapOf(quad), c = Math.cos((angle * Math.PI) / 180), s = Math.sin((angle * Math.PI) / 180), d = new Uint8ClampedArray(w * h * 4);
  // the turn moves the corners, and four corners say everything
  const q = ([[0, 0], [w, 0], [w, h], [0, h]] as Spot[]).map(([x, y]) => { const X = x - w / 2, Y = y - h / 2; return at((X * c - Y * s + w / 2) / w, (X * s + Y * c + h / 2) / h); }) as Quad, [p0, p1, p2, p3] = q;
  const a1 = p1[0] - p2[0], a2 = p3[0] - p2[0], b1 = p1[1] - p2[1], b2 = p3[1] - p2[1], sx = p0[0] - p1[0] + p2[0] - p3[0], sy = p0[1] - p1[1] + p2[1] - p3[1], det = a1 * b2 - a2 * b1 || 1e-9, G = (sx * b2 - a2 * sy) / det, H = (a1 * sy - sx * b1) / det;
  const A = p1[0] - p0[0] + G * p1[0], B = p3[0] - p0[0] + H * p3[0], D = p1[1] - p0[1] + G * p1[1], E = p3[1] - p0[1] + H * p3[1], src = p.d, W = p.w, mx = p.w - 1, my = p.h - 1;
  for (let y = 0, i = 0; y < h; y++) {
    const v = (y + 0.5) / h; let X = B * v + p0[0], Y = E * v + p0[1], N = H * v + 1; const dx = A / w, dy = D / w, dn = G / w; X += dx / 2; Y += dy / 2; N += dn / 2;
    for (let x = 0; x < w; x++, i += 4, X += dx, Y += dy, N += dn) {
      let fx = X / N - 0.5, fy = Y / N - 0.5;
      fx = fx < 0 ? 0 : fx > mx ? mx : fx; fy = fy < 0 ? 0 : fy > my ? my : fy;
      const x0 = fx | 0, y0 = fy | 0, tx = fx - x0, ty = fy - y0, a = (y0 * W + x0) * 4, b = x0 < mx ? a + 4 : a, e = y0 < my ? W * 4 : 0, k0 = (1 - tx) * (1 - ty), k1 = tx * (1 - ty), k2 = (1 - tx) * ty, k3 = tx * ty;
      d[i] = src[a]! * k0 + src[b]! * k1 + src[a + e]! * k2 + src[b + e]! * k3; d[i + 1] = src[a + 1]! * k0 + src[b + 1]! * k1 + src[a + e + 1]! * k2 + src[b + e + 1]! * k3; d[i + 2] = src[a + 2]! * k0 + src[b + 2]! * k1 + src[a + e + 2]! * k2 + src[b + e + 2]! * k3; d[i + 3] = 255;
    }
  }
  return { w, h, d };
}

/** How bright the paper itself is, in a grid. The writing is not counted. */
export function paperOf(g: Gray, cells = 48): Gray {
  const b = Math.max(4, Math.ceil(Math.max(g.w, g.h) / cells)), w = Math.ceil(g.w / b), h = Math.ceil(g.h / b), d = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v: number[] = []; for (let j = y * b; j < Math.min(g.h, (y + 1) * b); j++) for (let i = x * b; i < Math.min(g.w, (x + 1) * b); i++) v.push(g.d[j * g.w + i]!); d[y * w + x] = v.sort((p, q) => p - q)[Math.floor(v.length * 0.85)]!; }
  return spread({ w, h, d }, 1, true);
}
/** Takes the shadow away: every place is made as bright as clean paper would be */
export function evened(p: Pixels, paper: Gray): Pixels {
  const { w, h, d } = p, G = paper.d, bright = Math.max(1, share(G, 0.8)), sx = paper.w / w, sy = paper.h / h, gain = Float32Array.from(G, (v) => Math.min(4, 244 / Math.max(bright * 0.22, v))), row = new Float32Array(w);
  for (let y = 0, i = 0; y < h; y++) {
    const fy = Math.max(0, Math.min(paper.h - 1, (y + 0.5) * sy - 0.5)), y0 = fy | 0, y1 = Math.min(paper.h - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < w; x++) { const fx = Math.max(0, Math.min(paper.w - 1, (x + 0.5) * sx - 0.5)), x0 = fx | 0, x1 = Math.min(paper.w - 1, x0 + 1), tx = fx - x0; row[x] = (gain[y0 * paper.w + x0]! * (1 - tx) + gain[y0 * paper.w + x1]! * tx) * (1 - ty) + (gain[y1 * paper.w + x0]! * (1 - tx) + gain[y1 * paper.w + x1]! * tx) * ty; }
    for (let x = 0; x < w; x++, i += 4) { const k = row[x]!; d[i] = d[i]! * k; d[i + 1] = d[i + 1]! * k; d[i + 2] = d[i + 2]! * k; }
  }
  return p;
}

/** By how many degrees the lines lean. Straight lines give the sharpest change between writing and gap. */
export function leanOf(g: Gray, most = 12): number {
  const cut = Math.min(200, otsu(g.d)), xs: number[] = [], ys: number[] = [];
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) if (g.d[y * g.w + x]! < cut) { xs.push(x - g.w / 2); ys.push(y); }
  const every = Math.max(1, Math.floor(xs.length / 25_000)), score = (deg: number) => { const t = Math.tan((deg * Math.PI) / 180), off = Math.abs(t) * g.w, n = new Float32Array(Math.ceil(g.h + 2 * off) + 2); for (let k = 0; k < xs.length; k += every) n[Math.round(ys[k]! - xs[k]! * t + off)]!++; let s = 0; for (let k = 1; k < n.length; k++) s += (n[k]! - n[k - 1]!) ** 2; return s; };
  if (xs.length < 200) return 0;
  let at = 0;
  for (const [step, reach] of [[1, most], [0.2, 1], [0.05, 0.2]] as const) { let best = -1, to = at; for (let a = at - reach; a <= at + reach + 1e-9; a += step) { const s = score(a) * (1 - Math.abs(a) * 1e-4); if (s > best) { best = s; to = a; } } at = to; }
  return Math.abs(at) < 0.04 ? 0 : at;
}

/** What is wrong with a photo, said so that one can do it better. `null`: it is good enough. */
export function badly(photo: Gray, page: Quad | null): string | null {
  const paper = paperOf(photo), inPage = (x: number, y: number) => { if (!page) return true; const p: Spot = [(x + 0.5) / paper.w, (y + 0.5) / paper.h]; return page.every((a, k) => cross(a, page[(k + 1) % 4]!, p) > 0); };
  const at: { x: number; y: number; v: number }[] = []; for (let y = 0; y < paper.h; y++) for (let x = 0; x < paper.w; x++) if (inPage(x, y)) at.push({ x: x / paper.w, y: y / paper.h, v: paper.d[y * paper.w + x]! });
  if (at.length < 20) return null;
  const mid = (l: typeof at) => median(l.map((q) => q.v)), all = mid(at), xs = median(at.map((q) => q.x)), ys = median(at.map((q) => q.y));
  if (all < 62) return 'Too dark. Take it again with more light?';
  const sides = ([['on the left', (q) => q.x < xs], ['on the right', (q) => q.x > xs], ['at the top', (q) => q.y < ys], ['at the bottom', (q) => q.y > ys]] as [string, (q: { x: number; y: number }) => boolean][]).map(([name, f]) => [name, mid(at.filter(f))] as const).sort((a, b) => a[1] - b[1])[0]!;
  if (sides[1] < 48) return `Too dark ${sides[0]}. Take it again?`;
  let same = 0; for (let i = 1; i < photo.d.length; i += 3) if (photo.d[i] === photo.d[i - 1]) same++; // a screenshot is even, a photo never is
  if (same < 0.2 * photo.d.length && all < 235 && at.filter((q) => q.v >= 254).length > 0.08 * at.length) return 'The light shines on it. Take it again from the side?';
  // blurred: from paper to ink it takes many points instead of two or three
  const steep: number[] = [];
  for (let y = 2; y < photo.h - 2; y += 2) for (let x = 6; x < photo.w - 6; x++) {
    if (!inPage((x / photo.w) * paper.w, (y / photo.h) * paper.h)) continue;
    const i = y * photo.w + x, a = photo.d[i - 1]!, b = photo.d[i + 1]!; if (Math.abs(a - b) < 6) continue;
    let low = 255, high = 0; for (let k = -5; k <= 5; k++) { const v = photo.d[i + k]!; if (v < low) low = v; if (v > high) high = v; }
    if (high - low > 0.22 * high) steep.push(Math.abs(a - b) / (high - low));
  }
  const sharp = steep.length > 300 ? steep.sort((a, b) => a - b)[Math.floor(steep.length * 0.93)]! : steep.length > 20 ? 1 : 0;
  if (sharp < BLUR) return 'It is blurred. Hold the phone still and take it again?';
  if (page && page.filter(([x, y]) => x < 0.004 || x > 0.996 || y < 0.004 || y > 0.996).length > 1) return 'A corner of the page is missing. Take it again?';
  return null;
}
const BLUR = 0.42;

/** Lines that are drawn on a straightened page, from piece to piece, so they may also lean or bend a little */
export function rulesIn(g: Gray): Rule[] {
  const cut = 175, out: Rule[] = [], T = Math.max(6, Math.round(g.w / 110)), look = (across: boolean) => {
    const len = across ? g.w : g.h, high = across ? g.h : g.w, step = across ? 1 : g.w, side = across ? g.w : 1, ink = new Uint8Array(g.d.length), open: { at: number; from: number; to: number; sum: number; n: number }[] = [], done: typeof open = [];
    for (let k = 0; k < ink.length; k++) if (g.d[k]! < cut) { ink[k] = 1; if (k >= side) ink[k - side] = 1; if (k + side < ink.length) ink[k + side] = 1; } // one point wider, so a thin line that leans a little does not break
    for (let i = 0; i + T <= len; i += T) {
      const hits: number[] = [], mean = new Float32Array(high); let run = 0;
      for (let j = 0; j < high; j++) { let s = 0; for (let k = 0, q = i * step + j * side; k < T; k++, q += step) s += g.d[q]!; mean[j] = s / T; }
      for (let j = 0; j <= high; j++) {
        let dark = 0; if (j < high) for (let k = 0, q = i * step + j * side; k < T; k++, q += step) dark += ink[q]!;
        // a faint line: clearly darker than what is right above and right below, along the whole piece
        if (dark <= 0.85 * T && j > 3 && j < high - 4) { const paper = Math.min(mean[j - 4]!, mean[j + 4]!); if (mean[j]! < paper - 16) { let n = 0; for (let k = 0, q = i * step + j * side; k < T; k++, q += step) if (Math.min(g.d[q]!, g.d[q - side]!, g.d[q + side]!) < paper - 14) n++; if (n > 0.85 * T) dark = T; } }
        if (dark > 0.85 * T) run++; else { if (run >= 1 && run < 11) hits.push(j - (run + 1) / 2); run = 0; }
      }
      for (const y of hits) { const l = open.filter((o) => Math.abs(o.at - y) <= 2.5 && i - o.to <= 2 * T).sort((a, b) => Math.abs(a.at - y) - Math.abs(b.at - y))[0]; if (l && l.to < i + T) { l.at = y; l.to = i + T; l.sum += y; l.n++; } else open.push({ at: y, from: i, to: i + T, sum: y, n: 1 }); }
      for (let k = open.length - 1; k >= 0; k--) if (i - open[k]!.to > 2 * T) done.push(...open.splice(k, 1));
    }
    for (const o of [...done, ...open]) if (o.to - o.from > (across ? 0.045 * g.w : 0.016 * g.h) && o.n * T > 0.7 * (o.to - o.from)) { const y = o.sum / o.n; out.push(across ? { x1: o.from, x2: o.to, y1: y, y2: y } : { x1: y, x2: y, y1: o.from, y2: o.to }); }
  };
  look(true); look(false);
  return out;
}

export type Repaired = { page: Pixels; bad: string | null; found: boolean };
/** Everything together. `long`: how many points the longer side gets at most. `scan`: there is no table around the page. */
export function repaired(photo: Pixels, long = 2200, scan = false): Repaired {
  const mid = grayOf(photo, 1400), quad = scan ? null : pageIn(smaller(mid, 480)), bad = scan ? null : badly(mid, quad), q = (quad ?? [[0, 0], [1, 0], [1, 1], [0, 1]]).map(([x, y]) => [x * photo.w, y * photo.h]) as Quad, far = (a: Spot, b: Spot) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const W = (far(q[0], q[1]) + far(q[3], q[2])) / 2, H = (far(q[0], q[3]) + far(q[1], q[2])) / 2, k = Math.min(1.6, long / Math.max(W, H)), w = Math.max(16, Math.round(W * k)), h = Math.max(16, Math.round(H * k));
  const look = straight(photo, q, Math.round((w * 900) / Math.max(w, h)), Math.round((h * 900) / Math.max(w, h))), lean = leanOf(grayOf(evened(look, paperOf(grayOf(look, 480))), 900), quad ? 4 : 12);
  const page = straight(photo, q, w, h, lean);
  return { page: evened(page, paperOf(grayOf(page, 480))), bad, found: !!quad };
}
export const turnedBy = (p: Pixels, quarter: 1 | 2 | 3): Pixels => { const [w, h] = quarter === 2 ? [p.w, p.h] : [p.h, p.w], a = new Uint32Array(p.d.buffer, p.d.byteOffset, p.w * p.h), out = new Uint8ClampedArray(w * h * 4), b = new Uint32Array(out.buffer); for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) b[quarter === 1 ? x * w + (w - 1 - y) : quarter === 2 ? (h - 1 - y) * w + (w - 1 - x) : (h - 1 - x) * w + y] = a[y * p.w + x]!; return { w, h, d: out }; };
/** A piece of the page */
export const cutOut = (p: Pixels, b: Box): Pixels => { const x = Math.max(0, Math.floor(b.x)), y = Math.max(0, Math.floor(b.y)), w = Math.max(1, Math.min(p.w - x, Math.ceil(b.w))), h = Math.max(1, Math.min(p.h - y, Math.ceil(b.h))), d = new Uint8ClampedArray(w * h * 4); for (let r = 0; r < h; r++) d.set(p.d.subarray(((y + r) * p.w + x) * 4, ((y + r) * p.w + x + w) * 4), r * w * 4); return { w, h, d }; };
