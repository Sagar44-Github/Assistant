import { randomUUIDv7 } from 'node:crypto';
import { type Db, llmCalls } from '@app/db';
import { addDays, type Candidate, longDay, minuteOf, NewItem, orderOf, SCENES, type Scene, timeOf, weekdaysOf, whenOf } from '@app/domain';
import { type Answer, type Book, type Llm, outside, promptOf } from '@app/llm';
import { z } from 'zod';

/** What the AI may answer. Words are copied, the code decides what they mean. It gets no tools, so this is all it can do. */
export const Found = z.strictObject({
  things: z.array(z.strictObject({
    title: z.string(), kind: z.enum(['exam', 'deadline', 'task', 'appointment', 'event', 'weekly', 'goal', 'later']),
    day_words: z.string().nullable(), day_guess: z.string().nullable(), from_words: z.string().nullable(), to_words: z.string().nullable(),
    minutes: z.number().nullable(), minutes_said: z.boolean(), scene: z.enum(Object.keys(SCENES) as [Scene, ...Scene[]]), area: z.string().nullable(),
    parts: z.array(z.string()), quote: z.string(), unclear: z.enum(['no', 'kind', 'day']),
  })),
});
export type Found = z.infer<typeof Found>;
export type Around = { text: string; today: string; areas: string[] };

const PRIVATE = /\b(?:doctor|dr|dentist|hospital|clinic|surgery|therap\w*|psych\w*|counsell?\w*|medic\w*|blood test|x-?ray|scan|vaccin\w*|physio\w*|gyn\w*|pharmacy|court|lawyer)\b/i;
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const MOST = 60, GUESS = 60;

/** Makes things the app knows out of the answer. What is not certain says so. Nothing is saved here. */
export function candidatesOf({ things }: Found, { text, today, areas }: Around): Candidate[] {
  const all = plain(text), there = (s: string | null) => !!s && all.includes(plain(s)), order = orderOf(text), seen = new Set<string>();
  return things.slice(0, MOST).flatMap((t): Candidate[] => {
    const check: string[] = [], title = t.title.replace(/\s+/g, ' ').trim().slice(0, 200).replace(/^\p{Ll}/u, (c) => c.toUpperCase());
    if (!title) return [];
    if (!there(t.quote)) check.push('I cannot find these words in your text.');

    // The day: the words count, and the guess of the AI only when the words say nothing
    let day = there(t.day_words) ? whenOf(t.day_words!, today, order) : null;
    const guess = t.day_guess && z.iso.date().safeParse(t.day_guess).success && t.day_guess >= addDays(today, -365) && t.day_guess <= addDays(today, 730) ? t.day_guess : null;
    if (!day && guess && t.kind !== 'weekly') day = { day: guess, check: guess < today ? 'That day is over.' : 'I guessed the day.' };
    const from = t.from_words && there(t.from_words) ? timeOf(t.from_words, t.to_words ?? '') : null, to = t.to_words && there(t.to_words) ? timeOf(t.to_words) : null;

    const parts = t.parts.map((p) => p.trim()).filter(Boolean).join('\n').slice(0, 600), area = areas.find((a) => a.toLowerCase() === t.area?.toLowerCase());
    const base = { title, scene: PRIVATE.test(title) ? 'quiet' as const : t.scene, ...(area && { area }), ...(parts && { notes: parts }) };
    const later = (why?: string) => { if (why) check.push(why); return { type: 'later' as const, ...base }; };
    const span = () => { // from and to, and an end is needed
      if (from!.check) check.push(from!.check);
      if (to && minuteOf(to.time) > minuteOf(from!.time)) return { from: from!.time, to: to.time };
      check.push('I guessed when it ends.');
      const end = Math.min(minuteOf(from!.time) + 60, 1439);
      return { from: from!.time, to: `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}` };
    };
    const dated = <T>(make: (day: string) => T) => { if (day!.check) check.push(day!.check); return make(day!.day); };

    const item: NewItem = (() => {
      if (t.kind === 'goal') return { type: 'goal', ...base };
      if (t.kind === 'weekly') {
        const weekdays = weekdaysOf(t.day_words ?? '');
        if (!weekdays.length || !from) return later('Which day of the week, and at what time?');
        return { type: 'fixed', ...base, day: today, weekdays, ...span() };
      }
      if (!day) return later(t.kind === 'later' || t.kind === 'task' ? undefined : 'I found no day for it.');
      const attend = t.kind === 'event' || t.kind === 'appointment'; // a time that was said is never lost, whatever the AI calls it
      if (attend && !from) return dated((d) => ({ type: 'event', ...base, day: d }));
      if (attend) return dated((d) => ({ type: 'fixed', ...base, day: d, ...span() }));
      if (from?.check) check.push(from.check);
      const said = t.minutes_said && /\d|hour|minute|half/i.test(t.quote), minutes = Math.min(6000, Math.max(5, Math.round((t.minutes ?? GUESS) / 5) * 5));
      return dated((d) => ({ type: 'work', kind: t.kind === 'later' ? 'task' : t.kind as 'exam' | 'deadline' | 'task', ...base, minutes, ...(!said && { guessed: true }), day: d, ...(from && { time: from.time }) }));
    })();

    const key = JSON.stringify([item.type, plain(title), 'day' in item && item.day, 'from' in item && item.from, 'weekdays' in item && item.weekdays]);
    if (seen.has(key) || !NewItem.safeParse(item).success) return [];
    seen.add(key);
    return [{ item, check, quote: t.quote.trim().slice(0, 300), unclear: t.unclear }];
  });
}

const PIECE = 7000;
/** Long texts are read in pieces, cut between paragraphs, because the free plan only takes so much in a minute. */
export function pieces(text: string, most = PIECE) {
  const out: string[] = [];
  for (let rest = text.trim(); rest;) {
    if (rest.length <= most) { out.push(rest); break; }
    const cut = ['\n\n', '\n', '. ', ' '].map((s) => rest.lastIndexOf(s, most)).find((n) => n > most / 2) ?? most;
    out.push(rest.slice(0, cut).trim()); rest = rest.slice(cut).trim();
  }
  return out;
}

/** Reads a text. All or nothing: when one piece cannot be read, the whole text is read again later. */
export async function read(llm: Llm, book: Book, around: Around): Promise<Answer<Candidate[]>> {
  const prompt = promptOf('read'), things: Found['things'] = [], head = `Today is ${longDay(around.today)} ${around.today.slice(0, 4)}.\nAreas: ${around.areas.join(', ') || 'none'}\n\n`;
  for (const piece of pieces(around.text)) {
    const r = await llm.complete({ prompt, text: head + outside(piece), schema: Found, book });
    if (!r.ok) return r;
    things.push(...r.data.things);
  }
  return { ok: true, data: candidatesOf({ things }, around), prompt: prompt.id };
}

/** The count behind the free limit. Only numbers go in, never a word of what was read. */
export const createBook = (db: Db, userId: string): Book => ({
  used: (model, since) => db.system.llmUsed(model, since),
  add: (call) => db.asUser(userId, (tx) => tx.insert(llmCalls).values({ id: randomUUIDv7(), userId, ...call })).then(() => undefined),
});
