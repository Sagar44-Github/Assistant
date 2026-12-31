import { z } from 'zod';
import { Candidate } from './plan.ts';

// What the user throws in. Everything that came in together is one letter. A file never leaves the phone: only its words do, or pictures of pages that have no words.

/** The most in one letter. A picture costs a whole question to the AI, and there are about 95 of those a day. */
export const MOST = { pages: 200, pictures: 10, /** Pages without words that this device reads itself */ scans: 30, letters: 400_000, megabytes: 20, side: 1600 };
const words = z.string().max(MOST.letters);
/** Where a piece of the text comes from, see `Span` in packages/reader: from, to, page, x, y, w, h, reader, how sure, doubtful letters */
const Span = z.array(z.int().min(0)).min(9).max(60);
const Jpeg = z.string().max(1_500_000).regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/);
const NewPage = z.union([z.strictObject({ text: words, from: z.array(Span).max(20_000).optional() }), z.strictObject({ /** Always a JPEG that the app drew itself, so where a photo was taken is gone */ picture: Jpeg, /** What this device made out of it, to compare with */ guess: z.string().max(20_000).optional() }),
  z.strictObject({ picture: Jpeg, /** Only doubtful lines of other pages, cut out and numbered: which page, from, to */ lines: z.array(z.tuple([z.int().min(0).max(100), z.int().min(0), z.int().min(0)])).min(1).max(24) })]);
export type NewPage = z.infer<typeof NewPage>;
/** `hard`: the picture could not be read well */
export type LetterPage = NewPage | { text: string; hard: true; from?: number[][] };

export const LETTERS = { text: 'A text', photo: 'A photo', pdf: 'A PDF', file: 'A file' } as const;
const kind = z.enum(Object.keys(LETTERS) as [keyof typeof LETTERS, ...(keyof typeof LETTERS)[]]);
export const NewLetter = z.strictObject({ kind, name: z.string().trim().min(1).max(120), pages: z.array(NewPage).min(1).max(MOST.pages + 1), /** The paper it is made from. It has to be there already. */ paper: z.uuid().optional() })
  .refine((l) => l.pages.filter((p) => 'picture' in p).length <= MOST.pictures && l.pages.reduce((n, p) => n + ('text' in p ? p.text.length : 0), 0) <= MOST.letters, { path: ['pages'] });
export type NewLetter = z.infer<typeof NewLetter>;

/** One thing that was found. It is only a suggestion until the user keeps it. */
export const Find = Candidate.extend({ state: z.enum(['open', 'kept', 'gone']) });
export type Find = z.infer<typeof Find>;
/** The user has to look at it before it is kept */
export const unsure = (f: Find) => !!f.ask || f.check.length > 0;
/** waiting without a `why`: it is being read right now. With one: it is safe, and read again later. */
export const Letter = z.object({ id: z.uuid(), kind, name: z.string(), status: z.enum(['waiting', 'found', 'failed']), why: z.enum(['off', 'full', 'down', 'unclear']).nullable(), finds: z.array(Find), /** Parts of a very long letter that nobody read */ skipped: z.int().default(0), createdAt: z.iso.datetime() });
export type Letter = z.infer<typeof Letter>;
export const isReading = (l: Letter) => l.status === 'waiting' && !l.why;
export const KeptLetter = z.object({ id: z.uuid(), name: z.string(), createdAt: z.iso.datetime() });
export type KeptLetter = z.infer<typeof KeptLetter>;

/** Where a found thing stands (6.24): `of` is the page of the letter, `page` the page in its file, `box` the part of it in ‰, `odd` the doubtful letters of its quote. */
export const Spot = z.object({ n: z.int(), of: z.int(), page: z.int(), box: z.tuple([z.number(), z.number(), z.number(), z.number()]), odd: z.array(z.int()) });
export type Spot = z.infer<typeof Spot>;
/** Where these words stand in a text. Line ends and spaces may differ. */
export function placeOf(text: string, quote: string): { at: number; to: number } | null {
  const words = quote.split(/\s+/).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), m = words.length ? new RegExp(words.join('\\s+'), 'i').exec(text) : null;
  return m && { at: m.index, to: m.index + m[0].length };
}
/** The words of a letter, one page after the other */
export const wordsOf = (pages: LetterPage[]) => pages.flatMap((p) => ('text' in p && p.text ? [p.text] : [])).join('\n\n').trim();
/** The places of everything that was found. Nothing for texts, they have no place on a page. */
export function spotsOf(pages: LetterPage[], finds: Pick<Find, 'quote'>[]): Spot[] {
  const text = wordsOf(pages), raw = pages.flatMap((p, of) => ('text' in p && p.text ? [{ of, text: p.text, from: p.from ?? [] }] : [])), skip = raw.map((p) => p.text).join('\n\n').search(/\S/); let at = -skip;
  const parts = raw.map((p) => { const here = at; at += p.text.length + 2; return { ...p, at: here }; });
  return finds.flatMap((f, n): Spot[] => {
    const place = placeOf(text, f.quote), part = place && parts.findLast((p) => p.at <= place.at); if (!place || !part) return [];
    const day = /^[A-Z][a-z]+day, [\d:]+(?: to [\d:]+)?: /.exec(text.slice(place.at, place.to))?.[0].length ?? 0; // in a timetable the day and the time stand somewhere else on the page
    const a = place.at + day - part.at, z = place.to - part.at, spans = part.from.filter((s) => s[0]! < z && s[1]! > a), page = spans[0]?.[2]; if (page === undefined) return [];
    const near = spans.filter((s) => s[2] === page), x = Math.min(...near.map((s) => s[3]!)), y = Math.min(...near.map((s) => s[4]!));
    return [{ n, of: part.of, page, box: [x, y, Math.max(...near.map((s) => s[3]! + s[5]!)) - x, Math.max(...near.map((s) => s[4]! + s[6]!)) - y], odd: part.from.filter((s) => s[0]! < z && s[1]! > place.at - part.at).flatMap((s) => s.slice(9)).map((o) => o + part.at - place.at).filter((o) => o >= 0 && o < place.to - place.at) }];
  });
}
