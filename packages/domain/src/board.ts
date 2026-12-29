import { z } from 'zod';
import { mins } from './time.ts';

// ---------- the letter board: what comes first (PRI-1) ----------
/** Until the user puts up their own lines. */
export const AREAS = ['Studies', 'Health', 'Family', 'Money', 'Errands', 'Hobbies'];
export const area = z.string().trim().min(1).max(22);
export const Areas = z.array(area).min(1).max(10).refine((l) => new Set(l.map((a) => a.toLowerCase())).size === l.length, 'It is on the board already.');
export const ORDER = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
/** Its place, 1 comes first. Where nobody said where it belongs: the middle, so it neither wins nor loses by that. */
export const rank = (name: string | null, areas: string[]) => { const i = name === null ? -1 : areas.indexOf(name); return i < 0 ? (areas.length + 1) / 2 : i + 1; };
/** 1 for the first line, 0 for the last, the same as in the planner. */
export const share = (name: string | null, areas: string[]) => (areas.length < 2 ? 1 : (areas.length - rank(name, areas)) / (areas.length - 1));

const list = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`), are = (l: string[]) => (l.length > 1 ? 'are' : 'is');
/** One line about what changed. `moved`: something belonged to a line that is gone. */
export function areaWords(was: string[], now: string[], renamed?: [string, string], moved = false) {
  if (renamed) return `${renamed[0]} is called ${renamed[1]} now.`;
  const more = now.filter((a) => !was.includes(a)), gone = was.filter((a) => !now.includes(a));
  if (more.length || gone.length) return [more.length && `${list(more)} ${are(more)} on the board now.`, gone.length && `${list(gone)} ${are(gone)} off the board.`, moved && `What belonged there belongs to ${now.at(-1)} now.`].filter(Boolean).join(' ');
  const one = now.find((a) => was.indexOf(a) !== now.indexOf(a) && was.filter((x) => x !== a).join('\n') === now.filter((x) => x !== a).join('\n')), at = one ? now.indexOf(one) : -1;
  return !one ? (was.join('\n') === now.join('\n') ? 'Nothing changed.' : `Your board is in a new order. ${now[0]} comes first.`) : at < was.indexOf(one) ? `${one} comes before ${now[at + 1]} now.` : `${one} comes after ${now[at - 1]} now.`;
}

// ---------- how much work a day may hold ----------
/** Sunday to Saturday. null: as much as fits. */
export const Limits = z.array(z.int().min(0).max(720).multipleOf(30).nullable()).length(7);
export type Limits = z.infer<typeof Limits>;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export function limitWords(was: Limits | null, now: Limits | null) {
  const by = new Map<number | null, string[]>();
  for (const d of [1, 2, 3, 4, 5, 6, 0]) { const v = now?.[d] ?? null; if (v !== (was?.[d] ?? null)) by.set(v, [...(by.get(v) ?? []), DAYS[d]!]); }
  return [...by].map(([v, l]) => `${l.length === 7 ? 'Every day' : list(l)} ${l.length > 1 && l.length < 7 ? 'hold' : 'holds'} ${v === null ? 'as much as fits' : v ? `${mins(v)} at most` : 'no work'}.`).join(' ');
}
