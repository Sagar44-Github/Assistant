import type { Plan } from './plan.ts';

// Try it first: two plans side by side, the one that is and the one that would be.

export type Moved = { id: string; title: string; from: string[]; to: string[] };
const days = (p: Plan, id: string) => [...new Set(p.entries.filter((e) => e.itemId === id && !e.done && e.kind !== 'goal').map((e) => e.day))].sort();
/** What would lie on other days, what would find less room than now or more, and the first day of what is new (`lands`) */
export function compare(was: Plan, then: Plan): { moved: Moved[]; short: { id: string; title: string; minutes: number }[]; lands: string | null } {
  const lack = (p: Plan, id: string) => p.overflow.find((o) => o.itemId === id)?.minutes ?? 0;
  return {
    moved: then.items.flatMap((i) => { const from = days(was, i.id), to = days(then, i.id); return i.type === 'work' && was.items.some((x) => x.id === i.id) && from.join() !== to.join() ? [{ id: i.id, title: i.title, from, to }] : []; }).sort((a, b) => (a.from[0] ?? '').localeCompare(b.from[0] ?? '')),
    short: then.overflow.flatMap((o) => { const minutes = o.minutes - lack(was, o.itemId), i = then.items.find((x) => x.id === o.itemId); return i && minutes > 0 ? [{ id: i.id, title: i.title, minutes }] : []; }),
    lands: then.items.filter((i) => !was.items.some((x) => x.id === i.id)).flatMap((i) => days(then, i.id)).sort()[0] ?? null,
  };
}
