import { z } from 'zod';
import { Again, againWords } from './again.ts';
import { Areas, area, Limits, ORDER, share } from './board.ts';
import { Calls } from './calls.ts';
import { City } from './weather.ts';
import { Folder, folderName, link, OwnPage, paperKind, paperName, paperUse } from './folders.ts';
import { Pace } from './pace.ts';
import { addDays, clock, daysBetween, dayWords, hhmm, isTimeZone, longDay, mins, wall } from './time.ts';

/** What is seen in the window, see docs/design.md, section 3. */
export const SCENES = {
  desk: 'At a desk', chem: 'Laboratory', bio: 'Microscope', board: 'Blackboard', maths: 'Formulas', circuit: 'Circuits', code: 'Programming', report: 'Pages on the wall', write: 'Writing', read: 'Reading', cards: 'Flash cards', language: 'Languages', group: 'Working together', talk: 'Giving a talk',
  call: 'A phone call', forms: 'Papers and forms', shop: 'Shopping', cook: 'Cooking', clean: 'Laundry', sport: 'Sport', music: 'Music', draw: 'Drawing', repair: 'Repairing', travel: 'Packing', sort: 'Sorting', friends: 'With people', quiet: 'A quiet room',
} as const;
export type Scene = keyof typeof SCENES;
const scene = z.enum(Object.keys(SCENES) as [Scene, ...Scene[]]);

const title = z.string().trim().min(1).max(200), day = z.iso.date(), time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), when = z.iso.datetime();
export const minuteOf = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3);

export const KINDS = ['exam', 'deadline', 'task'] as const;
/** Left out: the note stays as it is. Empty: it goes. */
const notes = z.string().trim().max(600).optional();
/** Which line of the letter board it belongs to. Left out: as it was. null: none of them. */
const part = area.nullable().optional();
/** The folder it lies in. Left out: as it was. null: in none. */
const folder = z.uuid().nullable().optional(), again = Again.optional();
/** One thing, the way the user says it: with days and times on the wall. */
export const NewItem = z.discriminatedUnion('type', [
  /** exam: study before it, with revision at the end. deadline: must be done by then. task: may wait a little when there is no room. */
  z.strictObject({ type: z.literal('work'), kind: z.enum(KINDS).optional(), title, scene, minutes: z.int().min(5).max(6000).multipleOf(5), /** Nobody said yet that the minutes are right */ guessed: z.boolean().optional(), /** What the app guessed before it looked at the pace of the user */ guess: z.int().min(5).max(6000).multipleOf(5).optional(), day, time: time.optional(), again, area: part, folder, notes }),
  z.strictObject({ type: z.literal('event'), title, scene, day, again, area: part, folder, notes }),
  /** `weekdays`: every week on these days, 0 is Sunday. `day` is then the first day it can be on, `until` the last one. `every`: 2 is every second week, counted from the week of `day`. */
  z.strictObject({ type: z.literal('fixed'), title, scene, day, from: time, to: time, weekdays: z.array(z.int().min(0).max(6)).min(1).max(7).optional(), until: day.optional(), every: z.literal(2).optional(), /** Not together with `weekdays` */ again, area: part, folder, notes }),
  z.strictObject({ type: z.literal('goal'), title, scene, area: part, folder, notes }),
  /** No date yet. It waits, and the planner does not know it. */
  z.strictObject({ type: z.literal('later'), title, scene, area: part, folder, notes }),
]);

/** When the head is fresh. Every day at the same time on the clock. */
export const Fresh = z.strictObject({ from: time, to: time });
export type Fresh = z.infer<typeof Fresh>;
const HARD: Scene[] = ['maths', 'code', 'circuit', 'chem', 'bio', 'write', 'report'];
/** Does it need a fresh head? What the user said, or a guess */
export const isHeavy = (i: { heavy: boolean | null; kind: string | null; scene: string }) => i.heavy ?? (i.kind === 'exam' || HARD.includes(i.scene as Scene));

/** Life changes: less time for some days (and slowly back to normal), away for a part of a day, or a longer day. The reason is never asked. */
export const DayChange = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('less'), from: day, to: day, percent: z.int().min(0).max(90), ease: z.int().min(0).max(5) }),
  z.strictObject({ kind: z.literal('away'), day, from: time, to: time }),
  z.strictObject({ kind: z.literal('longer'), day, minutes: z.int().min(30).max(90).multipleOf(30) }),
  /** Good night: from this time on nothing more happens on this day */
  z.strictObject({ kind: z.literal('over'), day, from: time }),
]);
export type DayChange = z.infer<typeof DayChange>;

// ---------- the usual day. In minutes after midnight, and it goes from 4 AM to 4 AM, so a night is one piece ----------
export const DAWN = 240, NIGHT = DAWN + 1440;
const quarter = z.int().min(DAWN).max(NIGHT).multipleOf(15);
/** away: out of the house, nothing can be finished in that time. The others only take their time out of the day. */
export const Block = z.strictObject({ id: z.string().min(1).max(40), name: z.string().trim().min(1).max(30), kind: z.enum(['meal', 'sport', 'away', 'own']), at: quarter, len: z.int().min(15).max(960).multipleOf(15) });
export type Block = z.infer<typeof Block>;
export const UsualDay = z.strictObject({ wake: quarter, sleep: quarter, blocks: z.array(Block).max(12) });
export type UsualDay = z.infer<typeof UsualDay>;
/** A day that is not like the others. It comes every week on some weekdays, like a class day, or from one date to another, like exam weeks. The usual day under it stays as it is. `most`: so much work and no more, 0 is a free day. */
export const DayKind = z.strictObject({ id: z.uuid(), name: z.string().trim().min(1).max(30), day: UsualDay, most: z.int().min(0).max(960).multipleOf(15).optional(), weekdays: z.array(z.int().min(0).max(6)).min(1).max(7).optional(), from: day.optional(), to: day.optional() });
export type DayKind = z.infer<typeof DayKind>;
export const Routine = z.strictObject({ week: UsualDay, weekend: UsualDay, kinds: z.array(DayKind).max(8).optional() });
export type Routine = z.infer<typeof Routine>;
const someday = (): UsualDay => ({ wake: 420, sleep: 1380, blocks: [{ id: 'breakfast', name: 'Breakfast', kind: 'meal', at: 450, len: 30 }, { id: 'lunch', name: 'Lunch', kind: 'meal', at: 750, len: 45 }, { id: 'dinner', name: 'Dinner', kind: 'meal', at: 1170, len: 45 }] });
/** Until the user says how their days are. */
export const USUAL: Routine = { week: someday(), weekend: someday() };
/** A first guess of a day, when only getting up and going to sleep are known: the meals keep their distance to them. */
export function dayFrom(wake: number, sleep: number): UsualDay {
  const early = wake + 30, noon = Math.max(750, early + 210), late = Math.max(1170, noon + 270);
  return { wake, sleep, blocks: someday().blocks.map((b, i) => ({ ...b, at: [early, noon, late][i]! })).filter((b) => b.at + b.len <= sleep - 30) };
}
const weekday = (day: string) => new Date(day).getUTCDay();
/** What comes only for some time wins over what comes every week */
export const kindOn = (r: Routine, day: string) => r.kinds?.find((k) => k.from && k.from <= day && day <= k.to!) ?? r.kinds?.find((k) => k.weekdays?.includes(weekday(day)));
export const usual = (r: Routine, day: string) => kindOn(r, day)?.day ?? r[weekday(day) % 6 ? 'week' : 'weekend'];
/** Why this kind of day cannot be, or nothing when it can */
export function kindProblem(k: DayKind, r: Routine) {
  if (!k.weekdays === !(k.from && k.to)) return 'Say on which weekdays it comes, or from when until when.';
  if (k.from && k.to! < k.from) return 'It ends before it begins.';
  const there = r.kinds?.find((o) => o.id !== k.id && (k.weekdays ? o.weekdays?.some((d) => k.weekdays!.includes(d)) : o.from && o.from <= k.to! && k.from! <= o.to!));
  return there ? `${there.name} is there already.` : usualProblem(k.day);
}
/** every Monday and Thursday, or from 5 to 9 January */
export const kindWhen = (k: DayKind) => (k.weekdays ? everyWeek(k.weekdays) : k.from === k.to ? longDay(k.from!) : `${longDay(k.from!)} to ${longDay(k.to!)}`);
/** Why this cannot be at that time, or nothing when it can. `id`: wake, sleep, or a block. */
export function clash(s: UsualDay, id: string, at: number, len = 0) {
  const others = s.blocks.filter((b) => b.id !== id).sort((a, b) => a.at - b.at), first = others[0], last = others.at(-1);
  if (id === 'wake') return at < DAWN ? 'A day starts at 4 AM here.' : first && at > first.at ? `${first.name} is at ${clock(first.at)}. Move that first.` : at > s.sleep - 240 ? `You go to sleep at ${clock(s.sleep)}.` : '';
  if (id === 'sleep') return at > NIGHT ? 'A day ends at 4 AM here.' : last && at < last.at + last.len ? `${last.name} ends at ${clock(last.at + last.len)}. Move that first.` : at < s.wake + 240 ? `You wake up at ${clock(s.wake)}.` : '';
  if (at < s.wake) return `You wake up at ${clock(s.wake)}.`;
  if (at + len > s.sleep) return `You go to sleep at ${clock(s.sleep)}.`;
  const there = others.find((b) => at < b.at + b.len && b.at < at + len);
  return there ? `${there.name} is there already.` : '';
}
export const usualProblem = (s: UsualDay) => (new Set(s.blocks.map((b) => b.id)).size < s.blocks.length ? 'Something is in there twice.' : [{ id: 'wake', at: s.wake, len: 0 }, { id: 'sleep', at: s.sleep, len: 0 }, ...s.blocks].map((b) => clash(s, b.id, b.at, b.len)).find(Boolean) ?? '');

export type Weekly = { weekdays?: number[] | null | undefined; until?: string | null | undefined; every?: number | null | undefined };
const week = (day: string) => Math.floor((Date.parse(day) / 86_400_000 + 3) / 7); // counted from Monday to Sunday
/** What comes every week: is it on this day? `first`: a day in the week it begins. */
export const comesOn = (w: Weekly, first: string, day: string) => !!w.weekdays?.includes(weekday(day)) && day >= first && (!w.until || day <= w.until) && (week(day) - week(first)) % (w.every || 1) === 0;
const NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** every Monday and Thursday */
export const everyWeek = (days: number[]) => { const l = [1, 2, 3, 4, 5, 6, 0].filter((d) => days.includes(d)); return l.length === 7 ? 'every day' : l.join() === '1,2,3,4,5' ? 'Monday to Friday' : `every ${names(l.map((d) => NAMES[d]!))}`; };
/** every second Monday */
export const rhythm = ({ weekdays, every }: Weekly) => { const l = everyWeek(weekdays ?? []); return !every ? l : weekdays?.length === 1 ? l.replace('every', 'every second') : `every second week, ${l.replace(/^every (?!day)/, '')}`; };
export const ends = ({ until }: Weekly) => (until ? `, until ${longDay(until).replace(/^\w+, /, '')}` : '');
export type NewItem = z.infer<typeof NewItem>;

/** It waits for somebody, and leaves the days until then. `ask`: on this day I ask if it is here. */
export const Waiting = z.strictObject({ for: z.string().trim().min(1).max(80), ask: day });
export type Waiting = z.infer<typeof Waiting>;
/** I ask on its last day at the latest, and never on the same day again */
export const askDay = (today: string, last: string | null, days = 3) => { const at = addDays(today, days), end = last && last < at ? last : at; return end > today ? end : addDays(today, 1); };

/** Everything that comes after it, one behind the other */
export const comesAfter = (l: readonly { id: string; after: string[] }[], id: string): Set<string> => { const out = new Set<string>(), go = (x: string) => { for (const i of l) if (i.after.includes(x) && !out.has(i.id)) { out.add(i.id); go(i.id); } }; go(id); return out; };

/** One short question, only when it is really unclear. Every answer is the finished thing. `open`: something is still missing, so the form opens with it. */
export const Question = z.strictObject({ words: z.string(), answers: z.array(z.strictObject({ label: z.string(), item: NewItem, open: z.boolean().optional() })).min(2).max(3) });
export type Question = z.infer<typeof Question>;
/** Something the app found in a text or a file. It is only a suggestion until the user says yes. */
export const Candidate = z.strictObject({ ask: Question.optional(), item: NewItem, /** What the user should look at, in words. Empty: it was clear. */ check: z.array(z.string()), /** Where it comes from */ quote: z.string(), unclear: z.enum(['no', 'kind', 'day']) });
export type Candidate = z.infer<typeof Candidate>;

/** What the app says or asks by itself, and the day the user last answered it */
export const HINTS = ['habit', 'away', 'review', 'tour'] as const;
export type Hints = Partial<Record<(typeof HINTS)[number], string>>;
/** Stands there for the tour until the person has seen it. Who was here before the tour existed has nothing there and is left alone. */
export const NEW = 'new';

// ---------- changes. Nothing else may change what belongs to the user. ----------
export const Op = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('item.create'), item: NewItem }),
  z.strictObject({ op: z.literal('item.update'), id: z.uuid(), item: NewItem }),
  z.strictObject({ op: z.literal('item.progress'), id: z.uuid(), percent: z.int().min(0).max(100).multipleOf(5) }),
  /** It is done, and it took this long */
  z.strictObject({ op: z.literal('item.took'), id: z.uuid(), minutes: z.int().min(5).max(6000).multipleOf(5) }),
  /** So long somebody worked on it in the focus room. It changes nothing about what is left. */
  z.strictObject({ op: z.literal('item.spent'), id: z.uuid(), minutes: z.int().min(1).max(720) }),
  /** It waits for somebody, or not any more */
  z.strictObject({ op: z.literal('item.wait'), id: z.uuid(), waiting: Waiting.nullable() }),
  /** First these, then this one. Empty: in any order. */
  z.strictObject({ op: z.literal('item.after'), id: z.uuid(), after: z.array(z.uuid()).max(20) }),
  /** It needs a fresh head, or not */
  z.strictObject({ op: z.literal('item.heavy'), id: z.uuid(), heavy: z.boolean() }),
  z.strictObject({ op: z.literal('item.archive'), id: z.uuid() }),
  z.strictObject({ op: z.literal('entry.done'), id: z.uuid(), done: z.boolean() }),
  /** A part of a day that is over was done after all: ticked without a connection, or forgotten */
  z.strictObject({ op: z.literal('entry.late'), id: z.uuid() }),
  /** The user puts a part on a day, and it stays there. No day: the planner decides again. */
  z.strictObject({ op: z.literal('entry.move'), id: z.uuid(), day: day.nullable() }),
  z.strictObject({ op: z.literal('day.change'), change: DayChange }),
  z.strictObject({ op: z.literal('day.back'), id: z.uuid() }),
  /** Too full: what is not in `keep` gets a later end, as little as possible, until everything fits. An exam always keeps its day. */
  z.strictObject({ op: z.literal('ends.later'), keep: z.array(z.uuid()).max(100) }),
  z.strictObject({ op: z.literal('routine.set'), part: z.enum(['week', 'weekend']), day: UsualDay }),
  /** Another kind of day, new or changed. Away: the usual day counts there again. */
  z.strictObject({ op: z.literal('routine.kind'), kind: DayKind }),
  z.strictObject({ op: z.literal('routine.drop'), id: z.uuid() }),
  /** The app asked or said something, and the user has seen it. It does not come again for a while. */
  z.strictObject({ op: z.literal('hint.seen'), what: z.enum(HINTS) }),
  z.strictObject({ op: z.literal('settings.update'), timezone: z.string().max(60).refine(isTimeZone) }),
  z.strictObject({ op: z.literal('calls.set'), calls: Calls }),
  /** The whole board in its new order. `renamed`: this line has another name now. */
  z.strictObject({ op: z.literal('areas.set'), areas: Areas, renamed: z.tuple([area, area]).optional() }),
  z.strictObject({ op: z.literal('limits.set'), limits: Limits.nullable() }),
  /** Tasks have a time to finish by, or only a length */
  z.strictObject({ op: z.literal('times.set'), show: z.boolean() }),
  /** From when until when the head is fresh. null: at no special time. */
  z.strictObject({ op: z.literal('fresh.set'), fresh: Fresh.nullable() }),
  z.strictObject({ op: z.literal('city.set'), city: City.nullable() }),
  /** What was missed comes on top of the next day, or goes to a day with more room */
  z.strictObject({ op: z.literal('missed.set'), top: z.boolean() }),
  /** The words of a letter stay after it was sorted: from now on for all of them, or for one */
  z.strictObject({ op: z.literal('letters.keep'), keep: z.boolean() }),
  z.strictObject({ op: z.literal('letter.keep'), id: z.uuid(), keep: z.boolean() }),
  /** What was found in a letter is decided, by its number. What is kept comes as `item.create` in the same change. 'all': the letter goes away. */
  z.strictObject({ op: z.literal('letter.sort'), id: z.uuid(), kept: z.array(z.int().min(0)).max(60), gone: z.union([z.array(z.int().min(0)).max(60), z.literal('all')]) }),
  /** Folders and papers. The phone chooses the id of what is new, so it can go there at once. */
  z.strictObject({ op: z.literal('folder.create'), id: z.uuid(), name: folderName, up: z.uuid().nullable() }),
  z.strictObject({ op: z.literal('folder.update'), id: z.uuid(), name: folderName.optional(), up: z.uuid().nullable().optional(), away: z.boolean().optional() }),
  z.strictObject({ op: z.literal('folders.sort'), ids: z.array(z.uuid()).min(1).max(200) }),
  z.strictObject({ op: z.literal('folder.write'), id: z.uuid(), page: OwnPage }),
  /** What lies in it: tasks and folders move up, its papers go. The app asks first. */
  z.strictObject({ op: z.literal('folder.drop'), id: z.uuid() }),
  z.strictObject({ op: z.literal('paper.link'), id: z.uuid(), folder: z.uuid(), name: paperName, url: link }),
  z.strictObject({ op: z.literal('paper.set'), id: z.uuid(), folder: z.uuid().optional(), name: paperName.optional(), kind: paperKind.optional(), used: paperUse.optional() }),
  z.strictObject({ op: z.literal('paper.drop'), id: z.uuid() }),
  /** A letter goes into a folder: its files are kept, or its words if it had none */
  z.strictObject({ op: z.literal('letter.file'), id: z.uuid(), folder: z.uuid(), kind: paperKind }),
]);
export type Op = z.infer<typeof Op>;
/** The way back. Made from what was there before, never sent by anybody. */
export type InverseOp = Extract<Op, { op: 'item.archive' | 'entry.done' | 'day.back' | 'settings.update' | 'calls.set' | 'limits.set' | 'missed.set' | 'times.set' | 'fresh.set' | 'city.set' | 'letters.keep' | 'letter.keep' }> | { op: 'item.restore'; id: string; status: 'open' | 'done' }
  | { op: 'item.put' | 'entry.put' | 'entry.missed' | 'day.put'; id: string; row: Record<string, unknown> } | { op: 'routine.put'; routine: Routine | null } | { op: 'hint.put'; hints: Hints | null } | { op: 'areas.put'; /** null: no order was chosen yet */ areas: string[] | null; items: { id: string; area: string | null }[] } | { op: 'letter.put'; id: string; states: ('open' | 'kept' | 'gone')[] }
  | Extract<Op, { op: 'folders.sort' | 'paper.drop' }> | { op: 'folder.put' | 'paper.put'; id: string; row: Record<string, unknown> } | { op: 'folder.gone'; id: string } | { op: 'folder.back'; id: string; items: string[]; folders: string[]; papers: string[] };
/** `yes` is the number of the plan the user saw when they agreed. It counts for no other plan. */
export const NewChange = z.strictObject({ ops: z.array(Op).min(1).max(61), yes: z.int().optional(), /** Only say what it would do. Nothing changes. */ dry: z.boolean().optional() });

// ---------- the plan as the app sees it ----------
/** `day` is the waking day it belongs to. */
export const Item = z.object({ id: z.uuid(), /** It comes again */ again: Again.nullable().default(null), /** What has to be done first and is still open */ after: z.array(z.uuid()).default([]), /** It needs a fresh head */ heavy: z.boolean().default(false), /** Minutes in the focus room */ spent: z.int().default(0), /** For somebody, so it is on no day */ waiting: Waiting.nullable().default(null), /** It comes from the Google Calendar and is only changed there */ feed: z.boolean().default(false), type: z.enum(['work', 'event', 'fixed', 'goal', 'later']), kind: z.enum(KINDS).nullable(), area: z.string().nullable(), folder: z.uuid().nullable().default(null), /** 0 fine, 1 one day left, 2 tight, 3 does not fit */ risk: z.int(), title: z.string(), scene, day, at: when.nullable(), end: when.nullable(), /** It comes every week on these days. `day`, `at` and `end` are the next time. */ weekdays: z.array(z.int()).nullable(), until: day.nullable().default(null), /** 2: every second week */ every: z.int().nullable().default(null), minutes: z.int().nullable(), left: z.int().nullable(), guessed: z.boolean(), /** The first guess of the app */ guess: z.int().nullable().default(null), notes: z.string().nullable(), /** Days since something of it was done, or since it was thrown in */ waited: z.int() });
export type Item = z.infer<typeof Item>;
/** `by` is empty when it should be done as soon as possible, or when the user wants no times. */
export const Entry = z.object({ id: z.uuid(), itemId: z.uuid(), day, minutes: z.int(), by: when.nullable(), done: z.boolean(), part: z.int(), parts: z.int(), kind: z.enum(['work', 'revision', 'goal']), pinned: z.boolean(), reason: z.string() });
export type Entry = z.infer<typeof Entry>;
/** `day`: how the usual day would look then. `late`: they stay up longer, otherwise they are up earlier. `days`: so many days say so. */
export const Habit = z.object({ part: z.enum(['week', 'weekend']), late: z.boolean(), day: UsualDay, days: z.int() });
export type Habit = z.infer<typeof Habit>;
export const Plan = z.object({
  day, seq: z.int(), /** The limit of today, with what is already done. */ capacity: z.int(), /** The limit of each day from today, for about two months */ caps: z.array(z.int()), items: z.array(Item), entries: z.array(Entry), overflow: z.array(z.object({ itemId: z.uuid(), minutes: z.int() })),
  /** Why something open is not on today. `day`: when it begins. `by`: what has the room instead. */
  notToday: z.array(z.object({ itemId: z.uuid(), code: z.string(), day: day.nullable(), by: z.array(z.uuid()) })),
  /** Too much: longer days that would help, and if they are enough. `choose`: only things with a hard end are left. */
  overload: z.object({ days: z.array(z.object({ day, minutes: z.int() })), enough: z.boolean(), choose: z.boolean(), /** More longer days in a row would be too many */ rest: z.boolean().optional() }).nullable(),
  /** Minutes that were not done in the last three days, when it is too much to catch up by itself. Otherwise 0. */ behind: z.int(), /** When and how the app may call */ calls: Calls,
  /** The letter board, the first one wins */ areas: z.array(z.string()), /** The user said yes to this order */ ordered: z.boolean().default(false), /** The most work a day may hold, if the user said so */ limits: Limits.nullable(), /** Letters stay after they were sorted */ keep: z.boolean().default(false), /** Missed work comes on top of the next day */ onTop: z.boolean().default(true), /** How long things really take, compared with the first guess */ pace: Pace.default([]), /** Tasks have a time to finish by. Off: `by` is only a real end */ times: z.boolean().default(true), /** Minutes the limit of today grew by, because of that */ longer: z.int().default(0), folders: z.array(Folder).default([]),
  /** When hard work is planned. Empty: at any time */ fresh: Fresh.nullable().default(null),
  /** The user was not here for some days and did not look yet at what they missed. `days`: the whole days between */ away: z.object({ from: day, to: day, days: z.int() }).nullable().default(null),
  /** Its weather is outside the window. Empty: it always rains a little */ city: City.nullable().default(null),
  /** Empty until the user said how their days are. Then USUAL counts. */ routine: Routine.nullable(),
  /** The real days look different from the usual one that was said. It is only a question. */ habit: Habit.nullable().default(null),
  /** Somebody new, who was not shown around yet */ tour: z.boolean().default(false),
  changes: z.array(z.object({ id: z.uuid(), change: DayChange })), /** Not done on the days before, and planned again */ missed: z.array(z.uuid()), /** Everything is done early: this part could come today */ offer: z.uuid().nullable(),
});
export type Plan = z.infer<typeof Plan>;
export const freshWords = (f: Fresh) => `${clock(minuteOf(f.from))} to ${clock(minuteOf(f.to))}`;
/** To sort by the time to finish by. Without a time it is already late and comes first, unless the user wants no times: then real ends come first. */
export const endOfPart = (e: Entry, p: Plan) => e.by ?? (p.times === false ? '9' : '0');
export const Changed = z.object({ id: z.uuid(), summary: z.string(), plan: Plan });
export type Changed = z.infer<typeof Changed>;
/** Too big to happen without a yes. Nothing was changed yet. */
export const Proposal = z.object({ ask: z.string(), seq: z.int(), /** Minutes that would still find no room */ left: z.int(), /** Only when it was tried: the plan as it would be */ plan: Plan.optional() });
export type Proposal = z.infer<typeof Proposal>;

// ---------- the planner's reasons, in words ----------
export const names = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`);
const WHY: Record<string, string> = {
  GUARANTEE_SLICE: 'A part comes early, so it is never forgotten.', BALANCING: 'This day has the most room for it.', OVERFLOW_DEFERRED: 'It made room for something that cannot wait.', NEW_HIGHER_PRIORITY: 'Something more urgent needed its place.',
  STRETCH_ACCEPTED: 'It uses the longer day you agreed to.', TASK_MISSED: 'It was not done before, so it is planned again.', CARRIED: 'It was not done in its time, so it comes on top of this day.', CAPACITY_REDUCED: 'The day it had before has less room now.', DEADLINE_CHANGED: 'It has to be finished earlier now.', PULLED_FORWARD: 'You took it early.', PINNED: 'You put it here, so it stays here.',
};
export const why = (e: Entry) => (e.pinned && e.reason !== 'PULLED_FORWARD' ? WHY['PINNED']! : e.kind === 'goal' ? 'Only when there is time left.' : e.kind === 'revision' ? 'Revision, close to the end.' : WHY[e.reason] ?? '');
export function whyNotToday(x: Plan['notToday'][number], p: Plan) {
  const by = names(x.by.flatMap((id) => p.items.find((i) => i.id === id)?.title ?? [])), on = x.day ? dayWords(x.day, p.day) : '';
  const item = p.items.find((i) => i.id === x.itemId), part = Math.min(...p.entries.filter((e) => e.itemId === x.itemId && !e.done).map((e) => e.minutes)), free = p.capacity - p.entries.reduce((s, e) => s + (e.day === p.day && e.kind !== 'goal' ? e.minutes : 0), 0);
  return ({
    NO_ROOM: 'There is no room for it before its end.', PINNED: `You moved it to ${on.replace(/^on /, '')}.`, MADE_ROOM: `It made room today for ${by || 'something more urgent'}.`, STAYED: `It already had its place ${on}.`, REVISION: `Its revision begins ${on}.`,
    AGAIN: `It comes ${item?.again ? againWords(item.again) : 'again'}, so it is not time for it yet.`,
    FULL: free > 0 && part > free ? `The next part takes ${mins(part)}, and ${by ? `after ${by} ` : ''}only ${mins(free)} ${free === 1 ? 'is' : 'are'} left today.` : by ? `Today is full with ${by}.` : 'Today has no room left.', EMPTIER_DAY: `There is more room ${on}.`, SPREAD: `You learn for it on several days. The next session is ${on}.`, AFTER: `${by || 'Something else'} comes first.`,
  } as Record<string, string>)[x.code] ?? '';
}
/** Why it is on today: its end, what the planner decided, and what still follows. */
export function whyToday(i: Item, p: Plan) {
  if (i.type === 'goal') return ['Only when there is time left.'];
  const mine = p.entries.filter((e) => e.itemId === i.id), more = mine.filter((e) => e.day > p.day).length, end = dayWords(i.day, p.day), late = i.day < p.day;
  const reasons = mine.filter((e) => e.day === p.day && !e.done && (i.day > p.day || e.pinned)).map(why); // on the last day there is no other choice to explain
  return [...new Set([late ? `It was due ${end}.` : i.kind === 'exam' ? `The exam is ${end}.` : `It is due ${end}${i.kind === 'task' ? ', but it may wait' : ''}.`, ...reasons, more ? `${more === 1 ? 'One more part follows' : `${more} more parts follow`} after this one.` : ''])].filter(Boolean);
}
/** What decided it: how firm its end is, and then the four parts the planner weighs. The number, 0 to 1, says how much each one pushes. */
export function decided(i: Item, { day: today, areas }: Pick<Plan, 'day' | 'areas'>): [string, string, number][] {
  const n = daysBetween(today, i.day), place = i.area === null ? -1 : areas.indexOf(i.area), left = i.left ?? 0, days = (d: number) => `${d} ${d === 1 ? 'day' : 'days'}`;
  return [
    ['How firm', i.kind === 'exam' ? 'An exam, its day is fixed' : i.kind === 'deadline' ? 'It has a firm end' : 'It may wait a few days', i.kind === 'exam' ? 1 : i.kind === 'deadline' ? 0.7 : 0.35],
    ['How important', place < 0 ? 'You did not say where it belongs' : `${i.area}, ${ORDER[place]} on your board`, share(i.area, areas)],
    ['How close', n > 0 ? `${days(n)} left` : n ? `${days(-n)} late` : 'The last day', n > 0 ? 1 / (1 + n / 3) : 1],
    ['How much work', `${mins(left)} left`, Math.min(1, left / 420)],
    ['How long it waits', i.waited ? days(i.waited) : 'Since today', Math.min(1, i.waited / 7)],
  ];
}
export function changeWords(c: DayChange, today: string) {
  const on = (day: string) => dayWords(day, today), at = (t: string) => clock(minuteOf(t));
  if (c.kind === 'away') return `You are away ${on(c.day)}, ${at(c.from)} to ${at(c.to)}.`;
  if (c.kind === 'over') return `You call it a day ${c.day === today ? '' : `${on(c.day)} `}at ${at(c.from)}.`;
  if (c.kind === 'longer') return `Your day is ${mins(c.minutes)} longer ${on(c.day)}.`;
  const bare = (day: string) => on(day).replace(/^on /, ''), days = c.from === c.to ? on(c.from) : `from ${bare(c.from)} until ${bare(c.to)}`, then = c.ease ? ` After that it gets more again, slowly, until ${bare(addDays(c.to, c.ease + 1))}.` : '';
  return `${c.percent ? `I plan only ${c.percent}% of your time ${days}` : `I plan nothing ${days}`}.${then}`;
}
/** One thing the way the user would say it, so one fact of it can be changed. */
export function asSaid(i: Item, tz: string): NewItem {
  const at = i.at ? wall(new Date(i.at), tz) : null, day = at?.day ?? i.day, base = { title: i.title, scene: i.scene }, again = i.again && { again: i.again };
  if (i.type === 'goal' || i.type === 'later') return { type: i.type, ...base };
  if (i.type === 'work') return { type: 'work', kind: i.kind ?? 'deadline', ...base, day, minutes: i.minutes!, guessed: i.guessed, ...(at && { time: hhmm(at.minute) }), ...again };
  return i.type === 'event' ? { type: 'event', ...base, day, ...again } : { type: 'fixed', ...base, day, ...again, from: hhmm(at!.minute), to: hhmm(wall(new Date(i.end!), tz).minute), ...(i.weekdays && { weekdays: i.weekdays, ...(i.until && { until: i.until }), ...(i.every === 2 && { every: 2 as const }) }) };
}
