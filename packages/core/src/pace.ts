import { and, desc, eq, isNotNull, items, ne, or, type Tx } from '@app/db';
import { atPace, type NewItem, paceOf } from '@app/domain';

/** What the last hundred guesses of the app became: corrected, agreed to, or simply done (EFF-3, EFF-4). Nothing is stored twice, so an undo is forgotten here too. */
export async function paceNow(tx: Tx) {
  const l = await tx.select({ area: items.area, guess: items.firstGuess, took: items.effortMin }).from(items)
    .where(and(eq(items.type, 'work'), isNotNull(items.firstGuess), ne(items.status, 'archived'), or(eq(items.guessed, false), eq(items.status, 'done')))).orderBy(desc(items.id)).limit(100);
  return paceOf(l.reverse().map((x) => ({ area: x.area, guess: x.guess!, took: x.took! })));
}
/** A new guess, made for this user. A number that the user said is never touched. */
export async function paced(tx: Tx, i: NewItem, was?: { type: string; area: string | null }): Promise<NewItem> {
  if (i.type !== 'work' || !i.guessed || i.guess || was?.type === 'work') return i;
  return { ...i, guess: i.minutes, minutes: atPace(await paceNow(tx), i.area ?? was?.area ?? null, i.minutes) };
}
