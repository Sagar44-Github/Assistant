import { D, date, dayIndex, dayName, onDay, clock, mins, guessMin, item, events } from './store.js';
// What lies on the sorting table. In the text, {0|...} is the place where find number 0 was read.
// A find is an event (day, time) or a task (last day it may lie on, minutes). 'old' is the thing in the plan that it changes.
const seed = () => [
  { id: 'notice', from: 'Chemistry department', what: 'lab-notice.pdf', look: 'print', stain: 2, text: ['# Chemistry', '~ Lab course, winter term. To all groups', '', '{0|The lab on Wednesday, 30 December,}', '{0|starts at 3 PM}, not at 2 PM.', 'We meet in room B 204.', '', '{1|Hand in the safety sheet at the office}', '{1|by Thursday, 31 December.}', '', '{2|Revision for the exam: Sunday, 3 January,}', '{2|10 AM}, lecture hall 2.'],
    finds: [{ type: 'event', name: 'Chemistry lab', day: 1, time: 900, len: 120, old: 'lab', note: 'You have it at 2 PM. This changes the time.' }, { type: 'task', name: 'Hand in the safety sheet', day: 2, min: 10, note: '10 minutes is my guess.' }, { type: 'event', name: 'Chemistry revision hour', day: 5, time: null, len: 60, choices: [600, 660], check: true, note: 'There is a stain on the time. Is it 10 or 11?' }] },
  { id: 'arun', from: 'Arun', what: 'Message you shared', look: 'note', text: ['# Arun', '~ Yesterday, 9:40 PM', '', '{0|Saturday, 6 AM at the harbour!}', 'Do not be late again.', '', '{1|And please send me 400 for the bait}', '{1|by Friday.}'],
    finds: [{ type: 'event', name: 'Fishing with Arun', day: 4, time: 360, len: 0, old: 'fishing', note: 'It is on Saturday already, without a time. This adds it.' }, { type: 'task', name: 'Send Arun 400 for the bait', day: 3, min: 5, note: 'I only remind you. I never pay.' }] },
  { id: 'library', from: 'City library', what: 'Photo you took', look: 'print', text: ['# City Library', '~ Loan slip', '', 'Organic Chemistry, 3rd edition', 'A Short History of the Sea', '', '{0|Please return both by 4 January.}', '', 'Open every day until 7 PM.'], finds: [{ type: 'task', name: 'Return two books', day: 6, min: 30, note: '30 minutes is my guess.' }] },
  { id: 'course', from: 'Language school', what: 'Photo of a timetable', look: 'print', grid: true, text: ['# Spanish, evening course', '~ January, group 3', '', '{0|Monday          6 PM   room 3}', '{1|Tuesday         7 PM   room 1}', '{2|Thursday       6 PM   room 3}', '{3|Friday             5 PM   library}', '', 'We start on 4 January.'],
    finds: [[6, 1080, 'Monday'], [7, 1140, 'Tuesday'], [9, 1080, 'Thursday'], [10, 1020, 'Friday']].map(([day, time]) => ({ type: 'event', name: 'Spanish course', day, time, len: 60, note: 'Every week, from 4 January.' })) },
];
export let MAIL = seed(); export const resetMail = (empty) => { MAIL = empty ? [] : seed(); };
const LONG = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'], MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'], NUM = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10 }, cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const clean = (s) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length <= 90 ? t : t.slice(0, 89).replace(/(.{40}.*) \S*$/u, '$1') + '…'; };
export const guess = (min) => `${cap(mins(min))} is my guess.`;
const BY = '(?:(?:by|until|till|before|due|on|this|next)\\s+)*';
// day and time out of your own words. They come from here, from code, never from a guess: what is not there gets asked.
// shortcut: simple English only, the real app needs the AI layer for the rest
export function moment(raw) {
  let s = ` ${raw} `, day = null, time = null, min = null, m; const cut = (x) => { s = s.replace(x[0], ' '); };
  if ((m = s.match(/\b(?:for |about |takes? )?(\d+(?:\.\d)?)\s*(?:h|hrs?|hours?)\b/i))) { min = Math.round(+m[1] * 60); cut(m); } else if ((m = s.match(/\b(?:for |about |takes? )?(\d+)\s*(?:min|minutes?)\b/i))) { min = +m[1]; cut(m); }
  if ((m = s.match(/\b(?:the )?day after tomorrow\b/i))) { day = 2; cut(m); } else if ((m = s.match(new RegExp(`\\b${BY}(today|tonight|this evening|tomorrow)\\b`, 'i')))) { day = /tomorrow/i.test(m[1]) ? 1 : 0; cut(m); }
  else if ((m = s.match(/\bin\s+(\d+|a|one|two|three|four|five|six|seven|ten)\s+(days?|weeks?)\b/i))) { day = (NUM[m[1].toLowerCase()] ?? +m[1]) * (/week/i.test(m[2]) ? 7 : 1); cut(m); }
  else if ((m = s.match(new RegExp(`\\b${BY}(${LONG.join('|')})s?\\b`, 'i')))) { const now = date(0).wd; day = (LONG.indexOf(m[1].toLowerCase()) - now + 7) % 7 || (/next/i.test(m[0]) ? 7 : 0); cut(m); }
  else if ((m = s.match(new RegExp(`\\b${BY}(?:the )?(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MON.join('|')})[a-z]*`, 'i'))) || (m = s.match(new RegExp(`\\b${BY}(${MON.join('|')})[a-z]*\\s+(\\d{1,2})\\b`, 'i')))) { const [n, mon] = /\d/.test(m[1]) ? [+m[1], m[2]] : [+m[2], m[1]], k = MON.indexOf(mon.toLowerCase()), y = date(0).year; day = dayIndex(y, k, n); if (day < 0) day = dayIndex(y + 1, k, n); if (date(day).n !== n) day = null; cut(m); }
  if ((m = s.match(/\b(?:(?:at|from|by|until|till|before)\s+)?(\d{1,2})(?::(\d\d))?\s*(am|pm)\b/i)) && +m[1] >= 1 && +m[1] <= 12 && +(m[2] ?? 0) < 60) { time = ((+m[1] % 12) + (/pm/i.test(m[3]) ? 12 : 0)) * 60 + +(m[2] ?? 0); cut(m); } else if ((m = s.match(/\b(?:(?:at|from|by|until|till|before)\s+)?([01]?\d|2[0-3]):([0-5]\d)\b/))) { time = +m[1] * 60 + +m[2]; cut(m); } else if ((m = s.match(/\b(?:(?:at|by|until|till|before)\s+)?noon\b/i))) { time = 720; cut(m); } else if ((m = s.match(/\bat\s+(\d{1,2})\b(?!\s*%)/i)) && +m[1] <= 12) { time = ((+m[1] % 12) + (+m[1] < 8 || +m[1] === 12 ? 12 : 0)) * 60; cut(m); }
  return { day, time, min, rest: s, by: /\b(by|until|till|before|due)\b/i.test(raw) };
}
export function read(text) {
  return text.split(/\n+|[;!?]+(?=\s|$)|\.(?=\s|$)|,?\s+and then\s+/).map((s) => s.trim()).filter((s) => /\p{L}/u.test(s)).map((raw) => {
    const q = moment(raw), name = cap(clean(q.rest.replace(/\s\b(at|on|by|until|till|before|due|from|in)\s*$/i, '').replace(/^[\s,]+|[\s,]+$/g, ''))) || cap(clean(raw)), exam = /\b(exam|test)\b/i.test(name) && q.day !== null, type = exam || (q.time !== null && !q.by) ? 'event' : 'task', min = q.min ?? guessMin(name);
    return { raw, type, name, exam, day: q.day, time: type === 'event' ? q.time : null, min, len: q.min ?? 60, note: q.day === null ? 'I found no day in it. Choose one, or leave it without a date.' : type === 'task' ? (q.min ? 'You said how long it takes.' : guess(min)) : '' };
  });
}
let count = 0;
// A long text becomes several sheets, so no line gets lost.
export function letters(text, from = 'You', what = 'Just now') {
  const sheets = []; for (const f of read(text)) { const rows = []; let line = ''; for (const w of f.raw.replace(/[{}|]/g, '').split(/\s+/).flatMap((x) => x.match(/.{1,34}/gu) ?? [])) { if (line && (line + ' ' + w).length > 36) { rows.push(line); line = w; } else line += (line ? ' ' : '') + w; } if (line) rows.push(line); const part = rows.length > 11 ? [...rows.slice(0, 10), `${rows[10].slice(0, 30)} …`] : rows; let S = sheets.at(-1); if (!S || S.rows.length + part.length > 12) sheets.push((S = { rows: [], finds: [] })); S.rows.push(...part.map((r) => `{${S.finds.length}|${r}}`), ''); S.finds.push(f); }
  return sheets.map((S, i) => ({ id: `own${++count}`, from, what, look: 'note', text: [`# ${from === 'You' ? 'Your note' : from}${sheets.length > 1 ? `, sheet ${i + 1}` : ''}`, '', ...S.rows], finds: S.finds }));
}
// what already is at that time
export const clash = (f) => { if (f.type !== 'event' || f.time === null || f.time === undefined || f.day === null) return null; const end = f.time + (f.len || 30), e = events(f.day).find((x) => x.id !== f.old && x.time !== null && f.time < x.time + (x.len || 30) && x.time < end); if (e) return `${e.name} is at the same time, ${clock(e.time)}.`; const b = D.routine[date(f.day).wd > 4 ? 1 : 0].blocks.find((x) => f.time < x.at + x.len && x.at < end); return b ? `Your ${b.name.toLowerCase()} is at that time. It can move that day.` : null; };
export const says = (f) => { const d = f.day === null || f.day === undefined ? null : dayName(f.day); return f.type === 'event' ? `${d ?? 'No day yet'}${f.time === null || f.time === undefined ? (f.choices ? ', time not readable' : ', no time yet') : `, ${clock(f.time)}`}` : `${d ? `By ${f.day < 2 ? d.toLowerCase() : d}` : 'No day yet'}, ${mins(f.min)}`; };
export { onDay, item };
