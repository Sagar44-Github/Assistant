import { below } from './folders.ts';
import { type Item, names, type Plan } from './plan.ts';
import { dayWords, mins } from './time.ts';

// How a project stands (MEM-3). A project is a folder with everything below it. Every number is counted, nobody guesses.

/** What is still open in a folder and in all folders below it, the next one first */
export const openIn = (plan: Plan, id: string): Item[] => { const all = below(plan.folders, id), dated = (i: Item) => i.type !== 'later' && i.type !== 'goal'; return plan.items.filter((i) => i.folder && all.includes(i.folder) && !(i.type === 'work' && !i.left)).sort((a, b) => +!dated(a) - +!dated(b) || a.day.localeCompare(b.day)); };
export type Project = { /** 0 fine, 1 tight, 2 something does not fit */ state: 0 | 1 | 2; words: string[]; items: Item[] };

/** Empty when nothing was ever to do in it. `done`: finished things in it and below it. */
export function projectOf(plan: Plan, id: string, done: number): Project | null {
  const items = openIn(plan, id), work = items.filter((i) => i.type === 'work'), all = done + work.length;
  if (!all) return null;
  const left = work.reduce((s, i) => s + (i.left ?? 0), 0), next = work.find((i) => !i.waiting), away = work.filter((i) => i.waiting), short = plan.overflow.filter((o) => work.some((i) => i.id === o.itemId)), lack = short.reduce((s, o) => s + o.minutes, 0), tight = work.filter((i) => i.risk > 0 && !short.some((o) => o.itemId === i.id));
  const missed = work.filter((i) => plan.missed.includes(i.id)).length, today = plan.entries.filter((e) => e.day === plan.day && !e.done && work.some((i) => i.id === e.itemId)).reduce((s, e) => s + e.minutes, 0);
  return {
    items, state: lack ? 2 : tight.length ? 1 : 0,
    words: [
      work.length ? `${done} of ${all} done, ${mins(left)} to go.` : `All ${all === 1 ? 'of it' : all} done.`,
      next ? `The next end is ${dayWords(next.day, plan.day).replace(/^on /, '')}: ${next.title}.` : '',
      lack ? `${mins(lack)} find no room in time.` : tight.length ? `${tight[0]!.title} is tight.` : work.length ? 'It fits.' : '',
      today ? `${mins(today)} of it are today.` : '', missed ? 'A part of it was missed and is planned again.' : '',
      away.length ? `${names(away.map((i) => i.title))} ${away.length > 1 ? 'wait' : 'waits'} for somebody.` : '',
    ].filter(Boolean),
  };
}
