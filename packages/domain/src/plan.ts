import { z } from 'zod';
import { isTimeZone } from './time.ts';

/** What is seen in the window, see docs/design/design-system.md, section 3. */
export const SCENES = {
  desk: 'At a desk', chem: 'Laboratory', bio: 'Microscope', board: 'Blackboard', maths: 'Formulas', circuit: 'Circuits', code: 'Programming', report: 'Pages on the wall', write: 'Writing', read: 'Reading', cards: 'Flash cards', language: 'Languages', group: 'Working together', talk: 'Giving a talk',
  call: 'A phone call', forms: 'Papers and forms', shop: 'Shopping', cook: 'Cooking', clean: 'Laundry', sport: 'Sport', music: 'Music', draw: 'Drawing', repair: 'Repairing', travel: 'Packing', sort: 'Sorting', friends: 'With people', quiet: 'A quiet room',
} as const;
export type Scene = keyof typeof SCENES;
const scene = z.enum(Object.keys(SCENES) as [Scene, ...Scene[]]);

const title = z.string().trim().min(1).max(200), day = z.iso.date(), time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), when = z.iso.datetime();
export const minuteOf = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3);

/** One thing, the way the user says it: with days and times on the wall. */
export const NewItem = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('work'), title, scene, minutes: z.int().min(5).max(6000).multipleOf(5), day, time: time.optional() }),
  z.strictObject({ type: z.literal('event'), title, scene, day }),
  z.strictObject({ type: z.literal('fixed'), title, scene, day, from: time, to: time }),
]);
export type NewItem = z.infer<typeof NewItem>;

// ---------- changes. Nothing else may change what belongs to the user. ----------
export const Op = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('item.create'), item: NewItem }),
  z.strictObject({ op: z.literal('item.archive'), id: z.uuid() }),
  z.strictObject({ op: z.literal('entry.done'), id: z.uuid(), done: z.boolean() }),
  z.strictObject({ op: z.literal('settings.update'), timezone: z.string().max(60).refine(isTimeZone) }),
]);
export type Op = z.infer<typeof Op>;
/** The way back. Made from what was there before, never sent by anybody. */
export type InverseOp = Exclude<Op, { op: 'item.create' }> | { op: 'item.restore'; id: string; status: 'open' | 'done' };
export const NewChange = z.strictObject({ ops: z.array(Op).min(1).max(20) });

// ---------- the plan as the app sees it ----------
/** `day` is the waking day it belongs to. */
export const Item = z.object({ id: z.uuid(), type: z.enum(['work', 'event', 'fixed']), title: z.string(), scene, day, at: when.nullable(), end: when.nullable(), minutes: z.int().nullable(), left: z.int().nullable() });
export type Item = z.infer<typeof Item>;
/** `by` is empty when it should be done as soon as possible. */
export const Entry = z.object({ id: z.uuid(), itemId: z.uuid(), day, minutes: z.int(), by: when.nullable(), done: z.boolean(), part: z.int(), parts: z.int() });
export type Entry = z.infer<typeof Entry>;
export const Plan = z.object({ day, /** The limit of today, with what is already done. */ capacity: z.int(), items: z.array(Item), entries: z.array(Entry), overflow: z.array(z.object({ itemId: z.uuid(), minutes: z.int() })) });
export type Plan = z.infer<typeof Plan>;
export const Changed = z.object({ id: z.uuid(), summary: z.string(), plan: Plan });
export type Changed = z.infer<typeof Changed>;
