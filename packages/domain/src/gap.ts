import { endOfPart, type Entry, type Item, type Plan } from './plan.ts';

// "I have 20 minutes" (FOC-2): what can really be done in them. Nothing is planned here, it only looks at the plan that is there.

/** whole: a part of today that fits. bit: a longer one, so only a piece of it. early: from another day. goal: a little of a goal. */
export type Fit = { how: 'whole' | 'bit' | 'early' | 'goal'; item: Item; entry: Entry; minutes: number };
export function fits(p: Plan, gap: number): Fit[] {
  const seen = new Set<string>(), out: Fit[] = [], sorted = p.entries.filter((e) => !e.done).sort((a, b) => a.day.localeCompare(b.day) || endOfPart(a, p).localeCompare(endOfPart(b, p)) || a.part - b.part);
  for (const e of sorted) {
    const i = p.items.find((x) => x.id === e.itemId), today = e.day <= p.day;
    if (!i || i.waiting || i.after.length || seen.has(i.id)) continue; // what waits, or comes after something open, cannot begin now
    if (e.kind === 'goal') { if (today && e.minutes <= gap) out.push({ how: 'goal', item: i, entry: e, minutes: e.minutes }); continue; }
    seen.add(i.id);
    if (e.minutes <= gap && (today || (i.kind !== 'exam' && !e.pinned))) out.push({ how: today ? 'whole' : 'early', item: i, entry: e, minutes: e.minutes }); // sessions for an exam keep their days
    else if (today && gap >= 10) out.push({ how: 'bit', item: i, entry: e, minutes: gap });
  }
  const order = ['whole', 'bit', 'early', 'goal'];
  return out.sort((a, b) => order.indexOf(a.how) - order.indexOf(b.how)).slice(0, 6);
}
/** Until the next thing with a fixed time, when that is soon. In minutes, rounded down to five. */
export function untilNext(p: Plan, now: number): { minutes: number; title: string } | null {
  const [i] = p.items.filter((x) => (x.type === 'fixed' || x.type === 'event') && x.at && Date.parse(x.at) > now).sort((a, b) => a.at!.localeCompare(b.at!)), m = i ? Math.floor((Date.parse(i.at!) - now) / 300_000) * 5 : 0;
  return i && m >= 5 && m <= 180 ? { minutes: m, title: i.title } : null;
}
