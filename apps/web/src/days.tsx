import { addDays, dayWords, daysBetween, type Entry, everyWeek, type Item, mins, type Plan } from '@app/domain';
import { Button } from '@app/ui';
import { type PointerEvent, type ReactNode, useMemo, useState } from 'react';
import type { Send } from './changes.ts';
import { said, type Say } from './pages.tsx';
import { cap, due, span } from './today.tsx';

// What the week and the month know about their days, and the one way to move something to another day.
export const weekday = (d: string) => new Date(d).getUTCDay();
export const isOn = (i: Item, d: string) => (i.type === 'event' || i.type === 'fixed') && (i.weekdays ? d >= i.day && i.weekdays.includes(weekday(d)) : i.day === d);

export function useDays(plan: Plan, tz: string, send: Send, say: Say, onMoved: (day: string) => void) {
  const [pick, choose] = useState<string | null>(null), [to, aim] = useState<string | null>(null), today = plan.day, item = useMemo(() => new Map(plan.items.map((i) => [i.id, i])), [plan.items]);
  const name = (d: string) => cap(dayWords(d, today).replace(/^on /, '')), load = (d: string) => plan.entries.reduce((s, e) => s + (e.day === d && e.kind !== 'goal' ? e.minutes : 0), 0);
  /** Nothing when the day is further away than the plan looks */
  const limit = (d: string): number | undefined => plan.caps[daysBetween(today, d)] ?? (d === today ? plan.capacity : undefined);
  const much = (d: string) => { const l = load(d), c = limit(d); return d < today ? 'It is over' : c === undefined ? (l ? `${mins(l)} planned` : 'nothing planned yet') : c ? `${mins(l)} of ${mins(c)}` : l ? `${mins(l)}, and no time for it` : 'no time to plan'; };
  const moving = plan.entries.find((e) => e.id === pick && !e.done), me = moving && item.get(moving.itemId), leave = () => { choose(null); aim(null); };
  const cost = (d: string, e: Entry, i: Item) => {
    const n = load(d) + e.minutes, c = limit(d), late = i.kind !== 'task' && d > i.day, more = c === undefined ? 0 : n - c;
    return { bad: late || more > 0, words: [late && `That is too late. It is ${due(i, today, tz)}.`, more > 0 ? `${name(d)} would hold ${mins(more)} too much.` : `${name(d)} then has ${mins(n)}${c === undefined ? '' : ` of ${mins(c)}`}.`, !late && (d > i.day ? 'That is later than you wanted, but it may wait.' : 'It is still in time.')].filter(Boolean).join(' ') };
  };
  const price = moving && me && to ? cost(to, moving, me) : null;
  const move = () => { if (!moving || !to) return; const d = to; leave(); void send({ op: 'entry.move', id: moving.id, day: d }).then((ok) => { if (ok) onMoved(d); }).catch((e) => say(said(e))); };
  return {
    item, name, load, limit, much, moving, to, choose, aim, leave,
    /** Says what it costs before anything changes */
    mover: moving && me ? <>
      <div><h2>Move {me.title}</h2><p className="small">{mins(moving.minutes)}, {due(me, today, tz)}</p></div>
      <p className={price?.bad ? 'alarm' : undefined} aria-live="polite">{price?.words ?? 'Tap the day it should go to.'}</p>
      <div className="actions">{price && <Button look="main" onClick={move}>{price.bad ? 'Move it anyway' : 'Move it'}</Button>}<Button onClick={leave}>Leave it</Button></div>
    </> : null,
  };
}

export type Hand = { gone?: string | undefined; down(e: PointerEvent, id: string): void; move(e: PointerEvent): void; up(e: PointerEvent, was: Entry): void; /** It was a pull, so the click after it does not count */ pulled(): boolean };
/** Everything on one day. With a `hand`, the word Move can also be pulled. */
export function DayList({ plan, tz, day, days, hand, onOpen }: { plan: Plan; tz: string; day: string; days: ReturnType<typeof useDays>; hand?: Hand; onOpen(id: string): void }) {
  const fixed = plan.items.filter((i) => isOn(i, day)).sort((a, b) => (a.at ?? '').localeCompare(b.at ?? '')), l = plan.entries.filter((e) => e.day === day), ends = plan.items.filter((i) => i.type === 'work' && i.left && i.day === day && !l.some((e) => e.itemId === i.id && !e.done));
  const row = (id: string, name: string, note: ReactNode) => <button type="button" className="name" onClick={() => onOpen(id)}><b>{name}</b><span>{note}</span></button>;
  return (
    <>
      <div><h2>{days.name(day)}</h2><p className="small">{cap(days.much(day))}</p></div>
      <ul className="list">
        {fixed.map((i) => <li key={i.id}>{row(i.id, i.title, `${span(i, tz) || 'All day'}${i.weekdays ? `, ${everyWeek(i.weekdays)}` : ''}`)}</li>)}
        {l.map((e) => { const i = days.item.get(e.itemId)!, goal = e.kind === 'goal'; return (
          <li key={e.id} className={[e.done ? 'is-done' : 'with-grab', hand?.gone === e.id && 'gone'].filter(Boolean).join(' ')}>
            {row(i.id, i.title, e.done ? 'Done, the light is off' : goal ? `${mins(e.minutes)}, if there is time` : `${mins(e.minutes)}${e.parts > 1 ? `, part ${e.part} of ${e.parts}` : ''}, ${due(i, plan.day, tz)}${e.pinned ? '. You put it here' : ''}`)}
            {!e.done && !goal && <button type="button" className="grab" aria-label={`Move ${i.title}`} {...(hand && { onPointerDown: (x) => hand.down(x, e.id), onPointerMove: hand.move, onPointerUp: (x) => hand.up(x, e), onPointerCancel: (x) => hand.up(x, e) })} onClick={() => { if (hand?.pulled()) return; days.choose(e.id); days.aim(null); }}>Move</button>}
          </li>
        ); })}
        {ends.map((i) => <li key={i.id}>{row(i.id, i.title, i.kind === 'exam' ? 'The exam' : `It has to be done by then, ${mins(i.left!)} left`)}</li>)}
        {!fixed.length && !l.length && !ends.length && <li className="line small">{day < plan.day ? 'I do not keep the days that are over.' : 'Nothing is on this day yet.'}</li>}
      </ul>
    </>
  );
}
export const monthOf = (d: string, year = false) => new Intl.DateTimeFormat('en-GB', { month: 'long', ...(year && { year: 'numeric' }), timeZone: 'UTC' }).format(new Date(d));
/** The first day of the month that is `n` months away */
export const monthStart = (d: string, n: number) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1 + n, 1)).toISOString().slice(0, 10);
export const daysOf = (first: string) => Array.from({ length: daysBetween(first, monthStart(first, 1)) }, (_, k) => addDays(first, k));
