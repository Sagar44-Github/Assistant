import { addDays, dayWords, type Entry, everyWeek, type Item, mins, names, type Plan } from '@app/domain';
import { Button, Page } from '@app/ui';
import type { Visit } from '@app/ui/stage';
import { type PointerEvent, type Ref, type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import type { Send } from './changes.ts';
import { go } from './device.ts';
import { type Common, Offline, said } from './pages.tsx';
import { cap, due, span } from './today.tsx';

const SHORT = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'], WEEK = [0, 1, 2, 3, 4, 5, 6];
const weekday = (d: string) => new Date(d).getUTCDay(), month = (d: string) => new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' }).format(new Date(d));
const isOn = (i: Item, d: string) => (i.type === 'event' || i.type === 'fixed') && (i.weekdays ? d >= i.day && i.weekdays.includes(weekday(d)) : i.day === d);
type Props = Common & { plan: Plan; tz: string; send: Send; onOpen(id: string): void; /** What is seen on the street */ onVisit(v: Visit | null): void; /** The days lie under their buildings */ rowRef: Ref<HTMLDivElement>; /** A building was touched */ tapRef: RefObject<((k: number) => void) | null> };

/** Seven days as seven buildings. A task goes to another one by its handle, or with Move and a tap on the day. */
export function Week({ plan, tz, send, onOpen, onVisit, onHole, rowRef, tapRef, say }: Props) {
  const [first, flip] = useState(0), [sel, select] = useState(0), [pick, choose] = useState<string | null>(null), [to, aim] = useState<number | null>(null), [drag, hold] = useState<{ id: string; over: number | null } | null>(null);
  const ghost = useRef<HTMLDivElement>(null), hand = useRef({ id: '', x: 0, y: 0, moved: false }), today = plan.day, item = useMemo(() => new Map(plan.items.map((i) => [i.id, i])), [plan.items]);
  const day = (k: number) => addDays(today, k), name = (k: number) => cap(dayWords(day(k), today).replace(/^on /, '')), work = (k: number) => plan.entries.filter((e) => e.day === day(k) && e.kind !== 'goal');
  const load = (k: number) => work(k).reduce((s, e) => s + e.minutes, 0), limit = (k: number) => plan.caps[k] ?? (k ? 0 : plan.capacity), much = (k: number) => (limit(k) ? `${mins(load(k))} of ${mins(limit(k))}` : load(k) ? `${mins(load(k))}, and no time for it` : 'no time to plan');
  const days = WEEK.map((k) => k + first), worst = days.filter((k) => load(k) > limit(k)).sort((a, b) => load(b) - limit(b) - load(a) + limit(a))[0], share = (k: number) => load(k) / Math.max(1, limit(k)), fullest = days.reduce((a, b) => (share(b) > share(a) ? b : a)), none = plan.overflow.reduce((s, o) => s + o.minutes, 0);
  const moving = plan.entries.find((e) => e.id === pick && !e.done), me = moving && item.get(moving.itemId), leave = () => { choose(null); aim(null); }, shown = (drag?.over ?? null) !== null ? drag!.over! + first : to ?? sel;

  const visit = useMemo<Visit>(() => ({
    at: 'week', from: addDays(today, first), sel: Math.min(6, Math.max(0, shown - first)),
    days: WEEK.map((k) => { const d = addDays(today, k + first); return { cap: plan.caps[k + first] ?? 0, event: plan.items.some((i) => isOn(i, d)), tasks: plan.entries.filter((e) => e.day === d && e.kind !== 'goal' && !e.done).map((e) => ({ id: e.id, min: e.minutes, scene: item.get(e.itemId)!.scene })) }; }),
  }), [plan, item, today, first, shown]);
  useEffect(() => { onVisit(visit); }, [visit, onVisit]);
  useEffect(() => () => onVisit(null), [onVisit]);
  const touch = (k: number) => { if (moving) { if (day(k) !== moving.day) aim(k); } else if (k === sel && !k) go('/today'); else select(k); };
  useEffect(() => { tapRef.current = (k) => touch(k + first); return () => { tapRef.current = null; }; });

  // the handle: while the finger is down, the task goes with it. Let go over a building, and the page says what it costs.
  const over = (e: PointerEvent) => { const r = document.querySelector('.street')?.getBoundingClientRect(), k = r ? Math.floor(((e.clientX - r.left) / r.width) * 7) : -1; return r && k >= 0 && k < 7 && e.clientY < r.bottom ? k : null; };
  const grab = (e: PointerEvent, id: string) => { if (e.button) return; hand.current = { id, x: e.clientX, y: e.clientY, moved: false }; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the finger is already up */ } };
  const pull = (e: PointerEvent) => {
    const h = hand.current; if (!h.id || (!h.moved && Math.hypot(e.clientX - h.x, e.clientY - h.y) < 9)) return;
    const k = over(e); h.moved = true; if (!drag || drag.over !== k) hold({ id: h.id, over: k });
    if (ghost.current) ghost.current.style.transform = `translate(${e.clientX}px, ${e.clientY}px) translate(-50%, -140%)`;
  };
  const drop = (e: PointerEvent, was: Entry) => { const h = hand.current, k = h.moved && e.type === 'pointerup' ? over(e) : null; h.id = ''; hold(null); if (k !== null && day(k + first) !== was.day) { choose(was.id); aim(k + first); } };

  const cost = (k: number, e: Entry, i: Item) => {
    const n = load(k) + e.minutes, late = i.kind !== 'task' && day(k) > i.day, more = n - limit(k);
    return { bad: late || more > 0, words: [late && `That is too late. It is ${due(i, today, tz)}.`, more > 0 ? `${name(k)} would hold ${mins(more)} too much.` : `${name(k)} then has ${mins(n)} of ${mins(limit(k))}.`, !late && (day(k) > i.day ? 'That is later than you wanted, but it may wait.' : 'It is still in time.')].filter(Boolean).join(' ') };
  };
  const price = moving && me && to !== null ? cost(to, moving, me) : null;
  const move = () => { if (!moving || to === null) return; const k = to; leave(); void send({ op: 'entry.move', id: moving.id, day: day(k) }).then((ok) => { if (ok) select(k); }).catch((e) => say(said(e))); };

  const fixed = plan.items.filter((i) => isOn(i, day(sel))).sort((a, b) => (a.at ?? '').localeCompare(b.at ?? '')), l = plan.entries.filter((e) => e.day === day(sel)), empty = !fixed.length && !l.length;
  return (
    <>
      <Page look="scene" onHole={onHole} head={<>
        <h1>{worst !== undefined ? <span className="alarm">{name(worst)} is too full</span> : none ? <span className="alarm">{mins(none)} found no room</span> : plan.entries.some((e) => e.kind !== 'goal') ? 'Every day fits' : 'A quiet street'}</h1>
        <p className="small">{worst !== undefined ? `It holds ${mins(load(worst) - limit(worst))} too much.` : none ? `${names(plan.overflow.map((o) => item.get(o.itemId)?.title ?? ''))}: too little time before the end.` : load(fullest) ? `${name(fullest)} is the fullest day.` : 'Nothing is planned here yet.'}</p>
        <div className="span"><Button onClick={() => { const f = first ? 0 : 7; flip(f); select(f); leave(); }}>{first ? 'This week' : 'Next week'}</Button>{none > 0 && <Button onClick={() => go('/today/full')}>See options</Button>}<span className="small">{+day(first).slice(8)}{month(day(first)) === month(day(first + 6)) ? '' : ` ${month(day(first))}`} to {+day(first + 6).slice(8)} {month(day(first + 6))}</span></div>
        <Offline /></>}
        below={<div className="days street" ref={rowRef} role="group" aria-label="Days">{days.map((k) => <button key={k} type="button" aria-pressed={k === shown} aria-label={`${name(k)}, ${much(k)}`} disabled={!!moving && day(k) === moving.day} className={load(k) > limit(k) ? 'full' : undefined} onClick={() => touch(k)}><b>{SHORT[weekday(day(k))]}</b><i><i style={{ width: `${Math.round(Math.min(1, share(k)) * 100)}%` }} /></i><span>{+day(k).slice(8)}</span></button>)}</div>}>
        {moving && me ? <>
          <div><h2>Move {me.title}</h2><p className="small">{mins(moving.minutes)}, {due(me, today, tz)}</p></div>
          <p className={price?.bad ? 'alarm' : undefined} aria-live="polite">{price?.words ?? 'Tap the day it should go to.'}</p>
          <div className="actions">{price && <Button look="main" onClick={move}>{price.bad ? 'Move it anyway' : 'Move it'}</Button>}<Button onClick={leave}>Leave it</Button></div>
        </> : <>
          <div><h2>{name(sel)}</h2><p className="small">{much(sel)}</p></div>
          <ul className="list">
            {fixed.map((i) => <li key={i.id}><button type="button" className="name" onClick={() => onOpen(i.id)}><b>{i.title}</b><span>{span(i, tz) || 'All day'}{i.weekdays ? `, ${everyWeek(i.weekdays)}` : ''}</span></button></li>)}
            {l.map((e) => { const i = item.get(e.itemId)!, goal = e.kind === 'goal'; return (
              <li key={e.id} className={[e.done ? 'is-done' : 'with-grab', drag?.id === e.id && 'gone'].filter(Boolean).join(' ')}>
                <button type="button" className="name" onClick={() => onOpen(i.id)}><b>{i.title}</b><span>{e.done ? 'Done, the light is off' : goal ? `${mins(e.minutes)}, if there is time` : `${mins(e.minutes)}${e.parts > 1 ? `, part ${e.part} of ${e.parts}` : ''}, ${due(i, today, tz)}${e.pinned ? '. You put it here' : ''}`}</span></button>
                {!e.done && !goal && <button type="button" className="grab" aria-label={`Move ${i.title}`} onPointerDown={(x) => grab(x, e.id)} onPointerMove={pull} onPointerUp={(x) => drop(x, e)} onPointerCancel={(x) => drop(x, e)} onClick={() => { if (hand.current.moved) { hand.current.moved = false; return; } choose(e.id); aim(null); }}>Move</button>}
              </li>
            ); })}
            {empty && <li className="line small">Nothing is on this day yet.</li>}
          </ul>
        </>}
      </Page>
      {drag && <div ref={ghost} className="ghost" aria-hidden="true">{item.get(plan.entries.find((e) => e.id === drag.id)?.itemId ?? '')?.title}</div>}
    </>
  );
}
