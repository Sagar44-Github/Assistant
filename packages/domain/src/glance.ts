import { endOfPart, type Item, minuteOf, names, type Plan, type UsualDay } from './plan.ts';
import { addDays, clock, dayWords, mins, wall } from './time.ts';

// How the day looks in one glance. The message on the phone and the page say the same.

const FEW = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const count = (n: number, one: string, many: string) => `${FEW[n] ?? n} ${n === 1 ? one : many}`, cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
const byDay = (a: Item, b: Item) => a.day.localeCompare(b.day);
export function glance(p: Plan, tz: string) {
  const item = new Map(p.items.map((i) => [i.id, i])), at = (iso: string) => clock(wall(new Date(iso), tz).minute);
  const fixed = p.items.filter((i) => i.day === p.day && (i.type === 'event' || i.type === 'fixed')).sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''));
  const tasks = p.entries.filter((e) => e.day === p.day && e.kind !== 'goal').sort((a, b) => endOfPart(a, p).localeCompare(endOfPart(b, p))), open = tasks.filter((e) => !e.done), first = open.find((e) => e.by);
  const what = [...(fixed.length ? [count(fixed.length, 'fixed thing', 'fixed things')] : []), ...(open.length ? [count(open.length, 'task', 'tasks')] : [])];
  return { fixed, tasks, open, item, words: `${what.length ? `${cap(what.join(' and '))} today.` : 'Nothing has to be done today.'}${first ? ` The first one should be done by ${at(first.by!)}.` : ''}` };
}
/** What cannot make it any more, or slipped before and is on its last day now. The closest end first. Something small that is simply due today is no danger. */
export const inDanger = (p: Plan) => p.items.filter((i) => i.type === 'work' && !!i.left && (p.overflow.some((o) => o.itemId === i.id) || (i.kind !== 'task' && (i.risk === 3 || (i.risk === 2 && p.missed.includes(i.id)))))).sort(byDay);
/** What was not done on the days before, and what the app made of it. Nothing to decide here, only to know (D47). */
export function missedWords(p: Plan) {
  if (!p.missed.length) return '';
  const many = p.missed.length > 1, top = p.missed.every((id) => p.entries.some((e) => e.itemId === id && e.day === p.day && e.reason === 'CARRIED')), it = many ? 'They come' : 'It comes';
  return `${names(p.missed.map((id) => p.items.find((i) => i.id === id)?.title ?? ''))} ${many ? 'were' : 'was'} not done before today. ${top ? `${it} on top of today` : `I planned ${many ? 'them' : 'it'} again`}${p.longer ? `, so today holds ${mins(p.capacity)} instead of ${mins(p.capacity - p.longer)}` : ''}.`;
}
/** Today I ask if it is here (WAI-1) */
export const askNow = (p: Plan) => p.items.filter((i) => i.waiting && i.waiting.ask <= p.day);
/** The one thing to watch today, or nothing. The first that is true wins. */
export function watch(p: Plan) {
  const title = (id: string) => p.items.find((i) => i.id === id)?.title ?? '', none = p.overflow, tight = inDanger(p)[0], tomorrow = p.items.filter((i) => !i.weekdays && (i.type === 'event' || i.type === 'fixed') && i.day === addDays(p.day, 1));
  const [asked] = askNow(p);
  return none.length ? `${mins(none.reduce((s, o) => s + o.minutes, 0))} of ${names(none.map((o) => title(o.itemId)))} found no room.`
    : p.longer ? missedWords(p)
    : p.behind ? `You are ${mins(p.behind)} behind.`
    : tight ? `${tight.title} is at risk, it is due ${dayWords(tight.day, p.day)}.`
    : p.missed.length ? missedWords(p)
    : asked ? `${asked.title} waits for ${asked.waiting!.for}. Is it here?`
    : tomorrow.length ? `${names(tomorrow.map((i) => i.title))} ${tomorrow.length > 1 ? 'are' : 'is'} tomorrow.` : '';
}
/** What the next day has, in one line. */
export function nextDay(p: Plan, tz: string) {
  const day = addDays(p.day, 1), work = p.entries.reduce((s, e) => s + (e.day === day && e.kind !== 'goal' ? e.minutes : 0), 0), things = p.items.filter((i) => i.day === day && (i.type === 'event' || (i.type === 'fixed' && !i.weekdays)));
  return `${work ? `Tomorrow has ${mins(work)} of ${mins(p.caps[1] ?? work)}` : 'No work is planned for tomorrow'}${things.length ? `${work ? ',' : '. There is'} ${work ? 'and ' : ''}${names(things.map((i) => `${i.title}${i.at ? ` at ${clock(wall(new Date(i.at), tz).minute)}` : ''}`))}` : ''}.`;
}
/** From when a day that the user ended early is over. After midnight it still belongs to the day before. */
export const endedAt = (from: string, d: UsualDay) => minuteOf(from) + (minuteOf(from) < d.wake ? 1440 : 0);
