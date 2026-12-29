import type { Plan } from '@app/domain';
import { Button, Page } from '@app/ui';
import type { Visit } from '@app/ui/stage';
import { useEffect, useRef, useState } from 'react';
import type { Send } from './changes.ts';
import { DayList, daysOf, isOn, monthOf, monthStart, useDays, weekday } from './days.tsx';
import { back } from './device.ts';
import { type Common, Offline } from './pages.tsx';

const FAR = 6, HEADS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']; // how many months ahead
type Props = Common & { plan: Plan; tz: string; send: Send; onOpen(id: string): void; onVisit(v: Visit | null): void };

/** One window for each day (VEW-6). Light means something is on, and the fuller the day, the brighter. Moving works the same way as in the week. */
export function Month({ plan, tz, send, say, onHole, onOpen, onVisit }: Props) {
  const today = plan.day, grid = useRef<HTMLDivElement>(null), [at, flip] = useState(0), [sel, select] = useState(today), days = useDays(plan, tz, send, say, select), first = monthStart(today, at), pad = (weekday(first) + 6) % 7, shown = days.to ?? sel;
  const all = daysOf(first).map((d) => {
    const load = days.load(d), cap = days.limit(d), exam = plan.items.some((i) => i.kind === 'exam' && i.day === d), fixed = plan.items.some((i) => isOn(i, d) && !i.weekdays);
    return { d, win: { load: cap ? load / cap : +(load > 0), ev: exam ? 2 : +fixed, past: d < today, over: cap !== undefined && load > cap, seed: +d.slice(8) }, also: exam ? ', exam' : fixed ? ', something fixed' : '' };
  });
  const key = JSON.stringify([first, pad, all.map((a) => a.win)]);
  useEffect(() => {
    const [month, empty, wins] = JSON.parse(key) as [string, number, (typeof all)[number]['win'][]], box = grid.current!;
    onVisit({ at: 'month', month, pad: empty, days: wins, read: () => [...box.querySelectorAll('button')].map((b) => { const r = b.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }) });
  }, [key, onVisit]);
  useEffect(() => () => onVisit(null), [onVisit]);
  const turn = (n: number) => { flip(n); if (!days.moving) select(n ? monthStart(today, n) : today); };
  return (
    <Page look="scene" onHole={onHole} head={<><Button className="up" onClick={back}>Back</Button>
      <div className="flip"><h1>{monthOf(first, true)}</h1><Button aria-label="The month before" disabled={!at} onClick={() => turn(at - 1)}>Before</Button><Button aria-label="The month after" disabled={at >= FAR} onClick={() => turn(at + 1)}>After</Button></div><Offline /></>}
      inside={<div ref={grid} className="wins" role="group" aria-label={monthOf(first, true)} style={{ gridTemplateRows: `22px repeat(${Math.ceil((pad + all.length) / 7)}, minmax(0, 1fr))` }}>
        {HEADS.map((h) => <span key={h} aria-hidden="true">{h}</span>)}
        {all.map(({ d, win, also }, k) => <button key={d} type="button" aria-pressed={d === shown} aria-label={`${days.name(d)}, ${days.much(d)}${also}`} disabled={win.past || (!!days.moving && d === days.moving.day)} className={[d === today && 'now', win.over && 'over'].filter(Boolean).join(' ') || undefined} style={{ gridColumn: ((pad + k) % 7) + 1, gridRow: Math.floor((pad + k) / 7) + 2, '--load': Math.min(1, win.load || +(win.ev > 0) * 0.15) } as React.CSSProperties} onClick={() => (days.moving ? days.aim(d) : select(d))}><b>{+d.slice(8)}</b></button>)}
      </div>}>
      {days.mover ?? <DayList plan={plan} tz={tz} day={sel} days={days} onOpen={onOpen} />}
    </Page>
  );
}
