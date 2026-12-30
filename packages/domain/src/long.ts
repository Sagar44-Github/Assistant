// What in a text could be something to do, seen by code (6.22, 6.23). It only decides what is looked at, never what it means.

const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
/** The words of one day, without its weekday. It has one group, the sign between the numbers. */
export const DATE = `(?:\\d{1,2}(?:st|nd|rd|th)?[ -]?${MONTH}(?:,?[ '-]*(?:\\d{4}|\\d{2}))?|${MONTH} \\d{1,2}(?!\\d)(?:st|nd|rd|th)?(?:,? \\d{4})?|\\d{4}-\\d{1,2}-\\d{1,2}|\\d{1,2}([/.-])\\d{1,2}\\1\\d{2,4})`;
export const DUE = /\b(?:due|deadline|submit|submission|hand(?:ed)?[ -]?in|last (?:date|day)|assignments?|homework)\b/i;
export const EXAM = /\b(?:exams?|examinations?|tests?|quiz(?:zes)?|viva|mid-?terms?|(?:mid|end)[ -]?sem\w*|internals?|assessments?)\b/i;
/** Something that could have to be done, or a day. Lines without it need nobody to read them once the rest is clear. */
export const TELLS = new RegExp(`${DATE}|\\b(?:mon|tues|wednes|thurs|fri|satur|sun)days?\\b|\\d{1,2}[:.]\\d{2}|\\d ?[ap]\\.?m\\b|\\b(?:today|tonight|tomorrow|tmrw|weekend|next week|this week|noon|midnight|due|deadline|submit|submission|hand in|register|registration|apply|pay|fees?|book|call|buy|return|send|reply|last date|not later|before|no later)\\b`, 'i');

/** What one question to the AI may hold. The free plan only takes so much in a minute. */
export const PIECE = 7000;
const ASKS = 3;
export const isLong = (text: string) => text.length > PIECE;

type Part = { head: string; text: string; at: number; worth: number };
/** Cut where a heading, an empty line or a table begins. A table stays whole, a very long one keeps its first row in every part. */
function partsOf(text: string): Part[] {
  const out: Part[] = [], dates = new RegExp(DATE, 'gi'); let head = '', open: string[] = [];
  const add = (t: string) => { out.push({ head, text: t, at: out.length, worth: Math.min(9, 3 * [...t.matchAll(dates)].length) + (DUE.test(t) || EXAM.test(t) ? 2 : 0) + (TELLS.test(t) ? 1 : 0) }); };
  const end = () => {
    const isTable = open[0]?.startsWith('|'), all = open.join('\n'); open = [];
    if (!all.trim()) return;
    if (all.length < PIECE / 2) { add(all); return; }
    const pieces = isTable ? all.split('\n') : all.split(/\n|(?<=[.!?]) (?=\p{Lu})/u), top = isTable ? pieces.shift()! : ''; let buf = top;
    for (const p of pieces.flatMap((x) => x.match(/[\s\S]{1,3000}/g) ?? [])) { if (buf.length + p.length > PIECE / 2) { add(buf); buf = top; } buf += (buf ? '\n' : '') + p; }
    if (buf !== top) add(buf);
  };
  for (const l of text.split('\n')) {
    if (l.startsWith('# ')) { end(); head = l; } else if (!l.trim()) end();
    else { if (open.length && open[0]!.startsWith('|') !== l.startsWith('|')) end(); open.push(l); }
  }
  end();
  return out;
}
/** A short text goes to the AI as it is. Of a long one only the parts that can hold something to do, the most promising first, and in their order. */
export function worthReading(text: string, /** 0 for the most promising parts, 1 for the next ones, and so on */ round = 0): { /** One question each */ asks: string[]; /** Parts with a day or something to do that did not fit any more */ skipped: number } {
  const all = text.trim(); if (!all) return { asks: [], skipped: 0 };
  if (!isLong(all)) return { asks: round ? [] : [all], skipped: 0 };
  let left = partsOf(all).filter((p) => p.worth).sort((a, b) => b.worth - a.worth || a.at - b.at), take: Part[] = []; const size = (p: Part) => p.text.length + p.head.length + 8;
  for (let n = 0; n <= round; n++) { let room = PIECE * ASKS * 0.8; take = left.filter((p) => { if (size(p) > room) return false; room -= size(p); return true; }); left = left.filter((p) => !take.includes(p)); }
  take.sort((a, b) => a.at - b.at);
  const asks: string[] = []; let buf = '', head = '';
  for (const p of take) {
    if (buf && buf.length + size(p) > PIECE) { asks.push(buf); buf = head = ''; }
    buf += `${buf ? '\n\n' : ''}${p.head && p.head !== head ? `${p.head}\n` : ''}${p.text}`; head = p.head;
  }
  if (buf) asks.push(buf);
  if (!asks.length && !round) asks.push(partsOf(all).map((p) => p.text).join('\n\n').slice(0, PIECE)); // no sign of anything: at least the beginning
  return { asks, skipped: left.length };
}
