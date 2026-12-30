import { and, changeSets, eq, gte, type Tx } from '@app/db';
import { type Active, addDays, habitOf, kindOn, usual } from '@app/domain';
import { type Now, wakingDay } from './planning.ts';

const BACK = 30, QUIET = 30; // changes are kept for a month, and a no counts for a month
/** Do the real days look like the usual ones? Read from the times at which the user changed something, so nothing new is kept about them (RTN-4). */
export async function habitNow(tx: Tx, n: Now) {
  if (n.hints.habit && n.hints.habit > addDays(n.today, -QUIET)) return null;
  const days = new Map<string, Active>();
  for (const { at } of await tx.select({ at: changeSets.createdAt }).from(changeSets).where(and(eq(changeSets.proposedBy, 'ui'), gte(changeSets.createdAt, new Date(n.at.getTime() - BACK * 86_400_000))))) {
    const { day, minute } = wakingDay(at, n), was = days.get(day);
    if (day >= n.today || kindOn(n.routine, day)) continue; // today is not over, and a holiday says nothing about the usual day
    days.set(day, { weekend: usual(n.routine, day) === n.routine.weekend, first: Math.min(minute, was?.first ?? minute), last: Math.max(minute, was?.last ?? minute) });
  }
  return habitOf([...days.values()], n.routine);
}
