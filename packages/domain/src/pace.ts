import { z } from 'zod';

/** How long things really take the user: `times` the first guess of the app (EFF-4). area null: everything together. */
export const Pace = z.array(z.object({ area: z.string().nullable(), times: z.number(), n: z.int() }));
export type Pace = z.infer<typeof Pace>;

const FEW = 3, CALM = 5, NEW = 0.3, between = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** The oldest first. New ones count more, one odd thing changes little, and a few things change less than many (03, section 15.2). */
export function paceOf(seen: { area: string | null; guess: number; took: number }[]): Pace {
  const one = (area: string | null, l: typeof seen) => {
    const logs = l.map((x) => Math.log(between(x.took / x.guess, 0.25, 4))), mean = logs.reduce((m, x, k) => (k ? m + NEW * (x - m) : x), 0);
    return { area, times: Math.round(between(Math.exp((mean * l.length) / (l.length + CALM)), 0.5, 2.5) * 100) / 100, n: l.length };
  };
  const areas = [...new Set(seen.flatMap((x) => x.area ?? []))].map((a) => one(a, seen.filter((x) => x.area === a))).filter((x) => x.n >= FEW);
  return seen.length ? [one(null, seen), ...areas] : [];
}
/** A guess in minutes, for this user. What is known about the area counts, otherwise what is known about everything. */
export function atPace(pace: Pace, area: string | null, minutes: number) {
  const known = pace.find((p) => p.area === area) ?? pace.find((p) => p.area === null);
  return between(Math.round((minutes * (known?.times ?? 1)) / 5) * 5, 5, 6000);
}
export const paceWords = (times: number) => (times >= 1.1 ? `About ${times.toFixed(1)} times as long as I first guess` : times <= 0.9 ? `About ${Math.round((1 - times) * 20) * 5}% faster than I first guess` : 'About as long as I first guess');
