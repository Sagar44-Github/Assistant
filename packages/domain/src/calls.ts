import { z } from 'zod';
import { mins } from './time.ts';

// When the app may call, and in which tone.

/** The kinds a user can switch off, each with its name. */
export const CALLS = { morning: 'The morning message', finish: 'Before each finish-by time', event: 'Events and appointments', evening: 'The evening check-in', behind: 'Falling behind, or a deadline at risk' } as const;
export type CallKind = keyof typeof CALLS;
export const TONES = { gentle: 'Gentle', normal: 'Normal', firm: 'Firm' } as const;
const step = (max: number) => z.int().min(0).max(max).multipleOf(5);
export const Calls = z.strictObject({
  off: z.array(z.enum(Object.keys(CALLS) as [CallKind, ...CallKind[]])).max(5), tone: z.enum(['gentle', 'normal', 'firm']), /** Only what is urgent comes while the user sleeps (D10) */ quiet: z.boolean(),
  /** Minutes after waking up */ morning: step(240), /** Minutes before sleep */ evening: step(360), /** Minutes before an appointment. 0: only the evening before */ lead: step(240),
});
export type Calls = z.infer<typeof Calls>;
/** Until the user says something else */
export const USUAL_CALLS: Calls = { off: [], tone: 'normal', quiet: true, morning: 30, evening: 120, lead: 30 };

/** One line for what was changed in the settings. */
export function callWords(was: Calls, now: Calls) {
  const said = (Object.keys(CALLS) as CallKind[]).flatMap((k) => (was.off.includes(k) === now.off.includes(k) ? [] : [`${CALLS[k]}: ${now.off.includes(k) ? 'I stay silent' : 'I tell you'}.`]));
  if (was.tone !== now.tone) said.push({ gentle: 'I talk gently now.', normal: 'I talk normally again.', firm: 'I talk firmly now, and say it twice.' }[now.tone]);
  if (was.quiet !== now.quiet) said.push(now.quiet ? 'While you sleep, only what is urgent comes.' : 'Messages come at night too.');
  if (was.morning !== now.morning) said.push(now.morning ? `The morning message comes ${mins(now.morning)} after you wake up.` : 'The morning message comes when you wake up.');
  if (was.evening !== now.evening) said.push(`The evening check-in comes ${mins(now.evening)} before you sleep.`);
  if (was.lead !== now.lead) said.push(now.lead ? `I call you ${mins(now.lead)} before an appointment.` : 'I tell you about appointments only the evening before.');
  return said.join(' ');
}

/** One message on the call board. */
const when = z.iso.datetime();
export const Call = z.object({ id: z.uuid(), kind: z.string(), title: z.string(), body: z.string(), url: z.string(), at: when, isNew: z.boolean(), /** It never reached a phone: no phone is known, or it was too late to help */ missed: z.boolean(), entryId: z.uuid().nullable() });
export type Call = z.infer<typeof Call>;
export const CallList = z.object({ list: z.array(Call), /** Of the last 7 days */ sent: z.int(), onTime: z.int() });
export type CallList = z.infer<typeof CallList>;
