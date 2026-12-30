import { z } from 'zod';

// "This was wrong" (9.1). It keeps what the app did and why, in numbers, days and codes. Never a title, a name or a sentence.

export const WHY_PLAN = {
  much: 'Too much for this day', little: 'Too little, I have time', order: 'Something else matters more', early: 'This should come earlier', late: 'This should come later', size: 'The part is too long or too short', other: 'Something else',
} as const;
export const WHY_CHAT = {
  meaning: 'I meant something else', thing: 'You took the wrong thing', time: 'The day or the time is wrong', lost: 'You did not understand me', facts: 'What you say is not true', other: 'Something else',
} as const;
const codes = <T extends object>(o: T) => z.enum(Object.keys(o) as [keyof T & string, ...(keyof T & string)[]]);

/** The phone gives the id, so sending it twice is one note. */
export const NewWrong = z.discriminatedUnion('at', [
  z.strictObject({ at: z.literal('plan'), id: z.uuid(), why: codes(WHY_PLAN), /** Without it the whole day is meant */ item: z.uuid().optional() }),
  z.strictObject({ at: z.literal('chat'), id: z.uuid(), why: codes(WHY_CHAT), /** The answer that was wrong */ line: z.uuid() }),
]);
export type NewWrong = z.infer<typeof NewWrong>;
/** `said`: your own sentence, read from your talk. It is only shown to you, and leaves the app only when you want that. */
export const Wrong = z.object({ id: z.uuid(), at: z.enum(['plan', 'chat']), why: z.string(), when: z.string(), said: z.string().nullable(), data: z.record(z.string(), z.unknown()) });
export type Wrong = z.infer<typeof Wrong>;

export const whyWords = (w: Pick<Wrong, 'at' | 'why'>): string => ({ ...(w.at === 'plan' ? WHY_PLAN : WHY_CHAT) } as Record<string, string>)[w.why] ?? w.why;

const WORDS = new Set(['do', 'op', 'kind', 'type', 'day', 'from', 'to', 'until', 'time']), PARTS = new Set(['ops', 'item', 'change', 'picks', 'act']), NUMBERS = new Set(['days', 'minutes', 'percent', 'done', 'all', 'guessed', 'guess', 'weekdays']);
const CODE = /^(?:\d{4}-\d\d-\d\d|\d\d:\d\d|[a-z_]{1,12}(?:\.[a-z_]{1,12})?)$/;
/** What was done, without a word of what it is about. Only what is on the lists stays, so a new field with words in it stays out by itself. */
export function bare(x: unknown): unknown {
  if (Array.isArray(x)) return x.map(bare);
  if (typeof x !== 'object' || x === null) return null;
  return Object.fromEntries(Object.entries(x).filter(([k, v]) => (WORDS.has(k) && typeof v === 'string' && CODE.test(v)) || (PARTS.has(k) && typeof v === 'object' && v !== null) || (NUMBERS.has(k) && [v].flat().every((n) => typeof n === 'number' || typeof n === 'boolean')))
    .map(([k, v]) => [k, PARTS.has(k) ? bare(v) : v]));
}

/** The text to give to Claude. Without `words` nothing private is in it. */
export const wrongText = (list: Wrong[], words = false) => [`${list.length} ${list.length === 1 ? 'mistake' : 'mistakes'} of the app, from the button "This was wrong"`,
  ...list.map((w, n) => `\n${n + 1}. ${w.at}, ${w.why}: ${whyWords(w)}. ${w.when}${words && w.said ? `\nI said: ${JSON.stringify(w.said)}` : ''}\n${JSON.stringify(w.data)}`)].join('\n');
