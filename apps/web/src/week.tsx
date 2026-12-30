import { addDays, daysBetween, type Entry, mins, names, type Plan } from '@app/domain';
import { Button, Page } from '@app/ui';
import type { Visit } from '@app/ui/stage';
import { type PointerEvent, type Ref, type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import type { Send } from './changes.ts';
import { DayList, type Hand, isOn, monthOf, useDays, weekday } from './days.tsx';
import { go } from './device.ts';
import { type Common, Offline } from './pages.tsx';

export const SHORT = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'], WEEK = [0, 1, 2, 3, 4, 5, 6];
/** Seven days of a plan as seven buildings */
export const streetOf = (plan: Plan, from: string, sel: number): Visit => ({ at: 'week', from, sel, days: WEEK.map((k) => { const d = addDays(from, k); return { cap: plan.caps[daysBetween(plan.day, d)] ?? 0, event: plan.items.some((i) => isOn(i, d)), tasks: plan.entries.filter((e) => e.day === d && e.kind !== 'goal' && !e.done).map((e) => ({ id: e.id, min: e.minutes, scene: plan.items.find((i) => i.id === e.itemId)!.scene })) }; }) });
type Props = Common & { plan: Plan; tz: string; send: Send; onOpen(id: string): void; /** What is seen on the street */ onVisit(v: Visit | null): void; /** The days lie under their buildings */ rowRef: Ref<HTMLDivElement>; /** A building was touched */ tapRef: RefObject<((k: number) => void) | null> };

/** Seven days as seven buildings. A task goes to another one by its handle, or with Move and a tap on the day. */
export function Week({ plan, tz, send, onOpen, onVisit, onHole, rowRef, tapRef, say }: Props) {
  const [first, flip] = useState(0), [sel, select] = useState(0), [drag, hold] = useState<{ id: string; over: number | null } | null>(null), today = plan.day, at = useDays(plan, tz, send, say, (d) => select(daysBetween(today, d))), { item, moving, choose, aim, leave } = at;
  const ghost = useRef<HTMLDivElement>(null), hand = useRef({ id: '', x: 0, y: 0, moved: false }), day = (k: number) => addDays(today, k), name = (k: number) => at.name(day(k)), load = (k: number) => at.load(day(k)), limit = (k: number) => at.limit(day(k)) ?? 0, to = at.to === null ? null : daysBetween(today, at.to);
  const days = WEEK.map((k) => k + first), worst = days.filter((k) => load(k) > limit(k)).sort((a, b) => load(b) - limit(b) - load(a) + limit(a))[0], share = (k: number) => load(k) / Math.max(1, limit(k)), fullest = days.reduce((a, b) => (share(b) > share(a) ? b : a)), none = plan.overflow.reduce((s, o) => s + o.minutes, 0);
  const shown = (drag?.over ?? null) !== null ? drag!.over! + first : to ?? sel;

  const visit = useMemo(() => streetOf(plan, addDays(today, first), Math.min(6, Math.max(0, shown - first))), [plan, today, first, shown]);
  useEffect(() => { onVisit(visit); }, [visit, onVisit]);
  useEffect(() => () => onVisit(null), [onVisit]);
  const touch = (k: number) => { if (moving) { if (day(k) !== moving.day) aim(day(k)); } else if (k === sel && !k) go('/today'); else select(k); };
  useEffect(() => { tapRef.current = (k) => touch(k + first); return () => { tapRef.current = null; }; });

  // the handle: while the finger is down, the task goes with it. Let go over a building, and the page says what it costs.
  const over = (e: PointerEvent) => { const r = document.querySelector('.street')?.getBoundingClientRect(), k = r ? Math.floor(((e.clientX - r.left) / r.width) * 7) : -1; return r && k >= 0 && k < 7 && e.clientY < r.bottom ? k : null; };
  const grab = (e: PointerEvent, id: string) => { if (e.button) return; hand.current = { id, x: e.clientX, y: e.clientY, moved: false }; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the finger is already up */ } };
  const pull = (e: PointerEvent) => {
    const h = hand.current; if (!h.id || (!h.moved && Math.hypot(e.clientX - h.x, e.clientY - h.y) < 9)) return;
    const k = over(e); h.moved = true; if (!drag || drag.over !== k) hold({ id: h.id, over: k });
    if (ghost.current) ghost.current.style.transform = `translate(${e.clientX}px, ${e.clientY}px) translate(-50%, -140%)`;
  };
  const drop = (e: PointerEvent, was: Entry) => { const h = hand.current, k = h.moved && e.type === 'pointerup' ? over(e) : null; h.id = ''; hold(null); if (k !== null && day(k + first) !== was.day) { choose(was.id); aim(day(k + first)); } };

  const mine: Hand = { gone: drag?.id, down: grab, move: pull, up: drop, pulled: () => { const was = hand.current.moved; hand.current.moved = false; return was; } };
  return (
    <>
      <Page look="scene" onHole={onHole} head={<>
        <h1>{worst !== undefined ? <span className="alarm">{name(worst)} is too full</span> : none ? <span className="alarm">{mins(none)} found no room</span> : plan.entries.some((e) => e.kind !== 'goal') ? 'Every day fits' : 'A quiet street'}</h1>
        <p className="small">{worst !== undefined ? `It holds ${mins(load(worst) - limit(worst))} too much.` : none ? `${names(plan.overflow.map((o) => item.get(o.itemId)?.title ?? ''))}: too little time before the end.` : load(fullest) ? `${name(fullest)} is the fullest day.` : 'Nothing is planned here yet.'}</p>
        <div className="span"><Button onClick={() => { const f = first ? 0 : 7; flip(f); select(f); leave(); }}>{first ? 'This week' : 'Next week'}</Button><Button onClick={() => go('/month')}>Month</Button><Button onClick={() => go('/work')}>All work</Button>{none > 0 && <Button onClick={() => go('/today/full')}>See options</Button>}<span className="small">{+day(first).slice(8)}{monthOf(day(first)) === monthOf(day(first + 6)) ? '' : ` ${monthOf(day(first))}`} to {+day(first + 6).slice(8)} {monthOf(day(first + 6))}</span></div>
        <Offline /></>}
        below={<div className="days street" ref={rowRef} role="group" aria-label="Days">{days.map((k) => <button key={k} type="button" aria-pressed={k === shown} aria-label={`${name(k)}, ${at.much(day(k))}`} disabled={!!moving && day(k) === moving.day} className={load(k) > limit(k) ? 'full' : undefined} onClick={() => touch(k)}><b>{SHORT[weekday(day(k))]}</b><i><i style={{ width: `${Math.round(Math.min(1, share(k)) * 100)}%` }} /></i><span>{+day(k).slice(8)}</span></button>)}</div>}>
        {at.mover ?? <DayList plan={plan} tz={tz} day={day(sel)} days={at} hand={mine} onOpen={onOpen} />}
      </Page>
      {drag && <div ref={ghost} className="ghost" aria-hidden="true">{item.get(plan.entries.find((e) => e.id === drag.id)?.itemId ?? '')?.title}</div>}
    </>
  );
}
