import { around, type Box, bottom, inside, median, midX, midY, right, type Rule, say, type Word } from './word.ts';

/** `rs`, `cs`: how many rows and columns it covers */
export type Cell = { r: number; c: number; rs: number; cs: number; words: Word[] };
export type Table = Box & { rows: number; cols: number; cells: Cell[]; /** Where its columns are */ xs: number[] };
/** Words beside each other without a wide gap */
export type Seg = Box & { words: Word[]; table?: Table };

const near = (l: number[], tol: number) => { const out: number[][] = []; for (const v of [...l].sort((a, b) => a - b)) { const g = out.at(-1); if (g && v - g.at(-1)! <= tol) g.push(v); else out.push([v]); } return out.map((g) => g.reduce((a, b) => a + b, 0) / g.length); };
/** Things on the same line, from top to bottom, each line from left to right */
export function rowsOf<T extends Box>(all: T[]): T[][] {
  const rows: { y: number; h: number; items: T[] }[] = [];
  for (const b of [...all].sort((p, q) => midY(p) - midY(q))) {
    const row = rows.findLast((r) => Math.abs(r.y - midY(b)) < 0.5 * Math.min(r.h, b.h));
    if (row) { row.items.push(b); row.y += (midY(b) - row.y) / row.items.length; } else rows.push({ y: midY(b), h: b.h, items: [b] });
  }
  return rows.sort((a, b) => a.y - b.y).map((r) => r.items.sort((p, q) => p.x - q.x));
}
export function segmentsOf(words: Word[]): Seg[] {
  return rowsOf(words).flatMap((row) => {
    const out: Word[][] = [];
    for (const w of row) { const last = out.at(-1)?.at(-1); if (last && w.x - right(last) < 0.95 * Math.max(w.h, last.h)) out.at(-1)!.push(w); else out.push([w]); }
    return out.map((g): Seg => { const words = joined(g); return { ...around(g), h: median(g.map((w) => w.h)), words }; });
  });
}
/** A word that the file cut into pieces is one word again */
function joined(words: Word[]): Word[] {
  const out: Word[] = [];
  for (const w of words) {
    const last = out.at(-1);
    if (last && w.by !== 'ocr' && last.by === w.by && w.x - right(last) < 0.1 * w.h && w.x - right(last) > -0.3 * w.h && Math.abs(w.h - last.h) < 0.15 * w.h) out[out.length - 1] = { ...last, ...around([last, w]), h: last.h, t: last.t + w.t, sure: Math.min(last.sure, w.sure) };
    else out.push(w);
  }
  return out;
}
const lines = (words: Word[]): Word[] => { const lying = words.filter((w) => w.turned), flat = joinedRows(words.filter((w) => !w.turned)); return [...flat, ...(lying.length > 1 && lying[0]!.y > lying[1]!.y ? lying.sort((a, b) => b.y - a.y) : lying.sort((a, b) => a.y - b.y))]; };
const joinedRows = (words: Word[]) => rowsOf(words).flatMap(joined);

/** Short pieces of the same line become one line */
function merge(all: Rule[], across: boolean): Rule[] {
  const at = (r: Rule) => (across ? r.y1 : r.x1), from = (r: Rule) => (across ? r.x1 : r.y1), to = (r: Rule) => (across ? r.x2 : r.y2), out: Rule[] = [];
  for (const g of all.sort((a, b) => at(a) - at(b)).reduce<Rule[][]>((l, r) => { if (l.length && at(r) - at(l.at(-1)![0]!) < 2.5) l.at(-1)!.push(r); else l.push([r]); return l; }, [])) {
    const y = median(g.map(at));
    let open: [number, number] | null = null; const put = () => { if (open) out.push(across ? { x1: open[0], x2: open[1], y1: y, y2: y } : { x1: y, x2: y, y1: open[0], y2: open[1] }); };
    for (const r of g.sort((a, b) => from(a) - from(b))) if (open && from(r) <= open[1] + 5) open[1] = Math.max(open[1], to(r)); else { put(); open = [from(r), to(r)]; }
    put();
  }
  return out;
}
/** Tables that are drawn with lines (6.17). Where a line is missing between two fields, they are one. */
export function gridsOf(rules: Rule[], words: Word[]): { table: Table; words: Word[] }[] {
  const T = 5, hs = merge(rules.filter((r) => r.y2 - r.y1 < 1.5), true), vs = merge(rules.filter((r) => r.x2 - r.x1 < 1.5), false), group = new Map<Rule, number>(), out: { table: Table; words: Word[] }[] = [];
  if (hs.length > 3000 || vs.length > 3000 || !hs.length || !vs.length) return [];
  hs.forEach((r, k) => group.set(r, k));
  for (const v of vs) { const hit = hs.filter((h) => v.x1 >= h.x1 - T && v.x1 <= h.x2 + T && h.y1 >= v.y1 - T && h.y1 <= v.y2 + T); if (!hit.length) continue; const to = group.get(hit[0]!)!, old = new Set(hit.map((h) => group.get(h)!)); group.set(v, to); if (old.size > 1) for (const [r, g] of group) if (old.has(g)) group.set(r, to); }
  for (const id of new Set(group.values())) {
    const mine = [...group].filter(([, g]) => g === id).map(([r]) => r), H = mine.filter((r) => hs.includes(r)), V = mine.filter((r) => vs.includes(r));
    if (!H.length || !V.length) continue;
    const xs = near([...V.map((v) => v.x1), Math.min(...H.map((r) => r.x1)), Math.max(...H.map((r) => r.x2))], T), ys = near([...H.map((r) => r.y1), Math.min(...V.map((r) => r.y1)), Math.max(...V.map((r) => r.y2))], T), R = ys.length - 1, C = xs.length - 1;
    if (R < 1 || C < 2 || R * C > 5000) continue;
    const area = { x: xs[0]!, y: ys[0]!, w: xs[C]! - xs[0]!, h: ys[R]! - ys[0]! }, mineWords = words.filter((w) => inside(area, midX(w), midY(w)));
    const wall = (r: number, c: number) => { const y = (ys[r]! + ys[r + 1]!) / 2; return V.some((v) => Math.abs(v.x1 - xs[c + 1]!) < T && v.y1 <= y && v.y2 >= y); }, floor = (r: number, c: number) => { const x = (xs[c]! + xs[c + 1]!) / 2; return H.some((h) => Math.abs(h.y1 - ys[r + 1]!) < T && h.x1 <= x && h.x2 >= x); };
    const taken = new Set<number>(), cells: Cell[] = [];
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      if (taken.has(r * C + c)) continue;
      let cs = 1, rs = 1;
      while (c + cs < C && !wall(r, c + cs - 1) && !taken.has(r * C + c + cs)) cs++;
      while (r + rs < R && Array.from({ length: cs }, (_, k) => k).every((k) => !floor(r + rs - 1, c + k))) rs++;
      for (let a = 0; a < rs; a++) for (let b = 0; b < cs; b++) taken.add((r + a) * C + c + b);
      const box = { x: xs[c]!, y: ys[r]!, w: xs[c + cs]! - xs[c]!, h: ys[r + rs]! - ys[r]! };
      cells.push({ r, c, rs, cs, words: lines(mineWords.filter((w) => inside(box, midX(w), midY(w)) && !(midX(w) === right(box)))) });
    }
    // ruled paper or a frame is not a table: words have to stand under each other in two columns
    if (cells.filter((c) => c.words.length).length < 3 || Array.from({ length: C }, (_, k) => cells.filter((c) => c.c === k && c.words.length).length).filter((n) => n > 1).length < 2) continue;
    out.push({ table: apart({ ...area, rows: R, cols: C, cells, xs }), words: mineWords });
  }
  return out;
}
/** A field of the table that holds many lines, one for each row, because only the columns were drawn */
function apart(t: Table): Table {
  for (let r = 0; r < t.rows; r++) {
    const row = t.cells.filter((c) => c.r === r), full = row.filter((c) => c.words.length), counts = full.map((c) => rowsOf(c.words)), n = counts[0]?.length ?? 0;
    if (full.length < 2 || n < 3 || row.some((c) => c.rs > 1) || counts.some((l) => l.length !== n || l.some((x, k) => Math.abs(midY(x[0]!) - midY(counts[0]![k]![0]!)) > 0.5 * x[0]!.h))) continue;
    const cells = [...t.cells.filter((c) => c.r !== r).map((c) => (c.r > r ? { ...c, r: c.r + n - 1 } : c)), ...row.flatMap((c) => { const l = rowsOf(c.words); return Array.from({ length: n }, (_, k) => ({ ...c, r: r + k, words: l[k] ?? [] })); })];
    return apart({ ...t, rows: t.rows + n - 1, cells });
  }
  return { ...t, cells: t.cells.sort((a, b) => a.r - b.r || a.c - b.c) };
}

/** A table without lines: several rows under each other whose words leave the same gaps free. `null`: it does not begin here. */
export function alignedAt(rows: Seg[][], start: number): { table: Table; end: number } | null {
  let cols: [number, number][] = [], many = 0, j = start;
  for (; j < rows.length; j++) {
    const row = rows[j]!;
    if (row.some((s) => s.table)) break;
    const h = median(row.map((s) => s.h)), gap = j > start ? Math.min(...row.map((s) => s.y)) - Math.max(...rows[j - 1]!.map(bottom)) : 0;
    if (gap > 2.4 * h) break;
    const next = [...cols, ...row.map((s): [number, number] => [s.x, right(s)])].sort((a, b) => a[0] - b[0]).reduce<[number, number][]>((l, s) => { const last = l.at(-1); if (last && s[0] <= last[1] + 0.3 * h) last[1] = Math.max(last[1], s[1]); else l.push([...s]); return l; }, []);
    if (j > start && next.length < cols.length) break;
    if (row.length === 1) { const s = row[0]!; if (gap > 0.75 * h || cols.filter(([a, b]) => s.x < b && right(s) > a).length !== 1) break; } else many++;
    cols = next;
  }
  if (cols.length < 2 || many < (cols.length > 2 ? 2 : 3) + (rows[start]![0]!.words[0]?.by === 'ocr' ? 1 : 0)) return null;
  const used = rows.slice(start, j), colOf = (s: Seg) => cols.findIndex(([a, b]) => midX(s) >= a - 1 && midX(s) <= b + 1), y = used.map((r) => median(r.map(midY))), gaps = y.slice(1).map((v, k) => v - y[k]!), least = Math.min(...gaps), most = Math.max(...gaps), wide = most > 1.25 * least ? Math.sqrt(least * most) : 0;
  const cells: Cell[] = []; let r = -1, filled = new Set<number>();
  used.forEach((row, k) => {
    const mine = new Set(row.map(colOf)), all = [...filled].every((c) => mine.has(c)) && mine.has(0); // it fills every column again, so it is a new row
    if (!k || (wide ? gaps[k - 1]! > wide || (all && filled.size > 1) : mine.has(0))) { r++; filled = mine; }
    for (const s of row) { const c = colOf(s), cell = cells.find((q) => q.r === r && q.c === c); if (cell) cell.words.push(...s.words); else cells.push({ r, c, rs: 1, cs: 1, words: [...s.words] }); }
  });
  for (let a = 0; a <= r; a++) for (let c = 0; c < cols.length; c++) if (!cells.some((q) => q.r === a && q.c === c)) cells.push({ r: a, c, rs: 1, cs: 1, words: [] });
  if (r < 1) return null;
  return { table: { ...around(used.flat()), rows: r + 1, cols: cols.length, cells: cells.sort((a, b) => a.r - b.r || a.c - b.c), xs: cols.map((c) => c[0]) }, end: j };
}

/** The table goes on: the same columns at the top of the next page. The heading that was printed again goes away. */
export function goesOn(a: Table, b: Table, width: number): Table | null {
  if (a.cols !== b.cols || a.xs.some((x, k) => Math.abs(x - b.xs[k]!) > 0.03 * width)) return null;
  const line = (t: Table, r: number) => t.cells.filter((c) => c.r === r).map((c) => say(c.words)).join('|'), again = line(a, 0) === line(b, 0) ? 1 : 0;
  return { ...a, rows: a.rows + b.rows - again, cells: [...a.cells, ...b.cells.filter((c) => c.r >= again).map((c) => ({ ...c, r: c.r + a.rows - again }))] };
}

// ---------- a timetable ----------
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY = /^\W*(sun|mon|tue|wed|thu|fri|sat)(?:day|s|sday|r|rs|rsday|nesday|urday)?\W*$/i, FREE = /^(?:free(?:period)?|(?:short|long|lunch|tea|coffee)?break|lunch|recess|nil|off|x)?$/i;
/** 0 is Sunday. The whole field has to be a day. */
export const dayOf = (t: string): number | null => { const m = DAY.exec(t); return m ? DAY_NAMES.findIndex((d) => d.toLowerCase().startsWith(m[1]!.toLowerCase())) : null; };
type Time = { h: number; m: number; half: string | undefined };
const timesIn = (t: string): Time[] => [...t.matchAll(/(?<![\d.:/])(\d{1,2})(?:[:.h](\d{2}))?(?![\d/])\s*(?:([ap])\.?\s?m\b)?/gi)].map((m) => ({ h: +m[1]!, m: +(m[2] ?? 0), half: m[3]?.toLowerCase(), has: !!(m[2] || m[3]) })).filter((x, _, all) => x.h < 24 && x.m < 60 && all.some((y) => y.has));
const clock = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
export type Lesson = { day: number; from: string; /** Only if it is written */ to: string | null; words: Word[]; dayWords: Word[]; timeWords: Word[] };
/** Days along one side and times along the other: then every field is a lesson (6.17). `null`: it is another table. */
export function weekOf(t: Table): Lesson[] | null {
  const at = (r: number, c: number) => t.cells.find((x) => r >= x.r && r < x.r + x.rs && c >= x.c && c < x.c + x.cs), words = (r: number, c: number) => at(r, c)?.words ?? [];
  const R = Array.from({ length: t.rows }, (_, k) => k), C = Array.from({ length: t.cols }, (_, k) => k);
  const top = R.slice(0, 4).find((r) => new Set(C.map((c) => dayOf(say(words(r, c))))).size > 3), side = C.slice(0, 2).find((c) => new Set(R.map((r) => dayOf(say(words(r, c))))).size > 3);
  if ((top === undefined) === (side === undefined)) return null;
  const across = side !== undefined, line = across ? side : top!, days = (across ? R : C).flatMap((k) => { const w = across ? words(k, line) : words(line, k), d = dayOf(say(w)); return d === null ? [] : [{ k, d, w }]; });
  const heads = across ? R.filter((r) => r < days[0]!.k) : C.filter((c) => c < days[0]!.k), body = (across ? C : R).filter((k) => k > line);
  // every time is later than the one before it, and that says which half of the day it is
  let before = -1; const times = new Map<number, { from: number; to: number | null; w: Word[] }>();
  for (const k of body) {
    const w = heads.map((h) => (across ? words(h, k) : words(k, h))).filter((x) => timesIn(say(x)).length).at(-1), [a, b] = timesIn(say(w ?? []));
    if (!w || !a) continue;
    const from = ((a.half ? (a.h % 12) + (a.half === 'p' ? 12 : 0) : a.h) * 60) + a.m, later = !a.half && a.h < 13 && (from <= before || (before < 0 && a.h < 7)) ? from + 720 : from;
    let to = b ? ((b.half ? (b.h % 12) + (b.half === 'p' ? 12 : 0) : b.h) * 60) + b.m : null;
    if (b?.half === 'p' && !a.half && later + 720 < to! + 1) { times.set(k, { from: later + 720, to, w }); before = later + 720; continue; }
    if (to !== null && to <= later) to += 720;
    times.set(k, { from: later, to: to !== null && to < 1440 ? to : null, w }); before = later;
  }
  if (times.size < 2 || times.size < body.length * 0.6 || [...times.values()].some((x) => x.from >= 1440)) return null;
  const done = new Set<string>(), out: Lesson[] = [];
  for (const { k, d, w: dayWords } of days) for (const b of body) {
    const cell = across ? at(k, b) : at(b, k), t0 = times.get(b);
    if (!cell || !t0 || done.has(`${d} ${cell.r} ${cell.c}`)) continue;
    done.add(`${d} ${cell.r} ${cell.c}`);
    if (FREE.test(say(cell.words).replace(/[\W_]/g, '')) || !cell.words.length) continue;
    const last = times.get((across ? cell.c + cell.cs : cell.r + cell.rs) - 1) ?? t0;
    out.push({ day: d, from: clock(t0.from), to: last.to === null ? null : clock(last.to), words: cell.words, dayWords, timeWords: last === t0 ? t0.w : [...t0.w, ...last.w] });
  }
  if (!out.length) return null;
  // the same thing twice with only a short break in between is one long lesson
  const mins = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3);
  return out.sort((a, b) => ((a.day + 6) % 7) - ((b.day + 6) % 7) || a.from.localeCompare(b.from)).reduce<Lesson[]>((l, x) => {
    const p = l.at(-1);
    if (p && p.day === x.day && p.to && x.to && say(p.words) === say(x.words) && mins(x.from) - mins(p.to) <= 20 && mins(x.from) >= mins(p.to)) l[l.length - 1] = { ...p, to: x.to, timeWords: [...p.timeWords, ...x.timeWords] }; else l.push(x);
    return l;
  }, []);
}
