import { dayText, type Paper, timeText } from './papers.ts';

// A calendar file says everything exactly, so it becomes lines that the app understands without any AI (6.21):
//   Every Monday and Wednesday from 11 January 2027 until 30 April 2027, 09:00 to 09:50: Data Structures, B204
//   18 January 2027, 09:30 to 11:00: Internal test, Discrete Maths, Hall 4

const NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'], DAY = 864e5;
type When = { at: number; /** Without a time: the whole day */ whole: boolean };
type Line = { name: string; more: Record<string, string>; value: string };

const lineOf = (l: string): Line | null => { const m = /^([A-Za-z0-9-]+)((?:;[A-Za-z0-9-]+=(?:"[^"]*"|[^;:"]*))*):([\s\S]*)$/.exec(l); return m ? { name: m[1]!.toUpperCase(), more: Object.fromEntries([...m[2]!.matchAll(/;([A-Za-z0-9-]+)=(?:"([^"]*)"|([^;:"]*))/g)].map((x) => [x[1]!.toUpperCase(), x[2] ?? x[3] ?? ''])), value: m[3]! } : null; };
const text = (s: string) => s.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').replace(/<[^>]{1,200}>/g, ' ').replace(/\s+/g, ' ').trim();
/** How far a place on earth is ahead of the common time, in milliseconds */
function ahead(zone: string, at: number): number | null {
  try { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(at).map((x) => [x.type, +x.value])); return Date.UTC(p['year']!, p['month']! - 1, p['day'], p['hour'], p['minute']) - Math.floor(at / 6e4) * 6e4; } catch { return null; }
}
/** The time on the wall where the user is. A place this device does not know is taken as it stands. */
function whenOf({ value, more }: Line, zone: string): When | null {
  const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(?:\d\d)?(Z)?)?$/.exec(value.trim()); if (!m) return null;
  const at = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +(m[4] ?? 0), +(m[5] ?? 0)); if (!m[4]) return { at, whole: true };
  const from = m[6] ? 'UTC' : more['TZID']; if (!from) return { at, whole: false };
  const there = ahead(from, at); if (there === null) return { at, whole: false };
  const real = at - (ahead(from, at - there) ?? there); return { at: real + (ahead(zone, real) ?? 0), whole: false };
}
const lasts = (v: string) => { const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:\d+S)?)?$/.exec(v.trim()); return m && m[1] !== '-' ? (((+(m[2] ?? 0) * 7 + +(m[3] ?? 0)) * 24 + +(m[4] ?? 0)) * 60 + +(m[5] ?? 0)) * 6e4 : 0; };
const day = (at: number) => { const d = new Date(at); return dayText(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); }, clock = (at: number) => { const d = new Date(at); return timeText(d.getUTCHours(), d.getUTCMinutes()); }, and = (l: string[]) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0] ?? '');

export function calendarOf(file: string, zone: string, most = 1000): Paper {
  const lines = file.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n'), found: { at: number; text: string }[] = [], left: string[] = []; let open: Line[] | null = null, deep = 0, gone = 0;
  for (const raw of lines) {
    const l = lineOf(raw); if (!l) continue;
    if (l.name === 'BEGIN' && /^(?:VEVENT|VTODO)$/i.test(l.value)) { open = []; deep = 0; continue; }
    if (!open) continue;
    if (l.name === 'BEGIN') { deep++; continue; }
    if (l.name === 'END' && deep) { deep--; continue; }
    if (l.name !== 'END') { if (!deep) open.push(l); continue; }
    const all = open, one = (n: string) => all.find((x) => x.name === n), said = (n: string) => text(one(n)?.value ?? ''); open = null;
    if (/^CANCELLED$/i.test(said('STATUS'))) { gone++; continue; }
    const start = one('DTSTART') && whenOf(one('DTSTART')!, zone), due = one('DUE') && whenOf(one('DUE')!, zone), title = said('SUMMARY') || 'Without a title', name = [title, said('LOCATION')].filter(Boolean).join(', '), more = said('DESCRIPTION').slice(0, 400), note = more ? `\n- ${more}` : '';
    if (/^VTODO$/i.test(l.value)) { const w = due || start; if (!/^COMPLETED$/i.test(said('STATUS'))) found.push({ at: w ? w.at : Infinity, text: w ? `Due ${day(w.at)}${w.whole ? '' : `, ${clock(w.at)}`}: ${name}${note}` : `To do: ${name}${note}` }); continue; }
    if (!start) continue;
    const end = one('DTEND') && whenOf(one('DTEND')!, zone), last = end ? end.at : start.at + lasts(one('DURATION')?.value ?? ''), rule = Object.fromEntries((one('RRULE')?.value ?? '').toUpperCase().split(';').map((x) => x.split('=') as [string, string]));
    const time = start.whole ? '' : `, ${clock(start.at)}${last > start.at && last - start.at < DAY ? ` to ${clock(last)}` : ''}`, days = start.whole ? Math.round((last - start.at) / DAY) : Math.floor(last / DAY) - Math.floor(start.at / DAY), each = +(rule['INTERVAL'] ?? 1) || 1, freq = rule['FREQ'];
    const shown = one('DTSTART')!.value, moved = start.whole ? 0 : Math.round((Math.floor(start.at / DAY) * DAY - Date.UTC(+shown.slice(0, 4), +shown.slice(4, 6) - 1, +shown.slice(6, 8))) / DAY); // another time zone can make it another day
    const by = (rule['BYDAY'] ?? '').split(',').map((d) => CODES.indexOf(d)).filter((d) => d >= 0).map((d) => (d + moved + 7) % 7), own = new Date(start.at).getUTCDay(), weekly = freq === 'WEEKLY' || (freq === 'DAILY' && each === 1), on = freq === 'DAILY' && !by.length ? [0, 1, 2, 3, 4, 5, 6] : by.length ? by : [own];
    const until = rule['UNTIL'] ? whenOf({ name: '', more: {}, value: rule['UNTIL'] }, zone)?.at : rule['COUNT'] ? start.at + Math.ceil(+rule['COUNT'] / on.length - 1) * 7 * each * DAY + (freq === 'DAILY' ? 6 : 0) * DAY : undefined;
    const without = all.filter((x) => x.name === 'EXDATE').flatMap((x) => x.value.split(',').map((v) => whenOf({ ...x, value: v }, zone))).flatMap((w) => (w ? [day(w.at)] : []));
    if (weekly && each < 3) found.push({ at: start.at, text: `Every ${each === 2 ? 'second ' : ''}${and(on.sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => NAMES[d]!))} from ${day(start.at)}${until ? ` until ${day(until)}` : ''}${time}: ${name}${note}${without.length ? `\n- Not on ${and(without.slice(0, 20))}` : ''}` });
    else found.push({ at: start.at, text: `${day(start.at)}${days > (start.whole ? 1 : 0) ? ` to ${day(start.whole ? last - DAY : last)}` : ''}${time}: ${name}${note}${freq ? `\n- It comes again: ${freq.toLowerCase()}${each > 1 ? `, every ${each}` : ''}. Only the first one is here.` : ''}` });
  }
  if (gone) left.push(`${gone} cancelled ${gone === 1 ? 'entry is' : 'entries are'} left out.`);
  if (found.length > most) left.push(`I take the first ${most} of ${found.length} entries.`);
  return { text: found.sort((a, b) => a.at - b.at).slice(0, most).map((f) => f.text).join('\n'), left, hidden: '' };
}
