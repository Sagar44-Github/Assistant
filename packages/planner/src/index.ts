// The planning engine, exactly as docs/07-planner-spec.md says. No clock, no database, no randomness.
// Built so far: day grid, windows, slicing, order, stages A and C, finish-by times, risks. The rest follows in Phase 3.

export type Config = typeof CONFIG;
export const CONFIG = { loadFactor: 0.85, maxSlice: 120, minSlice: 20, guaranteeCadence: 3, bufferShare: 0.15, maxBuffer: 3, finishBySlack: 0.15, windDown: 30, defaultEventPenalty: 180 };

/** All times are whole minutes from the start of that waking day. For today, minute 0 is now. */
export type DayInput = { day: number; wakeLen: number; blocks: number; fixed: { start: number; end: number }[]; events: { id: string; penalty?: number }[]; exceptionFactor: number; stretch: number };
export type ItemInput = {
  id: string; kind: 'deadline' | 'task'; remaining: number; deadlineDay: number; deadlineMin?: number;
  categoryRank: number; categoriesTotal: number; daysSinceProgress: number; missedMin7d?: number;
  /** The first day that may be used, when the deadline allows it. */
  notBefore?: number;
};
export type Placed = { itemId: string; day: number; kind: 'work'; ordinal: number; minutes: number; stage: 'A' | 'C' };
export type Entry = Placed & { finishBy: number; unreachable?: true };
export type PlanResult = {
  entries: Entry[]; overflow: { itemId: string; minutes: number }[]; risks: Record<string, 0 | 1 | 2 | 3>;
  loads: { day: number; used: number; loadCap: number; hardCap: number }[];
};

const TIER = { deadline: 2, task: 3 } as const, MIN_BUFFER = { deadline: 1, task: 0 } as const;
const floor5 = (x: number) => Math.floor(x / 5) * 5, sum = (l: number[]) => l.reduce((a, b) => a + b, 0);
// 0.15 x 20 must be 3 and not a little more: factors are turned into whole thousandths first
const thousandths = (n: number, factor: number) => (n * Math.round(factor * 1000)) / 1000;

/** 3.1 */
function caps(d: DayInput, c: Config) {
  const base = Math.max(0, d.wakeLen - d.blocks - sum(d.fixed.map((f) => f.end - f.start)) - sum(d.events.map((e) => e.penalty ?? c.defaultEventPenalty)));
  const free = Math.floor(thousandths(base, d.exceptionFactor));
  return { loadCap: floor5(thousandths(free, c.loadFactor)) + d.stretch, hardCap: floor5(free) + d.stretch };
}

/** 3.3 */
function slices(total: number, c: Config) {
  if (total < c.minSlice) return [total];
  const n = Math.ceil(total / c.maxSlice), base = floor5(total / n), extra = (total - base * n) / 5;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 5 : 0));
}

const byUrgency = (a: ItemInput, b: ItemInput) => a.deadlineDay - b.deadlineDay || (a.deadlineMin ?? Infinity) - (b.deadlineMin ?? Infinity) || TIER[a.kind] - TIER[b.kind] || (a.id < b.id ? -1 : 1);

/** 3.8: finish-by times of one day, walking backward from its end. */
export function finishTimes(day: DayInput, placed: Placed[], items: ItemInput[], c: Config): Entry[] {
  const item = new Map(items.map((i) => [i.id, i])), fixed = [...day.fixed].sort((a, b) => b.start - a.start);
  const order = [...placed].sort((a, b) => (a.itemId === b.itemId ? a.ordinal - b.ordinal : byUrgency(item.get(a.itemId)!, item.get(b.itemId)!)));
  let t = Math.max(0, day.wakeLen - c.windDown);
  return order.reverse().map((e) => {
    const { deadlineDay, deadlineMin } = item.get(e.itemId)!, finishBy = deadlineDay === day.day && deadlineMin !== undefined ? Math.min(t, deadlineMin) : t;
    let left = Math.ceil(thousandths(e.minutes, 1 + c.finishBySlack));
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
    return { ...e, finishBy, ...(unreachable && { unreachable }) };
  }).reverse();
}

export function plan({ days, items, config: c }: { days: DayInput[]; items: ItemInput[]; config: Config }): PlanResult {
  const loads = days.map((d) => ({ day: d.day, used: 0, ...caps(d, c) }));

  // 3.2 the days of each task, 3.4 the order
  const work = items.filter((i) => i.remaining > 0).map((item) => {
    const buffer = Math.min(c.maxBuffer, Math.max(MIN_BUFFER[item.kind], Math.ceil(thousandths(item.deadlineDay + 1, c.bufferShare))));
    const finishDay = Math.min(days.length - 1, Math.max(0, item.deadlineDay <= 0 ? 0 : item.deadlineDay - buffer)), first = Math.min(item.notBefore ?? 0, finishDay);
    const room = sum(loads.slice(first, finishDay + 1).map((l) => l.loadCap)), N = item.categoriesTotal;
    const score = Math.round(1000 * (0.4 * (N === 1 ? 1 : (N - item.categoryRank) / (N - 1)) + 0.35 / (1 + finishDay) + 0.15 * Math.min(1, item.remaining / room) + 0.1 * Math.min(1, item.daysSinceProgress / 7)));
    return { item, first, finishDay, score, left: slices(item.remaining, c) };
  }).sort((a, b) => TIER[a.item.kind] - TIER[b.item.kind] || b.score - a.score || a.item.deadlineDay - b.item.deadlineDay || (a.item.id < b.item.id ? -1 : 1));

  const placed: Placed[] = [];
  const put = (itemId: string, l: typeof loads[number], minutes: number, stage: Placed['stage']) => { l.used += minutes; placed.push({ itemId, day: l.day, kind: 'work', ordinal: 0, minutes, stage }); };

  // Stage A: nothing is dropped. Each task gets a first part now, and one again every few days.
  for (const w of work) {
    const n = Math.min(Math.ceil((w.finishDay - w.first + 1) / c.guaranteeCadence), w.left.length);
    const waits: number[] = [];
    w.left.splice(0, n).forEach((minutes, i) => {
      const l = loads.slice(w.first + i * c.guaranteeCadence, w.finishDay + 1).find((x) => x.used + minutes <= x.hardCap);
      if (l) put(w.item.id, l, minutes, 'A'); else waits.push(minutes);
    });
    w.left.unshift(...waits);
  }
  // Stage C: the rest goes to the emptiest day. Fractions are compared by multiplying crosswise, so nothing is rounded.
  for (const w of work) {
    w.left = w.left.filter((minutes) => {
      const best = loads.slice(w.first, w.finishDay + 1).filter((l) => l.used + minutes <= l.loadCap)
        .reduce<typeof loads[number] | undefined>((b, l) => (b && (l.used + minutes) * b.loadCap >= (b.used + minutes) * l.loadCap ? b : l), undefined);
      if (best) put(w.item.id, best, minutes, 'C');
      return !best;
    });
  }

  const count = new Map<string, number>();
  for (const e of placed.sort((a, b) => a.day - b.day)) { e.ordinal = count.get(e.itemId) ?? 0; count.set(e.itemId, e.ordinal + 1); }
  const entries = days.flatMap((d) => finishTimes(d, placed.filter((e) => e.day === d.day), items, c));
  const overflow = work.filter((w) => w.left.length).map((w) => ({ itemId: w.item.id, minutes: sum(w.left) }));
  return { entries, overflow, loads, risks: Object.fromEntries(work.map(({ item, left }) => {
    const mine = entries.filter((e) => e.itemId === item.id), slack = item.deadlineDay - Math.max(-1, ...mine.map((e) => e.day));
    return [item.id, left.length || item.deadlineDay < 0 || mine.some((e) => e.unreachable) ? 3 : slack <= 0 || item.missedMin7d ? 2 : slack === 1 ? 1 : 0];
  })) };
}
