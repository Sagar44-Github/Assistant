import { and, asc, between, type Db, desc, eq, inArray, isNotNull, items, ne, planEntries, type Tx } from '@app/db';
import { addDays, type Finished, type Gone, type Kept, mondayOf, remember, type Review } from '@app/domain';
import { allFolders } from './folders.ts';
import { goneOf } from './gone.ts';
import { here, wakingDay } from './planning.ts';

// What was done, long after it left the plan: for the board of all work, the look back at a week, and what the building remembers.

const MOST = 2000, WEEKS = 8;
export function createHistory({ db, now }: { db: Db; now: () => Date }) {
  const all = async (tx: Tx, userId: string): Promise<Finished[]> => {
    const [n, done] = await Promise.all([here(tx, userId, now()), tx.select().from(items).where(and(eq(items.status, 'done'), eq(items.type, 'work'), isNotNull(items.completedAt))).orderBy(desc(items.completedAt)).limit(MOST)]);
    return done.map((i) => ({ id: i.id, title: i.title, scene: i.scene, folder: i.folderId, day: wakingDay(i.completedAt!, n).day, minutes: i.effortMin ?? 0 }));
  };
  return {
    finished: (userId: string) => db.look(userId, (tx) => all(tx, userId)),
    /** Finished projects and the months behind */
    kept: (userId: string): Promise<Kept> => db.look(userId, async (tx) => {
      const [dirs, open, done] = await Promise.all([allFolders(tx), tx.select({ folder: items.folderId }).from(items).where(and(eq(items.status, 'open'), inArray(items.type, ['work', 'later', 'goal']), isNotNull(items.folderId))), all(tx, userId)]);
      return remember(dirs, open.map((i) => i.folder), done);
    }),
    /** What the user missed while they were away */
    gone: (userId: string): Promise<Gone> => db.look(userId, async (tx) => goneOf(tx, await here(tx, userId, now()))),
    /** `back`: how many weeks ago. A week begins on Monday. */
    review: (userId: string, back: number): Promise<Review> => db.look(userId, async (tx) => {
      const [{ today }, done] = await Promise.all([here(tx, userId, now()), all(tx, userId)]), from = addDays(mondayOf(today), -7 * back), to = addDays(from, 6), first = addDays(from, -7 * (WEEKS - 1));
      const parts = await tx.select({ id: planEntries.id, day: planEntries.planDate, status: planEntries.status, min: planEntries.plannedMin, item: items.id, title: items.title, scene: items.scene }).from(planEntries).innerJoin(items, eq(items.id, planEntries.itemId))
        .where(and(ne(planEntries.kind, 'goal'), ne(items.status, 'archived'), inArray(planEntries.status, ['done', 'missed']), between(planEntries.planDate, first, to))).orderBy(asc(planEntries.planDate), asc(planEntries.id));
      const sum = (a: string, b: string, status: string) => parts.reduce((s, p) => s + (p.day >= a && p.day <= b && p.status === status ? p.min : 0), 0), missed = new Map<string, { id: string; title: string; minutes: number }>();
      for (const p of parts) if (p.status === 'missed' && p.day >= from) missed.set(p.item, { id: p.item, title: p.title, minutes: (missed.get(p.item)?.minutes ?? 0) + p.min });
      const things = done.filter((i) => i.day >= from && i.day <= to), took = things.length ? await tx.select({ id: items.id, title: items.title, guess: items.firstGuess, took: items.effortMin }).from(items).where(and(inArray(items.id, things.map((i) => i.id)), isNotNull(items.firstGuess), eq(items.guessed, false))) : [];
      return {
        from, things, days: Array.from({ length: 7 }, (_, k) => { const day = addDays(from, k); return { day, done: parts.filter((p) => p.day === day && p.status === 'done').map(({ id, min, scene }) => ({ id, min, scene })), missed: sum(day, day, 'missed') }; }),
        weeks: Array.from({ length: WEEKS }, (_, k) => { const a = addDays(first, 7 * k), b = addDays(a, 6); return { from: a, done: sum(a, b, 'done'), missed: sum(a, b, 'missed') }; }),
        missed: [...missed.values()].sort((a, b) => b.minutes - a.minutes), longer: took.flatMap((i) => (i.guess && i.took && i.took >= i.guess * 1.25 ? [{ id: i.id, title: i.title, guess: i.guess, took: i.took }] : [])),
      };
    }),
  };
}
export type HistoryBox = ReturnType<typeof createHistory>;
