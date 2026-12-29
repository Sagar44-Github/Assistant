import { randomUUIDv7 } from 'node:crypto';
import { and, asc, eq, gte, inArray, items, lt, max, ne, or, type PlanBefore, planEntries, sql, type Tx, userRuntime, users } from '@app/db';
import { addDays, daysBetween, type Entry, type Item, moment, type Plan, wall } from '@app/domain';
import { CONFIG, type ItemInput, plan } from '@app/planner';
import { rebuildReminders } from './notifications.ts';

// The planner knows no clock and no calendar. This part turns the user's life into its numbers and back (03, section 9.2).

type ItemRow = typeof items.$inferSelect;
/** Everything is worked out for one moment: where the user is in the day, and when the day began. */
export type Now = { userId: string; at: Date; tz: string; today: string; minute: number };

// shortcut: everybody lives by the same day, until the Routine page exists (slice 4.4)
const ROUTINE = { wake: 420, sleep: 1380, blocks: [[450, 480], [750, 795], [1170, 1215]] } as const, ALL_DAY = 360;
/** The day changes in the middle of the sleep. So at 1 AM it is still the day the user is in. */
const TURN = (ROUTINE.sleep + ROUTINE.wake + 1440) / 2 - 1440;

const wakingDay = (at: Date, tz: string) => { const w = wall(at, tz); return w.minute < TURN ? { day: addDays(w.day, -1), minute: w.minute + 1440 } : w; };
export async function here(tx: Tx, userId: string, at: Date): Promise<Now> {
  const [u] = await tx.select({ tz: users.timezone }).from(users), { day, minute } = wakingDay(at, u!.tz);
  return { userId, at, tz: u!.tz, today: day, minute };
}
/** One change after the other for each user. The lock ends with the transaction. */
export const lock = (tx: Tx, userId: string) => tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${userId}, 0))`);
export const runtime = async (tx: Tx) => (await tx.select().from(userRuntime))[0];

/** The waking day a thing belongs to. */
export const dayOf = (i: ItemRow, tz: string) => i.day ?? wakingDay((i.dueAt ?? i.startAt)!, tz).day;
const kept = inArray(planEntries.status, ['done', 'missed']), overlap = (from: number, to: number, a: number, b: number) => Math.max(0, Math.min(to, b) - Math.max(from, a));

/** Makes the plan new from now on. What is done stays, what was missed is planned again. */
export async function replan(tx: Tx, n: Now) {
  const { userId, tz, today } = n, { wake, sleep, blocks } = ROUTINE;
  await tx.update(planEntries).set({ status: 'missed' }).where(and(lt(planEntries.planDate, today), eq(planEntries.status, 'planned')));
  const open = await tx.select().from(items).where(eq(items.status, 'open')).orderBy(asc(items.id));
  const past = new Map((await tx.select({
    id: planEntries.itemId, slice: max(planEntries.sliceIdx), doneOn: sql<string | null>`max(${planEntries.planDate}) filter (where ${planEntries.status} = 'done')`,
    missed: sql<number>`coalesce(sum(${planEntries.plannedMin}) filter (where ${planEntries.status} = 'missed' and ${planEntries.planDate} >= ${addDays(today, -7)}), 0)::int`,
  }).from(planEntries).where(kept).groupBy(planEntries.itemId)).map((r) => [r.id, r]));

  // Minute 0 of today is now. The time before is gone, together with the work that was done in it.
  const start = (d: number) => (d === 0 ? Math.min(sleep, Math.max(wake, Math.ceil(n.minute / 5) * 5)) : wake);
  const minuteIn = (at: Date, d: number) => { const w = wall(at, tz); return daysBetween(addDays(today, d), w.day) * 1440 + w.minute - start(d); };
  const work: ItemInput[] = open.filter((i) => i.type === 'work').map((i) => {
    const deadlineDay = daysBetween(today, dayOf(i, tz)), p = past.get(i.id);
    return {
      id: i.id, kind: 'deadline', remaining: Math.ceil(i.leftMin! / 5) * 5, deadlineDay, ...(i.dueAt && { deadlineMin: Math.max(0, minuteIn(i.dueAt, deadlineDay)) }),
      categoryRank: 1, categoriesTotal: 1, daysSinceProgress: Math.max(0, daysBetween(p?.doneOn ?? wakingDay(i.createdAt, tz).day, today)), missedMin7d: p?.missed ?? 0,
      ...(p?.doneOn === today && { notBefore: 1 }), // its part of today is done. More of it is offered, never forced (EAR-1).
    };
  });
  const things = open.filter((i) => i.type !== 'work').map((i) => ({ i, d: daysBetween(today, dayOf(i, tz)) }));
  const days = Array.from({ length: Math.max(0, ...work.map((w) => w.deadlineDay)) + 1 }, (_, day) => {
    const from = start(day), wakeLen = sleep - from, fixed: { start: number; end: number }[] = [];
    // a fixed thing that passes midnight may reach into the next day, and two at the same time count once
    for (const { i } of things.filter((t) => t.i.type === 'fixed' && Math.abs(t.d - day) < 2).sort((a, b) => a.i.startAt!.getTime() - b.i.startAt!.getTime())) {
      const s = Math.max(0, minuteIn(i.startAt!, day)), e = Math.min(wakeLen, minuteIn(i.endAt!, day)), last = fixed.at(-1);
      if (e <= s) continue;
      if (last && s <= last.end) last.end = Math.max(last.end, e); else fixed.push({ start: s, end: e });
    }
    return { day, wakeLen, fixed, blocks: blocks.reduce((sum, [a, b]) => sum + overlap(from, sleep, a, b), 0), events: things.filter((t) => t.i.type === 'event' && t.d === day).map((t) => ({ id: t.i.id, penalty: ALL_DAY })), exceptionFactor: 1, stretch: 0 };
  });
  const result = plan({ days, items: work, config: CONFIG });

  await tx.delete(planEntries).where(eq(planEntries.status, 'planned'));
  if (result.entries.length) await tx.insert(planEntries).values(result.entries.map((e) => ({
    id: randomUUIDv7(), userId, itemId: e.itemId, planDate: addDays(today, e.day), plannedMin: e.minutes, sliceIdx: e.ordinal + (past.get(e.itemId)?.slice ?? -1) + 1,
    finishBy: e.unreachable ? null : moment(addDays(today, e.day), start(e.day) + e.finishBy, tz),
  })));
  const [done] = await tx.select({ min: sql<number>`coalesce(sum(${planEntries.plannedMin}), 0)::int` }).from(planEntries).where(and(eq(planEntries.planDate, today), eq(planEntries.status, 'done')));
  const row = { planDay: today, capacityMin: done!.min + result.loads[0]!.loadCap, overflow: result.overflow, nextRolloverAt: moment(addDays(today, 1), TURN, tz) };
  const [r] = await tx.insert(userRuntime).values({ userId, planSeq: 1, ...row }).onConflictDoUpdate({ target: userRuntime.userId, set: { ...row, planSeq: sql`${userRuntime.planSeq} + 1` } }).returning();
  return r!;
}

/** A new day has begun: the plan has to follow. Does nothing when it already did. */
export async function followTheDay(tx: Tx, n: Now) {
  const r = await runtime(tx);
  if (!r || r.nextRolloverAt > n.at) return r;
  const next = await replan(tx, n);
  await remind(tx, n);
  return next;
}

// ---------- the way back: exactly the plan from before ----------
export async function picture(tx: Tx, today: string): Promise<PlanBefore | null> {
  const r = await runtime(tx);
  if (!r) return null;
  const rows = await tx.select().from(planEntries).where(gte(planEntries.planDate, today));
  return { planDay: r.planDay, capacityMin: r.capacityMin, overflow: r.overflow, entries: rows.map((e) => ({ id: e.id, itemId: e.itemId, planDate: e.planDate, kind: e.kind, sliceIdx: e.sliceIdx, plannedMin: e.plannedMin, status: e.status, finishBy: e.finishBy?.toISOString() ?? null })) };
}
export async function putBack(tx: Tx, n: Now, before: PlanBefore) {
  const { entries, ...head } = before;
  await tx.delete(planEntries).where(gte(planEntries.planDate, n.today));
  if (entries.length) await tx.insert(planEntries).values(entries.map((e) => ({ ...e, userId: n.userId, finishBy: e.finishBy ? new Date(e.finishBy) : null })));
  await tx.update(userRuntime).set({ ...head, planSeq: sql`${userRuntime.planSeq} + 1` });
}

// ---------- what the app sees ----------
export async function view(tx: Tx, n: Now): Promise<Plan> {
  const r = await runtime(tx), doneToday = tx.select({ id: planEntries.itemId }).from(planEntries).where(and(eq(planEntries.status, 'done'), gte(planEntries.planDate, n.today)));
  const rows = (await tx.select().from(items).where(or(eq(items.status, 'open'), and(eq(items.status, 'done'), inArray(items.id, doneToday)))).orderBy(asc(items.id)))
    .map((i) => ({ i, day: dayOf(i, n.tz) })).filter(({ i, day }) => i.type === 'work' || day >= n.today);
  const ids = rows.map((x) => x.i.id), parts = new Map<string, number>(), iso = (d: Date | null) => d?.toISOString() ?? null;
  const all = ids.length ? await tx.select().from(planEntries).where(and(inArray(planEntries.itemId, ids), ne(planEntries.status, 'missed'))).orderBy(asc(planEntries.planDate), asc(planEntries.sliceIdx)) : [];
  const counted = all.map((e) => { const part = (parts.get(e.itemId) ?? 0) + 1; parts.set(e.itemId, part); return { e, part }; });
  return {
    day: n.today, capacity: r?.capacityMin ?? 0, overflow: r?.overflow ?? [],
    items: rows.map(({ i, day }): Item => ({ id: i.id, type: i.type, title: i.title, scene: i.scene as Item['scene'], day, at: iso(i.dueAt ?? i.startAt), end: iso(i.endAt), minutes: i.effortMin, left: i.leftMin })),
    entries: counted.filter(({ e }) => e.planDate >= n.today).map(({ e, part }): Entry => ({ id: e.id, itemId: e.itemId, day: e.planDate, minutes: e.plannedMin, by: iso(e.finishBy), done: e.status === 'done', part, parts: parts.get(e.itemId)! })),
  };
}

/** One reminder before each finish-by time of today (NTF-3), always the ones the plan needs now. */
export async function remind(tx: Tx, n: Now) {
  const rows = await tx.select({ id: planEntries.id, title: items.title, by: planEntries.finishBy, min: planEntries.plannedMin }).from(planEntries).innerJoin(items, eq(items.id, planEntries.itemId))
    .where(and(eq(planEntries.planDate, n.today), eq(planEntries.status, 'planned'), eq(items.status, 'open')));
  await rebuildReminders(tx, n, rows.flatMap((r) => (r.by ? [{ ...r, by: r.by }] : [])));
}
