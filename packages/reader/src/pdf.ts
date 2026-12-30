import { type Box, type Rule, right, type Sheet, type Word } from './word.ts';

// Reads the drawing orders of a PDF page the way a printer does. So it knows of every letter where it stands, which color it has and what was painted over it.

type M = [number, number, number, number, number, number];
type Glyph = { unicode: string; width: number; isSpace?: boolean };
export type Font = { fontMatrix?: number[] | undefined; bold?: boolean; black?: boolean; vertical?: boolean; name?: string };
export type Orders = { fn: ArrayLike<number>; args: ArrayLike<unknown>; font(name: string): Font | undefined };
/** What stands in a form field, or in a note that was stuck on the page. In units of the file. */
export type Note = { text: string; rect: number[]; loose?: boolean };

const O = { gstate: 9, save: 10, restore: 11, transform: 12, stroke: 20, closeStroke: 21, fill: 22, eoFill: 23, fillStroke: 24, eoFillStroke: 25, closeFillStroke: 26, closeEOFillStroke: 27, beginText: 31, charSpace: 33, wordSpace: 34, hScale: 35, leading: 36, font: 37, mode: 38, rise: 39, move: 40, leadMove: 41, matrix: 42, nextLine: 43, show: 44, fillRGB: 59, formBegin: 74, formEnd: 75, groupBegin: 76, groupEnd: 77, mask: 83, image: 85, inlineImage: 86, imageRepeat: 88, path: 91, fillNone: 93 } as const;
const times = (a: M, b: ArrayLike<number>): M => [a[0] * b[0]! + a[2] * b[1]!, a[1] * b[0]! + a[3] * b[1]!, a[0] * b[2]! + a[2] * b[3]!, a[1] * b[2]! + a[3] * b[3]!, a[0] * b[4]! + a[2] * b[5]! + a[4], a[1] * b[4]! + a[3] * b[5]! + a[5]];
const spot = (m: M, x: number, y: number) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]] as const;
const color = (c: unknown): number[] => (typeof c === 'string' && c[0] === '#' ? [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)) : Array.isArray(c) || ArrayBuffer.isView(c) ? Array.from(c as ArrayLike<number>).slice(0, 3) : [0, 0, 0]);
const boxOf = (p: (readonly [number, number])[]): Box => { const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]), x = Math.min(...xs), y = Math.min(...ys); return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }; };
const LIGATURES: Record<string, string> = { 'ﬀ': 'ff', 'ﬁ': 'fi', 'ﬂ': 'fl', 'ﬃ': 'ffi', 'ﬄ': 'ffl', '\u00a0': ' ', '\u00ad': '-' };

export function sheetOf(page: number, view: ArrayLike<number>, w: number, h: number, orders: Orders, notes: Note[] = []): Sheet {
  const first = { m: Array.from(view) as M, fill: [0, 0, 0], alpha: 1, plain: true, mode: 0, font: {} as Font, size: 0, dir: 1, tm: [1, 0, 0, 1, 0, 0] as M, lx: 0, ly: 0, x: 0, y: 0, lead: 0, cs: 0, ws: 0, hs: 1, rise: 0 };
  let s = { ...first }; const stack: (typeof s)[] = [], words: (Word & { color: number[] })[] = [], rules: Rule[] = [], pictures: Box[] = [], painted: { box: Box; color: number[] }[] = []; let shapes = 0;
  type Open = { t: string; ax: number; ay: number; bx: number; by: number; ux: number; uy: number; size: number; bold: boolean; color: number[]; mode: number };
  let open: Open | null = null;
  const close = () => {
    const o = open; open = null;
    if (!o || !o.t.trim()) return;
    const flat = Math.abs(o.uy) < 0.09 && o.ux > 0, up = -0.78 * o.size, box = flat ? { x: o.ax, y: (o.ay + o.by) / 2 + up, w: o.bx - o.ax, h: o.size } : boxOf([[o.ax, o.ay], [o.bx, o.by], [o.ax + o.uy * o.size * 0.78, o.ay - o.ux * o.size * 0.78], [o.bx + o.uy * o.size * 0.78, o.by - o.ux * o.size * 0.78]]);
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2, under = painted.findLast((p) => cx >= p.box.x && cx <= right(p.box) && cy >= p.box.y && cy <= p.box.y + p.box.h)?.color ?? [255, 255, 255];
    const lost = o.mode === 3 || o.size < 2.5 || cx < 0 || cy < 0 || cx > w || cy > h || o.color.reduce((n, c, k) => n + Math.abs(c - under[k]!), 0) < 60;
    words.push({ ...box, t: o.t.trim(), page, by: 'pdf', sure: 1, ...(o.bold && { bold: true }), ...(lost && { unseen: true as const }), ...(!flat && { turned: true as const }), color: o.color });
  };
  /** What is painted later hides what was there */
  const cover = (b: Box) => { close(); for (const q of words) if (q.x + q.w / 2 > b.x && q.x + q.w / 2 < right(b) && q.y + q.h / 2 > b.y && q.y + q.h / 2 < b.y + b.h) q.unseen = true; };
  const show = (glyphs: (Glyph | number | null)[]) => {
    const T = times(s.m, s.tm), scale = s.size * (s.font.fontMatrix?.[0] ?? 0.001), hs = s.hs * s.dir, big = s.size * Math.hypot(T[2], T[3]), along = Math.hypot(T[0], T[1]) || 1, ux = (T[0] / along) * Math.sign(hs || 1), uy = (T[1] / along) * Math.sign(hs || 1);
    let x = 0;
    for (const g of glyphs) {
      if (typeof g === 'number') { x -= (g * s.size) / 1000; continue; }
      if (!g) continue;
      const wide = g.width * scale, [ax, ay] = spot(T, s.x + x * hs, s.y + s.rise), [bx, by] = spot(T, s.x + (x + wide) * hs, s.y + s.rise);
      x += wide + (g.isSpace ? s.ws : 0) + s.cs;
      const t = LIGATURES[g.unicode] ?? g.unicode;
      if (!t?.trim()) { close(); continue; }
      if (open) { // the next letter of the same word stands right behind it, on the same line and in the same size
        const dx = ax - open.bx, dy = ay - open.by, gap = dx * open.ux + dy * open.uy, off = Math.abs(dy * open.ux - dx * open.uy);
        if (gap > 0.16 * big || gap < -0.45 * big || off > 0.25 * big || Math.abs(big - open.size) > 0.2 * big || Math.abs(ux - open.ux) + Math.abs(uy - open.uy) > 0.1) close();
      }
      if (open) { open.t += t; open.bx = bx; open.by = by; }
      else open = { t, ax, ay, bx, by, ux, uy, size: big, bold: !!(s.font.bold || s.font.black || /bold|black|heavy/i.test(s.font.name ?? '')), color: s.fill, mode: s.mode };
    }
    s.x += x * hs;
  };
  const save = () => stack.push({ ...s }), restore = () => { s = stack.pop() ?? s; }, unit = () => boxOf([spot(s.m, 0, 0), spot(s.m, 1, 0), spot(s.m, 1, 1), spot(s.m, 0, 1)]);
  const move = (x: number, y: number) => { s.lx += x; s.ly += y; s.x = s.lx; s.y = s.ly; };
  const path = (op: number, data: ArrayLike<number> | null | undefined) => {
    if (!data || op === 28) return;
    const draws = op === O.stroke || op === O.closeStroke || op >= O.fillStroke, fills = op >= O.fill, pts: (readonly [number, number])[] = []; let from: readonly [number, number] = [0, 0], start = from, curved = false;
    const line = (a: readonly [number, number], b: readonly [number, number]) => { const dx = Math.abs(a[0] - b[0]), dy = Math.abs(a[1] - b[1]); if (draws && Math.max(dx, dy) > 6 && Math.min(dx, dy) < 1) rules.push({ x1: Math.min(a[0], b[0]), y1: Math.min(a[1], b[1]), x2: Math.max(a[0], b[0]), y2: Math.max(a[1], b[1]) }); };
    const flush = () => {
      if (fills && curved) shapes++;
      if (fills && pts.length > 2) {
        const b = boxOf(pts);
        if (Math.min(b.w, b.h) < 2.6 && Math.max(b.w, b.h) > 6) rules.push(b.w > b.h ? { x1: b.x, x2: right(b), y1: b.y + b.h / 2, y2: b.y + b.h / 2 } : { x1: b.x + b.w / 2, x2: b.x + b.w / 2, y1: b.y, y2: b.y + b.h });
        else if (!curved && b.w > 6 && b.h > 6 && s.alpha > 0.9 && s.plain) { cover(b); painted.push({ box: b, color: s.fill }); }
      }
      pts.length = 0; curved = false;
    };
    for (let i = 0; i < data.length;) {
      const k = data[i++]!;
      if (k === 0) { flush(); from = start = spot(s.m, data[i++]!, data[i++]!); pts.push(from); }
      else if (k === 1) { const to = spot(s.m, data[i++]!, data[i++]!); line(from, to); pts.push(from = to); }
      else if (k === 2 || k === 3) { i += k === 2 ? 4 : 2; curved = true; pts.push(from = spot(s.m, data[i++]!, data[i++]!)); }
      else if (k === 4) { line(from, start); from = start; }
      else break;
    }
    flush();
  };

  for (let k = 0; k < orders.fn.length; k++) {
    const op = orders.fn[k]!, a = (orders.args[k] ?? []) as never[];
    switch (op) {
      case O.save: save(); break;
      case O.restore: close(); restore(); break;
      case O.transform: s.m = times(s.m, a as ArrayLike<number>); break;
      case O.formBegin: save(); if (a[0]) s.m = times(s.m, a[0]); break;
      case O.groupBegin: save(); { const group = a[0] as unknown as { matrix?: number[] } | undefined; if (group?.matrix) s.m = times(s.m, group.matrix); } break;
      case O.formEnd: case O.groupEnd: close(); restore(); break;
      case O.gstate: for (const [key, v] of (a[0] ?? []) as [string, unknown][]) { if (key === 'ca') s.alpha = +(v as number); if (key === 'BM') s.plain = v === 'source-over'; if (key === 'Font') { const [name, size] = v as [string, number]; s.font = orders.font(name) ?? {}; s.dir = size < 0 ? -1 : 1; s.size = Math.abs(size); } } break;
      case O.beginText: s.tm = [1, 0, 0, 1, 0, 0]; s.x = s.lx = s.y = s.ly = 0; break;
      case O.charSpace: s.cs = a[0]!; break;
      case O.wordSpace: s.ws = a[0]!; break;
      case O.hScale: s.hs = a[0]! / 100; break;
      case O.leading: s.lead = -a[0]!; break;
      case O.font: s.font = orders.font(a[0]!) ?? {}; s.dir = a[1]! < 0 ? -1 : 1; s.size = Math.abs(a[1]!); break;
      case O.mode: s.mode = a[0]!; break;
      case O.rise: s.rise = a[0]!; break;
      case O.move: move(a[0]!, a[1]!); break;
      case O.leadMove: s.lead = a[1]!; move(a[0]!, a[1]!); break;
      case O.matrix: s.tm = Array.from((a.length === 1 ? a[0]! : a) as ArrayLike<number>) as M; s.x = s.lx = s.y = s.ly = 0; break;
      case O.nextLine: move(0, s.lead); break;
      case O.show: show(a[0]!); break;
      case O.fillRGB: s.fill = color(a.length >= 3 ? a : a[0]); break;
      case O.fillNone: s.mode = 3; break;
      case O.image: case O.inlineImage: case O.imageRepeat: { const b = unit(); if (b.w > 20 && b.h > 12) { cover(b); pictures.push(b); painted.push({ box: b, color: [128, -999, 128] }); } break; }
      case O.mask: { const b = unit(); if (b.w > 60 && b.h > 40) pictures.push(b); break; }
      case O.path: path(a[0]!, (a[1] as unknown as (ArrayLike<number> | null)[] | undefined)?.[0]); break;
    }
  }
  close();

  const plain = words.map((q): Word => ({ t: q.t, x: q.x, y: q.y, w: q.w, h: q.h, page, by: 'pdf', sure: 1, ...(q.bold && { bold: true }), ...(q.unseen && { unseen: true as const }), ...(q.turned && { turned: true as const }) })), V = Array.from(view) as M, low: Word[] = [];
  for (const n of notes) { // fields and notes are no part of the drawing
    const b = boxOf([spot(V, n.rect[0]!, n.rect[1]!), spot(V, n.rect[2]!, n.rect[3]!)]), size = n.loose ? 11 : Math.min(12, Math.max(6, b.h * 0.7));
    (n.loose ? wrapped(n.text, 90) : n.text.split('\n')).forEach((l, row) => { let x = n.loose ? 40 : b.x + 2; const y = n.loose ? h + 12 + low.length * 0.01 + row * 14 : b.y + (b.h - size) / 2 + row * size * 1.2; for (const t of l.split(/\s+/).filter(Boolean)) { const wide = t.length * size * 0.5; (n.loose ? low : plain).push({ t, x, y, w: wide, h: size, page, by: 'pdf', sure: 1 }); x += wide + size * 0.28; } });
  }
  const seen = plain.filter((q) => !q.unseen);
  const holes = pictures.filter((b) => b.w * b.h > 0.02 * w * h && b.w > 40 && b.h > 14).filter((b) => { // a picture with words all over it is only a background
    const cells = new Set(seen.filter((q) => q.x + q.w / 2 > b.x && q.x + q.w / 2 < right(b) && q.y > b.y - 2 && q.y < b.y + b.h).map((q) => `${Math.floor(((q.x + q.w / 2 - b.x) / b.w) * 4)} ${Math.floor(((q.y + q.h / 2 - b.y) / b.h) * 10)}`));
    return cells.size < 8;
  });
  if (!seen.length && !holes.length && shapes > 3) holes.push({ x: 0, y: 0, w, h }); // the letters are drawn as shapes, so it is read like a photo
  const sheet: Sheet = { page, w, h, words: hindi([...plain, ...low]), rules, holes };
  return garbled(seen) ? { ...sheet, garbled: true } : upright(sheet);
}
const wrapped = (s: string, n: number) => s.split(/\s+/).reduce<string[]>((l, q) => { if (l.length && (l.at(-1)! + q).length < n) l[l.length - 1] += ` ${q}`; else l.push(q); return l; }, []);

/** Some files write the short i of Hindi where it is seen, in front of its letter. It belongs behind it. */
function hindi(words: Word[]): Word[] {
  if (!words.some((q) => /(?:^|[^\u0915-\u0939\u093c])\u093f[\u0915-\u0939]/u.test(q.t))) return words;
  return words.map((q) => ({ ...q, t: q.t.replace(/\u093f((?:[\u0915-\u0939]\u093c?\u094d)*[\u0915-\u0939]\u093c?)/gu, '$1\u093f') }));
}

/** A broken font gives letters that are no words at all. Codes and numbers do not count, and other scripts than ours cannot be judged this way. */
export function garbled(words: Pick<Word, 't'>[]): boolean {
  const all = words.map((q) => q.t).join(''), bad = [...all].filter((c) => /[\p{Co}\p{Cc}\p{Cn}\ufffd]/u.test(c)).length;
  if (all.length > 20 && bad > all.length * 0.08) return true;
  const latin = words.map((q) => q.t.replace(/^\P{L}+|\P{L}+$/gu, '')).filter((t) => t.length >= 4 && /^[\p{Script=Latin}\p{N}\p{S}\p{P}]+$/u.test(t));
  if (latin.length < 8) return false;
  // e, a, i, o, n, r, s and t are more than half of all letters in every language with our alphabet
  const small = latin.join('').toLowerCase().replace(/[^a-z]/g, ''), often = small.replace(/[^eaionrst]/g, '').length;
  if (small.length > 40 && often < small.length * 0.46) return true;
  const odd = latin.filter((t) => { const low = t.toLowerCase().normalize('NFD').replace(/\p{M}/gu, ''); return !/[aeiouy]/.test(low) || /[bcdfghjklmnpqrstvwxz]{6}/.test(low) || /\p{L}[\d\p{S}^_[\]\\]\p{L}/u.test(t) || (/\p{Ll}\p{Lu}/u.test(t) && t.length < 9 && !/^[\p{Lu}]?\p{Ll}+\p{Lu}\p{Ll}+$/u.test(t)); }).length;
  return odd > latin.length * 0.4;
}
/** A page that was put into the file lying on its side */
function upright(sheet: Sheet): Sheet {
  const seen = sheet.words.filter((q) => !q.unseen), lying = seen.filter((q) => q.turned);
  if (lying.length < 12 || lying.length < seen.length * 0.7) return sheet;
  const down = lying.filter((q, k) => k && q.y > lying[k - 1]!.y).length > lying.length / 2, { w, h } = sheet; // the words go downwards: turn it to the left
  const box = <T extends Box>(b: T): T => ({ ...b, ...(down ? { x: b.y, y: w - right(b) } : { x: h - b.y - b.h, y: b.x }), w: b.h, h: b.w });
  const turn = (r: Rule): Rule => { const b = box({ x: r.x1, y: r.y1, w: r.x2 - r.x1, h: r.y2 - r.y1 }); return { x1: b.x, y1: b.y, x2: right(b), y2: b.y + b.h }; };
  return { ...sheet, w: h, h: w, words: sheet.words.map((q) => { const { turned, ...rest } = box(q); return turned ? rest : { ...rest, turned: true }; }), rules: sheet.rules.map(turn), holes: sheet.holes.map(box) };
}
