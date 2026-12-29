import { DAYS } from './data.js';
// What lies on the sorting table. In the text, {0|...} is the place where find number 0 was read.
// A find is an event (day, time) or a task (last day it may lie on, minutes). 'old' is what it changes in the plan.
export const MAIL = [
  { id: 'notice', from: 'Chemistry department', what: 'lab-notice.pdf', look: 'print', stain: 2, text: ['# Chemistry', '~ Lab course, winter term. To all groups', '', '{0|The lab on Wednesday, 30 December,}', '{0|starts at 3 PM}, not at 2 PM.', 'We meet in room B 204.', '', '{1|Hand in the safety sheet at the office}', '{1|by Thursday, 31 December.}', '', '{2|Revision for the exam: Sunday, 3 January,}', '{2|10 AM}, lecture hall 2.'],
    finds: [{ type: 'event', name: 'Chemistry lab', day: 1, time: 900, old: 'Chemistry lab, 2 PM', note: 'You have it at 2 PM. This changes the time.' }, { type: 'task', name: 'Hand in the safety sheet', day: 2, min: 10, note: '10 minutes is my guess.' }, { type: 'event', name: 'Chemistry revision hour', day: 5, time: null, choices: [600, 660], note: 'There is a stain on the time. Is it 10 or 11?' }] },
  { id: 'arun', from: 'Arun', what: 'Message you shared', look: 'note', text: ['# Arun', '~ Yesterday, 9:40 PM', '', '{0|Saturday, 6 AM at the harbour!}', 'Do not be late again.', '', '{1|And please send me 400 for the bait}', '{1|by Friday.}'],
    finds: [{ type: 'event', name: 'Fishing with Arun', day: 4, time: 360, old: 'Fishing with Arun', note: 'It is on Saturday already, without a time. This adds it.' }, { type: 'task', name: 'Send Arun 400 for the bait', day: 3, min: 5, note: 'I only remind you. I never pay.' }] },
  { id: 'library', from: 'City library', what: 'Photo you took', look: 'print', text: ['# City Library', '~ Loan slip', '', 'Organic Chemistry, 3rd edition', 'A Short History of the Sea', '', '{0|Please return both by 4 January.}', '', 'Open every day until 7 PM.'], finds: [{ type: 'task', name: 'Return two books', day: 6, min: 30, note: '30 minutes is my guess.' }] },
];
const LONG = ['tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'monday'], cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const clean = (s) => { const t = s.replace(/[<>&"]/g, '').replace(/\s+/g, ' ').trim(); return t.length <= 90 ? t : t.slice(0, 89).replace(/(.{40}.*) \S*$/u, '$1') + '\u2026'; }; // names go into other pages as HTML
export const guess = (day) => (day ? '30 minutes is my guess.' : '30 minutes is my guess. In this sketch it only shows in Week, not on the Today page.');
// Reads your own words. Days and times come from here, from code, never from a guess: what is not there gets asked.
// shortcut: knows only the days of this week and simple English, the real app needs the AI layer for the names.
export function read(text) {
  const parts = text.split(/\n+|[.;!?]+(?=\s|$)|,?\s+and then\s+/).map((s) => s.trim()).filter((s) => /\p{L}/u.test(s));
  return parts.map((raw) => {
    let s = ` ${raw} `, day = null, time = null; const cut = (m) => { s = s.replace(m[0], ' '); }, by = /\b(by|until|till|before|due)\b/i.test(s); let m;
    if ((m = s.match(/\b(?:(?:by|until|till|before|due|on|this|next)\s+)*(today|tonight|tomorrow)\b/i))) { day = /tomorrow/i.test(m[1]) ? 1 : 0; cut(m); }
    else if ((m = s.match(new RegExp(`\\b(?:(?:by|until|till|before|due|on|this)\\s+)*(${LONG.join('|')})\\b`, 'i')))) { day = LONG.indexOf(m[1].toLowerCase()); cut(m); }
    if ((m = s.match(/\b(?:(?:by|until|till|before|due|on)\s+)*(\d{1,2})(?:st|nd|rd|th)?\s+(dec|jan)[a-z]*/i)) || (m = s.match(/\b(?:(?:by|until|till|before|due|on)\s+)*(dec|jan)[a-z]*\s+(\d{1,2})\b/i))) { const [n, mon] = /\d/.test(m[1]) ? [+m[1], m[2]] : [+m[2], m[1]], i = DAYS.findIndex((d, k) => d[1] === n && (k < 3) === /dec/i.test(mon)); day = i < 0 ? null : i; cut(m); }
    if ((m = s.match(/\b(?:(?:at|from|by|until|till|before)\s+)?(\d{1,2})(?::(\d\d))?\s*(am|pm)\b/i)) && +m[1] >= 1 && +m[1] <= 12 && +(m[2] ?? 0) < 60) { time = ((+m[1] % 12) + (/pm/i.test(m[3]) ? 12 : 0)) * 60 + +(m[2] ?? 0); cut(m); } else if ((m = s.match(/\b(?:(?:at|from|by|until|till|before)\s+)?([01]?\d|2[0-3]):([0-5]\d)\b/))) { time = +m[1] * 60 + +m[2]; cut(m); } else if ((m = s.match(/\b(?:(?:at|by|until|till|before)\s+)?noon\b/i))) { time = 720; cut(m); }
    const name = cap(clean(s.replace(/\b(at|on|by|until|till|before|due|from)\s*$/i, '').replace(/^[\s,]+|[\s,]+$/g, ''))) || cap(clean(raw)), type = time !== null && !by ? 'event' : 'task';
    return { raw, type, name, day, time: type === 'event' ? time : null, min: 30, note: day === null ? 'I found no day of this week in it. Choose one.' : type === 'task' ? guess(day) : '' };
  });
}
let count = 0;
// A long text becomes several sheets, so no line gets lost.
export function letters(text) {
  const sheets = []; for (const f of read(text)) { const rows = []; let line = ''; for (const w of f.raw.replace(/[{}|]/g, '').split(/\s+/).flatMap((x) => x.match(/.{1,34}/gu) ?? [])) { if (line && (line + ' ' + w).length > 36) { rows.push(line); line = w; } else line += (line ? ' ' : '') + w; } if (line) rows.push(line); const part = rows.length > 11 ? [...rows.slice(0, 10), `${rows[10].slice(0, 30)} …`] : rows; let S = sheets.at(-1); if (!S || S.rows.length + part.length > 12) sheets.push((S = { rows: [], finds: [] })); S.rows.push(...part.map((r) => `{${S.finds.length}|${r}}`), ''); S.finds.push(f); }
  return sheets.map((S, i) => ({ id: `own${++count}`, from: 'You', what: 'Just now', look: 'note', text: [`# Your note${sheets.length > 1 ? `, sheet ${i + 1}` : ''}`, '', ...S.rows], finds: S.finds }));
}
