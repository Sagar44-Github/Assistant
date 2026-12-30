import { z } from 'zod';
import { addDays, daysBetween, longDay } from './time.ts';

// What comes again (RPT-1, D51). Of something to do there is always one: when it is done, the next one is made. A birthday or a monthly date is always its next time.

export const Again = z.strictObject({ n: z.int().min(1).max(365), unit: z.enum(['day', 'week', 'month', 'year']), /** Counted from the day it was done, not from its own day */ after: z.literal(true).optional(), /** The last day it can be on */ until: z.iso.date().optional() });
export type Again = z.infer<typeof Again>;
/** `first`: the day everything is counted from, so the 31st stays the 31st after a February. `last`: the one before this. */
export type Chain = Again & { first: string; last?: string };

const DAYS = { day: 1, week: 7, month: 30, year: 365 } as const;
function step({ n, unit }: Again, from: string, k: number) {
  if (unit === 'day' || unit === 'week') return addDays(from, k * n * DAYS[unit]);
  const [y, m, d] = from.split('-').map(Number) as [number, number, number], month = m - 1 + k * n * (unit === 'year' ? 12 : 1), last = new Date(Date.UTC(y, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, month, Math.min(d, last))).toISOString().slice(0, 10);
}
/** Its first time on or after this day. When it has ended: its last time. */
export function comes(a: Chain, from: string): string {
  let k = Math.max(0, Math.floor(daysBetween(a.first, from) / (a.n * (DAYS[a.unit] + (a.unit === 'day' || a.unit === 'week' ? 0 : 1)))));
  while (step(a, a.first, k) < from && (!a.until || step(a, a.first, k + 1) <= a.until)) k++;
  return step(a, a.first, k);
}
/** The day of the next one, or null when it has ended. A month and a year are never left out, because they are mostly payments and papers. Days and weeks that are over are. */
export function nextOne(a: Chain, was: string, done: string): string | null {
  const small = a.unit === 'day' || a.unit === 'week', open = { ...a, until: undefined } as Chain, next = a.after ? step(a, done, 1) : comes(open, addDays(small && done > was ? done : was, 1)), day = next < done ? done : next;
  return a.until && day > a.until ? null : day;
}
/** So many days before its day it may be done at the earliest. Otherwise the washing would be planned again right after it was done. */
export const early = (a: Again, minutes: number) => { const all = a.n * DAYS[a.unit]; return Math.min(all - 1, Math.max(Math.min(7, Math.floor(all * 0.3)), Math.ceil(minutes / 60))); };

/** every 10 days */
export const againWords = ({ n, unit, after, until }: Again) => `every ${n === 1 ? unit : n === 2 ? `second ${unit}` : `${n} ${unit}s`}${after ? ' after it is done' : ''}${until ? `, until ${longDay(until).replace(/^\w+, /, '')}` : ''}`;
const COUNT: Record<string, number> = { second: 2, other: 2, two: 2, three: 3, third: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fourteen: 14 }, WORD: Record<string, [number, Again['unit']]> = { daily: [1, 'day'], weekly: [1, 'week'], fortnightly: [2, 'week'], monthly: [1, 'month'], quarterly: [3, 'month'], yearly: [1, 'year'], annually: [1, 'year'] };
export const EVERY = /\b(?:(?:every|each) (?:(\d{1,3}|second|other|two|three|third|four|five|six|seven|eight|nine|ten|fourteen) )?(day|week|month|year)s?|once an? (day|week|month|year)|(daily|weekly|fortnightly|monthly|quarterly|yearly|annually))\b/i;
/** "every 10 days", "monthly". Weekdays are not read here, they have their own way. */
export function againOf(words: string): Again | null {
  const m = EVERY.exec(words); if (!m) return null;
  const [n, unit] = m[4] ? WORD[m[4].toLowerCase()]! : [m[1] ? COUNT[m[1].toLowerCase()] ?? +m[1] : 1, (m[2] ?? m[3])!.toLowerCase() as Again['unit']];
  return n >= 1 && n <= 365 ? { n, unit } : null;
}
