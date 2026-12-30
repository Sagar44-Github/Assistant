import { and, asc, eq, gte, inArray, items, lt, ne, planEntries, type Tx } from '@app/db';
import { addDays, type Gone } from '@app/domain';
import { dayOf, goneNow, type Now, nowOf, wakingDay } from './planning.ts';

/** What happened while the user was away (REC-1). Without an absence: in the last seven days. */
export async function goneOf(tx: Tx, n: Now): Promise<Gone> {
  const away = goneNow(n), from = away?.from ?? addDays(n.today, -7), to = away?.to ?? n.today, first = addDays(n.today, -7);
  const parts = (await tx.select({ e: planEntries, i: items }).from(planEntries).innerJoin(items, eq(items.id, planEntries.itemId))
    .where(and(ne(planEntries.kind, 'goal'), ne(items.status, 'archived'), inArray(planEntries.status, ['done', 'missed']), gte(planEntries.planDate, from < first ? from : first), lt(planEntries.planDate, n.today))).orderBy(asc(planEntries.planDate), asc(planEntries.id)));
  const open = await tx.select().from(items).where(and(eq(items.status, 'open'), inArray(items.type, ['work', 'event', 'fixed']))).orderBy(asc(items.id)), planned = new Map<string, number>(), all = new Map(open.filter((i) => i.type === 'work').map((i) => [i.id, i]));
  for (const { e, i } of parts) if (e.status === 'missed' && e.planDate >= from) { planned.set(i.id, (planned.get(i.id) ?? 0) + e.plannedMin); all.set(i.id, i); }
  const within = (d: string) => d >= from && d < n.today;
  return {
    from, to,
    days: Array.from({ length: 7 }, (_, k) => { const day = addDays(first, k), l = parts.filter((p) => p.e.planDate === day); return { day, done: l.filter((p) => p.e.status === 'done').map(({ e, i }) => ({ id: e.id, min: e.plannedMin, scene: i.scene })), missed: l.reduce((s, p) => s + (p.e.status === 'missed' ? p.e.plannedMin : 0), 0) }; }),
    // the same work is planned again on every day away, so it never counts for more than there is
    things: [...all.values()].map((i) => ({ i, day: dayOf(i, n), done: i.status === 'done', sum: planned.get(i.id) ?? 0 })).filter(({ i, day, done, sum }) => (done ? sum && i.completedAt && wakingDay(i.completedAt, n).day >= to : sum || within(day)))
      .map(({ i, day, done, sum }) => ({ id: i.id, title: i.title, exam: i.kind === 'exam', day, minutes: i.effortMin!, left: i.leftMin!, planned: Math.min(sum, done ? i.effortMin! : i.leftMin!), done })).sort((a, b) => a.day.localeCompare(b.day)),
    // classes that come every week are left out, they are no news
    over: open.filter((i) => i.type !== 'work' && !i.weekdays).map((i) => ({ id: i.id, title: i.title, day: dayOf(nowOf(i, { ...n, today: from }), { ...n, today: from }) })).filter((o) => within(o.day)).sort((a, b) => a.day.localeCompare(b.day)),
  };
}
