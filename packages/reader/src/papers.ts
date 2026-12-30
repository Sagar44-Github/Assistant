import type { Block } from './layout.ts';
import type { Cell, Table } from './table.ts';
import type { Word } from './word.ts';
import { write } from './write.ts';

// Everything that is text already ends up as the same few pieces, and they are written the same way as a page that was read (6.21).

/** A field of a table, and how many columns and rows it covers */
export type Field = { t: string; cs?: number; rs?: number };
export type Piece = { kind: 'head' | 'text' | 'item'; t: string } | { kind: 'table'; rows: Field[][] };
/** What a file says. `left`: what was not taken, for the user. `hidden`: words nobody can see in it. */
export type Paper = { text: string; left: string[]; hidden: string };
export class Refused extends Error { override name = 'Refused'; }

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], two = (n: number) => String(n).padStart(2, '0');
/** 18 January 2027 */
export const dayText = (y: number, m: number, d: number) => `${d} ${MONTHS[m - 1]} ${y}`;
export const timeText = (h: number, m: number) => `${two(h)}:${two(m)}`;

const wordsOf = (t: string): Word[] => t.split(/\s+/).filter(Boolean).map((t) => ({ t, x: 0, y: 0, w: 0, h: 0, page: 0, by: 'data', sure: 1 }));
/** Puts every field into its place, also when others reach over it */
export function tableOf(rows: Field[][]): Table {
  const taken = new Set<string>(), cells: Cell[] = []; let cols = 0;
  rows.forEach((row, r) => { let c = 0; for (const f of row) { while (taken.has(`${r} ${c}`)) c++; const cs = Math.min(f.cs ?? 1, 200), rs = Math.min(f.rs ?? 1, rows.length - r); for (let a = 0; a < rs; a++) for (let b = 0; b < cs; b++) taken.add(`${r + a} ${c + b}`); cells.push({ r, c, rs, cs, words: wordsOf(f.t) }); c += cs; } cols = Math.max(cols, c); });
  // empty rows and columns go away
  const C = Array.from({ length: cols }, (_, k) => k).filter((k) => cells.some((x) => x.words.length && x.c === k)), R = rows.map((_, k) => k).filter((k) => cells.some((x) => x.words.length && x.r === k)), before = (l: number[], k: number) => l.filter((x) => x < k).length;
  const kept = cells.flatMap((x): Cell[] => { const c = before(C, x.c), r = before(R, x.r), cs = before(C, x.c + x.cs) - c, rs = before(R, x.r + x.rs) - r; return cs && rs ? [{ ...x, c, r, cs, rs }] : []; });
  return { x: 0, y: 0, w: 0, h: 0, rows: R.length, cols: C.length, cells: kept.sort((a, b) => a.r - b.r || a.c - b.c), xs: C };
}
export function paperOf(pieces: Piece[], left: string[] = [], hidden = ''): Paper {
  const at = { x: 0, y: 0, w: 0, h: 0 }, blocks = pieces.flatMap((p): Block[] => {
    if (p.kind !== 'table') return p.t.split('\n').flatMap((t, k): Block[] => { const words = wordsOf(t); return words.length ? [{ ...at, kind: k && p.kind !== 'text' ? 'text' : p.kind, words: p.kind === 'item' && !k ? [...wordsOf('•'), ...words] : words }] : []; });
    const table = tableOf(p.rows), title = table.cells.filter((c) => c.r === 0 && c.words.length); // one field over everything is its heading
    if (table.rows > 1 && table.cols > 1 && title.length === 1 && title[0]!.rs === 1) return [{ ...at, kind: 'head', words: title[0]!.words }, { ...at, kind: 'table', table: { ...table, rows: table.rows - 1, cells: table.cells.filter((c) => c.r > 0).map((c) => ({ ...c, r: c.r - 1 })) } }];
    return table.rows > 1 && table.cols > 1 ? [{ ...at, kind: 'table', table }] : Array.from({ length: table.rows }, (_, r): Block => ({ ...at, kind: 'text', words: table.cells.filter((c) => c.r === r).flatMap((c) => c.words) }));
  });
  return { text: write(blocks, () => ({ w: 1, h: 1 })).text, left, hidden: hidden.replace(/\s+/g, ' ').trim() };
}

// ---------- the marks in web pages and office files ----------
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', bull: '•', middot: '·', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', times: '×', deg: '°', euro: '€', pound: '£', copy: '©', eacute: 'é', egrave: 'è', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß' };
/** Only the usual names and numbers. What a file defines by itself is never looked up, that would be a trap. */
export const plainOf = (s: string) => s.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(\w{2,8}));/gi, (all, d: string, x: string, n: string) => { const c = d ? +d : x ? parseInt(x, 16) : 0; return n ? NAMED[n] ?? all : c > 31 && c < 0x110000 && (c < 0xd800 || c > 0xdfff) ? String.fromCodePoint(c) : ' '; });
export type Tag = { open: string; attr(name: string): string | undefined; single: boolean } | { close: string } | { text: string };
/** One mark after the other. Comments and orders for the reader are left out. */
export function* tagsOf(s: string): Generator<Tag> {
  const mark = /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[([\s\S]*?)(?:\]\]>|$)|<!doctype[^[>]*(?:\[[\s\S]*?\]\s*)?>|<[!?][^>]*>|<\/([a-zA-Z][\w:.-]*)[^>]*>|<([a-zA-Z][\w:.-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+|<)/gi;
  for (const m of s.matchAll(mark)) {
    if (m[2]) yield { close: m[2] };
    else if (m[3]) { const a = m[4] ?? ''; yield { open: m[3], single: a.endsWith('/'), attr: (name) => { const v = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i').exec(a); return v ? plainOf(v[1] ?? v[2] ?? v[3] ?? '') : new RegExp(`(?:^|\\s)${name}(?=\\s|/|$)`, 'i').test(a) ? '' : undefined; } }; }
    else if (m[1] !== undefined) yield { text: m[1] };
    else if (m[5]) yield { text: plainOf(m[5]) };
  }
}

// ---------- a web page ----------
const SILENT = new Set(['script', 'style', 'template', 'head', 'noscript', 'svg', 'iframe', 'object', 'select', 'textarea']), EMPTY = new Set(['br', 'img', 'hr', 'input', 'meta', 'link', 'wbr', 'area', 'base', 'col', 'embed', 'source', 'track']), LINE = new Set(['p', 'div', 'section', 'article', 'header', 'footer', 'nav', 'main', 'aside', 'ul', 'ol', 'dl', 'dt', 'dd', 'blockquote', 'pre', 'figure', 'figcaption', 'address', 'form', 'fieldset', 'tr', 'body', 'html', 'center', 'hr']);
const UNSEEN = /display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*0(?:px|pt|em|%)?\s*(?:;|$)|opacity\s*:\s*0(?:\.0+)?\s*(?:;|$)|(?:left|top|text-indent)\s*:\s*-\d{3,}/i;
export function htmlOf(s: string): Paper {
  const out: Piece[] = [], open: { name: string; dark: boolean }[] = [], tables: { rows: Field[][]; deep: boolean; into: Piece[] }[] = []; let buf = '', kind: 'head' | 'text' | 'item' = 'text', hidden = '', list = out;
  const end = () => { const t = buf.replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').trim(); buf = ''; if (t) list.push({ kind, t }); kind = 'text'; }, dark = () => open.at(-1)?.dark ?? false;
  const inCell = () => tables.at(-1)?.rows.at(-1)?.at(-1);
  const cellEnd = () => { const t = tables.at(-1), c = inCell(); if (!t || !c || list === t.into) return; end(); c.t = [c.t, ...list.map((p) => (p.kind === 'table' ? p.rows.map((r) => r.map((f) => f.t).join(' ')).join(' ') : p.t))].join(' ').trim(); list = t.into; };
  for (const g of tagsOf(s)) {
    if ('text' in g) { if (!dark()) buf += g.text.replace(/\s+/g, ' '); else if (!open.some((o) => SILENT.has(o.name))) hidden += ` ${g.text}`; continue; }
    if ('close' in g) {
      const n = g.close.toLowerCase(), k = open.findLastIndex((o) => o.name === n); if (k >= 0) open.length = k;
      if (n === 'td' || n === 'th') cellEnd();
      else if (n === 'table' && tables.length) { cellEnd(); end(); const t = tables.pop()!, rows = t.rows.filter((r) => r.length); list = t.into; if (t.deep) for (const r of rows) list.push({ kind: 'text', t: r.map((f) => f.t).join(' ') }); else if (rows.length) list.push({ kind: 'table', rows }); if (tables.length) tables.at(-1)!.deep = true; }
      else if (LINE.has(n) || /^h[1-6]$/.test(n) || n === 'li') end();
      continue;
    }
    const n = g.open.toLowerCase(), off = dark() || SILENT.has(n) || g.attr('hidden') !== undefined || UNSEEN.test(g.attr('style') ?? '');
    if (n === 'br') { if (!dark()) buf += '\n'; continue; }
    if (EMPTY.has(n) || g.single) { if (n === 'hr') end(); continue; }
    open.push({ name: n, dark: off });
    if (open.length > 5000) throw new Refused();
    if (off) continue;
    if (/^h[1-6]$/.test(n)) { end(); kind = 'head'; } else if (n === 'li') { end(); kind = 'item'; } else if (n === 'table') { end(); tables.push({ rows: [], deep: false, into: list }); } else if (n === 'tr' && tables.length) { cellEnd(); end(); tables.at(-1)!.rows.push([]); }
    else if ((n === 'td' || n === 'th') && tables.length) { cellEnd(); end(); const t = tables.at(-1)!; if (!t.rows.length) t.rows.push([]); t.rows.at(-1)!.push({ t: '', cs: Math.max(1, +(g.attr('colspan') ?? 1) || 1), rs: Math.max(1, +(g.attr('rowspan') ?? 1) || 1) }); list = []; } else if (LINE.has(n)) end();
  }
  cellEnd(); end();
  return paperOf(out, [], hidden);
}

// ---------- a list with commas ----------
/** `null`: it is an ordinary text. `sure`: the file says itself that it is a table. */
export function csvOf(s: string, sure = false): Paper | null {
  const read = (by: string) => { const rows: string[][] = [[]]; let f = '', q = false; for (let k = 0; k < s.length; k++) { const c = s[k]!; if (q) { if (c === '"') { if (s[k + 1] === '"') { f += '"'; k++; } else q = false; } else f += c; } else if (c === '"' && !f.trim()) { q = true; f = ''; } else if (c === by) { rows.at(-1)!.push(f.trim()); f = ''; } else if (c === '\n') { rows.at(-1)!.push(f.trim()); f = ''; rows.push([]); } else if (c !== '\r') f += c; } rows.at(-1)!.push(f.trim()); return rows.filter((r) => r.some(Boolean)); };
  const best = [';', '\t', '|', ','].map((by) => { const rows = read(by), n = rows[0]?.length ?? 0; return { rows, n, even: rows.filter((r) => r.length === n).length / Math.max(1, rows.length), least: by === ',' || by === '|' ? 3 : 2 }; }).filter((x) => x.n > 1 && (sure ? x.even > 0.5 : x.even === 1 && x.rows.length >= x.least && x.n >= x.least)).sort((a, b) => b.n * b.even - a.n * a.even)[0];
  return best ? paperOf([{ kind: 'table', rows: best.rows.map((r) => r.map((t) => ({ t }))) }]) : null;
}
