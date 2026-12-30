import { strFromU8, unzipSync } from 'fflate';
import { dayText, type Field, type Paper, paperOf, type Piece, Refused, tagsOf, timeText } from './papers.ts';

// Word, Excel and PowerPoint: a zip with a few XML files (6.21). Only the ones with words are opened. Macros, links and parts from outside are never looked at.

const MOST = 80_000_000, ONE = 40_000_000;
export type Parts = Map<string, string>;
/** The XML files in it, with a limit on what they may grow to */
export function partsOf(zip: Uint8Array): Parts {
  let sum = 0;
  const all = unzipSync(zip, { filter: (f) => { if (!/^(?:word\/document\.xml|xl\/(?:workbook|styles|sharedStrings)\.xml|xl\/worksheets\/[\w.-]+\.xml|xl\/_rels\/workbook\.xml\.rels|ppt\/presentation\.xml|ppt\/_rels\/presentation\.xml\.rels|ppt\/slides\/[\w.-]+\.xml)$/i.test(f.name)) return false; sum += f.originalSize; if (f.originalSize > ONE || sum > MOST) throw new Refused(); return true; } });
  return new Map(Object.entries(all).map(([k, v]) => [k, strFromU8(v)]));
}
const local = (n: string) => n.slice(n.indexOf(':') + 1);

export function docxOf(parts: Parts): Paper {
  const out: Piece[] = [], pars: { t: string; kind: 'head' | 'text' | 'item' }[] = [], tables: { rows: (Field & { up?: boolean })[][]; }[] = []; let skip = 0, unseen = false, hidden = '', inText = false;
  for (const g of tagsOf(parts.get('word/document.xml')!)) {
    if ('text' in g) { if (inText && !skip) { if (unseen) hidden += ` ${g.text}`; else if (pars.length) pars.at(-1)!.t += g.text; } continue; }
    const n = local('open' in g ? g.open : g.close);
    if (n === 'Fallback' || n === 'del' || n === 'moveFrom') { if (!('open' in g)) skip = Math.max(0, skip - 1); else if (!g.single) skip++; continue; }
    if (skip) continue;
    if ('close' in g) {
      if (n === 't') inText = false; else if (n === 'r') unseen = false;
      else if (n === 'p') { const p = pars.pop(), cell = tables.at(-1)?.rows.at(-1)?.at(-1); if (!p?.t.trim()) continue; if (pars.length) pars.at(-1)!.t += ` ${p.t}`; else if (cell) cell.t = `${cell.t} ${p.t}`.trim(); else out.push({ kind: p.kind, t: p.t }); }
      else if (n === 'tbl') { const t = tables.pop()!, cell = tables.at(-1)?.rows.at(-1)?.at(-1); if (cell) { cell.t = `${cell.t} ${t.rows.flat().map((f) => f.t).join(' ')}`.trim(); continue; } out.push({ kind: 'table', rows: merged(t.rows) }); }
      continue;
    }
    if (n === 'p' && !g.single) pars.push({ t: '', kind: 'text' }); else if (n === 't' && !g.single) inText = true; else if ((n === 'tab' || n === 'br' || n === 'cr') && pars.length) pars.at(-1)!.t += n === 'tab' ? ' ' : '\n';
    else if (n === 'vanish' && g.attr('w:val') !== '0' && g.attr('w:val') !== 'false') unseen = true;
    else if (n === 'pStyle' && pars.length && /^(?:heading|title|subtitle|titel|ü?berschrift)/i.test(g.attr('w:val') ?? '')) pars.at(-1)!.kind = 'head'; else if (n === 'numPr' && pars.length && pars.at(-1)!.kind === 'text') pars.at(-1)!.kind = 'item';
    else if (n === 'tbl') tables.push({ rows: [] }); else if (n === 'tr') tables.at(-1)?.rows.push([]); else if (n === 'tc') tables.at(-1)?.rows.at(-1)?.push({ t: '' });
    else if (n === 'gridSpan') { const c = tables.at(-1)?.rows.at(-1)?.at(-1); if (c) c.cs = Math.max(1, +(g.attr('w:val') ?? 1) || 1); } else if (n === 'vMerge' && g.attr('w:val') !== 'restart') { const c = tables.at(-1)?.rows.at(-1)?.at(-1); if (c) c.up = true; }
  }
  return paperOf(out, [], hidden);
}
/** Fields that say "I belong to the one above" */
function merged(rows: (Field & { up?: boolean })[][]): Field[][] {
  const above = new Map<number, Field>();
  return rows.map((r) => { let c = 0; return r.flatMap((f): Field[] => { const at = c; c += f.cs ?? 1; const top = above.get(at); if (f.up && top) { top.rs = (top.rs ?? 1) + 1; return []; } const own: Field = { t: f.t, ...(f.cs && { cs: f.cs }) }; above.set(at, own); return [own]; }); });
}

const col = (ref: string) => [...ref.replace(/\d+$/, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1, line = (ref: string) => +/\d+$/.exec(ref)![0] - 1;
/** Excel only has numbers for dates and times, and the format says which it is */
function shape(id: number, own: Map<number, string>): 'day' | 'time' | 'both' | 'span' | 'share' | null {
  if ((id >= 14 && id <= 17) || (id >= 27 && id <= 31) || (id >= 50 && id <= 58)) return 'day'; if ((id >= 18 && id <= 21) || id === 45 || id === 47) return 'time'; if (id === 22) return 'both'; if (id === 46) return 'span'; if (id === 9 || id === 10) return 'share';
  const f = (own.get(id) ?? '').split(';')[0]!.replace(/"[^"]*"|\\.|_.|\[(?!h|m|s)[^\]]*\]/gi, ''); if (/\[h+\]/i.test(f)) return 'span'; const d = /[yd]|mmm/i.test(f), t = /h|am\/pm|ss/i.test(f);
  return d && t ? 'both' : d ? 'day' : t ? 'time' : /%/.test(f) ? 'share' : null;
}
export function xlsxOf(parts: Parts): Paper {
  const list: string[] = [], own = new Map<number, string>(), kinds: ReturnType<typeof shape>[] = [], sheets: { name: string; id: string; off: boolean }[] = [], files = new Map<string, string>(), out: Piece[] = [], left: string[] = []; let since1904 = false, on = false, inXfs = false;
  for (const g of tagsOf(parts.get('xl/sharedStrings.xml') ?? '')) { if ('text' in g) { if (on) list[list.length - 1] += g.text; continue; } const n = local('open' in g ? g.open : g.close), o = 'open' in g && !g.single; if (n === 'si' && 'open' in g) list.push(''); else if (n === 't') on = o; else if (n === 'rPh') { on = false; } }
  for (const g of tagsOf(parts.get('xl/styles.xml') ?? '')) { if ('text' in g) continue; const n = local('open' in g ? g.open : g.close); if (n === 'cellXfs') inXfs = 'open' in g; else if ('open' in g && n === 'numFmt') own.set(+(g.attr('numFmtId') ?? 0), g.attr('formatCode') ?? ''); else if ('open' in g && n === 'xf' && inXfs) kinds.push(shape(+(g.attr('numFmtId') ?? 0), own)); }
  for (const g of tagsOf(parts.get('xl/workbook.xml')!)) if ('open' in g) { const n = local(g.open); if (n === 'sheet') sheets.push({ name: g.attr('name') ?? '', id: g.attr('r:id') ?? '', off: /hidden/i.test(g.attr('state') ?? '') }); else if (n === 'workbookPr') since1904 = /^(?:1|true)$/.test(g.attr('date1904') ?? ''); }
  for (const g of tagsOf(parts.get('xl/_rels/workbook.xml.rels') ?? '')) if ('open' in g && local(g.open) === 'Relationship') files.set(g.attr('Id') ?? '', (g.attr('Target') ?? '').replace(/^\/?(?:xl\/)?/, 'xl/'));
  const say = (v: string, kind: ReturnType<typeof shape>): string => {
    const x = +v; if (!v || !Number.isFinite(x)) return v;
    if (kind === 'share') return `${+(x * 100).toFixed(4)} %`; if (!kind || x < 0 || x > 200_000) return String(+x.toPrecision(12));
    const mins = Math.round((x - Math.floor(x)) * 1440), day = Math.floor(x) + (mins === 1440 ? 1 : 0), t = timeText(Math.floor((mins % 1440) / 60), mins % 60); if (kind === 'span') return `${Math.floor(Math.round(x * 1440) / 60)}:${String(Math.round(x * 1440) % 60).padStart(2, '0')}`;
    const d = new Date(Date.UTC(1899, 11, 30) + (day + (since1904 ? 1462 : day < 60 ? 1 : 0)) * 864e5), date = dayText(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); // Excel believes that 1900 had a 29 February
    return kind === 'time' || x < 1 ? t : kind === 'day' || !mins ? date : `${date} ${t}`;
  };
  let seen = 0;
  for (const s of sheets) {
    const xml = parts.get(files.get(s.id) ?? ''); if (!xml) continue;
    if (s.off) { left.push(`The hidden sheet “${s.name}” is left out.`); continue; }
    const cells = new Map<number, Map<number, string>>(), spans = new Map<string, [number, number]>(); let ref = '', type = '', style = 0, v = '', inV = false, r = -1, c = -1, dark = 0, offRow = false; const offCols: [number, number][] = [];
    for (const g of tagsOf(xml)) {
      if ('text' in g) { if (inV) v += g.text; continue; }
      const n = local('open' in g ? g.open : g.close);
      if ('close' in g) { if (n === 'v' || n === 't') inV = false; else if (n === 'c') { const t = (type === 's' ? list[+v] ?? '' : type === 'b' ? (v === '1' ? 'yes' : 'no') : type === 'e' ? '' : type === 'str' || type === 'inlineStr' || type === 'd' ? v : say(v, kinds[style] ?? null)).replace(/\s+/g, ' ').trim(); if (t) { if (offRow || offCols.some(([a, b]) => c >= a && c <= b)) dark++; else { if (++seen > 200_000) throw new Refused(); let row = cells.get(r); if (!row) cells.set(r, row = new Map()); row.set(c, t); } } } continue; }
      if (n === 'row') { r = g.attr('r') ? +g.attr('r')! - 1 : r + 1; c = -1; offRow = /^(?:1|true)$/.test(g.attr('hidden') ?? ''); } else if (n === 'col' && /^(?:1|true)$/.test(g.attr('hidden') ?? '')) offCols.push([+g.attr('min')! - 1, +g.attr('max')! - 1]);
      else if (n === 'c') { ref = g.attr('r') ?? ''; if (/^[A-Z]{1,3}\d+$/.test(ref)) { r = line(ref); c = col(ref); } else c++; type = g.attr('t') ?? 'n'; style = +(g.attr('s') ?? 0); v = ''; } else if ((n === 'v' || n === 't') && !g.single) inV = true;
      else if (n === 'mergeCell') { const [a, b] = (g.attr('ref') ?? '').split(':'); if (a && b && /\d$/.test(a) && /\d$/.test(b)) spans.set(`${line(a)} ${col(a)}`, [col(b) - col(a) + 1, line(b) - line(a) + 1]); }
    }
    if (dark) left.push(`Hidden rows or columns in “${s.name}” are left out.`);
    if (sheets.filter((x) => !x.off).length > 1 && cells.size) out.push({ kind: 'head', t: s.name });
    // an empty row ends one table and begins the next, if nothing reaches over it
    const rows = [...cells.keys()].sort((a, b) => a - b), over = (a: number, b: number) => [...spans].some(([k, [, h]]) => { const y = +k.split(' ')[0]!; return y <= a && y + h > a + 1 && y + h >= b; }), groups = rows.reduce<number[][]>((l, y) => { const p = l.at(-1)?.at(-1); if (p !== undefined && (y === p + 1 || over(p, y))) l.at(-1)!.push(y); else l.push([y]); return l; }, []);
    for (const g of groups) {
      while (g.length && cells.get(g[0]!)!.size === 1 && g.length > 1) out.push({ kind: 'head', t: [...cells.get(g.shift()!)!.values()][0]! }); // a title above it
      const from = Math.min(...g.map((y) => Math.min(...cells.get(y)!.keys()))), to = Math.min(from + 200, Math.max(...g.map((y) => Math.max(...cells.get(y)!.keys())))), all = Array.from({ length: g.at(-1)! - g[0]! + 1 }, (_, k) => g[0]! + k), covered = new Set<string>();
      out.push({ kind: 'table', rows: all.map((y) => { const row: Field[] = []; for (let x = from; x <= to; x++) { if (covered.has(`${y} ${x}`)) continue; const [cs, rs] = spans.get(`${y} ${x}`) ?? [1, 1]; if (cs * rs > 1 && cs * rs < 10_000) for (let a = 0; a < rs; a++) for (let b = 0; b < cs; b++) covered.add(`${y + a} ${x + b}`); row.push({ t: cells.get(y)?.get(x) ?? '', cs: Math.min(cs, to - x + 1), rs }); } return row; }) });
    }
  }
  return paperOf(out, left);
}

export function pptxOf(parts: Parts): Paper {
  const order: string[] = [], files = new Map<string, string>(), out: Piece[] = [], left: string[] = []; let off = 0;
  for (const g of tagsOf(parts.get('ppt/presentation.xml')!)) if ('open' in g && local(g.open) === 'sldId') order.push(g.attr('r:id') ?? '');
  for (const g of tagsOf(parts.get('ppt/_rels/presentation.xml.rels') ?? '')) if ('open' in g && local(g.open) === 'Relationship') files.set(g.attr('Id') ?? '', (g.attr('Target') ?? '').replace(/^\/?(?:ppt\/)?/, 'ppt/'));
  for (const id of order) {
    const boxes: { x: number; y: number; title: boolean; pieces: Piece[] }[] = []; let box: (typeof boxes)[0] | null = null, t: string | null = null, on = false, rows: Field[][] | null = null, skip = false, hide = false, first = true;
    for (const g of tagsOf(parts.get(files.get(id) ?? '') ?? '')) {
      if ('text' in g) { if (on && t !== null) t += g.text; continue; }
      const n = local('open' in g ? g.open : g.close);
      if ('open' in g) {
        if (n === 'sld' && /^(?:0|false)$/.test(g.attr('show') ?? '')) { hide = true; break; }
        if (n === 'sp' || n === 'graphicFrame') box = { x: 0, y: first ? 0 : 1e9, title: false, pieces: [] }; else if (n === 'ph' && box && /title/i.test(g.attr('type') ?? '')) box.title = true; else if (n === 'off' && box) { box.x = +(g.attr('x') ?? 0); box.y = +(g.attr('y') ?? 0); }
        else if (n === 'p' && !g.single) t = ''; else if (n === 't' && !g.single) on = true; else if (n === 'br' && t !== null) t += '\n'; else if (n === 'tbl') rows = []; else if (n === 'tr') rows?.push([]);
        else if (n === 'tc') { skip = !!(g.attr('hMerge') ?? g.attr('vMerge')); if (!skip) rows?.at(-1)?.push({ t: '', cs: Math.max(1, +(g.attr('gridSpan') ?? 1) || 1), rs: Math.max(1, +(g.attr('rowSpan') ?? 1) || 1) }); }
      } else if (n === 't') on = false;
      else if (n === 'p') { const cell = rows?.at(-1)?.at(-1); if (t?.trim()) { if (rows) { if (cell && !skip) cell.t = `${cell.t} ${t}`.trim(); } else box?.pieces.push({ kind: box.title ? 'head' : 'text', t }); } t = null; }
      else if (n === 'tbl') { if (rows?.length) box?.pieces.push({ kind: 'table', rows }); rows = null; } else if ((n === 'sp' || n === 'graphicFrame') && box) { if (box.pieces.length) { boxes.push(box); first = false; } box = null; }
    }
    if (hide) { off++; continue; }
    out.push(...boxes.sort((a, b) => +b.title - +a.title || a.y - b.y || a.x - b.x).flatMap((b) => b.pieces));
  }
  if (off) left.push(`${off} hidden ${off === 1 ? 'slide is' : 'slides are'} left out.`);
  return paperOf(out, left);
}
