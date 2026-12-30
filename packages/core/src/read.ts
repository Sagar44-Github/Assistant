import { randomUUIDv7 } from 'node:crypto';
import { type Db, llmCalls } from '@app/db';
import { addDays, againOf, againWords, type Candidate, copied, endOf, longDay, minuteOf, NewItem, orderOf, atPace, type Order, type Pace, type Question, said, SCENES, type Scene, startOf, timeOf, weekdaysOf, whenOf, worthReading, wroteOn } from '@app/domain';
import { type Answer, type Book, type Llm, outside, promptOf } from '@app/llm';
import { z } from 'zod';
import { findsIn, type Thing } from './finds.ts';

/** What the AI may answer. Words are copied, the code decides what they mean. It gets no tools, so this is all it can do. */
export const Found = z.strictObject({
  things: z.array(z.strictObject({
    title: z.string(), kind: z.enum(['exam', 'deadline', 'task', 'appointment', 'event', 'weekly', 'goal', 'later']),
    day_words: z.string().nullable(), day_guess: z.string().nullable(), from_words: z.string().nullable(), to_words: z.string().nullable(),
    minutes: z.number().nullable(), minutes_said: z.boolean(), scene: z.enum(Object.keys(SCENES) as [Scene, ...Scene[]]).catch('desk'), /* only a picture, never a reason to lose the letter */ area: z.string().nullable(),
    parts: z.array(z.string()), quote: z.string(), unclear: z.enum(['no', 'kind', 'day']),
  })),
});
export type Found = z.infer<typeof Found>;
export type Around = { text: string; today: string; areas: string[]; /** What the user wrote down about it before */ notes?: string; /** Dates and numbers in the text that could be read wrong */ doubts?: string[]; /** For copied messages: the day these words were written, and how dates are written there */ wrote?: (quote: string) => string | undefined; order?: Order; /** How long things take this user */ pace?: Pace };

const PRIVATE = /\b(?:doctor|dr|dentist|hospital|clinic|surgery|therap\w*|psych\w*|counsell?\w*|medic\w*|blood test|x-?ray|scan|vaccin\w*|physio\w*|gyn\w*|pharmacy|court|lawyer)\b/i;
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const MOST = 60, GUESS = 60;

/** Makes things the app knows out of the answer. What is not certain says so. Nothing is saved here. */
export function candidatesOf({ things }: { things: Thing[] }, { text, today, areas, doubts = [], wrote, order: usual, pace }: Around, most = MOST): Candidate[] {
  const all = plain(text), there = (s: string | null) => !!s && all.includes(plain(s)), order = orderOf(text) ?? usual ?? null, seen = new Set<string>();
  return things.slice(0, most).flatMap((t): Candidate[] => {
    const check = new Set<string>(), title = t.title.replace(/\s+/g, ' ').trim().slice(0, 200).replace(/^\p{Ll}/u, (c) => c.toUpperCase());
    if (!title) return [];
    if (!there(t.quote)) check.add('I cannot find these words in your text.');
    const spoken = ` ${plain([t.quote, t.day_words, t.from_words, t.to_words, title].join(' '))} `, dim = doubts.filter((w) => plain(w) && spoken.includes(` ${plain(w)} `));
    if (dim.length) check.add(`I am not sure that I read ${dim.slice(0, 3).map((w) => `“${w}”`).join(' and ')} right.`);

    // The day: the words count, and the guess of the AI only when the words say nothing
    const told = wrote?.(t.quote) ?? today; // "tomorrow" in an old message is not tomorrow
    let day = there(t.day_words) ? whenOf(t.day_words!, told, order) : null;
    if (day && told < today && day.day < today) day = { ...day, check: day.check ?? 'That day is over.' };
    const guess = t.day_guess && z.iso.date().safeParse(t.day_guess).success && t.day_guess >= addDays(today, -365) && t.day_guess <= addDays(today, 730) ? t.day_guess : null;
    const guessed = !day && !!guess && t.kind !== 'weekly';
    if (guessed) day = { day: guess, ...(guess < today && { check: 'That day is over.' }) };
    // "6 to 7 pm" often comes back as "6 pm" and "7 pm". Then only the number was said, and the other time tells the half of the day.
    const time = (s: string | null, other = '') => { const n = s?.replace(/\s*[ap]\.?m\.?\s*$/i, ''); return there(s) ? timeOf(s!, other) : n && ` ${all} `.includes(` ${plain(n)} `) ? timeOf(n, other) : null; };
    const from = time(t.from_words, t.to_words ?? ''), to = time(t.to_words);

    const parts = t.parts.map((p) => p.trim()).filter(Boolean).join('\n').slice(0, 600), area = areas.find((a) => a.toLowerCase() === t.area?.toLowerCase());
    const base = { title, scene: PRIVATE.test(title) ? 'quiet' as const : t.scene, ...(area && { area }), ...(parts && { notes: parts }) };
    const later = (why?: string) => { if (why) check.add(why); return { type: 'later' as const, ...base }; };
    const span = () => { // from and to, and an end is needed
      if (from!.check && t.kind !== 'weekly') check.add(from!.check); // a timetable is looked at as a whole week, there it is easy to see
      if (to && minuteOf(to.time) > minuteOf(from!.time)) return { from: from!.time, to: to.time };
      check.add('I guessed when it ends.');
      const end = Math.min(minuteOf(from!.time) + 60, 1439);
      return { from: from!.time, to: `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}` };
    };
    const happens = t.kind === 'event' || t.kind === 'appointment', feast = happens && /\b(?:birthday|anniversary)\b/i.test(title);
    // "every 10 days", "monthly" (RPT-1). A birthday comes every year.
    const rep = t.kind === 'goal' || t.exact || !there(t.quote) ? null : againOf(`${t.day_words ?? ''} ${t.quote}`) ?? (feast ? { n: 1, unit: 'year' as const } : null), again = rep && { again: rep };
    /** The thing on this day. A time that was said is never lost, whatever the AI calls it. */
    const on = (d: string, attend = happens): NewItem => {
      if (attend) return from ? { type: 'fixed', ...base, day: d, ...span(), ...again } : { type: 'event', ...base, day: d, ...again };
      if (from?.check) check.add(from.check);
      const told = t.minutes_said && /\d|hour|minute|half/i.test(t.quote), guess = Math.min(6000, Math.max(5, Math.round((t.minutes ?? GUESS) / 5) * 5)), minutes = told || !pace ? guess : atPace(pace, area ?? null, guess);
      return { type: 'work', kind: t.kind === 'exam' || t.kind === 'deadline' ? t.kind : 'task', ...base, minutes, ...(!told && { guessed: true, ...(pace && { guess }) }), day: d, ...(from && { time: from.time }), ...again };
    };

    const item: NewItem = (() => {
      if (t.kind === 'goal') return { type: 'goal', ...base };
      if (t.kind === 'weekly') {
        const weekdays = weekdaysOf(t.day_words ?? '');
        const each = weekdays.length === 1 ? { day: addDays(today, (weekdays[0]! - new Date(today).getUTCDay() + 7) % 7), again: { n: 1, unit: 'week' as const } } : weekdays.length === 7 ? { day: today, again: { n: 1, unit: 'day' as const } } : null;
        if (!from && each) { check.add(`It comes ${againWords(each.again)}.`); return { ...on(each.day, false), again: each.again } as NewItem; } // to do, on no fixed time
        if (!weekdays.length || !from) return later('Which day of the week, and at what time?');
        const first = t.exact?.first ?? startOf(text, today) ?? today, until = t.exact ? t.exact.until : endOf(text, first), words = `${t.day_words} ${t.quote}`, second = /\b[Ww](?:eek|EEK) B\b/.test(words) || /\beven weeks?\b/i.test(words), every = second || /\b[Ww](?:eek|EEK) A\b/.test(words) || /\b(?:odd weeks?|every (?:second|other|2nd)|alternat\w*|fortnight\w*|bi-?weekly)\b/i.test(words);
        if (t.exact) return { type: 'fixed', ...base, day: first, weekdays, ...span(), ...(until && { until }), ...(t.exact.every && { every: t.exact.every }) };
        if (every) check.add(`It comes every second week. Is the first one in the week of ${said(addDays(first, second ? 7 : 0))}?`);
        return { type: 'fixed', ...base, day: addDays(first, second ? 7 : 0), weekdays, ...span(), ...(until && { until }), ...(every && { every: 2 as const }) };
      }
      if (rep) check.add(`It comes ${againWords(rep)}.`);
      if (!day && rep && (rep.unit === 'day' || rep.unit === 'week')) { check.add('The first one is tomorrow.'); return on(addDays(today, 1), false); }
      if (!day) return later();
      if (day.check) check.add(day.check);
      return on(day.day);
    })();

    // One question at most. The day first, because without it nothing can be planned.
    const late = { type: 'later' as const, ...base }, none = { label: 'No date yet', item: late };
    const ask: Question | undefined = t.kind === 'weekly' ? undefined : day?.or ? { words: `Is it ${said(day.day)} or ${said(day.or)}?`, answers: [day.day, day.or].map((d) => ({ label: said(d), item: on(d) })) }
      : day && guessed && !day.check ? { words: 'Which day is it? I can only guess.', answers: [{ label: said(day.day), item }, { label: 'Another day', item, open: true }, none] }
      : !day && !rep && (happens || t.kind === 'exam' || t.kind === 'deadline') ? { words: 'When is it?', answers: [{ label: 'Choose the day', item: on(today), open: true }, none] }
      : day && t.unclear === 'kind' && t.kind !== 'goal' ? { words: `Do you have to finish it by ${said(day.day)}, or does it happen on that day?`, answers: [{ label: 'I have to do it', item: on(day.day, false) }, { label: 'It happens', item: on(day.day, true) }] } : undefined;

    const key = JSON.stringify([item.type, plain(title), 'day' in item && item.day, 'from' in item && item.from, 'weekdays' in item && item.weekdays]);
    if (seen.has(key) || !NewItem.safeParse(item).success) return [];
    seen.add(key);
    return [{ item, ...(ask && { ask }), check: [...check], quote: t.quote.trim().slice(0, 300), unclear: t.unclear }];
  });
}

/** Reads a text. What is clear, code understands alone. The AI only gets the rest, and nothing at all when there is no rest. A long one is read in rounds, `left` parts wait for the next one.
 *  All or nothing: when one piece cannot be read, the whole text is read again later. */
export async function read(llm: Llm, book: Book, all: Around, round = 0): Promise<(Extract<Answer<Candidate[]>, { ok: true }> & { left: number }) | Extract<Answer<never>, { ok: false }>> {
  const chat = copied(all.text, all.today), around: Around = chat ? { ...all, text: chat.text, order: chat.order, wrote: (quote) => wroteOn(chat, quote) } : all;
  const prompt = promptOf('read'), { things: clear, rest } = findsIn(around.text, around.today), things = round ? [] : clear, own = things.length, { asks, skipped: left } = worthReading(rest, round), head = `Today is ${longDay(around.today)} ${around.today.slice(0, 4)}.\nAreas: ${around.areas.join(', ') || 'none'}\n${around.notes ?? ''}\n`;
  for (const piece of asks) {
    const r = await llm.complete({ prompt, text: head + outside(piece), schema: Found, book });
    if (!r.ok) return r;
    things.push(...r.data.things);
  }
  return { ok: true, data: candidatesOf({ things }, around, MOST + own), prompt: prompt.id, left };
}

/** The count behind the free limit. Only numbers go in, never a word of what was read. */
export const createBook = (db: Db, userId: string): Book => ({
  used: (model, since) => db.system.llmUsed(model, since),
  add: (call) => db.asUser(userId, (tx) => tx.insert(llmCalls).values({ id: randomUUIDv7(), userId, ...call })).then(() => undefined),
});
