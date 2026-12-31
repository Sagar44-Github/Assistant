import { randomUUIDv7 } from 'node:crypto';
import { and, asc, dayChanges, eq, gte, inArray, items, lt, max, ne, or, type PlanBefore, planEntries, type Report, send, sql, type Tx, userRuntime, users } from '@app/db';
import { addDays, Again, AREAS, type Calls, type City, DAWN, type Fresh, isHeavy, comes, comesAfter, comesOn, early, daysBetween, endedAt, type Entry, type Hints, type Item, kindOn, type Limits, minuteOf, moment, NIGHT, type Plan, rank, type Routine, USUAL, USUAL_CALLS, usual, wall, NEW } from '@app/domain';
import { caps, CONFIG, type ItemInput, type Placed, plan } from '@app/planner';
import { allFolders } from './folders.ts';
import { habitNow } from './habit.ts';
import { paceNow } from './pace.ts';
import { remind } from './reminders.ts';

// The planner knows no clock and no calendar. This part turns the user's life into its numbers and back.

type ItemRow = typeof items.$inferSelect;
/** Everything is worked out for one moment: where the user is in the day, and when the day began. */
export type Now = { userId: string; at: Date; tz: string; routine: Routine; calls: Calls; areas: string[]; ordered: boolean; limits: Limits | null; /** Hard work goes there */ fresh: Fresh | null; city: City | null; /** Letters stay after they were sorted */ keep: boolean; /** What was missed comes on top of the next day */ onTop: boolean; /** Things have a time to finish by */ times: boolean; hints: Hints; /** Two moments: last seen, and back again */ away: { from: string; to: string } | null; today: string; minute: number };

const ALL_DAY = 360, WEEKS = 14; // the Week page shows two of them, also when the plan ends earlier
/** The day changes in the middle of the sleep before it. So at 1 AM it is still the day the user is in. */
const turn = (r: Routine, day: string) => Math.max(0, Math.round((usual(r, addDays(day, -1)).sleep - 1440 + usual(r, day).wake) / 2));

type Life = Pick<Now, 'tz' | 'routine'>;
export const wakingDay = (at: Date, { tz, routine }: Life) => { const w = wall(at, tz); return w.minute < turn(routine, w.day) ? { day: addDays(w.day, -1), minute: w.minute + 1440 } : w; };
export async function here(tx: Tx, userId: string, at: Date): Promise<Now> {
  const [u] = await tx.select({ tz: users.timezone, routine: users.routine, calls: users.calls, areas: users.areas, limits: users.limits, keep: users.keepLetters, fresh: users.fresh, city: users.city, onTop: users.missedOnTop, times: users.finishTimes, hints: users.hints, away: users.away }).from(users), life = { tz: u!.tz, routine: u!.routine ?? USUAL }, { day, minute } = wakingDay(at, life);
  return { userId, at, ...life, calls: u!.calls ?? USUAL_CALLS, areas: u!.areas ?? AREAS, ordered: !!u!.areas, limits: u!.limits, keep: u!.keep, fresh: u!.fresh, city: u!.city, onTop: u!.onTop, times: u!.times, hints: u!.hints ?? {}, away: u!.away, today: day, minute };
}
/** Back after at least two whole days without the app. It is news for three days, or until the user has seen it. */
export function goneNow(n: Now): Plan['away'] {
  if (!n.away) return null; const from = wakingDay(new Date(n.away.from), n).day, to = wakingDay(new Date(n.away.to), n).day, days = daysBetween(from, to) - 1;
  return days >= 2 && n.today < addDays(to, 3) && !(n.hints.away && n.hints.away >= to) ? { from, to, days } : null;
}
export const runtime = async (tx: Tx) => (await tx.select().from(userRuntime))[0];

/** When something that comes every week is on this day of the calendar. It keeps its time on the wall, also when the clocks change.
 *  shortcut: on a journey into another time zone it moves with the clock at home. Keep the zone with it when that matters. */
export function meets(i: ItemRow, day: string, tz: string) {
  const s = wall(i.startAt!, tz);
  return !comesOn(i, s.day, day) ? null : { startAt: moment(day, s.minute, tz), endAt: moment(day, s.minute + (i.endAt!.getTime() - i.startAt!.getTime()) / 60_000, tz) };
}
/** A birthday, or a date every month: always its next time. What is to do stays as it is, its next one comes when it is done. */
export function nowOf(i: ItemRow, n: Pick<Now, 'tz' | 'today' | 'routine'>): ItemRow {
  if (!i.again || (i.type !== 'event' && i.type !== 'fixed')) return i;
  if (i.type === 'event') return { ...i, day: comes(i.again, n.today) };
  const { minute } = wall(i.startAt!, n.tz), len = (i.endAt!.getTime() - i.startAt!.getTime()) / 60_000, on = (day: string) => ({ ...i, startAt: moment(day, minute, n.tz), endAt: moment(day, minute + len, n.tz) }), next = on(comes(i.again, n.today));
  return wakingDay(next.startAt, n).day >= n.today ? next : on(comes(i.again, addDays(n.today, 1))); // at 1 AM it still belongs to the day before
}
/** Start and end. Of what comes every week: today's, or the next one, or the last one when it is over. */
function times(i: ItemRow, n: Pick<Now, 'tz' | 'today' | 'routine'>) {
  if (!i.weekdays) return i;
  const first = wall(i.startAt!, n.tz).day;
  for (let day = first > n.today ? first : n.today; !i.until || day <= i.until; day = addDays(day, 1)) { const m = meets(i, day, n.tz); if (m && wakingDay(m.startAt, n).day >= n.today) return m; }
  for (let day = i.until!; day > first; day = addDays(day, -1)) { const m = meets(i, day, n.tz); if (m) return m; } // it is over: the last time
  return i;
}
/** The waking day a thing belongs to. A goal belongs to every day, and so does what has no date yet. */
export const dayOf = (i: ItemRow, n: Pick<Now, 'tz' | 'today' | 'routine'>) => (i.type === 'goal' || i.type === 'later' ? n.today : i.day ?? wakingDay((i.dueAt ?? times(i, n).startAt)!, n).day);
const kept = inArray(planEntries.status, ['done', 'missed']), overlap = (from: number, to: number, a: number, b: number) => Math.max(0, Math.min(to, b) - Math.max(from, a));

/** What cannot begin, because something before it waits for somebody: which things those are */
function stuckBy(rows: ItemRow[]): Map<string, string[]> {
  const work = rows.filter((i) => i.type === 'work'), out = new Map<string, string[]>();
  for (const w of work) if (w.waiting) for (const id of comesAfter(work, w.id)) if (!work.find((i) => i.id === id)!.waiting) out.set(id, [...(out.get(id) ?? []), w.id]);
  return out;
}
type Slipped = Pick<typeof planEntries.$inferSelect, 'itemId' | 'kind' | 'sliceIdx' | 'plannedMin'>;
/** All that `think` needs to know, asked for in one go */
const facts = (tx: Tx, { today }: Now) => Promise.all([
  tx.select().from(planEntries).where(eq(planEntries.status, 'planned')).orderBy(asc(planEntries.planDate), asc(planEntries.sliceIdx)),
  tx.select().from(dayChanges).where(gte(dayChanges.until, today)).orderBy(asc(dayChanges.id)),
  tx.select().from(items).where(eq(items.status, 'open')).orderBy(asc(items.id)),
  tx.select({
    id: planEntries.itemId, slice: max(planEntries.sliceIdx), doneOn: sql<string | null>`max(${planEntries.planDate}) filter (where ${planEntries.status} = 'done')`,
    doneToday: sql<number>`coalesce(sum(${planEntries.plannedMin}) filter (where ${planEntries.status} = 'done' and ${planEntries.planDate} = ${today}), 0)::int`,
    carriedToday: sql<number>`coalesce(sum(${planEntries.plannedMin}) filter (where ${planEntries.status} = 'done' and ${planEntries.planDate} = ${today} and ${planEntries.reason} = 'CARRIED'), 0)::int`,
    missed: sql<number>`coalesce(sum(${planEntries.plannedMin}) filter (where ${planEntries.status} = 'missed' and ${planEntries.planDate} >= ${addDays(today, -7)}), 0)::int`,
  }).from(planEntries).where(kept).groupBy(planEntries.itemId),
]);
/** The user's life in the numbers of the planner. `more`: so many days further than the plan needs. `slipped`: the parts that were just missed. */
function think([old, changed, rows, before]: Awaited<ReturnType<typeof facts>>, n: Now, more = 0, slipped: Slipped[] = []) {
  const { tz, today } = n, life = (d: number) => usual(n.routine, addDays(today, d)), changes = changed.map((c) => c.change);
  // Less time on a day, and after it a little more each day until it is normal again
  // On a free day nothing is planned, so nothing is caught up there either
  const factor = (day: string) => (kindOn(n.routine, day)?.most === 0 ? 0 : changes.reduce((f, c) => {
    if (c.kind !== 'less' || day < c.from) return f;
    const after = Math.max(0, daysBetween(c.to, day));
    return after > c.ease ? f : (f * (c.percent + ((100 - c.percent) * after) / (c.ease + 1))) / 100;
  }, 1));
  const calm = factor(today) === 1, strict = n.onTop && calm; // whoever is ill or has less time does not have to catch up (3.14)
  const rowsOpen = rows.map((i) => nowOf(i, n)), stuck = stuckBy(rowsOpen), open = rowsOpen.filter((i) => !i.waiting && !stuck.has(i.id)); // what waits for somebody is on no day, and neither is what comes after it
  const past = new Map(before.map((r) => [r.id, r]));

  // Minute 0 of today is now. The time before is gone, together with the work that was done in it.
  const start = (d: number) => { const { wake, sleep } = life(d); return d === 0 ? Math.min(sleep, Math.max(wake, Math.ceil(n.minute / 5) * 5)) : wake; };
  const minuteIn = (at: Date, d: number) => { const w = wall(at, tz); return daysBetween(addDays(today, d), w.day) * 1440 + w.minute - start(d); };
  const place = (i: ItemRow) => ({ categoryRank: rank(i.area, n.areas), categoriesTotal: n.areas.length });
  const asWork = (i: ItemRow): ItemInput => {
    const deadlineDay = daysBetween(today, dayOf(i, n)), p = past.get(i.id);
    return {
      id: i.id, kind: i.kind!, remaining: Math.ceil(i.leftMin! / 5) * 5, total: Math.ceil(i.effortMin! / 5) * 5, deadlineDay, ...(i.dueAt && { deadlineMin: Math.max(0, minuteIn(i.dueAt, deadlineDay)) }),
      ...place(i), daysSinceProgress: Math.max(0, daysBetween(p?.doneOn ?? wakingDay(i.createdAt, n).day, today)), missedMin7d: p?.missed ?? 0, ...(!strict && p?.missed && { spread: true }),
      ...(i.after.length && { after: i.after }), ...(n.fresh && isHeavy(i) && { heavy: true }), ...(i.again?.last && { notBefore: Math.max(0, deadlineDay - early(i.again, i.leftMin!)) }), // the one before was done just now
      ...(p?.doneOn === today && { notBefore: 1 }), // its part of today is done. More of it is offered, never forced.
    };
  }, work = open.filter((i) => i.type === 'work').map(asWork);
  // What the user put on a day stays there, but never more than is left to do. After the end only when the user said yes to that (PINNED_LATE), not when the end came earlier later on.
  const base = (id: string) => (past.get(id)?.slice ?? -1) + 1, on = (e: { planDate: string }) => daysBetween(today, e.planDate), byId = new Map(work.map((w) => [w.id, w])), left = new Map(work.map((w) => [w.id, w.remaining]));
  const known = (e: Slipped & { planDate: string; reason: string }): Placed => ({ itemId: e.itemId, day: on(e), kind: e.kind, ordinal: e.sliceIdx - base(e.itemId), minutes: e.plannedMin, reason: e.reason });
  // What was missed comes on top of today (3.14). The same goes for the rest of today once a part of it is late, or the user calls it a day: what today cannot hold any more comes on top of tomorrow.
  const ofToday = old.filter((e) => on(e) === 0 && e.kind !== 'goal'), ended = changes.some((c) => c.kind === 'over' && c.day === today), late = ended || ofToday.some((e) => e.finishBy && e.finishBy <= n.at);
  const hold = !n.times && calm && !ended; // without finish-by times, what is on today stays on today until the day is over (3.15)
  const carried = [...(strict ? [...slipped.filter((e) => e.kind !== 'goal'), ...old.filter((e) => !e.pinned && e.reason === 'CARRIED')].map((e) => ({ ...e, reason: 'CARRIED' })) : []), ...((strict && late) || hold ? ofToday.filter((e) => !e.pinned && e.reason !== 'CARRIED').map((e) => ({ ...e, reason: 'HELD' })) : [])].map((e) => ({ ...e, planDate: today }));
  const frozen = [...old.filter((e) => e.pinned), ...carried].flatMap((e) => {
    const w = byId.get(e.itemId), minutes = Math.min(e.plannedMin, left.get(e.itemId) ?? 0);
    if (!w || !minutes || (w.kind !== 'task' && e.reason !== 'PINNED_LATE' && on(e) > Math.max(0, w.deadlineDay))) return [];
    left.set(e.itemId, left.get(e.itemId)! - minutes);
    return [{ ...known(e), minutes }];
  });
  const goals: ItemInput[] = open.filter((i) => i.type === 'goal').map((i) => ({ id: i.id, kind: 'goal', remaining: 0, deadlineDay: 0, ...place(i), daysSinceProgress: 0 }));
  const things = open.filter((i) => i.type === 'event' || i.type === 'fixed').map((i) => ({ i, d: daysBetween(today, dayOf(i, n)) }));
  const away = changes.flatMap((c) => (c.kind === 'away' ? [{ startAt: moment(c.day, minuteOf(c.from), tz), endAt: moment(c.day, minuteOf(c.to) + (c.to > c.from ? 0 : 1440), tz) }] : c.kind === 'over' ? [{ startAt: moment(c.day, endedAt(c.from, usual(n.routine, c.day)), tz), endAt: moment(c.day, NIGHT, tz) }] : []));
  const busy = [...things.filter((t) => t.i.type === 'fixed' && !t.i.weekdays).map((t) => ({ startAt: t.i.startAt!, endAt: t.i.endAt! })), ...away];
  const weekly = things.filter((t) => t.i.weekdays).map(({ i }) => ({ i, first: wall(i.startAt!, tz), len: (i.endAt!.getTime() - i.startAt!.getTime()) / 60_000 }));
  // The limit of a day is for all of it, so what is done today already counts. Only what came on top does not, as far as the day would be too full with it.
  const mostOf = (day: number) => kindOn(n.routine, addDays(today, day))?.most ?? n.limits?.[new Date(addDays(today, day)).getUTCDay()] ?? null, all0 = [...past.values()], done = all0.reduce((s, p) => s + p.doneToday, 0);
  const grown = Math.min(all0.reduce((s, p) => s + p.carriedToday, 0), Math.max(0, done + ofToday.reduce((s, e) => s + e.plannedMin, 0) - (mostOf(0) ?? Infinity)));
  // the hours with a fresh head, as far as they are inside the waking day and not over (3.18)
  const fresh = (from: number, wakeLen: number) => { if (!n.fresh) return {}; const at = (t: string) => { const m = minuteOf(t); return m < DAWN ? m + 1440 : m; }, a = at(n.fresh.from), b = at(n.fresh.to), s = Math.max(0, a - from), e = Math.min(wakeLen, (b > a ? b : b + 1440) - from); return e - s < CONFIG.minSlice ? {} : { fresh: { start: s, end: e } }; };
  const limit = (day: number) => { const most = mostOf(day); return most === null ? {} : { limit: Math.max(0, most - (day ? 0 : done - grown)) }; };
  // one week more than the last end, because a task that can wait may slip that far
  const reach = (l: ItemInput[]) => Math.max(0, ...l.map((w) => w.deadlineDay), ...frozen.map((f) => f.day)) + 1 + CONFIG.maxSlipDays, far = reach(work), dayFrom = (day: number, from: number) => {
    const at = (x: Date) => minuteIn(x, day) + start(day) - from, { sleep, blocks } = life(day), wakeLen = sleep - from, fixed: { start: number; end: number }[] = [];
    // a fixed thing that passes midnight may reach into the next day, and two at the same time count once
    const taken = [
      ...busy.map((b) => [at(b.startAt), at(b.endAt)] as const),
      ...weekly.flatMap((w) => [-1, 0, 1].flatMap((k) => { const on = addDays(today, day + k), s = w.first.minute + k * 1440 - from; return comesOn(w.i, w.first.day, on) ? [[s, s + w.len] as const] : []; })),
      ...blocks.filter((b) => b.kind === 'away').map((b) => [b.at - from, b.at + b.len - from] as const),
    ].sort((a, b) => a[0] - b[0]);
    for (const [a, b] of taken) {
      const s = Math.max(0, a), e = Math.min(wakeLen, b), last = fixed.at(-1);
      if (e <= s) continue;
      if (last && s <= last.end) last.end = Math.max(last.end, e); else fixed.push({ start: s, end: e });
    }
    return { day, wakeLen, fixed, ...fresh(from, wakeLen), blocks: blocks.filter((b) => b.kind !== 'away').reduce((sum, b) => { const a = b.at - from, z = a + b.len; return sum + overlap(0, wakeLen, a, z) - fixed.reduce((s, f) => s + overlap(a, z, f.start, f.end), 0); }, 0), events: things.filter((t) => t.i.type === 'event' && t.d === day).map((t) => ({ id: t.i.id, penalty: t.i.feed?.free ? 0 : ALL_DAY })), exceptionFactor: factor(addDays(today, day)), stretch: Math.min(CONFIG.stretchMax, changes.reduce((s, c) => s + (c.kind === 'longer' && c.day === addDays(today, day) ? c.minutes : 0), 0)) };
  };
  // The whole of today, as if it were still morning: how much it holds, and how much of that is on top
  const whole = dayFrom(0, life(0).wake), held = frozen.filter((f) => f.day === 0).reduce((s, f) => s + f.minutes, 0), most = mostOf(0);
  const all = Array.from({ length: Math.max(far, WEEKS) + more }, (_, day) => ({ ...dayFrom(day, start(day)), ...limit(day), ...(!day && hold && { least: Math.min(held, Math.max(0, caps(whole, CONFIG).hardCap - done)) }) }));
  return { old, stuck, past, base, start, frozen, goals, known, open, asWork, work, all, far, reach, usually: caps(most === null ? whole : { ...whole, limit: most }, CONFIG).loadCap };
}

const ID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g;
/** What the planner sees right now, what it made of it, and why (9.1). Things are called T1, T2 and so on. This is all it takes to plan the same day again as a test. */
export async function seen(tx: Tx, n: Now, item?: string): Promise<Record<string, unknown>> {
  const { old, frozen, goals, known, work, all, far } = think(await facts(tx, n), n), r = await runtime(tx), names = new Map<string, string>();
  const input = { days: all.slice(0, far), items: [...work, ...goals], config: RULES, stretched: await longerBefore(tx, n.today), frozen, previous: old.filter((e) => e.kind !== 'goal').map(known) };
  const data = { item, day: n.today, minute: n.minute, input, shown: old.map(known), overflow: r?.overflow ?? [], report: r && { ...r.report, caps: undefined } };
  return JSON.parse(JSON.stringify(data).replace(ID, (id) => { if (!names.has(id)) names.set(id, `T${names.size + 1}`); return names.get(id)!; })) as Record<string, unknown>;
}

const LATER = 30;
/** Too full: later ends, each as little as possible, until everything has a place. What is kept, and every exam, keeps its end. */
export async function laterEnds(tx: Tx, n: Now, keep: string[]) {
  const { old, frozen, goals, known, open, asWork, all, reach } = think(await facts(tx, n), n, LATER), rows = open.filter((i) => i.type === 'work'), stays = new Set([...keep, ...rows.filter((i) => i.kind === 'exam').map((i) => i.id)]), previous = old.filter((e) => e.kind !== 'goal').map(known);
  const moved = (i: ItemRow, by: number): ItemRow => { if (!by) return i; const w = i.dueAt && wall(i.dueAt, n.tz); return { ...i, day: i.day && addDays(i.day, by), dueAt: w && moment(addDays(w.day, by), w.minute, n.tz) }; };
  const by = new Map<string, number>(), attempt = () => { const work = rows.map((i) => asWork(moved(i, by.get(i.id) ?? 0))), r = plan({ days: all.slice(0, reach(work)), items: [...work, ...goals], config: CONFIG, frozen, previous }); return { work, ...r, left: r.overflow.reduce((s, o) => s + o.minutes, 0) }; };
  let now = attempt();
  for (let round = 0; now.left && round < LATER * 4; round++) {
    const short = new Set(now.overflow.map((o) => o.itemId)), until = Math.max(...now.work.filter((w) => short.has(w.id)).map((w) => w.deadlineDay)), may = now.work.filter((w) => !stays.has(w.id) && (by.get(w.id) ?? 0) < LATER);
    // first what found no room itself. When only kept things are left, what stands in their way.
    const own = may.filter((w) => short.has(w.id)), give = own.length ? own : may.filter((w) => now.entries.some((e) => e.itemId === w.id && e.day <= until && !frozen.some((f) => f.itemId === e.itemId && f.day === e.day)));
    const next = give.sort((a, b) => +by.has(b.id) - +by.has(a.id) || b.deadlineDay - a.deadlineDay || (a.id < b.id ? -1 : 1))[0]; // one after the other, so nobody waits longer than needed
    if (!next) break;
    by.set(next.id, (by.get(next.id) ?? 0) + Math.max(0, -next.deadlineDay) + 1);
    now = attempt();
  }
  // whoever gave way for nothing keeps the old end
  for (const [id, days] of [...by]) { by.delete(id); if (attempt().left > now.left) by.set(id, days); }
  return rows.filter((i) => by.has(i.id)).map((was) => ({ was, now: moved(was, by.get(was.id)!) }));
}

/** Longer days in a row: three, then one that is not longer */
const RULES = { ...CONFIG, stretchRow: 3, examParts: 3 };
async function longerBefore(tx: Tx, today: string) {
  const days = new Set((await tx.select({ change: dayChanges.change }).from(dayChanges).where(and(gte(dayChanges.until, addDays(today, -RULES.stretchRow)), lt(dayChanges.until, today)))).flatMap(({ change: c }) => (c.kind === 'longer' ? [c.day] : [])));
  let n = 0; while (days.has(addDays(today, -n - 1))) n++;
  return n;
}

/** Makes the plan new from now on. What is done stays, what was missed is planned again. */
export async function replan(tx: Tx, n: Now) {
  const { userId, tz, today } = n;
  // First what the old days left over is marked as missed, then everything is read. It goes out together, in this order.
  const marked = send(tx.update(planEntries).set({ status: 'missed' }).where(and(lt(planEntries.planDate, today), eq(planEntries.status, 'planned'))).returning({ itemId: planEntries.itemId, kind: planEntries.kind, sliceIdx: planEntries.sliceIdx, plannedMin: planEntries.plannedMin }));
  const [slipped, known0, before, open0, stretched, [done]] = await Promise.all([marked, facts(tx, n), runtime(tx),
    tx.selectDistinct({ id: planEntries.itemId }).from(planEntries).where(and(eq(planEntries.status, 'missed'), gte(planEntries.planDate, addDays(today, -60)))), longerBefore(tx, today),
    tx.select({ min: sql<number>`coalesce(sum(${planEntries.plannedMin}), 0)::int` }).from(planEntries).where(and(eq(planEntries.planDate, today), eq(planEntries.status, 'done')))]);
  const still = new Set(open0.map((e) => e.id)), missed = before?.planDay === today ? before.report.missed.filter((id) => still.has(id)) /* one that was done after all is not missed */ : [...new Set(slipped.filter((e) => e.kind !== 'goal').map((e) => e.itemId))];
  const { old, stuck, past, base, start, frozen, goals, known, work, all, far, usually } = think(known0, n, 0, slipped);
  const soon = new Set(work.filter((w) => (w.notBefore ?? 0) > 0 && past.get(w.id)?.doneOn !== today).map((w) => w.id)), days = all.slice(0, far), result = plan({ days, items: [...work, ...goals], config: RULES, stretched, frozen, previous: old.filter((e) => e.kind !== 'goal').map(known) });
  const entries = result.entries.filter((e) => e.kind !== 'event' && !(e.kind === 'goal' && e.day === 0 && past.get(e.itemId)?.doneOn === today));

  // A part that is still there keeps its id, so a tick from a screen that is a little old still finds it
  const ids = new Map(old.filter((e) => e.kind !== 'goal').map((e) => [`${e.itemId} ${e.kind} ${e.sliceIdx}`, e.id])), pinned = new Set(frozen.filter((f) => f.reason !== 'CARRIED' && f.reason !== 'HELD').map((f) => `${f.itemId} ${f.kind} ${f.ordinal}`));
  const said = new Map(old.filter((e) => e.planDate === today).map((e) => [`${e.itemId} ${e.kind} ${e.sliceIdx}`, e.reason])); // a part that stays on today keeps its reason
  const fresh = entries.map((e) => {
    const kind = e.kind as Entry['kind'], sliceIdx = kind === 'goal' ? 0 : e.ordinal + base(e.itemId) + (e.piece ?? 0) * 1000, key = `${e.itemId} ${kind} ${sliceIdx}`, id = ids.get(key) ?? randomUUIDv7();
    ids.delete(key);
    return { id, userId, itemId: e.itemId, planDate: addDays(today, e.day), kind, plannedMin: e.minutes, sliceIdx, pinned: pinned.has(`${e.itemId} ${kind} ${e.ordinal}`), reason: e.reason === 'HELD' ? said.get(key) ?? 'BALANCING' : e.reason, finishBy: e.finishBy === null || e.unreachable ? null : moment(addDays(today, e.day), start(e.day) + e.finishBy, tz) };
  });
  const onTop = entries.reduce((s, e) => s + (e.day === 0 && e.reason === 'CARRIED' ? e.minutes : 0), [...past.values()].reduce((s, p) => s + p.carriedToday, 0));
  const date = (d: number) => addDays(today, d), report: Report = {
    caps: all.slice(0, 62).map((d) => (result.loads[d.day] ?? caps(d, CONFIG)).loadCap + (d.day ? 0 : done!.min)),
    risks: result.risks, missed, longer: Math.max(0, Math.min(onTop, done!.min + result.loads[0]!.used - usually)), full: result.loads.filter((l) => l.used > l.hardCap && l.used > 0).map((l) => date(l.day)),
    notToday: result.notToday.filter((x) => past.get(x.itemId)?.doneOn !== today).map((x) => ({ itemId: x.itemId, code: soon.has(x.itemId) ? 'AGAIN' : x.code, day: x.nextDay === null ? null : date(x.nextDay), by: x.blockedBy })).concat([...stuck].map(([itemId, by]) => ({ itemId, code: 'AFTER', day: null, by }))),
    overload: result.overload && { days: result.overload.stretchPlan.map((s) => ({ day: date(s.day), minutes: s.extra })), enough: result.overload.stretchSufficient, choose: result.overload.allDeadlines, ...(result.overload.resting && { rest: true }) },
  };
  // when the fresh hours are over, what was not done in them gets another time today
  const freshEnd = days[0]!.fresh && moment(today, start(0) + days[0]!.fresh.end, tz), heavy = new Set(work.filter((w) => w.heavy).map((w) => w.id)), again = freshEnd && entries.some((e) => e.day === 0 && heavy.has(e.itemId) && e.finishBy !== null && e.finishBy <= days[0]!.fresh!.end) ? freshEnd : null;
  const row = { report, planDay: today, capacityMin: done!.min + result.loads[0]!.loadCap, overflow: result.overflow.map(({ itemId, minutes }) => ({ itemId, minutes })), nextRolloverAt: again ?? moment(addDays(today, 1), turn(n.routine, addDays(today, 1)), tz) };
  // The old plan has to be gone before the new one comes, so these go out in this order
  const gone = send(tx.delete(planEntries).where(eq(planEntries.status, 'planned'))), there = fresh.length ? send(tx.insert(planEntries).values(fresh)) : undefined;
  const [, , [r]] = await Promise.all([gone, there, tx.insert(userRuntime).values({ userId, planSeq: 1, ...row }).onConflictDoUpdate({ target: userRuntime.userId, set: { ...row, planSeq: sql`${userRuntime.planSeq} + 1` } }).returning()]);
  return r!;
}

type Runtime = Awaited<ReturnType<typeof runtime>>;
/** Is the plan from today? One from before the limits were kept is made once more. */
export const isFromToday = (n: Now, r: Runtime) => !r || (r.nextRolloverAt > n.at && (r.report.caps?.length ?? 0) >= WEEKS);
/** A new day has begun: the plan has to follow. Does nothing when it already did. */
export async function followTheDay(tx: Tx, n: Now, r: Runtime) {
  if (!r || isFromToday(n, r)) return r;
  const next = await replan(tx, n);
  await remind(tx, n, await view(tx, n), r.planDay !== n.today);
  return next;
}

// ---------- the way back: exactly the plan from before ----------
export async function picture(tx: Tx, today: string, r: Runtime): Promise<PlanBefore | null> {
  if (!r) return null;
  const rows = await tx.select().from(planEntries).where(gte(planEntries.planDate, today));
  return { planDay: r.planDay, capacityMin: r.capacityMin, overflow: r.overflow, report: r.report, next: r.nextRolloverAt.toISOString(), entries: rows.map((e) => ({ pinned: e.pinned, reason: e.reason, id: e.id, itemId: e.itemId, planDate: e.planDate, kind: e.kind, sliceIdx: e.sliceIdx, plannedMin: e.plannedMin, status: e.status, finishBy: e.finishBy?.toISOString() ?? null })) };
}
export async function putBack(tx: Tx, n: Now, before: PlanBefore) {
  const { entries, next, ...head } = before;
  await tx.delete(planEntries).where(gte(planEntries.planDate, n.today));
  if (entries.length) await tx.insert(planEntries).values(entries.map((e) => ({ ...e, userId: n.userId, finishBy: e.finishBy ? new Date(e.finishBy) : null })));
  await tx.update(userRuntime).set({ ...head, ...(next && { nextRolloverAt: new Date(next) }), planSeq: sql`${userRuntime.planSeq} + 1` });
}

// ---------- what the app sees ----------
export async function view(tx: Tx, n: Now): Promise<Plan> {
  const doneToday = tx.select({ id: planEntries.itemId }).from(planEntries).where(and(eq(planEntries.status, 'done'), gte(planEntries.planDate, n.today)));
  const shown = or(eq(items.status, 'open'), and(eq(items.status, 'done'), inArray(items.id, doneToday)));
  // All of it in one go. Nothing here needs the answer of another one.
  const [r, [said], found, parts0, changes, [slow], pace, dirs, habit] = await Promise.all([
    runtime(tx), tx.select({ routine: users.routine }).from(users), tx.select().from(items).where(shown).orderBy(asc(items.id)),
    tx.select().from(planEntries).where(and(inArray(planEntries.itemId, tx.select({ id: items.id }).from(items).where(shown)), ne(planEntries.status, 'missed'))).orderBy(asc(planEntries.planDate), asc(planEntries.sliceIdx), asc(planEntries.id)),
    tx.select().from(dayChanges).where(gte(dayChanges.until, n.today)).orderBy(asc(dayChanges.id)),
    tx.select({ min: sql<number>`coalesce(sum(${planEntries.plannedMin}), 0)::int` }).from(planEntries).innerJoin(items, eq(items.id, planEntries.itemId)).where(and(eq(items.status, 'open'), eq(planEntries.status, 'missed'), ne(planEntries.kind, 'goal'), gte(planEntries.planDate, addDays(n.today, -3)))),
    paceNow(tx), allFolders(tx), habitNow(tx, n),
  ]);
  const rows = found
    .map((row) => nowOf(row, n)).map((i) => ({ i, day: dayOf(i, n), t: i.type === 'fixed' ? times(i, n) : i })).filter(({ i, day }) => i.type === 'work' || i.type === 'goal' || i.type === 'later' || day >= n.today);
  const ids = rows.map((x) => x.i.id), mine = new Set(ids), parts = new Map<string, number>(), iso = (d: Date | null) => d?.toISOString() ?? null;
  const all = parts0.filter((e) => mine.has(e.itemId));
  const doneOn = new Map(all.filter((e) => e.status === 'done').map((e) => [e.itemId, e.planDate])); // the last one wins, they are in order
  const counted = all.map((e) => { const part = (parts.get(e.itemId) ?? 0) + 1; parts.set(e.itemId, part); return { e, part }; });
  const report = r?.report, today = all.filter((e) => e.planDate === n.today);
  // Everything is done early? Then the next part that fits is offered. Nothing happens without a yes.
  const room = Math.min((r?.capacityMin ?? 0) - today.reduce((s, e) => s + e.plannedMin, 0), usual(n.routine, n.today).sleep - CONFIG.windDown - n.minute), early = today.some((e) => e.kind !== 'goal') && today.every((e) => e.status === 'done' || e.kind === 'goal');
  // Falling behind: more than a quarter of a usual day was missed in three days.
  // shortcut: what was missed counts for three days, also when the user caught up in the meantime. Count what was done on top when that is annoying.
  const week = (report?.caps ?? []).slice(1, 8);
  const ends = new Map(rows.filter(({ i }) => i.type === 'work' && i.dueAt).map(({ i, day }) => [`${i.id} ${day}`, i.dueAt]));
  const offer = early ? all.filter((e) => e.status === 'planned' && e.kind !== 'goal' && e.planDate > n.today).sort((a, b) => a.planDate.localeCompare(b.planDate) || (a.finishBy?.getTime() ?? 0) - (b.finishBy?.getTime() ?? 0)).find((e) => e.plannedMin <= room) : undefined;
  return {
    seq: r?.planSeq ?? 0, notToday: report?.notToday.filter((x) => ids.includes(x.itemId)) ?? [], overload: report?.overload ?? null, changes: changes.map((c) => ({ id: c.id, change: c.change })), offer: offer?.id ?? null,
    missed: rows.filter((x) => x.i.status === 'open' && report?.missed.includes(x.i.id)).map((x) => x.i.id),
    behind: slow!.min > week.reduce((s, m) => s + m, 0) / Math.max(1, week.length) / 4 ? slow!.min : 0, calls: n.calls, areas: n.areas, ordered: n.ordered, limits: n.limits, keep: n.keep, fresh: n.fresh, city: n.city, away: goneNow(n), onTop: n.onTop, times: n.times, pace, longer: report?.longer ?? 0, folders: dirs.map(({ id, up, name, away, page, usedAt }) => ({ id, up, name, away, page, quiet: Math.max(0, Math.floor((n.at.getTime() - usedAt.getTime()) / 86_400_000)) })),
    habit: said!.routine && habit, tour: n.hints.tour === NEW, day: n.today, routine: said!.routine, capacity: r?.capacityMin ?? 0, caps: report?.caps ?? [], overflow: r?.overflow ?? [],
    items: rows.map(({ i, day, t }): Item => ({ id: i.id, after: i.type === 'work' ? i.after.filter((id) => rows.some((r) => r.i.id === id && r.i.type === 'work' && r.i.status === 'open')) : [], type: i.type, kind: i.kind, area: i.area, folder: i.folderId, risk: report?.risks[i.id] ?? 0, title: i.title, scene: i.scene as Item['scene'], day, at: iso(i.dueAt ?? t.startAt), end: iso(t.endAt), weekdays: i.weekdays, until: i.until, every: i.every, again: i.again && Again.parse({ n: i.again.n, unit: i.again.unit, after: i.again.after, until: i.again.until }), heavy: i.type === 'work' && isHeavy(i), spent: i.spentMin, waiting: i.type === 'work' || i.type === 'later' ? i.waiting : null, minutes: i.effortMin, left: i.leftMin, guessed: i.guessed, guess: i.firstGuess, notes: i.notes, feed: !!i.feed, waited: Math.max(0, daysBetween(doneOn.get(i.id) ?? wakingDay(i.createdAt, n).day, n.today)) })),
    // Without finish-by times only a real end with a time is shown. The order still is the one the planner would take.
    entries: counted.filter(({ e }) => e.planDate >= n.today).sort((a, b) => (n.times ? 0 : a.e.planDate.localeCompare(b.e.planDate) || (a.e.finishBy?.getTime() ?? 0) - (b.e.finishBy?.getTime() ?? 0))).map(({ e, part }): Entry => ({ id: e.id, itemId: e.itemId, day: e.planDate, minutes: e.plannedMin, by: iso(n.times ? e.finishBy : ends.get(`${e.itemId} ${e.planDate}`) ?? null), done: e.status === 'done', kind: e.kind, pinned: e.pinned, reason: e.reason, ...(e.kind === 'goal' ? { part: 1, parts: 1 } : { part, parts: parts.get(e.itemId)! }) })),
  };
}
