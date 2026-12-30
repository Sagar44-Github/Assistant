import { glance, watch } from './glance.ts';
import { comesOn, ends, type Item, names, type Plan, rhythm, whyNotToday, whyToday } from './plan.ts';
import { addDays, clock, dayWords, daysBetween, longDay, mins, wall } from './time.ts';

// What the app says about the plan. Every day and every number comes from the plan (CHT-4).

const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1), open = (p: Plan, i: Item) => p.entries.filter((e) => e.itemId === i.id && !e.done), at = (iso: string, tz: string) => clock(wall(new Date(iso), tz).minute);
const on = (i: Item, d: string) => (i.type === 'event' || i.type === 'fixed') && (i.weekdays ? comesOn(i, i.day, d) : i.day === d);
const things = (p: Plan, d: string) => p.items.filter((i) => on(i, d)).sort((a, b) => (a.at?.slice(11) ?? '').localeCompare(b.at?.slice(11) ?? '')), parts = (p: Plan, d: string) => p.entries.filter((e) => e.day === d && e.kind !== 'goal').sort((a, b) => (a.by ?? '~').localeCompare(b.by ?? '~'));
const work = (p: Plan, d: string) => parts(p, d).reduce((s, e) => s + (e.done ? 0 : e.minutes), 0), room = (p: Plan, d: string) => p.caps[daysBetween(p.day, d)];

export function tellDay(p: Plan, tz: string, day: string): { text: string; rows: string[] } {
  const title = new Map(p.items.map((i) => [i.id, i.title])), w = work(p, day), c = room(p, day), rows = [
    ...things(p, day).map((i) => `${i.at && i.end ? `${at(i.at, tz)} to ${at(i.end, tz)}, ` : ''}${i.title}`),
    ...parts(p, day).map((e) => `${title.get(e.itemId)}, ${e.done ? 'done' : `${mins(e.minutes)}${e.by ? `, by ${at(e.by, tz)}` : ''}`}`)];
  if (day === p.day) return { text: [glance(p, tz).words, watch(p)].filter(Boolean).join(' '), rows };
  return { text: `${cap(dayWords(day, p.day))} ${w ? `you have ${mins(w)} of work${c === undefined ? '' : `, and room for ${mins(c)}`}.` : 'no work is planned.'}`, rows };
}
export function tellDays(p: Plan, from: string, n: number): { text: string; rows: string[] } {
  const days = Array.from({ length: n }, (_, k) => addDays(from, k)), all = days.reduce((s, d) => s + work(p, d), 0);
  return { text: `${from === p.day ? 'The next 7 days hold' : `The week from ${longDay(from)} holds`} ${all ? `${mins(all)} of work` : 'no work yet'}.`, rows: days.map((d) => { const w = work(p, d), c = room(p, d), l = things(p, d).filter((i) => !i.weekdays).map((i) => i.title); return `${cap(dayWords(d, p.day).replace(/^on /, ''))}: ${w ? `${mins(w)}${c === undefined ? '' : ` of ${mins(c)}`}` : 'no work'}${l.length ? `. ${names(l)}` : ''}`; }) };
}
export function tellWhen(p: Plan, tz: string, i: Item): string {
  const none = p.overflow.find((o) => o.itemId === i.id), days = [...new Set(open(p, i).map((e) => e.day))].sort().map((d) => dayWords(d, p.day).replace(/^on /, '')), time = i.at ? at(i.at, tz) : '';
  if (i.type === 'later') return `${i.title} has no date yet.`;
  if (i.type === 'goal') return `${i.title} comes on days with time left.`;
  if (i.type !== 'work') return `${i.title} is ${i.weekdays ? rhythm(i) : dayWords(i.day, p.day)}${time ? (i.end ? `, ${time} to ${at(i.end, tz)}` : ` at ${time}`) : ''}${i.weekdays ? ends(i) : ''}.`;
  if (!i.left) return `${i.title} is done.`;
  return [i.kind === 'exam' ? `${i.title} is ${dayWords(i.day, p.day)}${time ? ` at ${time}` : ''}.` : `${i.title} is due ${dayWords(i.day, p.day)}${time ? ` at ${time}` : ''}.`, `${mins(i.left)} to go${days.length ? `, planned for ${names(days)}` : ''}.`, none ? `${mins(none.minutes)} found no room in time.` : ''].filter(Boolean).join(' ');
}
export function tellWhy(p: Plan, tz: string, i: Item): string {
  const today = open(p, i).some((e) => e.day === p.day), not = p.notToday.find((x) => x.itemId === i.id);
  return i.type === 'work' && i.left && (today || not) ? `${i.title} is ${today ? '' : 'not '}on today. ${today ? whyToday(i, p).join(' ') : whyNotToday(not!, p)}`.trim() : tellWhen(p, tz, i);
}
