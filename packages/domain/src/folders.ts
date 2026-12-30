import { z } from 'zod';

// Folders (FLD): everything that belongs to one thing lies in one place, also folders in folders.

export const KINDS_OF_PAPER = { syllabus: 'Syllabus', timetable: 'Timetable', material: 'Material', notes: 'Notes', other: 'Something else' } as const;
export type PaperKind = keyof typeof KINDS_OF_PAPER;
export const paperKind = z.enum(Object.keys(KINDS_OF_PAPER) as [PaperKind, ...PaperKind[]]);
/** `deep`: folders in folders. `space`: what the free storage holds, in bytes. */
export const ROOM = { deep: 4, folders: 200, space: 1_000_000_000, keepDays: 7 };
export const folderName = z.string().trim().min(1).max(60), paperName = z.string().trim().min(1).max(120), paperUse = z.string().trim().max(300);
/** Only links that open a page. Nothing else may be opened by a tap. */
export const link = z.url({ protocol: /^https?$/ }).max(1000);

// ---------- your own page in a folder ----------
/** The blocks, the way the editor (Tiptap) keeps them. Only what is on these lists is accepted, so nothing hidden gets in. */
const BLOCKS = ['paragraph', 'heading', 'bulletList', 'orderedList', 'listItem', 'taskList', 'taskItem', 'details', 'detailsSummary', 'detailsContent', 'callout', 'blockquote', 'horizontalRule', 'codeBlock', 'hardBreak', 'text', 'mention'] as const;
const Mark = z.strictObject({ type: z.enum(['bold', 'italic', 'strike', 'underline', 'code', 'link']), attrs: z.object({ href: link.optional() }).optional() });
export type PageBlock = { type: (typeof BLOCKS)[number]; text?: string | undefined; marks?: z.infer<typeof Mark>[] | undefined; attrs?: { level?: number | undefined; checked?: boolean | undefined; open?: boolean | undefined; start?: number | undefined; id?: string | undefined; label?: string | undefined } | undefined; content?: PageBlock[] | undefined };
const PageBlock: z.ZodType<PageBlock> = z.lazy(() => z.strictObject({
  type: z.enum(BLOCKS), text: z.string().max(20_000).optional(), marks: z.array(Mark).max(6).optional(), content: z.array(PageBlock).max(2000).optional(),
  attrs: z.object({ level: z.int().min(1).max(3).optional(), checked: z.boolean().optional(), open: z.boolean().optional(), start: z.int().optional(), id: z.uuid().optional(), label: z.string().max(200).optional() }).optional(),
}));
const deep = (b: PageBlock[] | undefined): number => (b?.length ? 1 + Math.max(...b.map((x) => deep(x.content))) : 0);
export const OwnPage = z.strictObject({ type: z.literal('doc'), content: z.array(PageBlock).max(2000) }).refine((p) => deep(p.content) <= 24 && JSON.stringify(p).length <= 50_000, 'This page is full. Begin a second one in another folder.');
export type OwnPage = z.infer<typeof OwnPage>;
/** Its rows as plain words: for the search, for the AI, and for the sheet on the desk. */
export function rows(p: OwnPage | null): { kind: 'text' | 'head' | 'point' | 'open' | 'done'; text: string }[] {
  const words = (b: PageBlock): string => (b.type === 'text' ? b.text ?? '' : b.type === 'mention' ? b.attrs?.label ?? '' : b.type === 'hardBreak' ? ' ' : (b.content ?? []).map(words).join(''));
  const walk = (b: PageBlock, kind: ReturnType<typeof rows>[number]['kind']): ReturnType<typeof rows> => (['paragraph', 'heading', 'codeBlock', 'detailsSummary'].includes(b.type)
    ? [{ kind: b.type === 'heading' || b.type === 'detailsSummary' ? 'head' : kind, text: words(b).trim() }] : (b.content ?? []).flatMap((c) => walk(c, b.type === 'taskItem' ? (b.attrs?.checked ? 'done' : 'open') : b.type === 'listItem' ? 'point' : kind)));
  return (p?.content ?? []).flatMap((b) => walk(b, 'text')).filter((r) => r.text);
}
export const plain = (p: OwnPage | null) => rows(p).map((r) => `${r.kind === 'done' ? '[done] ' : r.kind === 'open' ? '[open] ' : ''}${r.text}`).join('\n');

// ---------- what the app sees ----------
/** `quiet`: days since something changed in it. `away`: put away, with everything in it. `page`: something is written on its own page. */
export const Folder = z.object({ id: z.uuid(), up: z.uuid().nullable(), name: z.string(), away: z.boolean(), quiet: z.int(), page: z.boolean() });
export type Folder = z.infer<typeof Folder>;
/** `folder` is empty until it was put somewhere. `letter`: it came in with this letter. */
export const Paper = z.object({ id: z.uuid(), folder: z.uuid().nullable(), letter: z.uuid().nullable(), kind: paperKind, form: z.enum(['pdf', 'photo', 'text', 'link']), name: z.string(), url: z.string().nullable(), size: z.int(), /** What the app used it for */ used: z.string().nullable(), /** Its words are known, so they can be searched */ words: z.boolean(), /** The first of them */ peek: z.string().nullable().default(null), createdAt: z.iso.datetime() });
export type Paper = z.infer<typeof Paper>;
export const Papers = z.object({ papers: z.array(Paper), /** Bytes of the free space that are used */ used: z.int() });
export type Papers = z.infer<typeof Papers>;
/** What only opens with the folder: your page, and what is finished in it */
export const FolderInside = z.object({ page: OwnPage.nullable(), done: z.array(z.object({ id: z.uuid(), title: z.string() })), /** Everything that is done in it and in the folders below */ all: z.int().default(0) });
export type FolderInside = z.infer<typeof FolderInside>;

type Tree = Pick<Folder, 'id' | 'up' | 'name'>;
export const inside = <T extends Tree>(l: T[], id: string | null) => l.filter((f) => f.up === id);
/** The folder and everything below it */
export const below = (l: Tree[], id: string): string[] => [id, ...inside(l, id).flatMap((f) => below(l, f.id))];
/** From the top down to it */
export const above = <T extends Tree>(l: T[], id: string | null): T[] => { const f = l.find((x) => x.id === id); return f ? [...above(l, f.up), f] : []; };
const height = (l: Tree[], id: string): number => 1 + Math.max(0, ...inside(l, id).map((f) => height(l, f.id)));
/** Why this folder cannot lie there. Empty: it can. `id` is empty for a new one. */
export const misplaced = (l: Tree[], id: string | null, up: string | null) => (up !== null && !l.some((f) => f.id === up) ? 'That folder is gone.' : id && up && below(l, id).includes(up) ? 'A folder cannot lie in itself.' : above(l, up).length + (id ? height(l, id) : 1) > ROOM.deep ? `Folders go ${ROOM.deep} deep, no further.` : '');
/** All of them the way they lie in each other, for a list to choose from */
export const tree = <T extends Tree>(l: T[], up: string | null = null, deep = 0): (T & { deep: number })[] => inside(l, up).flatMap((f) => [{ ...f, deep }, ...tree(l, f.id, deep + 1)]);

const wordsOf = (s: string) => s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !SMALL.has(w));
const SMALL = new Set(['the', 'and', 'for', 'with', 'from', 'class', 'course', 'project', 'notes', 'folder', 'semester', 'year']);
/** Where does it belong (FLD-5)? The folder whose name is in the words most often. Only a suggestion, and only when one of them is clearly ahead. */
export function belongs<T extends Tree>(text: string, folders: T[]): T | undefined {
  const said = new Map<string, number>();
  for (const w of wordsOf(text)) said.set(w, (said.get(w) ?? 0) + 1);
  const score = (f: T) => { const name = wordsOf(f.name); return name.length && name.every((w) => said.has(w)) ? Math.min(...name.map((w) => said.get(w)!)) + name.length + above(folders, f.id).length / 10 : 0; };
  const l = folders.map((f) => [score(f), f] as const).filter(([s]) => s).sort((a, b) => b[0] - a[0]);
  return l[0] && l[0][0] !== l[1]?.[0] ? l[0][1] : undefined;
}
/** What kind of paper it probably is. The user can change it. */
export function kindOf(text: string): PaperKind {
  const t = text.toLowerCase();
  return /syllab|curriculum|course (outline|plan)/.test(t) ? 'syllabus' : /time ?table|class schedule/.test(t) || new Set(t.match(/\b(?:mon|tue|wed|thu|fri)/g)).size > 3 ? 'timetable' : /\b(my )?notes?\b|summary/.test(t.slice(0, 200)) ? 'notes' : /exercise|worksheet|slides|formula|chapter|script\b/.test(t.slice(0, 400)) ? 'material' : 'other';
}
export const megabytes = (bytes: number) => (bytes < 100_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${bytes < 10_000_000 ? (bytes / 1e6).toFixed(1).replace('.0', '') : Math.round(bytes / 1e6)} MB`);
