import { alignedAt, gridsOf, rowsOf, type Seg, segmentsOf, type Table } from './table.ts';
import { around, type Box, bottom, median, midX, midY, right, say, type Sheet, type Word } from './word.ts';

export type Block = Box & ({ kind: 'head' | 'text' | 'item'; words: Word[] } | { kind: 'table'; table: Table });
const ITEM = /^(?:[•▪◦‣●○■□➢✓*–—-]|\(?(?:\d{1,2}|[a-z])[.)])$/i;

/** The size most letters have */
export const bodySize = (words: Word[]) => { const n = new Map<number, number>(); for (const w of words) if (!w.unseen) { const k = Math.round(w.h * 2) / 2; n.set(k, (n.get(k) ?? 0) + w.t.length); } return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 10; };

/** Lines of running text, not the short fields of a table */
const prose = (l: Seg[]) => { const t = l.filter((s) => !s.table); if (t.length < 3) return false; const wide = [...t.map((s) => s.w)].sort((a, b) => a - b); return median(t.map((s) => s.words.length)) >= 3 && median(wide) > 0.5 * wide[Math.floor(wide.length * 0.95)]!; };
/** Cuts a page into parts that are read one after the other: what goes across the page, then the left column, then the right one. */
function regions(all: Seg[], deep = 0): Seg[][] {
  if (all.length < 6 || deep > 5) return [all];
  const gaps = new Set(rowsOf(all).flatMap((row) => row.slice(1).map((s) => Math.round(s.x - 0.3 * s.h))));
  let best: { x: number; score: number } | null = null;
  for (const x of gaps) {
    const l = all.filter((s) => right(s) <= x + 1), r = all.filter((s) => s.x >= x - 1), cross = all.length - l.length - r.length, score = 2 * Math.min(l.length, r.length) - cross;
    if ((!best || score > best.score) && prose(l) && prose(r)) best = { x, score };
  }
  if (!best) return [all];
  const { x } = best, bands: { cols: boolean; segs: Seg[] }[] = [];
  for (const row of rowsOf(all)) { const cols = !row.some((s) => s.x < x - 1 && right(s) > x + 1), last = bands.at(-1); if (last?.cols === cols) last.segs.push(...row); else bands.push({ cols, segs: [...row] }); }
  const sides = (b: Seg[]) => [b.filter((s) => midX(s) < x), b.filter((s) => midX(s) >= x)] as const;
  const joined: typeof bands = [];
  for (const [k, b] of bands.entries()) {
    const [l, r] = sides(b.segs), last = joined.at(-1);
    if (b.cols && (!prose(l) || !prose(r))) b.cols = false;
    if (b.cols && last && !last.cols && k) while (b.segs.length) { const s = b.segs[0]!, before = last.segs.at(-1)!; if (s.y - bottom(before) > 0.6 * s.h || Math.abs(s.h - before.h) > 0.1 * s.h || b.segs.some((q) => q !== s && Math.abs(midY(q) - midY(s)) < 0.5 * s.h)) break; last.segs.push(b.segs.shift()!); } // the last short line of the text above
    if (last && !last.cols && !b.cols) last.segs.push(...b.segs); else joined.push(b);
  }
  if (!joined.some((b) => b.cols)) return [all];
  return joined.flatMap((b) => { if (!b.cols) return [b.segs]; const [l, r] = sides(b.segs); return [...regions(l, deep + 1), ...regions(r, deep + 1)]; });
}

function paragraphs(rows: Seg[][], body: number, edge: number): Block[] {
  const out: Block[] = []; let last: (Seg & { block: Block & { words: Word[] } }) | null = null;
  for (const row of rows) {
    const words = row.flatMap((s) => s.words), b = around(row), h = median(row.map((s) => s.h)), line = { ...b, y: b.y + (b.h - h) / 2, h, words }, text = say(words), ocr = words[0]!.by === 'ocr';
    const item = words.length > 1 && ITEM.test(words[0]!.t), head = !item && text.length < 130 && !/[.,;]$/.test(text) && /\p{L}/u.test(text) && (h > (ocr ? 1.3 : 1.12) * body || (words.every((w) => w.bold) && row.length === 1));
    // the next word would not have fitted into the line before, so the sentence goes on
    const flows = last && !item && head === (last.block.kind === 'head') && Math.abs(h - last.h) < (ocr ? 0.3 : 0.1) * h && line.y - bottom(last) < 0.85 * h && right(last) + words[0]!.w + 0.3 * h > edge - 0.01 * edge && line.x < last.x + 2.6 * h;
    if (flows && last) {
      const end = last.block.words.at(-1)!;
      if (/\p{L}[-\u00ad]$/u.test(end.t) && /^\p{Ll}/u.test(words[0]!.t)) last.block.words[last.block.words.length - 1] = { ...end, t: end.t.slice(0, -1) + words.shift()!.t }; // a word that was cut at the end of the line
      last.block.words.push(...words); Object.assign(last.block, around([last.block, b]));
      last = { ...line, block: last.block };
    } else { const block: Block & { words: Word[] } = { kind: item ? 'item' as const : head ? 'head' as const : 'text' as const, words, ...b }; out.push(block); last = { ...line, block }; }
  }
  return out;
}

/** The parts of a page in the order a person reads them */
export function blocksOf(sheet: Pick<Sheet, 'words' | 'rules'>, body = bodySize(sheet.words)): Block[] {
  const seen = sheet.words.filter((w) => !w.unseen), grids = gridsOf(sheet.rules, seen), taken = new Set(grids.flatMap((g) => g.words));
  const segs: Seg[] = [...segmentsOf(seen.filter((w) => !taken.has(w))), ...grids.map(({ table }) => ({ x: table.x, y: table.y, w: table.w, h: table.h, words: [], table }))];
  return regions(segs).flatMap((part) => {
    const rows = part.some((s) => s.table) ? mixed(part) : rowsOf(part), out: Block[] = [], edge = Math.max(...part.filter((s) => !s.table).map(right), 0); let plain: Seg[][] = [];
    const flush = () => { if (plain.length) out.push(...paragraphs(plain, body, edge)); plain = []; };
    for (let k = 0; k < rows.length;) {
      const table = rows[k]!.find((s) => s.table)?.table, found = table ? null : rows[k]!.length > 1 ? alignedAt(rows, k) : null;
      if (table) { flush(); out.push({ kind: 'table', table, x: table.x, y: table.y, w: table.w, h: table.h }); k++; }
      else if (found) { flush(); out.push({ kind: 'table', table: found.table, x: found.table.x, y: found.table.y, w: found.table.w, h: found.table.h }); k = found.end; }
      else plain.push(rows[k++]!);
    }
    flush();
    return out;
  });
}
/** A table is as high as many lines, so it stands alone */
const mixed = (part: Seg[]) => { const tables = part.filter((s) => s.table).map((s) => [s]); return [...rowsOf(part.filter((s) => !s.table)), ...tables].sort((a, b) => a[0]!.y - b[0]!.y); };

/** Lines that stand on every page at the top or at the bottom. The first one stays, page numbers go. */
export function withoutFrames(sheets: Sheet[]): Sheet[] {
  if (sheets.length < 3) return sheets;
  const edge = sheets.map((s) => segmentsOf(s.words.filter((w) => !w.unseen && !w.turned && (w.y < 0.1 * s.h || bottom(w) > 0.9 * s.h)))), key = (g: Seg, s: Sheet) => `${say(g.words).replace(/\d+/g, '#').toLowerCase()} ${midY(g) < s.h / 2}`, count = new Map<string, number>();
  edge.forEach((l, k) => { for (const t of new Set(l.map((g) => key(g, sheets[k]!)))) count.set(t, (count.get(t) ?? 0) + 1); });
  const kept = new Set<string>();
  return sheets.map((s, k) => {
    const gone = edge[k]!.filter((g) => { const t = key(g, s); if (count.get(t)! < Math.max(3, 0.4 * sheets.length)) return false; const number = /^\W*(?:page |seite |p\. ?)?#(?: ?(?:of|von|\/) ?#)?\W* (?:true|false)$/.test(t); if (number || kept.has(t)) return true; kept.add(t); return false; });
    const hit = (w: Word) => gone.some((g) => midX(w) >= g.x && midX(w) <= right(g) && Math.abs(midY(w) - midY(g)) < 0.5 * g.h);
    return gone.length ? { ...s, words: s.words.filter((w) => !hit(w)) } : s;
  });
}
