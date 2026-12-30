import { DAY_NAMES, dayOf } from './table.ts';
import { READERS, SURE } from './word.ts';
import type { Leaf, Span } from './write.ts';

// Doubtful places (6.20): which pieces of a page a second reader should look at, and what counts when the two do not agree.

/** From, to (places in the text), and where it is on its page, in thousandths */
export type Ask = { at: number; to: number; x: number; y: number; w: number; h: number };
const NAMES = /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|mon|tue|wed|thu|fri|sat|sun)[a-z]*\b/i, OCR = READERS.indexOf('ocr'), AI = READERS.indexOf('ai');
/** A date, a time, a room or a code. A wrong one is worse than a wrong word. */
export const weighty = (t: string) => /\d/.test(t) || NAMES.test(t);
/** A word one has to look at */
export const doubtful = (s: Span) => s[8]! < SURE * 100;

/** The lines that should be read again, the ones with dates and numbers first. Whole lines, because a word alone is harder to read. */
export function asksOf({ text, from }: Leaf, most = 24): Ask[] {
  const runs: Span[][] = [];
  for (const s of from) {
    const last = runs.at(-1)?.at(-1);
    if (last && s[7] === OCR && last[7] === OCR && s[2] === last[2] && !/[|\n]/.test(text.slice(last[1], s[0])) && Math.abs(s[4]! + s[6]! / 2 - last[4]! - last[6]! / 2) < 0.6 * Math.min(s[6]!, last[6]!) && s[3]! >= last[3]!) runs.at(-1)!.push(s); else runs.push([s]);
  }
  const need = (r: Span[]) => (r.some((s) => s[7] === OCR && doubtful(s) && weighty(text.slice(s[0], s[1]))) ? 2 : r.some((s) => s[7] === OCR && s[8]! < 55 && s[1]! - s[0]! > 2) ? 1 : 0);
  return runs.map((r) => ({ r, n: need(r) })).filter((x) => x.n).sort((a, b) => b.n - a.n).slice(0, most).map(({ r }) => { const x = Math.min(...r.map((s) => s[3]!)), y = Math.min(...r.map((s) => s[4]!)); return { at: r[0]![0]!, to: r.at(-1)![1]!, x, y, w: Math.max(...r.map((s) => s[3]! + s[5]!)) - x, h: Math.max(...r.map((s) => s[4]! + s[6]!)) - y }; }).sort((a, b) => a.at - b.at);
}

const bare = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''), numbers = (t: string) => (t.match(/\d+/g) ?? []).map(Number).join(' ');
const same = (a: string, b: string) => bare(a) === bare(b) || (dayOf(a) !== null && dayOf(a) === dayOf(b));
/** Pairs of words that both have, in the same order */
function pairs(a: string[], b: string[]): Map<number, number> {
  const best = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1)), out = new Map<number, number>();
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) best[i]![j] = same(a[i]!, b[j]!) ? best[i + 1]![j + 1]! + 1 : Math.max(best[i + 1]![j]!, best[i]![j + 1]!);
  for (let i = 0, j = 0; i < a.length && j < b.length;) if (same(a[i]!, b[j]!)) out.set(i++, j++); else if (best[i + 1]![j]! >= best[i]![j + 1]!) i++; else j++;
  return out;
}
const words = (t: string) => [...t.matchAll(/\S+/g)].map((m) => ({ t: m[0], at: m.index }));

/** Puts the second reading beside the first one. Both say the same: sure. They differ: the word stays marked, and the better reader wins. */
export function settled(leaf: Leaf, answers: { at: number; to: number; text: string }[]): Leaf {
  let { text } = leaf, { from } = leaf;
  for (const a of [...answers].sort((p, q) => q.at - p.at)) { // from the end, so the places before it stay right
    const mine = from.filter((s) => s[0]! >= a.at && s[1]! <= a.to), first = mine[0], old = text.slice(a.at, a.to), said = a.text.replace(/[|\n]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!first || !said) continue;
    const spanOf = (at: number) => mine.find((s) => s[0]! <= at && s[1]! > at) ?? first;
    // a day or a time that was written anew for the timetable: only the numbers can be compared, and it is not replaced
    const made = (DAY_NAMES.includes(old) || /^\d\d:\d\d( to \d\d:\d\d)?$/.test(old)) && old !== said;
    if (made) { const ok = same(old, said) || (/\d/.test(old) && numbers(old) === numbers(said)); from = from.map((s) => (mine.includes(s) ? [...s.slice(0, 8), ok ? 97 : Math.min(s[8]!, 40)] : s)); continue; }
    const A = words(old), B = words(said), both = pairs(A.map((w) => w.t), B.map((w) => w.t)), back = new Map([...both].map(([i, j]) => [j, i])); let out = '', lastOld = 0; const spans: Span[] = [];
    B.forEach((w, j) => {
      const i = back.get(j); if (out) out += ' ';
      const at = a.at + out.length, unread = /\[\?\]/.test(w.t);
      if (i !== undefined) { const s = spanOf(a.at + A[i]!.at); out += A[i]!.t.length >= w.t.length ? A[i]!.t : w.t; spans.push([at, a.at + out.length, ...s.slice(2, 8), Math.max(s[8]!, 97)]); lastOld = i + 1; return; }
      // the two do not agree
      const next = [...both.keys()].find((q) => q >= lastOld) ?? A.length, was = lastOld < next ? A[lastOld++] : undefined, s = spanOf(a.at + (was?.at ?? A[Math.min(lastOld, A.length - 1)]!.at)), firm = !!was && s[8]! >= SURE * 100;
      const t = (unread || firm) && was ? was.t : w.t, odd = [...t].flatMap((c, k) => (was && !unread && (firm ? w.t : was.t)[k] === c ? [] : [k])).slice(0, 40);
      out += t; spans.push([at, a.at + out.length, ...s.slice(2, 7), firm || unread ? s[7]! : AI, Math.min(s[8]!, 40), ...odd.map((k) => at + k)]);
    });
    const shift = out.length - old.length, move = (s: Span): Span => [s[0]! + shift, s[1]! + shift, ...s.slice(2, 9), ...s.slice(9).map((o) => o + shift)];
    text = text.slice(0, a.at) + out + text.slice(a.to);
    from = [...from.filter((s) => s[1]! <= a.at), ...spans, ...from.filter((s) => s[0]! >= a.to).map(move)];
  }
  return { text, from };
}

/** Words with a date, a time or a number that are not sure, as they are in the text */
export const doubtsIn = ({ text, from }: Leaf): string[] => [...new Set(from.filter(doubtful).map((s) => text.slice(s[0], s[1])).filter(weighty))];
