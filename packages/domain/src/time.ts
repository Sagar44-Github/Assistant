// A calendar day is 'YYYY-MM-DD'. A time of the day is in minutes since midnight. A moment is a Date.
// Node has no Temporal yet, so the few questions the app has are answered here.

export const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;

const formats = new Map<string, Intl.DateTimeFormat>();
/** What the clock and the calendar on the wall say at this moment. */
export function wall(at: Date, timeZone: string) {
  let f = formats.get(timeZone);
  if (!f) formats.set(timeZone, (f = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })));
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, x.value]));
  return { day: `${p['year']}-${p['month']}-${p['day']}`, minute: +p['hour']! * 60 + +p['minute']! };
}
/** The moment when the wall says this. More than 1440 minutes is the next day. */
export function moment(day: string, minute: number, timeZone: string) {
  const wanted = Date.parse(day) + minute * 60_000, off = (t: number) => { const w = wall(new Date(t), timeZone); return Date.parse(w.day) + w.minute * 60_000 - t; };
  return new Date(wanted - off(wanted - off(wanted))); // asked twice, because the clocks may change in between
}
export const isTimeZone = (s: string) => { try { return !!new Intl.DateTimeFormat('en', { timeZone: s }); } catch { return false; } };

// ---------- in words ----------
export const mins = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`).replaceAll(' ', '\u00a0');
export function clock(minute: number) {
  const h = Math.floor(minute / 60) % 24, m = minute % 60;
  return h === 12 && !m ? '12 noon' : h === 0 && !m ? 'midnight' : `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''}\u00a0${h < 12 ? 'AM' : 'PM'}`;
}
const date = (day: string, o: Intl.DateTimeFormatOptions) => new Date(day).toLocaleDateString('en-GB', { timeZone: 'UTC', ...o });
/** today, tomorrow, on Thursday, on 12 January */
export function dayWords(day: string, today: string) {
  const n = daysBetween(today, day);
  return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : n > 1 && n < 7 ? `on ${date(day, { weekday: 'long' })}` : `on ${date(day, { day: 'numeric', month: 'long', ...(n > 300 && { year: 'numeric' }) })}`;
}
export const longDay = (day: string) => date(day, { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^(\w+) /, '$1, ');
/** Minutes after midnight as HH:MM */
export const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
