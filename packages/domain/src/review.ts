import { z } from 'zod';
import { above, below } from './folders.ts';
import { addDays, dayWords, mins } from './time.ts';

// Looking back (NTF-7). Everything is counted from what was ticked and what was not. It praises nobody and blames nobody.

const day = z.iso.date();
/** Something that is finished, on the day it was finished */
export const Finished = z.object({ id: z.uuid(), title: z.string(), scene: z.string(), folder: z.uuid().nullable(), day, minutes: z.int() });
export type Finished = z.infer<typeof Finished>;
export const Review = z.object({
  /** A Monday */ from: day, days: z.array(z.object({ day, done: z.array(z.object({ id: z.uuid(), min: z.int(), scene: z.string() })), missed: z.int() })),
  /** This week last, seven before it */ weeks: z.array(z.object({ from: day, done: z.int(), missed: z.int() })),
  things: z.array(Finished), missed: z.array(z.object({ id: z.uuid(), title: z.string(), minutes: z.int() })), /** It took much longer than the first guess */ longer: z.array(z.object({ id: z.uuid(), title: z.string(), guess: z.int(), took: z.int() })),
});
export type Review = z.infer<typeof Review>;

const weekday = (d: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long' }).format(new Date(d));
/** The Monday of this day */
export const mondayOf = (d: string) => addDays(d, -((new Date(d).getUTCDay() + 6) % 7));
export function reviewWords(r: Review): string[] {
  const [before, now] = r.weeks.slice(-2), done = now?.done ?? 0, missed = now?.missed ?? 0;
  if (!done && !missed) return ['Nothing was planned and ticked off in this week.'];
  const minutes = (d: Review['days'][number]) => d.done.reduce((s, e) => s + e.min, 0), best = r.days.reduce((a, b) => (minutes(b) > minutes(a) ? b : a)), by = done - (before?.done ?? 0), days = r.days.filter((d) => minutes(d)).length;
  return [
    done ? `${mins(done)} of work done, on ${days === 1 ? weekday(best.day) : `${days} days. Most of it on ${weekday(best.day)}`}.` : 'Nothing was ticked off.',
    done && before?.done && Math.abs(by) >= 30 ? `That is ${mins(Math.abs(by))} ${by > 0 ? 'more' : 'less'} than in the week before.` : '',
    missed ? `${mins(missed)} did not happen on their day${r.missed[0] ? `, most of it ${r.missed[0].title}` : ''}.` : 'Nothing was missed.',
  ].filter(Boolean);
}
export const weekWords = (from: string, today: string) => (from === mondayOf(today) ? 'This week' : from === addDays(mondayOf(today), -7) ? 'Last week' : `The week ${dayWords(from, addDays(from, -30)).replace(/^on \w+, /, 'of ')}`);

// ---------- what the building remembers (MEM-4) ----------
export const Kept = z.object({
  /** Finished folders, and single things that were big. Each one is a plant. */
  projects: z.array(z.object({ id: z.uuid(), name: z.string(), folder: z.boolean(), day, things: z.int(), minutes: z.int() })),
  months: z.array(z.object({ /** 2026-12 */ month: z.string(), things: z.int(), minutes: z.int(), /** The one that took longest */ most: z.string() })),
});
export type Kept = z.infer<typeof Kept>;
const BIG = 180;
/** `open`: the folder of everything that is still to do. A folder is finished when at least two things in it are done and nothing is left. */
export function remember(folders: { id: string; up: string | null; name: string }[], open: (string | null)[], done: Finished[]): Kept {
  const over = new Map(folders.flatMap((f) => { const all = below(folders, f.id), mine = done.filter((d) => d.folder && all.includes(d.folder)); return mine.length > 1 && !open.some((o) => o && all.includes(o)) ? [[f.id, { all, mine }] as const] : []; }));
  const tops = folders.filter((f) => over.has(f.id) && !above(folders, f.up).some((a) => over.has(a.id))), inside = new Set(tops.flatMap((f) => over.get(f.id)!.all)), sum = (l: Finished[]) => l.reduce((s, d) => s + d.minutes, 0), months = new Map<string, Finished[]>();
  for (const d of done) months.set(d.day.slice(0, 7), [...(months.get(d.day.slice(0, 7)) ?? []), d]);
  return {
    projects: [...tops.map((f) => { const { mine } = over.get(f.id)!; return { id: f.id, name: f.name, folder: true, day: mine.map((d) => d.day).sort().at(-1)!, things: mine.length, minutes: sum(mine) }; }), ...done.filter((d) => d.minutes >= BIG && !(d.folder && inside.has(d.folder))).map((d) => ({ id: d.id, name: d.title, folder: false, day: d.day, things: 1, minutes: d.minutes }))].sort((a, b) => b.day.localeCompare(a.day)).slice(0, 60),
    months: [...months].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 24).map(([month, l]) => ({ month, things: l.length, minutes: sum(l), most: l.reduce((a, b) => (b.minutes > a.minutes ? b : a)).title })),
  };
}
