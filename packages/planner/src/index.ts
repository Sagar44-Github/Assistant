// The planning engine, exactly as docs/07-planner-spec.md says. No clock, no database, no randomness.

export type Config = typeof CONFIG & { /** So many longer days in a row at most. Left out: no limit (3.10) */ stretchRow?: number; /** So many study sessions for an exam at least, with days between them (3.17) */ examParts?: number };
export const CONFIG = {
  loadFactor: 0.85, maxSlice: 120, minSlice: 20, guaranteeCadence: 3, bufferShare: 0.15, maxBuffer: 3, revisionShare: 0.2, finishBySlack: 0.15, windDown: 30,
  goalMin: 20, goalHorizonDays: 7, stretchMax: 90, stretchStep: 30, maxSlipDays: 7, defaultEventPenalty: 180,
};

/** All times are whole minutes from the start of that waking day. For today, minute 0 is now. */
export type DayInput = { day: number; wakeLen: number; blocks: number; fixed: { start: number; end: number }[]; events: { id: string; penalty?: number }[]; exceptionFactor: number; stretch: number; /** The user said: never more than this */ limit?: number; /** So much stays on this day, whatever the clock says (3.15) */ least?: number; /** When the head is fresh (3.18) */ fresh?: { start: number; end: number } };
export type ItemInput = {
  id: string; kind: 'exam' | 'deadline' | 'task' | 'goal'; remaining: number; deadlineDay: number; deadlineMin?: number;
  categoryRank: number; categoriesTotal: number; daysSinceProgress: number; missedMin7d?: number; /** It was missed and may wait: it leaves a day that is too full (3.14) */ spread?: boolean;
  /** Natural parts. Each one stays in one piece. */
  parts?: number[];
  /** The first day that may be used, when the deadline allows it. */
  notBefore?: number;
  /** All of it, also what is done already. The sessions for an exam are counted from this (3.17). */
  total?: number;
  /** These have to be finished first (3.16). Who is not in the list any more is done. */
  after?: string[];
  /** It needs a fresh head (3.18) */
  heavy?: boolean;
};
export type Reason = 'GUARANTEE_SLICE' | 'BALANCING' | 'OVERFLOW_DEFERRED' | 'NEW_HIGHER_PRIORITY' | 'STRETCH_ACCEPTED' | 'TASK_MISSED' | 'CARRIED' | 'HELD' | 'CAPACITY_REDUCED' | 'DEADLINE_CHANGED' | 'IS_EVENT';
/** One part on one day. `itemId`, `kind` and `ordinal` stay the same from plan to plan. `piece`: a part that was cut because of accepted extra time. */
export type Placed = { itemId: string; day: number; kind: 'work' | 'revision' | 'goal' | 'event'; ordinal: number; minutes: number; piece?: number; reason?: string };
export type Entry = Placed & { finishBy: number | null; stage: 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G'; reason: string; unreachable?: true };
export type NotToday = { itemId: string; code: 'NO_ROOM' | 'PINNED' | 'MADE_ROOM' | 'STAYED' | 'REVISION' | 'FULL' | 'EMPTIER_DAY' | 'AFTER' | 'SPREAD'; nextDay: number | null; blockedBy: string[] };
export type Overload = { shortfallMin: number; stretchPlan: { day: number; extra: number }[]; stretchSufficient: boolean; allDeadlines: boolean; deferred: Entry[]; /** A day was left alone, because there would be too many longer days in a row */ resting?: true };
/** `days` start with today and have no gaps. `frozen`: put there by the user or already started, it never moves. Its minutes are part of `remaining`. */
export type PlanInput = { days: DayInput[]; items: ItemInput[]; config: Config; previous?: Placed[]; frozen?: Placed[]; /** Longer days in a row right before today */ stretched?: number };
export type PlanResult = {
  entries: Entry[]; overflow: { itemId: string; minutes: number; note?: 'PART_TOO_LARGE' }[]; risks: Record<string, 0 | 1 | 2 | 3>; overload: Overload | null;
  loads: { day: number; used: number; loadCap: number; hardCap: number }[]; notToday: NotToday[];
};

const TIER = { exam: 1, deadline: 2, task: 3, goal: 4 } as const, MIN_BUFFER = { exam: 1, deadline: 1, task: 0, goal: 0 } as const;
const floor5 = (x: number) => Math.floor(x / 5) * 5, sum = (l: number[]) => l.reduce((a, b) => a + b, 0), text = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
// 0.15 x 20 must be 3 and not a little more: factors are turned into whole thousandths first
const thousandths = (n: number, factor: number) => (n * Math.round(factor * 1000)) / 1000;
const keyOf = (e: Placed) => `${e.itemId} ${e.kind} ${e.ordinal}`;

/** 3.1 */
export function caps(d: DayInput, c: Config) {
  const base = Math.max(0, d.wakeLen - d.blocks - sum(d.fixed.map((f) => f.end - f.start)) - sum(d.events.map((e) => e.penalty ?? c.defaultEventPenalty)));
  const free = Math.floor(thousandths(base, d.exceptionFactor)), most = d.limit === undefined ? Infinity : floor5(thousandths(d.limit, d.exceptionFactor));
  return { loadCap: Math.min(most, floor5(thousandths(free, c.loadFactor))) + d.stretch, hardCap: Math.min(most, floor5(free)) + d.stretch };
}

/** 3.3 */
function slices(total: number, c: Config, n = Math.ceil(total / c.maxSlice)) {
  if (total <= 0) return [];
  if (total < c.minSlice) return [total];
  const base = floor5(total / n), extra = (total - base * n) / 5;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 5 : 0));
}

const byUrgency = (a: ItemInput, b: ItemInput) => a.deadlineDay - b.deadlineDay || (a.deadlineMin ?? Infinity) - (b.deadlineMin ?? Infinity) || TIER[a.kind] - TIER[b.kind] || text(a.id, b.id);

/** 3.8: finish-by times of one day, walking backward from its end. */
export function finishTimes<P extends Placed>(day: DayInput, placed: P[], items: ItemInput[], c: Config): (P & { finishBy: number; unreachable?: true })[] {
  const item = new Map(items.map((i) => [i.id, i])), fixed = [...day.fixed].sort((a, b) => b.start - a.start);
  const order = [...placed].sort((a, b) => (a.itemId === b.itemId ? a.ordinal - b.ordinal || text(b.kind, a.kind) : byUrgency(item.get(a.itemId)!, item.get(b.itemId)!)));
  const evening = Math.max(0, day.wakeLen - c.windDown), need = (e: P) => Math.ceil(thousandths(e.minutes, 1 + c.finishBySlack));
  const walk = (l: P[], until = Infinity, hard: P[] = []) => { let t = evening; return firstThings(l, item).reverse().map((e) => {
    const { deadlineDay, deadlineMin } = item.get(e.itemId)!, finishBy = Math.min(t, deadlineDay === day.day && deadlineMin !== undefined ? deadlineMin : Infinity, hard.includes(e) ? until : Infinity);
    let left = need(e);
    t = finishBy;
    for (const f of fixed) {
      if (f.start >= t) continue;
      const free = t - Math.min(f.end, t);
      if (left <= free) break;
      left -= free; t = f.start;
    }
    const unreachable = t - left < 0;
    t = Math.max(0, floor5(t - left));
    t = fixed.find((f) => f.start < t && t < f.end)?.start ?? t;
    return { ...e, finishBy, ...(unreachable && { unreachable: true as const }) };
  }).reverse(); };
  const plain = walk(order), heavy = day.fresh ? order.filter((e) => item.get(e.itemId)!.heavy) : [];
  if (!heavy.length) return plain;

  // 3.18: as much of the heavy work as fits is finished while the head is fresh. The most urgent of it first.
  const start = day.fresh!.start, end = fixed.find((f) => f.start < day.fresh!.end && day.fresh!.end < f.end)?.start ?? day.fresh!.end, free = (a: number, b: number) => Math.max(0, b - a) - sum(fixed.map((f) => Math.max(0, Math.min(b, f.end) - Math.max(a, f.start))));
  for (let n = heavy.length; n; n--) {
    const hard = heavy.slice(0, n), others = order.filter((e) => !hard.includes(e)), before = [...others], after: P[] = [];
    if (sum(hard.map(need)) > free(start, end)) continue;
    for (let e = before.at(-1), room = free(end, evening); e && need(e) <= room; e = before.at(-1)) { // what is least urgent comes after it, as long as there is an evening
      const { deadlineDay, deadlineMin } = item.get(e.itemId)!;
      if (deadlineDay === day.day && deadlineMin !== undefined && deadlineMin - need(e) < end) break;
      room -= need(e); after.unshift(before.pop()!);
    }
    const r = walk([...before, ...hard, ...after], end, hard);
    if (r.every((e) => (!e.unreachable || plain.some((p) => keyOf(p) === keyOf(e) && p.piece === e.piece && p.unreachable)) && (!hard.some((h) => keyOf(h) === keyOf(e) && h.piece === e.piece) || e.finishBy > start))) return r;
  }
  return plain;
}

type Slice = { kind: 'work' | 'revision'; ordinal: number; minutes: number };
type Load = PlanResult['loads'][number];

/** 3.16: inside a day, what has to come first comes first. Everything else keeps its order. */
function firstThings<P extends Placed>(order: P[], item: Map<string, ItemInput>): P[] {
  const out = new Set<P>(), way = new Set<string>();
  const take = (e: P) => { if (out.has(e)) return; if (!way.has(e.itemId)) { way.add(e.itemId); for (const id of item.get(e.itemId)?.after ?? []) for (const f of order) if (f.itemId === id) take(f); way.delete(e.itemId); } out.add(e); };
  order.forEach(take);
  return [...out];
}

/** `from`: not before this day, because something else comes first. `to`: finished on this day, so there is room for what follows. */
type Order = Map<string, { from: number; to: number }>;

/** 3.16: first this, then that. What comes first gets its share of the days, what follows begins on the day the other one ends. */
export function plan(input: PlanInput): PlanResult {
  const known = new Map(input.items.filter((i) => i.kind !== 'goal').map((i) => [i.id, i])), before = (i: ItemInput) => (i.after ?? []).flatMap((id) => known.get(id) ?? []), then = new Map<string, ItemInput[]>();
  for (const i of known.values()) for (const b of before(i)) then.set(b.id, [...(then.get(b.id) ?? []), i]);
  if (!then.size) return solve(input, true);

  // It has to be done as early as what follows it, and as firmly. A circle is not followed twice.
  const ends = new Map<string, ItemInput>(), to = new Map<string, number>(), way = new Set<string>();
  const all = (i: ItemInput, seen = new Set<string>()): number => (seen.has(i.id) ? 0 : (seen.add(i.id), i.remaining + sum(before(i).map((b) => all(b, seen)))));
  const end = (i: ItemInput): ItemInput => {
    const there = ends.get(i.id); if (there || way.has(i.id)) return there ?? i;
    way.add(i.id);
    let t = i, aim = Infinity;
    for (const s of then.get(i.id) ?? []) {
      const e = end(s), mine = all(i);
      if (e.deadlineDay < t.deadlineDay) { t = { ...t, deadlineDay: e.deadlineDay }; delete t.deadlineMin; }
      if (e.deadlineDay === t.deadlineDay && e.deadlineMin !== undefined) t = { ...t, deadlineMin: Math.min(e.deadlineMin, t.deadlineMin ?? Infinity) };
      if (t.kind === 'task' && e.kind !== 'task') t = { ...t, kind: 'deadline' };
      aim = Math.min(aim, Math.max(0, Math.ceil(((Math.min(to.get(s.id) ?? Infinity, Math.max(0, e.deadlineDay)) + 1) * mine) / Math.max(1, mine + s.remaining)) - 1));
    }
    way.delete(i.id); ends.set(i.id, t); if (aim < Infinity) to.set(i.id, aim);
    return t;
  };
  const items = input.items.map((i) => (known.has(i.id) ? end(i) : i)), run = (shared: boolean) => {
    const order: Order = new Map(items.map((i) => [i.id, { from: 0, to: (shared && to.get(i.id)) || (shared && to.has(i.id) ? 0 : Infinity) }]));
    for (let trial = 0; ; trial++) { // each time something begins later, never earlier, so this ends
      const r = solve({ ...input, items }, false, order), day = (id: string, pick: (...n: number[]) => number, none: number) => pick(none, ...r.entries.filter((e) => e.itemId === id).map((e) => e.day));
      let moved = false;
      for (const i of known.values()) { const need = Math.max(0, ...before(i).map((b) => day(b.id, Math.max, 0))), o = order.get(i.id)!; if (need > o.from && day(i.id, Math.min, Infinity) < need) { o.from = need; moved = true; } }
      if (!moved || trial > 60) return { order, short: sum(r.overflow.map((x) => x.minutes)) };
    }
  };
  const fair = run(true), other = fair.short ? run(false) : fair;
  return solve({ ...input, items }, true, other.short < fair.short ? other.order : fair.order);
}

function solve(input: PlanInput, report: boolean, order?: Order): PlanResult {
  const { days, items, config: c, previous } = input, given = input.frozen ?? [], stays = (e: { reason?: string }) => e.reason === 'CARRIED' || e.reason === 'HELD', frozen = given.filter((f) => !stays(f)), loads: Load[] = days.map((d) => ({ day: d.day, used: 0, ...caps(d, c) })), last = days.length - 1;
  const placed: Entry[] = [], fixedByUser = new Set<Entry>();
  for (const f of frozen) if (loads[f.day]) { const e: Entry = { ...f, finishBy: null, stage: 'A', reason: f.reason ?? 'BALANCING' }; loads[f.day]!.used += f.minutes; placed.push(e); fixedByUser.add(e); }
  // 3.14: what was left over comes on top of its day. The limit grows by it, up to the time that is really there. Is there none, the next day takes it.
  // HELD is what was on this day already: it stays, and the limit does not grow by it.
  const normal = loads.map((l) => l.loadCap), itemOf = new Map(items.map((i) => [i.id, i]));
  for (const f of given.filter(stays).sort((a, b) => +(b.reason === 'HELD') - +(a.reason === 'HELD') || byUrgency(itemOf.get(a.itemId)!, itemOf.get(b.itemId)!) || a.ordinal - b.ordinal || text(a.kind, b.kind))) {
    const { deadlineDay, kind } = itemOf.get(f.itemId)!, real = (l: Load) => Math.max(days[l.day]!.least ?? 0, caps({ ...days[l.day]!, limit: Infinity }, c).hardCap);
    const l = loads.slice(f.day, Math.max(0, deadlineDay) + (kind === 'task' ? c.maxSlipDays : 0) + 1).find((x) => x.used + f.minutes <= real(x));
    if (!l) continue; // planned like everything else
    const held = f.reason === 'HELD' && l.day === f.day;
    l.used += f.minutes;
    for (const cap of ['loadCap', 'hardCap'] as const) l[cap] = held ? Math.max(l[cap], l.used) : Math.min(real(l), l[cap] + f.minutes);
    placed.push({ ...f, day: l.day, finishBy: null, stage: 'A', reason: held ? 'HELD' : 'CARRIED' }); frozen.push({ ...f, day: l.day });
  }

  // 3.2 the days of each item, 3.3 its slices, 3.4 the order
  const work = items.filter((i) => i.kind !== 'goal' && i.remaining > 0).map((item) => {
    const tier = TIER[item.kind], buffer = Math.min(c.maxBuffer, Math.max(MIN_BUFFER[item.kind], Math.ceil(thousandths(item.deadlineDay + 1, c.bufferShare))));
    const natural = Math.min(last, Math.max(0, item.deadlineDay <= 0 ? 0 : item.deadlineDay - buffer)), { from, to } = order?.get(item.id) ?? { from: 0, to: Infinity }, aim = Math.min(natural, to);
    const finishDay = from <= aim ? aim : from <= natural ? natural : Math.min(last, Math.max(0, Math.min(Math.max(from, item.deadlineDay), item.deadlineDay + (tier === 3 ? c.maxSlipDays : 0)))), first = Math.min(Math.max(item.notBefore ?? 0, from), finishDay), usable = finishDay - first + 1;
    const mine = frozen.filter((f) => f.itemId === item.id), rest = item.remaining - sum(mine.map((f) => f.minutes)), next = (kind: string) => 1 + Math.max(-1, ...mine.filter((f) => f.kind === kind).map((f) => f.ordinal));
    // 3.17: an exam is learned for in several sessions with days between them, and looked at once more right before it
    const all = Math.max(item.total ?? 0, item.remaining), apart = !!c.examParts && item.kind === 'exam' && usable > 1 && all >= 2 * c.minSlice, share = Math.round(thousandths(apart ? all : rest, c.revisionShare) / 5) * 5;
    const wanted = item.kind !== 'exam' || usable <= 1 ? 0 : apart ? Math.min(rest, Math.max(0, Math.max(c.minSlice, share) - sum(mine.filter((f) => f.kind === 'revision').map((f) => f.minutes)))) : share, revision = wanted >= c.minSlice ? wanted : 0;
    const revStart = !revision ? finishDay + 1 : apart ? Math.max(first + 1, finishDay - Math.ceil(revision / c.maxSlice) + 1) : finishDay - Math.ceil(usable / 3) + 1;
    const sessions = (left: number) => { const total = all - Math.max(c.minSlice, share), fit = (m: number) => Math.max(1, Math.floor(m / c.minSlice)), n = Math.max(Math.ceil(total / c.maxSlice), Math.min(c.examParts! - 1, fit(total))); return Math.max(Math.ceil(left / c.maxSlice), Math.min(fit(left), Math.round((left * n) / total), revStart - first)); };
    const cut = (kind: Slice['kind'], l: number[]): Slice[] => l.map((minutes, i) => ({ kind, ordinal: next(kind) + i, minutes }));
    const room = sum(loads.slice(first, finishDay + 1).map((l) => l.loadCap)), N = item.categoriesTotal;
    const score = Math.round(1000 * (0.4 * (N === 1 ? 1 : (N - item.categoryRank) / (N - 1)) + 0.35 / (1 + finishDay) + 0.15 * Math.min(1, item.remaining / room) + 0.1 * Math.min(1, item.daysSinceProgress / 7)));
    // natural parts keep their size, as long as they still are what is left
    const whole = item.parts && sum(item.parts) === rest - revision ? item.parts : slices(rest - revision, c, apart && rest > revision ? sessions(rest - revision) : undefined);
    return { item, tier, first, finishDay, revStart, score, apart, begun: item.remaining < all, work: cut('work', whole), revision: cut('revision', slices(revision, c)), left: [] as Slice[] };
  }).sort((a, b) => a.tier - b.tier || b.score - a.score || a.item.deadlineDay - b.item.deadlineDay || text(a.item.id, b.item.id));
  type Work = (typeof work)[number];
  const byId = new Map(work.map((w) => [w.item.id, w]));

  const put = (w: Work, s: Slice, day: number, stage: Entry['stage'], reason = '', piece?: number) => {
    const l = loads[day]!, extra = days[day]!.stretch;
    l.used += s.minutes;
    const e: Entry = { itemId: w.item.id, day, kind: s.kind, ordinal: s.ordinal, minutes: s.minutes, finishBy: null, stage, reason: reason || (extra && l.used > l.hardCap - extra ? 'STRETCH_ACCEPTED' : ''), ...(piece !== undefined && { piece }) };
    placed.push(e);
    return e;
  };
  /** The emptiest day with room. Fractions are compared by multiplying crosswise, so nothing is rounded. */
  const best = (l: Load[], minutes: number, cap: 'loadCap' | 'hardCap') => l.filter((x) => x.used + minutes <= x[cap])
    .reduce<Load | undefined>((b, x) => (b && (x.used + minutes) * b[cap] >= (b.used + minutes) * x[cap] ? b : x), undefined);
  const usable = (w: Work) => loads.slice(w.first, w.finishDay + 1);

  // Stage A: nothing is dropped. Each item gets a first part now, and one again every few days.
  for (const w of work) {
    if (w.apart) { // 3.17: evenly over its days. A session keeps its day from the plan before, otherwise it would come nearer every morning.
      const end = Math.min(w.finishDay, w.revStart - 1), len = end - w.first + 1, n = w.work.length, room = (s: Slice) => (l: Load) => l.used + s.minutes <= l.loadCap;
      let least = w.first;
      w.work.forEach((s, i) => {
        const old = previous?.find((e) => e.itemId === w.item.id && e.kind === 'work' && e.ordinal === s.ordinal)?.day ?? -1, even = w.first + Math.floor(w.begun ? ((i + 1) * len) / (n + 1) : (i * len) / n), aim = Math.min(end, Math.max(least, old >= w.first && old <= end ? old : even));
        const l = loads.slice(aim, end + 1).find(room(s)) ?? loads.slice(w.first, aim).reverse().find(room(s));
        if (l) { put(w, s, l.day, 'A'); least = l.day + 1; } else w.left.push(s);
      });
      for (const s of [...w.revision].reverse()) { const l = loads.slice(w.revStart, w.finishDay + 1).reverse().find(room(s)); if (l) put(w, s, l.day, 'B'); else w.left.push(s); }
      w.revision = [];
      continue;
    }
    const end = Math.min(w.finishDay, w.revStart - 1), n = Math.min(Math.ceil((end - w.first + 1) / c.guaranteeCadence), w.work.length);
    w.work.forEach((s, i) => {
      const l = i < n ? loads.slice(w.first + i * c.guaranteeCadence, end + 1).find((x) => x.used + s.minutes <= x.hardCap) : undefined;
      if (l) put(w, s, l.day, 'A'); else w.left.push(s);
    });
  }
  const pass = (w: Work, l: Load[], cap: 'loadCap' | 'hardCap', stage: Entry['stage'], which: (s: Slice) => boolean) => { w.left = w.left.filter((s) => { if (!which(s)) return true; const d = best(l, s.minutes, cap); if (d) put(w, s, d.day, stage); return !d; }); };
  // Stage B: revision lies in the last third, right before the end
  for (const w of work) { w.left.push(...w.revision); pass(w, loads.slice(w.revStart, w.finishDay + 1), 'loadCap', 'B', (s) => s.kind === 'revision'); }
  // Stage C: the rest goes to the emptiest day
  for (const w of work) pass(w, loads.slice(w.first, Math.min(w.finishDay, w.revStart - 1) + 1), 'loadCap', 'C', (s) => s.kind === 'work');

  /** 3.10: only with accepted extra time may a part be cut over several days. All of it or nothing. */
  const split = (w: Work, s: Slice, stage: Entry['stage']) => {
    if (!usable(w).some((l) => days[l.day]!.stretch)) return false;
    let left = s.minutes;
    const pieces: [number, number][] = [];
    for (const l of usable(w).sort((a, b) => b.hardCap - b.used - (a.hardCap - a.used) || a.day - b.day)) {
      let m = Math.min(l.hardCap - l.used, left);
      if (left - m > 0 && left - m < c.minSlice) m = left - c.minSlice;
      if (m < c.minSlice) break;
      pieces.push([l.day, m]); left -= m;
      if (!left) break;
    }
    if (left) return false;
    pieces.forEach(([day, minutes], i) => put(w, { ...s, minutes }, day, stage, 'STRETCH_ACCEPTED', i));
    return true;
  };
  // Stage D: up to the absolute limit, on all days it may use
  for (const w of work) { pass(w, usable(w), 'hardCap', 'D', () => true); w.left = w.left.filter((s) => !split(w, s, 'D')); }

  // Stage F: relief for what is still without a place (3.6)
  const deferred: Entry[] = [], gaveWay = new Map<string, string>();
  const slip = (w: Work, minutes: number, not = -1) => loads.slice(w.finishDay + 1, w.finishDay + 1 + c.maxSlipDays).find((l) => l.day !== not && l.used + minutes <= l.loadCap);
  const move = (e: Entry, day: number, reason: Reason, by: string) => { if (e.day === 0) gaveWay.set(e.itemId, by); loads[e.day]!.used -= e.minutes; loads[day]!.used += e.minutes; Object.assign(e, { day, stage: 'F', reason }); };
  const relieve = (w: Work, s: Slice) => {
    const free = best(usable(w), s.minutes, 'hardCap');
    if (free) return !!put(w, s, free.day, 'F');
    if (split(w, s, 'F')) return true;
    if (w.tier === 3) { const l = slip(w, s.minutes); if (l) deferred.push(put(w, s, l.day, 'F', 'OVERFLOW_DEFERRED')); return !!l; }
    const inside = (day: number) => day >= w.first && day <= w.finishDay, others = placed.filter((e) => !fixedByUser.has(e) && e.itemId !== w.item.id && inside(e.day) && loads[e.day]!.used - e.minutes + s.minutes <= loads[e.day]!.hardCap)
      .map((e) => ({ e, v: byId.get(e.itemId)! })).sort((a, b) => b.v.tier - a.v.tier || a.v.score - b.v.score || text(b.e.itemId, a.e.itemId) || b.e.ordinal - a.e.ordinal);
    for (const { e, v } of others.filter((o) => o.v.tier < 3)) { // the harmless swap: nothing becomes late
      const to = best(usable(v).filter((l) => !inside(l.day)), e.minutes, 'hardCap'), day = e.day;
      if (to) { move(e, to.day, 'NEW_HIGHER_PRIORITY', w.item.id); return !!put(w, s, day, 'F'); }
    }
    for (const { e, v } of others.filter((o) => o.v.tier === 3)) {
      const to = slip(v, e.minutes, e.day), day = e.day;
      if (to) { move(e, to.day, 'OVERFLOW_DEFERRED', w.item.id); if (!deferred.includes(e)) deferred.push(e); return !!put(w, s, day, 'F'); }
    }
    return false;
  };
  for (let again = true; again;) { again = false; for (const w of work) w.left = w.left.filter((s) => { const ok = relieve(w, s); again ||= ok; return !ok; }); }

  // 3.14, the gentle way: what was missed leaves a day over its comfortable limit, but never too late
  for (const e of placed) {
    const w = byId.get(e.itemId), from = loads[e.day]!;
    if (!w?.item.spread || fixedByUser.has(e) || e.piece !== undefined || from.used <= from.loadCap || e.day > w.finishDay) continue;
    const to = best(e.kind === 'revision' ? loads.slice(w.revStart, w.finishDay + 1) : loads.slice(w.first, Math.min(w.finishDay, w.revStart - 1) + 1), e.minutes, 'loadCap');
    if (to) { from.used -= e.minutes; to.used += e.minutes; Object.assign(e, { day: to.day, stage: 'C', reason: '' }); }
  }

  // 3.7: a part goes back to the day it had before, if that makes no day clearly fuller
  const before = new Map(previous?.map((e) => [keyOf(e), e])), stayed = new Set<string>();
  for (const e of placed) {
    const p = before.get(keyOf(e)), w = byId.get(e.itemId);
    if (!p || !w || p.day === e.day || e.piece !== undefined || stays(e) || fixedByUser.has(e) || p.day < (e.kind === 'revision' ? w.revStart : w.first) || p.day > (e.kind === 'work' ? Math.min(w.finishDay, w.revStart - 1) : w.finishDay)) continue;
    const to = loads[p.day]!, from = loads[e.day]!, a = to.used + e.minutes, b = from.used - e.minutes;
    if (a > to.loadCap || (a * from.loadCap - b * to.loadCap) * 20 > to.loadCap * from.loadCap) continue;
    if (e.day === 0) stayed.add(e.itemId);
    from.used = b; to.used = a; e.day = p.day; e.reason = '';
  }

  // 3.11 the reasons
  const count = (l: Placed[], id: string) => l.filter((e) => e.itemId === id).length;
  for (const e of placed) {
    if (e.reason) continue;
    const p = before.get(keyOf(e)), w = byId.get(e.itemId)!, missed = !!w.item.missedMin7d;
    e.reason = p?.day === e.day ? p.reason ?? (e.stage === 'A' ? 'GUARANTEE_SLICE' : 'BALANCING')
      : !p ? (previous && missed && count(placed, e.itemId) > count(previous, e.itemId) ? 'TASK_MISSED' : e.stage === 'A' ? 'GUARANTEE_SLICE' : 'BALANCING')
      : missed ? 'TASK_MISSED' : p.day > w.finishDay ? 'DEADLINE_CHANGED' : loads[p.day] && loads[p.day]!.used + e.minutes > loads[p.day]!.loadCap ? 'CAPACITY_REDUCED' : 'BALANCING';
  }

  const short = work.filter((w) => w.left.length), overflow = short.map((w) => ({ itemId: w.item.id, minutes: sum(w.left.map((s) => s.minutes)), ...(w.item.parts && w.left.some((s) => usable(w).every((l) => s.minutes > l.hardCap)) && { note: 'PART_TOO_LARGE' as const }) }));
  const overload = short.length && report ? { ...stretch(input, order, loads, short, sum(overflow.map((o) => o.minutes))), shortfallMin: sum(overflow.map((o) => o.minutes)), allDeadlines: short.every((w) => w.tier < 3), deferred } : null;

  // The finished day: what fits today, before the goals take what is left over
  const held = new Map<string, number>(), today = placed.filter((e) => e.day === 0), workToday = loads[0]?.used ?? 0;
  for (const e of today) held.set(e.itemId, (held.get(e.itemId) ?? 0) + e.minutes);

  // 3.14: the limit of a day only grew as far as it was needed
  for (const l of loads) l.loadCap = Math.max(normal[l.day]!, Math.min(l.loadCap, l.used));

  // Stage G: goals only take what is left over
  const goals = items.filter((i) => i.kind === 'goal').sort((a, b) => a.categoryRank - b.categoryRank || text(a.id, b.id)), extra: Entry[] = [];
  for (const l of loads.slice(0, c.goalHorizonDays)) for (const g of goals) {
    if (l.loadCap - l.used < c.goalMin) break;
    l.used += c.goalMin;
    extra.push({ itemId: g.id, day: l.day, kind: 'goal', ordinal: l.day, minutes: c.goalMin, finishBy: null, stage: 'G', reason: 'BALANCING' });
  }
  for (const d of days) for (const e of d.events) extra.push({ itemId: e.id, day: d.day, kind: 'event', ordinal: 0, minutes: 0, finishBy: null, stage: 'E', reason: 'IS_EVENT' });
  const entries = days.flatMap((d) => [...finishTimes(d, placed.filter((e) => e.day === d.day), items, c), ...extra.filter((e) => e.day === d.day)]);

  // 3.13: every open item without a part today, with the first reason that fits
  const big = [...held].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id]) => id), blockers = [...new Set(entries.filter((e) => e.day === 0 && big.includes(e.itemId)).map((e) => e.itemId))];
  const notToday = work.filter((w) => !held.has(w.item.id)).map((w): NotToday => {
    const id = w.item.id, mine = placed.filter((e) => e.itemId === id).sort((a, b) => a.day - b.day), head = mine[0], shortest = Math.min(...mine.filter((e) => !fixedByUser.has(e)).map((e) => e.minutes)), say = (code: NotToday['code'], blockedBy: string[] = []) => ({ itemId: id, code, nextDay: head?.day ?? null, blockedBy });
    if (!head) return say('NO_ROOM', blockers);
    if (fixedByUser.has(head)) return say('PINNED');
    const ahead = (w.item.after ?? []).filter((x) => byId.has(x)); if (ahead.length) return say('AFTER', ahead);
    if (gaveWay.has(id)) return say('MADE_ROOM', [gaveWay.get(id)!]);
    if (stayed.has(id)) return say('STAYED');
    if (head.kind === 'revision') return say('REVISION');
    if (w.apart) return say('SPREAD');
    return workToday + shortest > (loads[0]?.loadCap ?? 0) ? say('FULL', blockers) : say('EMPTIER_DAY');
  });

  const risks = Object.fromEntries(work.map(({ item, left }) => {
    const mine = entries.filter((e) => e.itemId === item.id), slack = item.deadlineDay - Math.max(-1, ...mine.map((e) => e.day));
    return [item.id, left.length || item.deadlineDay < 0 || mine.some((e) => e.unreachable && (e.reason !== 'HELD' || item.deadlineDay <= e.day)) ? 3 : slack <= 0 || item.missedMin7d ? 2 : slack === 1 ? 1 : 0] as const;
  }));
  return { entries, overflow, loads, risks, overload, notToday };
}

/** 3.10: which days would have to be longer? It is only called enough after a trial run has proved it. */
function stretch(input: PlanInput, order: Order | undefined, loads: Load[], short: { first: number; finishDay: number }[], shortfall: number) {
  const { days, config: c } = input, full = (l: Load) => (l.hardCap ? [l.used, l.hardCap] as const : [1, 1] as const);
  const candidates = loads.filter((l) => short.some((w) => l.day >= w.first && l.day <= w.finishDay)).sort((a, b) => { const [x, y] = full(a), [u, v] = full(b); return x * v - u * y || a.day - b.day; });
  const more = new Map<number, number>(), long = (d: number) => (d < 0 ? -d <= (input.stretched ?? 0) : !!days[d]?.stretch || more.has(d)); let resting = false;
  /** Too many longer days in a row wear a person down */
  const tiring = (day: number) => { if (!c.stretchRow || long(day)) return false; let row = 1; for (let d = day - 1; long(d); d--) row++; for (let d = day + 1; long(d); d++) row++; return row > c.stretchRow; };
  const add = (missing: number) => {
    let left = missing;
    for (const { day } of candidates) {
      const had = more.get(day) ?? 0, extra = Math.min(c.stretchMax - days[day]!.stretch - had, Math.ceil(left / c.stretchStep) * c.stretchStep);
      if (left <= 0 || extra <= 0) continue;
      if (tiring(day)) { resting = true; continue; }
      more.set(day, had + extra); left -= extra;
    }
    return left < missing ? left : null; // null: no day can take more
  };
  const list = () => candidates.flatMap(({ day }) => (more.has(day) ? [{ day, extra: more.get(day)! }] : []));
  const uncovered = add(shortfall), first = list(), rest = () => (resting ? { resting: true as const } : {});
  if (uncovered !== null && uncovered <= 0) for (let trial = 0; trial < 3; trial++) {
    const { overflow } = solve({ ...input, days: days.map((d) => ({ ...d, stretch: d.stretch + (more.get(d.day) ?? 0) })) }, false, order);
    if (!overflow.length) return { stretchPlan: list(), stretchSufficient: true, ...rest() };
    if (add(sum(overflow.map((o) => o.minutes))) === null) break;
  }
  return { stretchPlan: first, stretchSufficient: false, ...rest() };
}
