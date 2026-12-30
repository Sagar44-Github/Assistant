import { placeOf } from './inbox.ts';
import { addDays } from './time.ts';
import type { Order } from './when.ts';

/** Messages copied or exported from WhatsApp: "[30/12, 10:05 am] Mum: bring the form tomorrow". Every message has its own day, and "tomorrow" counts from there. */
export type Copied = { text: string; /** Where a message begins, and the day it was written */ days: { at: number; day: string }[]; order: Order };

const DAY = '(\\d{1,4})[./-](\\d{1,2})(?:[./-](\\d{2,4}))?', TIME = '\\d{1,2}[:.]\\d{2}(?:[:.]\\d{2})?(?:\\s?[ap]\\.?\\s?m\\.?)?';
const HEAD = new RegExp(`^[\\u200e\\u200f]?(?:\\[${DAY},? ${TIME}\\]|\\[${TIME}, ${DAY}\\]|${DAY},? ${TIME} -) `, 'iu'), EMPTY = /^(?:[^:]{1,60}: )?[\u200e\u200f]?<[^>]*(?:omitted|attached)[^>]*>$|end-to-end encrypted/i;
const real = (y: number, m: number, d: number) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null; };

/** Null when it is any other text. The clocks at the front are gone afterwards, so nobody takes them for dates of something to do. */
export function copied(text: string, today: string): Copied | null {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).map((l) => { const m = HEAD.exec(l); return { rest: m ? l.slice(m[0].length).trim() : l, date: m && m.slice(1).filter((x) => x !== undefined).map(Number) }; });
  if (!lines[0]?.date) return null;
  const limit = addDays(today, 1), y = +today.slice(0, 4);
  /** 5/1 is 5 January or 1 May. Nobody writes in the future, and what is nearer to today is meant. */
  const as = (order: Order) => lines.map(({ date }) => {
    if (!date) return null;
    const [a, b, c] = date as [number, number, number?];
    if (a > 31) return real(a, b, c ?? 0);
    const [d, m] = order === 'day' ? [a, b] : [b, a], days = (c === undefined ? [y, y - 1] : [c < 100 ? c + 2000 : c]).map((n) => real(n, m, d));
    return days.find((x) => x && x <= limit) ?? null;
  });
  const best = (['day', 'month'] as const).map((order) => ({ order, all: as(order) })).filter(({ all }) => all.every((d, k) => d || !lines[k]!.date)).sort((a, b) => b.all.findLast(Boolean)!.localeCompare(a.all.findLast(Boolean)!))[0];
  if (!best) return null;
  let out = '';
  const days: Copied['days'] = [];
  for (const [k, { rest }] of lines.entries()) {
    if (EMPTY.test(rest)) continue;
    if (out) out += '\n';
    if (best.all[k]) days.push({ at: out.length, day: best.all[k] });
    out += rest;
  }
  return days.length ? { text: out, days, order: best.order } : null;
}
/** The day on which these words were written */
export const wroteOn = (c: Copied, quote: string): string | undefined => { const p = placeOf(c.text, quote); return p ? c.days.findLast((d) => d.at <= p.at)?.day : undefined; };
