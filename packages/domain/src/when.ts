import { DATE } from './long.ts';
import { addDays } from './time.ts';

// The AI only copies the words of a date. What day that is, is decided here (UND-1, rule 6).

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'], MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const NUMBERS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10 };
const DAY = '(sun|mon|tue|wed|thu|fri|sat)(?:s|r|rs|nes|ur|day|sday|nesday|rsday|ursday|urday)*', MONTH = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)(?:uary|ruary|ch|il|e|y|ust|t|tember|ober|ember)?\\.?';
const weekday = (day: string) => new Date(day).getUTCDay();
/** Saturday 3 April */
export const said = (day: string) => new Date(day).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
const make = (y: number, m: number, d: number) => { const t = new Date(Date.UTC(y, m - 1, d)); return m >= 1 && m <= 12 && d >= 1 && t.getUTCMonth() === m - 1 ? t.toISOString().slice(0, 10) : null; };

export type Order = 'day' | 'month';
/** `check`: why the user should look at it. Without it the words were clear. */
export type When = { day: string; check?: string; /** The other day it can be, just as likely */ or?: string };

/** 3/4 is 3 April or 4 March. One other date in the same text that can only be read one way decides it for all. */
export function orderOf(text: string): Order | null {
  let day = false, month = false;
  for (const m of text.matchAll(/(?<![\d/.-])(\d{1,2})([/.-])(\d{1,2})(?:\2(?:\d{4}|\d{2}))?(?![\d/])/g)) {
    if (m[2] !== '/' && !/\d\D\d+\D\d/.test(m[0])) continue; // 5.30 is a time
    const a = +m[1]!, b = +m[3]!;
    if (a > 12 && b <= 12) day = true;
    if (b > 12 && a <= 12) month = true;
  }
  return day === month ? null : day ? 'day' : 'month';
}

/** "Classes begin on 11 January": from when on a timetable counts. null: it says nothing about it, or the day is over. */
export function startOf(text: string, today: string): string | null {
  const m = /\b(?:begin|start|commence|resume)s?\b[^\n]{0,24}?\b(?:on|from)\b ([^\n.;]{3,30})/i.exec(text), w = m && whenOf(m[1]!, today, orderOf(text));
  return w && !w.check && !w.or && w.day > today ? w.day : null;
}

/** "Term: 11 January to 30 April", "classes end on 30 April". Only a real date counts, because "Maths until 3" is a time. */
export function endOf(text: string, first: string): string | null {
  for (const [, words] of text.matchAll(/\b(?:class(?:es)?|lessons?|term|semester|course|teaching|timetable)\b[^\n.;]{0,60}?(?:\b(?:ends?|finish(?:es)?|until|till|through|to|last day)\b|[-–])(?: is| on|:)* ([^\n.;]{3,30})/gi)) {
    if (!/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|\d[/.]\d{1,2}[/.]\d{2}/i.test(words!)) continue;
    const w = whenOf(words!, first, orderOf(text));
    if (w && !w.check && !w.or && w.day > first) return w.day;
  }
  return null;
}

/** The day these words mean, seen from today. null: they do not name a day. */
export function whenOf(words: string, today: string, order: Order | null = null): When | null {
  const s = words.toLowerCase().replace(/(\d)(?:st|nd|rd|th)\b/g, '$1').replace(/[,()]/g, ' ').replace(/\b(?:the|on|by|of|before|until|till|due|at)\b/g, ' ').replace(/\s+/g, ' ').trim();
  const y = +today.slice(0, 4), named = new RegExp(`\\b${DAY}\\b`).exec(s), wd = named ? DAYS.indexOf(named[1]!) : -1;
  // A date with a month: without a year it is the next one that comes
  const full = (day: number, month: number, year: string | undefined, unsure?: string): When | null => {
    const years = year ? [+year + (year.length === 2 ? 2000 : 0)] : [y, y + 1, y + 2, y + 3, y + 4]; // 29 February can take a while
    let at = years.map((n) => make(n, month, day)).find((d) => d && (year || d >= today));
    if (!at) return null;
    if (unsure) return { day: at, check: unsure };
    if (wd >= 0 && weekday(at) !== wd) {
      // "Friday 12 January" without a year: if it was a Friday a few days ago, that is what was meant
      const last = year ? null : make(y, month, day);
      if (last && last < today && weekday(last) === wd) at = last;
      else return { day: at, check: `${said(at)} is not a ${new Date(addDays('2026-11-01', wd)).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'long' })}.` };
    }
    return at < today ? { day: at, check: 'That day is over.' } : { day: at };
  };

  let m = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/.exec(s);
  if (m) return full(+m[3]!, +m[2]!, m[1]);
  m = new RegExp(`\\b(\\d{1,2})(?: ?(?:-|–|to|and|&) ?\\d{1,2})?[ -]?${MONTH}\\b(?:[ '-]*(\\d{4}|\\d{2})\\b(?![:.]\\d| ?[ap]m))?`).exec(s);
  if (m) return full(+m[1]!, MONTHS.indexOf(m[2]!) + 1, m[3]);
  m = new RegExp(`\\b${MONTH} (\\d{1,2})\\b(?![:.]\\d| ?[ap]m)(?: ?(?:-|–|to|and|&) ?\\d{1,2}\\b)?(?: (\\d{4})\\b)?`).exec(s);
  if (m) return full(+m[2]!, MONTHS.indexOf(m[1]!) + 1, m[3]);
  m = /(?<![\d:])(\d{1,2})([/.-])(\d{1,2})(?:\2(\d{4}|\d{2}))?(?![\d:])(?! ?[ap]m)/.exec(s);
  if (m && (m[2] === '/' || m[4])) {
    const a = +m[1]!, b = +m[3]!, one = full(a, b, m[4]), two = full(b, a, m[4]);
    if (!one || !two || a === b) return one ?? two;
    if (order) return order === 'day' ? one : two;
    if (wd >= 0 && (weekday(one.day) === wd) !== (weekday(two.day) === wd)) return weekday(one.day) === wd ? one : two;
    return { day: one.day, or: two.day };
  }

  if (/\bday after (?:tomorrow|tmrw|tmr)\b/.test(s)) return { day: addDays(today, 2) };
  if (/\b(?:tomorrow|tomorow|tommorow|tommorrow|tmrw|tmr|tmw)\b/.test(s)) return { day: addDays(today, 1) };
  if (/\b(?:today|tonight|tonite|now|asap)\b/.test(s)) return { day: today };
  m = /\bin (\d{1,3}|an?|one|two|three|four|five|six|seven|ten) (day|week)s?\b/.exec(s);
  if (m) return { day: addDays(today, (NUMBERS[m[1]!] ?? +m[1]!) * (m[2] === 'week' ? 7 : 1)) };

  const monday = addDays(today, -((weekday(today) + 6) % 7)), next = /\bnext\b/.test(s), week = /\bnext week\b/.test(s);
  if (wd >= 0) {
    const inWeek = addDays(monday, (wd + 6) % 7), coming = inWeek > today ? inWeek : addDays(inWeek, 7), later = addDays(inWeek, 7);
    if (week) return { day: later };
    if (next) return coming === later ? { day: later } : { day: later, or: coming };
    return inWeek === today ? { day: today, or: later } : { day: coming };
  }
  const loose = 'No exact day was given.';
  if (/\bweekend\b/.test(s)) { const sat = addDays(monday, next ? 12 : 5); return { day: sat < today ? today : sat, check: loose }; }
  if (week) return { day: addDays(monday, 11), check: loose };
  if (/\bthis week\b/.test(s)) { const fri = addDays(monday, 4); return { day: fri < today ? addDays(monday, 6) : fri, check: loose }; }
  m = new RegExp(`\\bend (?:${MONTH}|(?:this )?month|next month)`).exec(s);
  if (m) { let at = m[1] ? MONTHS.indexOf(m[1]) + 1 : +today.slice(5, 7) + (/next month/.test(s) ? 1 : 0); if (m[1] && at < +today.slice(5, 7)) at += 12; return { day: new Date(Date.UTC(y, at, 0)).toISOString().slice(0, 10), check: loose }; }
  m = /^(\d{1,2})$/.exec(s); // "the 12th"
  if (m) for (let k = 0; k < 13; k++) { const month = +today.slice(5, 7) + k, at = make(y + Math.floor((month - 1) / 12), ((month - 1) % 12) + 1, +m[1]!); if (at && at >= today) return { day: at }; }
  return null;
}

/** The days of the week in these words, 0 is Sunday: "Mon, Wed", "Tue and Thu", "Mon to Fri", "daily". */
export function weekdaysOf(words: string): number[] {
  const s = words.toLowerCase();
  if (/\b(?:daily|every ?day|each day)\b/.test(s)) return [0, 1, 2, 3, 4, 5, 6];
  if (/\bweekdays?\b/.test(s)) return [1, 2, 3, 4, 5];
  const days = new Set<number>();
  for (const m of s.matchAll(new RegExp(`\\b${DAY}\\b(?:\\s*(?:-|–|to|till|until|through)\\s*${DAY}\\b)?`, 'g'))) {
    const from = DAYS.indexOf(m[1]!), to = m[2] ? DAYS.indexOf(m[2]) : from;
    for (let d = from; ; d = (d + 1) % 7) { days.add(d); if (d === to) break; }
  }
  return [...days].sort();
}

/** A time on the wall as HH:MM. `end`: the other end of "5 to 6 pm", which lends its am or pm. */
export function timeOf(words: string, end = ''): { time: string; check?: string } | null {
  const s = words.toLowerCase().replace(/\s+/g, ' ').trim(), half = (t: string) => /([ap])\.? ?m\b/.exec(t)?.[1];
  if (/\bnoon\b/.test(s)) return { time: '12:00' };
  if (/\bmidnight\b/.test(s)) return { time: '23:59' };
  const m = /(?<!\d)(\d{1,2})(?:[:.h](\d{2}))?(?!\d)/.exec(s) ?? /(?<!\d)([01]\d|2[0-3])([0-5]\d)(?!\d)/.exec(s);
  if (!m) return null;
  let h = +m[1]!; const min = +(m[2] ?? 0), own = half(s), other = half(end), show = (hour: number) => `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  if (h > 23 || min > 59 || (own && (h > 12 || h < 1) && h < 13)) return null;
  if (own && h <= 12) return { time: show((h % 12) + (own === 'p' ? 12 : 0)) };
  if (h > 12 || h === 0 || /^0\d/.test(m[0])) return { time: show(h) };
  if (other) { // 11 to 1 pm begins in the morning
    const e = /(\d{1,2})/.exec(end), pm = (h % 12) + (other === 'p' ? 12 : 0), until = (+(e?.[1] ?? 0) % 12) + (other === 'p' ? 12 : 0);
    return { time: show(pm > until ? (pm + 12) % 24 : pm) };
  }
  const guess = h < 7 || h === 12 ? (h % 12) + 12 : h; h = guess;
  return { time: show(h), check: `Is ${m[0]} in the ${guess < 12 ? 'morning' : 'afternoon'}?` };
}

const flat = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
/** Lines with a day that nothing was made of: a date, or a weekday and a time. The user has to see them, because the AI can miss something, or a text can tell it to leave something out. shortcut: a table that has its days only in the top row is not checked, once real timetables show that it is needed. */
const dated = new RegExp(`(?<![\\w/.-])${DATE}(?![\\w/-])`, 'i');
export const overlooked = (text: string, quotes: string[]) => text.split('\n').flatMap((l) => (l.length > 200 && !l.startsWith('|') ? l.split(/(?<=[.!?]) (?=\p{Lu})/u) : [l])).map((l) => l.trim()).filter((l) => !/^(?:Date|From): |\b(?:class(?:es)?|term|semester|lessons?)\b.*\b(?:begins?|starts?|ends?|until|to)\b/i.test(l) && (dated.test(l) || (weekdaysOf(l).length > 0 && /\b\d{1,2}[:.]\d{2}\b|\b\d{1,2} ?[ap]\.?m\b/i.test(l))) && !quotes.some((q) => flat(q) && (flat(l).includes(flat(q)) || flat(q).includes(flat(l)))));
