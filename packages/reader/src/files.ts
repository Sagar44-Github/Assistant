import { calendarOf } from './calendar.ts';
import { mailOf } from './mail.ts';
import { docxOf, partsOf, pptxOf, xlsxOf } from './office.ts';
import { csvOf, htmlOf, type Paper, Refused } from './papers.ts';

/** What a file is, seen from its first bytes, never from its name */
export type Kind = 'pdf' | 'photo' | 'heic' | 'zip' | 'old' | 'rtf' | 'text';
export function kindOf(head: Uint8Array): Kind {
  const is = (at: number, ...b: number[]) => b.every((x, k) => head[at + k] === x), word = (at: number, n: number) => String.fromCharCode(...head.subarray(at, at + n));
  if (is(0, 0x25, 0x50, 0x44, 0x46)) return 'pdf';
  if (is(0, 0xff, 0xd8, 0xff) || is(0, 0x89, 0x50, 0x4e, 0x47) || (word(0, 4) === 'RIFF' && word(8, 4) === 'WEBP')) return 'photo';
  if (word(4, 4) === 'ftyp' && /^(?:hei[cxms]|hev[cx]|mif1|msf1)$/.test(word(8, 4))) return 'heic';
  if (is(0, 0x50, 0x4b, 3, 4)) return 'zip';
  if (is(0, 0xd0, 0xcf, 0x11, 0xe0)) return 'old';
  return word(0, 5) === '{\\rtf' ? 'rtf' : 'text';
}

/** The words of a file that already is text. `null`: it is none. `zone`: where the user is. */
export function fileOf(data: Uint8Array, zone: string, name = ''): Paper | null {
  if (kindOf(data) === 'zip') {
    const parts = partsOf(data);
    return parts.has('word/document.xml') ? docxOf(parts) : parts.has('xl/workbook.xml') ? xlsxOf(parts) : parts.has('ppt/presentation.xml') ? pptxOf(parts) : null;
  }
  const s = textOf(data); if (s === null) return null;
  const top = s.slice(0, 4000).trimStart();
  if (/^BEGIN:VCALENDAR/i.test(top)) return calendarOf(s, zone);
  if (/^(?:<!doctype html|<html|<head|<body|<table|<meta)/i.test(top)) return htmlOf(s);
  const head = /^(?:[\w-]+:.*(?:\r?\n[ \t]+.*)*\r?\n)+\r?\n/.exec(top)?.[0] ?? '';
  if (/^(?:from|sender):/im.test(head) && /^(?:date|message-id|mime-version|received):/im.test(head)) { let raw = ''; for (let k = 0; k < data.length; k += 8192) raw += String.fromCharCode(...data.subarray(k, k + 8192)); return mailOf(raw, zone); }
  return csvOf(s, /\.(?:csv|tsv)$/i.test(name)) ?? { text: s.trim(), left: [], hidden: '' };
}
/** `null`: it is not a text. Old programs did not write UTF-8 yet. */
function textOf(data: Uint8Array): string | null {
  const wide = data[0] === 0xff && data[1] === 0xfe ? 'utf-16le' : data[0] === 0xfe && data[1] === 0xff ? 'utf-16be' : null;
  if (wide) return new TextDecoder(wide).decode(data);
  if (data.includes(0)) return null;
  try { return new TextDecoder('utf-8', { fatal: true }).decode(data); } catch { /* an older alphabet */ }
  let odd = 0; for (const b of data) if (b < 32 && b !== 9 && b !== 10 && b !== 13) odd++;
  return odd > data.length * 0.001 ? null : new TextDecoder('windows-1252').decode(data);
}
export { Refused };
