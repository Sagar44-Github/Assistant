import { type Block, blocksOf, bodySize, withoutFrames } from './layout.ts';
import { DAY_NAMES, goesOn, type Table, weekOf } from './table.ts';
import { around, READERS, say, type Sheet, SURE, type Word } from './word.ts';

/** Where a piece of the text comes from: from, to (places in the text), page, x, y, w, h (thousandths of the page), reader (its number in READERS), how sure in percent, and then the places of doubtful letters. */
export type Span = number[];
/** One page as text. A heading begins with "# ", a table is written as "| a | b |", a timetable as "Monday, 09:00 to 09:50: Maths, B204" (D45). */
export type Leaf = { text: string; from: Span[] };

export function write(blocks: Block[], size: (page: number) => { w: number; h: number }): Leaf {
  let text = ''; const from: Span[] = [];
  const span = (at: number, to: number, words: Word[], odd: number[] = []) => {
    const page = words[0]!.page, { w: W, h: H } = size(page), b = around(words.filter((w) => w.page === page).map((w) => w.seen ?? w)), sure = Math.round(Math.min(...words.map((w) => w.sure)) * 100), last = from.at(-1), part = (n: number) => Math.max(0, Math.min(1000, Math.round(n * 1000)));
    const box = [part(b.x / W), part(b.y / H), part(b.w / W), part(b.h / H)], by = READERS.indexOf(words[0]!.by);
    // sure words beside each other share one box, so a long document stays small
    if (last && !odd.length && last.length === 9 && sure >= SURE * 100 && last[8]! >= SURE * 100 && last[2] === page && last[7] === by && at - last[1]! <= 1 && Math.abs(last[4]! + last[6]! / 2 - box[1]! - box[3]! / 2) < box[3]! * 0.5 && box[0]! >= last[3]!) { last[1] = to; last[5] = box[0]! + box[2]! - last[3]!; last[8] = Math.min(last[8]!, sure); return; }
    from.push([at, to, page, ...box, by, sure, ...odd]);
  };
  const put = (words: Word[]) => words.forEach((w, k) => { if (k) text += ' '; const at = text.length; text += w.t.replace(/[|\n]/g, '/'); span(at, text.length, [w], w.odd?.slice(0, 40).map((o) => at + o)); });
  const told = (s: string, words: Word[]) => { const at = text.length; text += s; if (words.length) span(at, text.length, words); };
  const line = () => { if (text) text += '\n'; };
  const grid = (t: Table) => {
    const week = weekOf(t);
    if (week) { for (const l of week) { line(); told(DAY_NAMES[l.day]!, l.dayWords); text += ', '; told(l.to ? `${l.from} to ${l.to}` : l.from, l.timeWords); text += ': '; put(l.words); } return; }
    for (let r = 0; r < t.rows; r++) {
      const row = Array.from({ length: t.cols }, (_, c) => t.cells.find((x) => r >= x.r && r < x.r + x.rs && c === x.c)?.words ?? []);
      if (!row.some((w) => w.length)) continue;
      line(); text += '|'; for (const w of row) { text += ' '; put(w); text += w.length ? ' |' : '|'; }
    }
  };
  for (const b of blocks) {
    if (b.kind === 'table') { grid(b.table); continue; }
    line();
    if (b.kind === 'head') text += '# ';
    if (b.kind === 'item' && !/\w/.test(b.words[0]!.t)) { text += '- '; put(b.words.slice(1)); } else put(b.words);
  }
  return { text, from };
}

export type Read = { pages: Leaf[]; /** Words that are in the file, but nobody can see them. They are never used without a word about it. */ hidden: string };
/** A whole document: repeated lines go away, and a table that goes on over the page is one table. */
export function documentOf(all: Sheet[]): Read {
  const sheets = withoutFrames(all), body = bodySize(sheets.flatMap((s) => s.words)), pages = sheets.map((s) => blocksOf(s, body)), size = (n: number) => sheets.find((s) => s.page === n) ?? sheets[0]!;
  for (let k = pages.length - 1; k > 0; k--) { // from the end, so a table over many pages comes together at its first one
    const a = pages[k - 1]!.at(-1), b = pages[k]![0], one = a?.kind === 'table' && b?.kind === 'table' ? goesOn(a.table, b.table, sheets[k]!.w) : null;
    if (one && a) { (a as { table: Table }).table = one; pages[k]!.shift(); }
  }
  return { pages: pages.map((b) => write(b, size)), hidden: say(all.flatMap((s) => s.words.filter((w) => w.unseen && !s.holes.length))) };
}
