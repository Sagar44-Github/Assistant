import { type Act, addDays, asSaid, away, type Candidate, CARE, clock, dayWords, evening, hhmm, howMuch, type Item, less, longDay, minuteOf, mins, minutesOf, type NewItem, openNow, type Choice, type Plan, said, shareOf, timeOf, wall, which, whenOf } from '@app/domain';
import { z } from 'zod';
import { candidatesOf, Found } from './read.ts';

// What the AI may say about a sentence, and what the code makes of it. The AI picks from this list and copies words. It never sees a way to change anything, and every day and number is worked out here.

const DO = ['done', 'all_done', 'progress', 'plan_on', 'change', 'remove', 'less_time', 'away', 'more_time', 'well_again', 'undo', 'show_day', 'show_week', 'why', 'when', 'too_much', 'have_time', 'open_page', 'find'] as const, copied = z.string().nullable();
export const Meant = z.strictObject({
  acts: z.array(z.strictObject({ do: z.enum(DO), thing: z.number().nullable(), or: z.number().nullable(), day: copied, until: copied, from: copied, to: copied, amount: copied, name: copied, maybe: z.boolean() })),
  add: Found.shape.things, say: copied,
});
export type Meant = z.infer<typeof Meant>;
type Said1 = Meant['acts'][number];

const MOST = 40, TITLE = 60, safe = (s: string, most: number) => s.replace(/[<>|\s]+/g, ' ').trim().slice(0, most), plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}%]+/gu, ' ').trim();
const KIND: Record<string, string> = { exam: 'exam', deadline: 'work', task: 'work that may wait', event: 'happens', fixed: 'appointment', goal: 'goal', later: 'no date yet' };
/** What the AI needs to know: today, the things with a number each, and the last lines. Never more than about 1,500 tokens (03, 11.5). */
export function around(p: Plan, tz: string, now: Date, talk: { who: 'me' | 'app'; text: string }[], text: string, notes = '') {
  const first = openNow(p), list = [...first, ...p.items.filter((i) => !first.includes(i) && (i.type !== 'work' || i.left) && (i.day >= p.day || i.type !== 'event')).sort((a, b) => a.day.localeCompare(b.day))].slice(0, MOST);
  const line = (i: Item) => { const next = p.entries.find((e) => e.itemId === i.id && !e.done); return [safe(i.title, TITLE), i.weekdays ? 'every week' : KIND[i.kind ?? i.type] ?? '', ...(i.type === 'goal' || i.type === 'later' || i.weekdays ? [] : [`${i.type === 'work' ? 'due ' : ''}${dayWords(i.day, p.day)}`]), ...(i.left ? [`${mins(i.left)} left`] : []), ...(next ? [`planned ${dayWords(next.day, p.day)}`] : [])].join(' | '); };
  return { list, text: [
    `Today is ${longDay(p.day)} ${p.day.slice(0, 4)}, ${clock(wall(now, tz).minute)}.`, `Areas: ${p.areas.map((a) => safe(a, 40)).join(', ') || 'none'}`,
    ...(notes ? [notes.trimEnd()] : []), `<plan>\n${list.map((i, n) => `${n + 1}. ${line(i)}`).join('\n') || 'empty'}\n</plan>`,
    `<talk>\n${talk.slice(-6).map((l) => `${l.who === 'me' ? 'person' : 'app'}: ${safe(l.text, 260)}`).join('\n')}\n</talk>`, `<message>\n${safe(text, 1000)}\n</message>`].join('\n') };
}

const PAGES: [RegExp, string, string][] = [[/sleep|bed|wake|meal|lunch|dinner|breakfast|routine|class|timetable/i, '/routine', 'Routine'], [/priorit|important|area/i, '/priorities', 'Priorities'], [/remind|call|notif|quiet/i, '/calls', 'Notifications'], [/inbox|letter/i, '/inbox', 'Inbox']];
const SICK = /\b(?:sick|ill|unwell|fever|flu|migraine|puk\w*|vomit\w*|hospital|not feeling (?:well|good)|feeling (?:off|bad|awful|terrible))\b/i, SOFT = /\b(?:evening|tonight|night)\b/i;
const PART: [RegExp, string, string][] = [[/\bmorning\b/i, '06:00', '12:00'], [/\bafternoon\b/i, '12:00', '18:00']];
const weekday = (d: string) => new Date(d).getUTCDay(), sunday = (d: string) => addDays(d, (7 - weekday(d)) % 7);

/** From which day until which one: "tomorrow", "until Friday", "the next three days", "this weekend" */
function daysOf(a: Said1, today: string, text: string): { from: string; to: string } {
  const all = `${a.day ?? ''} ${a.until ?? ''}`.toLowerCase(), n = /\b(\d{1,2}|a couple of|a few|two|three|four|five|six|seven)(?: more)? days?\b/.exec(all)?.[1], count = n && (+n || ({ 'a couple of': 2, 'a few': 3, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 } as Record<string, number>)[n]!);
  if (/\bnext week\b/.test(all)) { const mo = addDays(sunday(today), 1); return { from: mo, to: addDays(mo, 6) }; }
  if (/\bweekend\b/.test(all)) { const so = sunday(today); return { from: so === today ? today : addDays(so, -1) < today ? today : addDays(so, -1), to: so }; }
  if (/\b(?:this|all|whole|rest of the) week\b/.test(all)) return { from: today, to: sunday(today) };
  // "in bed until friday": the AI often says Friday twice, but it begins today
  const end = !!a.day && plain(text).replaceAll(/\btill?\b/g, 'until').includes(`until ${plain(a.day)}`), last = a.until ?? (end ? a.day : null), from = (!end && a.day && whenOf(a.day, today)?.day) || today, until = last ? whenOf(last, today)?.day : null;
  return { from, to: count ? addDays(from, count - 1) : /\b(?:a|one) week\b/.test(all) ? addDays(from, 6) : until && until > from ? until : from };
}

/** What a thing looks like with what is new about it. null: nothing new was understood. */
function changed(i: Item, a: Said1, p: Plan, tz: string, day = a.day ? whenOf(a.day, p.day)?.day : undefined): Act | null {
  const was = asSaid(i, tz), from = a.from && timeOf(a.from, a.to ?? '')?.time, to = a.to && timeOf(a.to)?.time, m = a.amount ? minutesOf(a.amount) : null, minutes = m && Math.min(6000, Math.max(5, m)), title = a.name?.trim().slice(0, 200), base = { ...was, ...(title && { title }) }, after = (t: string, n: number) => hhmm((minuteOf(t) + n) % 1440);
  if (i.weekdays && day) return { do: 'say', words: `${i.title} comes every week. You change its days on its page.`, go: `/items/${i.id}` };
  const now: NewItem = base.type === 'work' ? { ...base, ...(day && { day }), ...(from && { time: from }), ...(minutes && { minutes, guessed: false }) }
    : base.type === 'fixed' ? { ...base, ...(day && { day }), ...((from || to) && { from: from || base.from, to: to || after(from || base.from, (minuteOf(base.to) - minuteOf(base.from) + 1440) % 1440 || 60) }) }
    : base.type === 'event' ? (from ? { type: 'fixed', title: base.title, scene: base.scene, day: day ?? base.day, from, to: to || after(from, 60) } : { ...base, ...(day && { day }) })
    : base.type === 'later' && day ? { type: 'work', kind: 'task', title: base.title, scene: base.scene, day, minutes: minutes || 60, ...(!minutes && { guessed: true }), ...(from && { time: from }) } : base;
  return JSON.stringify(now) === JSON.stringify(was) ? null : { do: 'ops', ops: [{ op: 'item.update', id: i.id, item: now }] };
}

/** Words about the day a thing is due. Without them "the reading on Friday" is the day to work on it, and a deadline is never changed by accident. */
const DUE = /\b(?:due|deadline|submi\w*|hand(?:ed|ing)? ?in|exten\w*|postponed|pushed|delayed|by|until|till|(?:is|was|are) (?:now |only )?(?:on|the))\b/i;
/** A new time that the AI took for a new name: "at 4 instead of 3" */
const TIME = /^(?:(?:now |starts? |is )*at )?(\d{1,2}(?:[:.]\d{2})?(?: ?[ap]\.?m\.?)?)(?: instead of .+)?$/i;
const LEFT = /\b(?:left|to go|missing|remaining)\b/i;
/** Is this what is still left, or what is done? "one hour of it is still left" */
const isLeft = (amount: string, text: string) => { const at = text.toLowerCase().indexOf(amount.toLowerCase()); return LEFT.test(amount) || LEFT.test(at < 0 ? text : /^[^,.;\d]{0,40}/.exec(text.slice(at + amount.length))![0]); };
const UNKNOWN = 'I do not find that one in your plan. Is it one of these?';
export function actsOf(meant: Meant, list: Item[], p: Plan, tz: string, text: string, talk: string): { acts: Act[]; notes: string[]; say: string | null } {
  const heard = plain(`${talk} ${text}`), only = (s: string | null) => (s && heard.includes(plain(s)) ? s : null), today = p.day, notes: string[] = [];
  const acts = meant.acts.slice(0, 12).flatMap((raw): Act[] => {
    // Words that were never said do not count, whatever the AI writes
    const time = raw.do === 'change' && !raw.from && raw.name ? TIME.exec(raw.name.trim())?.[1] : undefined, long = raw.amount && minutesOf(raw.amount);
    const a = { ...raw, day: only(raw.day), until: only(raw.until), from: only(time ?? raw.from), to: only(raw.to), amount: only(raw.amount) ?? (long && long === minutesOf(text) ? raw.amount : null), name: time ? null : only(raw.name) }, i = a.thing ? list[a.thing - 1] : undefined, or = a.or ? list[a.or - 1] : undefined;
    const one = (f: (i: Item) => Act | null, from = openNow(p)): Act[] => { const l = i ? [i, ...(or && or !== i ? [or] : [])] : from; return !l.length ? [{ do: 'say', words: 'I do not find that one in your plan.' }] : [which(l, p, (x) => f(x) ?? { do: 'say', words: `What should be different about ${x.title}?` }, i ? undefined : UNKNOWN)].map((x) => (!i && l.length === 1 ? { do: 'ask', words: UNKNOWN, picks: [{ label: l[0]!.title, act: x }, { label: 'No', is: 'no', act: { do: 'say', words: 'All right, nothing was changed.' } }] } : x)); };
    const when = a.day ? whenOf(a.day, today) : null, days = (f: (day: string) => Act | null): Act | null => (when?.or ? { do: 'ask', words: `Is it ${said(when.day)} or ${said(when.or)}?`, picks: [when.day, when.or].flatMap((d) => { const act = f(d); return act ? [{ label: said(d), act }] : []; }) } : when ? f(when.day) : null);
    const moved = (x: Item): Act | null => {
      const e = p.entries.filter((y) => y.itemId === x.id && !y.done).sort((y, z1) => y.day.localeCompare(z1.day))[0];
      if (x.type !== 'work' || !e) return changed(x, a, p, tz);
      const move = (day: string): Act => ({ do: 'ops', ops: [{ op: 'entry.move', id: e.id, day }] });
      return days(move) ?? { do: 'ask', words: `Which day for ${x.title}?`, picks: [0, 1, 2, 3].map((n) => addDays(today, n)).filter((d) => d !== e.day).slice(0, 3).map((d) => ({ label: said(d), act: move(d) })) };
    };
    switch (a.do) {
      case 'done': case 'all_done': return one((x) => ({ do: 'done', id: x.id, ...(a.do === 'all_done' && { all: true }) }));
      case 'progress': return one((x) => {
        const m = a.amount ? minutesOf(a.amount) : null, all = x.minutes ?? 0, rest = !!a.amount && isLeft(a.amount, text), share = a.amount ? shareOf(a.amount) : null;
        const percent = m && all ? Math.round(Math.min(100, Math.max(0, (100 * (rest ? all - m : all - (x.left ?? all) + m)) / all)) / 5) * 5 : share === null ? null : rest ? 100 - share : share;
        return percent === null ? { do: 'ask', words: `How much of ${x.title} is done?`, picks: [25, 50, 75].map((n) => ({ label: `${n}%`, act: { do: 'progress', id: x.id, percent: n } })) } : { do: 'progress', id: x.id, percent };
      });
      case 'plan_on': return one(moved);
      case 'change': {
        const rest = a.amount && isLeft(a.amount, text) ? minutesOf(a.amount) : null; // what is left is not what the whole takes
        return one((x) => (rest && x.type === 'work' && x.minutes && rest < x.minutes ? { do: 'progress', id: x.id, percent: Math.round(100 - (100 * rest) / x.minutes) } : x.type === 'work' && x.kind !== 'exam' && a.day && !a.from && !a.to && !a.amount && !a.name && !DUE.test(text) ? moved(x) : when?.or ? days((d) => changed(x, a, p, tz, d)) : changed(x, a, p, tz)));
      }
      case 'remove': return one((x) => ({ do: 'ops', ops: [{ op: 'item.archive', id: x.id }] }), []);
      case 'less_time': {
        const d = daysOf(a, today, text), sick = SICK.test(text), m = a.amount ? minutesOf(a.amount) : null, cap = p.caps[0] ?? 0, share = m && cap && d.from === today ? (100 * m) / cap : a.amount ? shareOf(a.amount) : null, and = sick ? CARE : undefined;
        if (a.maybe) return [{ do: 'ask', words: `Should I plan ${dayWords(d.from, today)} lighter now, or do we wait and see?`, picks: [{ label: 'Lighter now', act: less(d.from, d.to, 50, and), is: 'yes' }, { label: 'Wait and see', act: { do: 'say', words: 'All right. Tell me how it is, then I plan around it.' }, is: 'no' }] }];
        return [share === null ? (sick ? less(d.from, d.to, 0, and) : howMuch(d.from, d.to)) : less(d.from, d.to, Math.min(90, Math.round(share / 5) * 5), and)];
      }
      case 'away': {
        const words = `${a.day ?? ''} ${a.from ?? ''} ${text}`, day = when?.day ?? today, late = SOFT.test(words) || day === today, from = a.from ? evening(a.from, late, a.to ?? '') : null, to = a.to ? evening(a.to, late) : null, part = PART.find(([re]) => re.test(`${a.day ?? ''} ${a.from ?? ''}`)), act = away(p, day, from ?? part?.[1] ?? null, to ?? (from ? null : part?.[2] ?? null));
        return [act.do === 'ask' ? { ...act, picks: [...act.picks, ...(SOFT.test(words) ? [] : [{ label: 'The whole day', act: less(day, daysOf(a, today, text).to, 0) }])] } : act];
      }
      case 'more_time': return [{ do: 'ops', ops: [{ op: 'day.change', change: { kind: 'longer', day: when?.day ?? today, minutes: Math.min(90, Math.max(30, Math.round((minutesOf(a.amount ?? text) ?? 30) / 30) * 30)) } }] }];
      case 'show_day': return [{ do: 'day', day: when && when.day >= today ? when.day : today, days: 1 }];
      case 'show_week': return [{ do: 'day', day: /next/i.test(a.day ?? '') ? addDays(sunday(today), 1) : today, days: 7 }];
      case 'why': case 'when': return one((x) => ({ do: a.do as 'why', id: x.id }));
      case 'find': return [{ do: 'find', text: a.name ?? text }];
      case 'open_page': { const [, go, name] = PAGES.find(([re]) => re.test(`${a.name ?? ''} ${text}`)) ?? [0, '/settings', 'Settings']; return [{ do: 'say', words: `You change that on the page ${name}.`, go }]; }
      default: return [{ do: ({ well_again: 'well', undo: 'undo', too_much: 'fits', have_time: 'more' } as const)[a.do] }];
    }
  });
  for (const c of candidatesOf({ things: meant.add }, { text: `${talk}\n${text}`, today, areas: p.areas, pace: p.pace })) acts.push(added(c, p, notes));
  // Small talk only. A fact, a day or a claim that something was done never comes from the AI.
  const say = !acts.length && meant.say && !/\d|\b(?:mon|tues|wednes|thurs|fri|satur|sun)day|\b(?:today|tomorrow|tonight|week)\b|\bI(?:'ve| have|'ll| will| did)?\s+(?:just |already )?(?:mov|plan|add|chang|delet|remov|set|put|mark|tick|remind|cancel|creat|sav|clear)\w*/i.test(meant.say) ? meant.say.trim().slice(0, 240) : null;
  const other = acts.some((x) => x.do === 'day' && x.day !== today); // who asks about tomorrow does not ask what to do now
  return { acts: acts.filter((a, n) => (a.do !== 'say' || n === acts.findIndex((x) => x.do === 'say')) && !(a.do === 'more' && other)), notes, say }; // one question back is enough
}
function added(c: Candidate, p: Plan, notes: string[]): Act {
  const make = (item: NewItem): Act => ({ do: 'ops', ops: [{ op: 'item.create', item }] }), t = c.item, there = p.items.find((i) => plain(i.title) === plain(t.title) && (i.type !== 'work' || i.left) && (!('day' in t) || i.day === t.day || i.type === 'later'));
  if (there && !('weekdays' in t && t.weekdays)) return { do: 'when', id: there.id };
  if (c.ask) { const picks = c.ask.answers.flatMap((a): Choice[] => (a.open ? [] : [{ label: a.label, act: make(a.item) }])); return { do: 'ask', words: `${t.title}: ${c.ask.words.charAt(0).toLowerCase()}${c.ask.words.slice(1)}${c.ask.answers.some((a) => a.open) ? ' You can also type the day.' : ''}`, picks }; }
  notes.push(...c.check.filter((w) => !w.startsWith('I cannot find')));
  if (t.type === 'work' && t.guessed) notes.push(`I guessed ${mins(t.minutes)} for ${t.title}.`);
  return make(t);
}
