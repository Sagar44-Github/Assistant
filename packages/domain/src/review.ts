import { z } from 'zod';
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
