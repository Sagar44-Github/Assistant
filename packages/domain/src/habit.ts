import { type Habit, NIGHT, type Routine, usualProblem } from './plan.ts';

// The real days, seen from when the user does something in the app (RTN-4). It only finds a question, it never changes anything (TRU-7).

/** The first and the last time the user did something on one waking day, in its own minutes. Days of another kind are left out before. */
export type Active = { weekend: boolean; first: number; last: number };
const ENOUGH = { week: 10, weekend: 4 }, LATE = 60, EARLY = 45;
const middle = (l: number[]) => [...l].sort((a, b) => a - b)[Math.floor((l.length - 1) / 2)]!;

/** Somebody who is here an hour after going to sleep, on more than half of the days, does not sleep then. The other way round nothing can be known: who does nothing may be awake. */
export function habitOf(seen: Active[], r: Routine): Habit | null {
  for (const part of ['week', 'weekend'] as const) {
    const mine = seen.filter((a) => a.weekend === (part === 'weekend')), usual = r[part];
    if (mine.length < ENOUGH[part]) continue;
    const last = middle(mine.map((a) => a.last)), first = middle(mine.map((a) => a.first));
    const sleep = Math.min(NIGHT, Math.ceil(last / 15) * 15), wake = Math.floor(first / 15) * 15;
    for (const [late, day] of [[true, last >= usual.sleep + LATE && { ...usual, sleep }], [false, first <= usual.wake - EARLY && { ...usual, wake }]] as const)
      if (day && !usualProblem(day)) return { part, late, day, days: mine.filter((a) => (late ? a.last >= usual.sleep + LATE : a.first <= usual.wake - EARLY)).length };
  }
  return null;
}
