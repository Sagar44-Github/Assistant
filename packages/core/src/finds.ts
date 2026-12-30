import { addDays, DATE, DUE, endOf, EXAM, orderOf, type Scene, startOf, TELLS, timeOf, weekdaysOf, whenOf } from '@app/domain';
import type { Found } from './read.ts';

// What is written so clearly that no AI has to say what it means: timetables, calendars and tables with dates (6.22).
// Whatever is not certain stays in `rest`, and the AI reads only that.

export type Thing = Found['things'][number] & { /** A calendar says it exactly */ exact?: { first: string; until?: string; every?: 2 } };

const NAME = '(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\\.?', T = '\\d{1,2}(?:[:.]\\d{2})?(?: ?[ap]\\.?m\\.?)?', LONG = '\\d{1,2} [A-Z][a-z]+ \\d{4}', DAYS = '(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day';
const isDate = new RegExp(`^(?:\\(?${NAME}\\)?,? )?${DATE}(?:,? \\(?${NAME}\\)?)?$`, 'i'), isTime = new RegExp(`^${T}$`, 'i'), isSpan = new RegExp(`^(${T}) ?(?:-|–|—|to|until|till) ?(${T})$`, 'i');
const PAUSE = /^(?:(?:lunch|tea|coffee|short|long)? ?(?:break|recess|interval)|lunch(?: hour| time)?|free(?: period)?|nil|none|off|[-–—*.]+)$/i;
const ROOM = /^(?:(?:room|hall|lab|block|building|floor|auditorium|aula|studio|gym|library|court|seminar hall)\b.*|.*\b(?:hall|room|lab|block|auditorium) ?\w{0,4}|online|zoom|teams|[A-Z]{1,4}[- ]?\d{1,4}[A-Z]?|\d{1,4}[A-Z]?)$/i;

const PICTURES: [RegExp, Scene][] = [[/\b(?:chem\w*|biochem\w*)\b/i, 'chem'], [/\b(?:bio\w*|botany|zoology|anatomy)\b/i, 'bio'], [/\b(?:maths?|mathematics|algebra|calculus|statistics|geometry)\b/i, 'maths'], [/\b(?:physics|mechanics)\b/i, 'board'], [/\b(?:circuits?|electr\w+|signals?)\b/i, 'circuit'], [/\b(?:program\w*|data structures|operating systems?|algorithms?|software|database\w*|computer|coding|web|networks?)\b/i, 'code'], [/\b(?:reports?|project|thesis|record)\b/i, 'report'],
  [/\b(?:english|german|french|spanish|hindi|language|grammar)\b/i, 'language'], [/\b(?:sports?|gym|yoga|football|cricket|training|swimming)\b/i, 'sport'], [/\b(?:music|choir|piano|guitar|band)\b/i, 'music'], [/\b(?:art|drawing|design)\b/i, 'draw'], [/\b(?:library|reading|literature|history)\b/i, 'read'], [/\b(?:talk|presentation|seminar|speech)\b/i, 'talk'], [/\b(?:meeting|group|team|club)\b/i, 'group'], [/\b(?:birthday|party|picnic|dinner|wedding)\b/i, 'friends'], [/\b(?:trip|travel|flight|train|excursion)\b/i, 'travel'], [/\b(?:pay|fees?|form|registration|office)\b/i, 'forms'], [/\bcall\b/i, 'call']];
export const sceneOf = (s: string): Scene => PICTURES.find(([r]) => r.test(s))?.[1] ?? 'desk';
const base = { day_words: null, day_guess: null, from_words: null, to_words: null, minutes: null, minutes_said: false, area: null, parts: [] as string[], unclear: 'no' as const };
/** "Data Structures, B204": the last part is the room */
function roomOf(s: string) { const p = s.split(', '); let k = p.length; while (k > 1 && ROOM.test(p[k - 1]!)) k--; return { title: p.slice(0, k).join(', '), room: p.slice(k).join(', ') }; }

const WEEK = new RegExp(`^(Every )?(second )?(${DAYS}(?:, ${DAYS})*(?: and ${DAYS})?)(?: from (${LONG}))?(?: until (${LONG}))?(?:, (\\d\\d:\\d\\d)(?: to (\\d\\d:\\d\\d))?)?: (.+)$`), DATED = new RegExp(`^(Due )?(${LONG})(?: to (${LONG}))?(?:, (\\d\\d:\\d\\d)(?: to (\\d\\d:\\d\\d))?)?: (.+)$`);

/** Which column says what. null: that is not certain. */
function columnsOf(head: string[], rows: string[][], above: string) {
  const all = head.map((h, k) => ({ h, k, cells: rows.map((r) => r[k] ?? '') })), days = all.filter((c) => c.cells.every((x) => isDate.test(x))), due = days.filter((c) => DUE.test(c.h)), date = days.length === 1 ? days[0] : due.length === 1 ? due[0] : undefined;
  if (!date) return null;
  const free = all.filter((c) => !days.includes(c)), spans = free.filter((c) => c.cells.every((x) => !x || isSpan.test(x)) && c.cells.some(Boolean)), times = free.filter((c) => c.cells.every((x) => !x || isTime.test(x)) && c.cells.some((x) => /[:.]\d{2}|[ap]\.?m/i.test(x)) && /time|from|to|start|begin|end|until|at|hour|close/i.test(c.h));
  if (spans.length > 1 || times.length > 2 || (spans.length && times.length)) return null;
  const words = free.filter((c) => !spans.includes(c) && !times.includes(c)), room = words.find((c) => /\b(?:room|venue|hall|place|location|where|lab|block)\b/i.test(c.h)), code = /\b(?:code|no|nr|number|id|sl|s\.?no|#|week|unit|marks?|weight|day|time|semester|branch|section|credits?)\b\.?/i;
  const title = [/\b(?:assignment|task|title|event|activity|topic|what|work|item|details?|description)\b/i, /\b(?:subject|course|paper|module|class|exam|test|name)\b/i].map((r) => words.filter((c) => c !== room && r.test(c.h) && !code.test(c.h) && c.cells.every((x) => /\p{L}{2}/u.test(x)))).find((l) => l.length)?.[0];
  if (!title) return null;
  const around = `${above} ${head.join(' ')}`, kind = DUE.test(date.h) ? 'deadline' : EXAM.test(around) ? 'exam' : DUE.test(around) ? 'deadline' : spans.length || times.length ? 'appointment' : null;
  return kind && { kind, date: date.k, title: title.k, room: room?.k, span: spans[0]?.k, times: times.map((c) => c.k), more: words.filter((c) => c !== room && c !== title).map((c) => c.k) } as const;
}

export function findsIn(text: string, today: string): { things: Thing[]; /** What nobody understood yet. Empty: no AI is needed. */ rest: string } {
  const lines = text.split('\n'), clear = new Set<number>(), things: Thing[] = [], order = orderOf(text), weekly = lines.filter((l) => WEEK.test(l) && !/^Every /.test(l)).length > 2; let above = '';
  for (let k = 0; k < lines.length; k++) {
    const l = lines[k]!.trim();
    if (/^\|.*\|$/.test(l)) {
      let end = k; while (/^\|.*\|$/.test(lines[end + 1]?.trim() ?? '')) end++;
      const rows = lines.slice(k, end + 1).map((r) => r.trim().slice(1, -1).split('|').map((c) => c.trim())), c = rows.length > 1 && !rows[0]!.some((x) => isDate.test(x)) && rows.every((r) => r.length === rows[0]!.length) ? columnsOf(rows[0]!, rows.slice(1), above) : null;
      const made = c && rows.slice(1).map((r, n): Thing | null => {
        const span = c.span === undefined ? null : isSpan.exec(r[c.span]!), day = whenOf(r[c.date]!, today, order), from = span?.[1] ?? (c.times.length ? r[c.times[0]!]! : ''), to = span?.[2] ?? (c.times.length > 1 ? r[c.times[1]!]! : '');
        if (!day || day.or || (from && !timeOf(from, to))) return null;
        const place = c.room === undefined ? '' : r[c.room]!;
        return { ...base, title: r[c.title]!, kind: c.kind, day_words: r[c.date]!, from_words: from || null, to_words: to || null, scene: sceneOf(r[c.title]!), parts: [place && (/\p{L}{3}/u.test(place) ? place : `${rows[0]![c.room!]}: ${place}`), ...c.more.map((m) => r[m] && `${rows[0]![m]}: ${r[m]}`)].filter((x): x is string => !!x), quote: lines[k + 1 + n]!.trim() };
      });
      if (made?.every((t) => t !== null)) { // all or nothing, so no row gets lost
        for (let n = k; n <= end; n++) clear.add(n);
        const below: string[] = []; for (let n = end + 1; n < lines.length && below.length < 2; n++) { const b = lines[n]!.trim(); if (!b) continue; if (/^[#|]/.test(b) || b.length > 160 || TELLS.test(b)) break; below.push(b.replace(/^[-•] /, '')); clear.add(n); } // "Bring your identity card" belongs to all of them
        things.push(...made.map((t) => ({ ...t, parts: [...t.parts, ...below] })));
      }
      k = end;
      continue;
    }
    if (l && !WEEK.test(l) && !DATED.test(l) && l.length < 160) above = /^# /.test(l) || !/^# /.test(above) ? l : `${above} ${l}`.slice(-300);
    const more: string[] = []; const notes = () => { while (/^- /.test(lines[k + 1] ?? '')) { more.push(lines[++k]!.slice(2).trim()); clear.add(k); } };
    const w = WEEK.exec(l);
    if (w && (w[1] || weekly)) {
      const quote = l; clear.add(k); notes();
      const { title, room } = roomOf(w[8]!); if (PAUSE.test(title)) continue;
      const first = w[4] ? whenOf(w[4], '2000-01-01')?.day : undefined, until = w[5] ? whenOf(w[5], '2000-01-01')?.day : undefined;
      if (until && until < today) continue; // it is over
      things.push({ ...base, title, kind: 'weekly', day_words: w[3]!, from_words: w[6] ?? null, to_words: w[7] ?? null, scene: sceneOf(title), parts: [room, ...more].filter(Boolean), quote, ...(first && { exact: { first: w[2] ? inStep(first, today) : first < today ? today : first, ...(until && { until }), ...(w[2] && { every: 2 as const }) } }) });
      continue;
    }
    const d = DATED.exec(l);
    if (d) {
      const quote = l; clear.add(k); notes();
      const { title, room } = roomOf(d[6]!), name = EXAM.test(title) ? 'exam' : d[1] ? 'deadline' : d[4] ? 'appointment' : 'event';
      things.push({ ...base, title, kind: name, day_words: d[2]!, from_words: d[4] ?? null, to_words: d[5] ?? null, scene: sceneOf(title), parts: [room, ...(d[3] ? [`Until ${d[3]}`] : []), ...more].filter(Boolean), quote });
      continue;
    }
    if (/^To do: ./.test(l)) { const quote = l; clear.add(k); notes(); things.push({ ...base, title: l.slice(7), kind: 'later', scene: sceneOf(l), parts: more, quote }); }
  }
  const left = lines.filter((_, k) => !clear.has(k)), first = startOf(text, today) ?? today;
  const open = left.some((l) => TELLS.test(l) && !(things.some((t) => t.kind === 'weekly') && !weekdaysOf(l).length && (startOf(l, today) ?? endOf(l, first)))); // when the term begins and ends is known already
  return { things, rest: things.length && !open ? '' : left.join('\n').trim() };
}
/** Every second week: the same week as in the calendar, but not before today */
function inStep(first: string, today: string) { let d = first; while (d < addDays(today, -6)) d = addDays(d, 14); return d; }
