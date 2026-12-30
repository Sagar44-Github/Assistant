import { z } from 'zod';

// Finding something again (VEW-7). What is in the plan is found on the phone. Pages, papers and what is done are found on the server.

/** The words go in the body, because addresses end up in logs. */
export const Hunt = z.strictObject({ q: z.string().trim().min(2).max(100) });
export const Hit = z.object({ kind: z.enum(['page', 'paper', 'done']), id: z.uuid(), folder: z.uuid().nullable(), name: z.string(), /** The line it stands in */ line: z.string() });
export type Hit = z.infer<typeof Hit>;

const LITTLE = new Set('the and for with from that this what where when which who how did does have has had was were are you your about any all notes note papers paper page pages folder folders wrote written write say says said need know'.split(' '));
const flat = (s: string) => s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '');
/** The words that count. Only little words: then these. */
export function sought(q: string): string[] {
  const all = [...new Set(flat(q).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1))], real = all.filter((w) => w.length > 2 && !LITTLE.has(w));
  return (real.length ? real : all).slice(0, 8);
}
/** How many of the words are in it, and the line with most of them. Empty when only the name fits. */
export function match(words: string[], name: string, text = ''): { n: number; line: string } {
  const whole = flat(`${name}\n${text}`), n = words.filter((w) => whole.includes(w)).length;
  let line = '', best = 0;
  if (n) for (const l of text.split(/\n|(?<=[.!?]) /)) { const k = flat(l), m = words.filter((w) => k.includes(w)).length; if (m > best) { best = m; line = l.trim(); } }
  const at = Math.max(0, line.length > 160 ? flat(line).indexOf(words.find((w) => flat(line).includes(w))!) - 60 : 0);
  return { n, line: `${at ? '…' : ''}${line.slice(at, at + 160)}${line.length > at + 160 ? '…' : ''}` };
}
/** Everything with all the words, or, if nothing has them all, what has most of them. The order stays. */
export function bestOf<T>(l: { n: number; it: T }[]): T[] { const most = Math.max(1, ...l.map((x) => x.n)); return l.filter((x) => x.n === most).map((x) => x.it); }
