import { z } from 'zod';
import { names } from './plan.ts';
import { dayWords, mins } from './time.ts';

// "What did I miss?" (REC-1). After some days away: what was planned and not ticked, what had its day, what was over. It blames nobody.

const day = z.iso.date();
export const Gone = z.object({
  /** The last day the user was here, and the day they came back */ from: day, to: day,
  /** The seven days before today, for the street */ days: z.array(z.object({ day, done: z.array(z.object({ id: z.uuid(), min: z.int(), scene: z.string() })), missed: z.int() })),
  /** Work that was planned in this time, or had to be done in it. `planned`: so much of it was not ticked */
  things: z.array(z.object({ id: z.uuid(), title: z.string(), exam: z.boolean(), day, minutes: z.int(), left: z.int(), planned: z.int(), done: z.boolean() })),
  /** Appointments and days that are over */ over: z.array(z.object({ id: z.uuid(), title: z.string(), day })),
});
export type Gone = z.infer<typeof Gone>;

const few = (l: string[]) => names(l.length > 4 ? [...l.slice(0, 3), `${l.length - 3} more`] : l), were = (l: unknown[]) => (l.length > 1 ? 'were' : 'was');
/** Its day has passed, and it is still open */
export const lateIn = (g: Gone, today: string) => g.things.filter((t) => !t.done && t.day < today);
export function goneWords(g: Gone, today: string): string[] {
  const passed = lateIn(g, today), late = passed.filter((t) => !t.exam), over = [...g.over, ...passed.filter((t) => t.exam)].sort((a, b) => a.day.localeCompare(b.day)), other = g.things.filter((t) => !t.done && !passed.includes(t)), time = other.reduce((s, t) => s + t.planned, 0);
  const out = [
    late.length ? `${few(late.map((t) => t.title))} ${were(late)} due in that time and ${late.length > 1 ? 'are' : 'is'} still open.` : '',
    other.length ? `${late.length ? 'Another ' : ''}${mins(time)} of work was not ticked: ${few(other.map((t) => t.title))}. I planned it again.` : '',
    over.length ? `Over by now: ${few(over.map((o) => `${o.title} ${dayWords(o.day, today)}`))}.` : '',
  ].filter(Boolean);
  return out.length ? out : ['You missed nothing. Everything is as you left it.'];
}
