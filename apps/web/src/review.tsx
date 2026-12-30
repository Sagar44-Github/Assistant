import { addDays, dayWords, longDay, mins, type Plan, reviewWords, weekWords } from '@app/domain';
import { Button, Page } from '@app/ui';
import type { Visit } from '@app/ui/stage';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { type CSSProperties, useEffect, useMemo, useState } from 'react';
import { api } from './api.ts';
import { back, go } from './device.ts';
import { type Common, Offline, said } from './pages.tsx';
import { cap } from './today.tsx';

/** The street of a week that is over: each building has light for what was done in it (NTF-7). */
export function Review({ plan, onVisit, onHole }: Common & { plan: Plan; onVisit(v: Visit | null): void }) {
  const [ago, flip] = useState(0), q = useQuery({ queryKey: ['review', ago], queryFn: () => api.review(ago), placeholderData: keepPreviousData }), r = q.data;
  const visit = useMemo<Visit | null>(() => r ? { at: 'week', from: r.from, sel: ago ? 6 : Math.max(0, r.days.findIndex((d) => d.day === plan.day)), days: r.days.map((d) => ({ cap: Math.max(60, d.done.reduce((s, e) => s + e.min, 0) + d.missed), event: false, tasks: d.done })) } : null, [r, ago, plan.day]);
  useEffect(() => { if (visit) onVisit(visit); }, [visit, onVisit]);
  useEffect(() => () => onVisit(null), [onVisit]);
  const most = Math.max(1, ...(r?.weeks.map((w) => w.done) ?? [])), soon = plan.items.filter((i) => i.type === 'work' && i.left && i.kind !== 'task' && i.day <= addDays(plan.day, 7)).sort((a, b) => a.day.localeCompare(b.day));
  return (
    <Page look="scene" onHole={onHole} head={<><Button className="up" onClick={back}>Back</Button>
      <div className="flip"><h1>{r ? weekWords(r.from, plan.day) : 'Your week'}</h1><Button aria-label="The week before" disabled={ago >= 52} onClick={() => flip(ago + 1)}>Before</Button><Button aria-label="The week after" disabled={!ago} onClick={() => flip(ago - 1)}>After</Button></div><Offline /></>}>
      {!r ? <p className="small">{q.isError ? said(q.error) : 'One moment'}</p> : <div className={q.isPlaceholderData ? 'gone' : undefined}>
        {reviewWords(r).map((w) => <p key={w}>{w}</p>)}
        {!ago && soon.length > 0 && <p className="lamp">Next: {soon.slice(0, 3).map((i) => `${i.title} ${dayWords(i.day, plan.day)}`).join(', ')}.</p>}
        {r.things.length > 0 && <><h2>Finished</h2><ul className="list">{r.things.map((i) => <li key={i.id} className="is-done"><span className="line"><b>{i.title}</b><span>{cap(longDay(i.day).split(',')[0]!)}, {mins(i.minutes)}</span></span></li>)}</ul></>}
        {r.longer.length > 0 && <><h2>It took longer than I thought</h2><ul className="list">{r.longer.map((i) => <li key={i.id}><span className="line"><b>{i.title}</b><span>{mins(i.took)}, I guessed {mins(i.guess)}</span></span></li>)}</ul></>}
        <h2>The last eight weeks</h2>
        <div className="keys"><ul className="decided weeks">{[...r.weeks].reverse().map((w) => <li key={w.from}><span>{weekWords(w.from, plan.day).replace('The week of', 'From')}</span><i style={{ '--share': w.done / most } as CSSProperties} /><b>{w.done ? mins(w.done) : 'Nothing'}{w.missed > 0 && `, ${mins(w.missed)} missed`}</b></li>)}</ul></div>
        <div className="actions"><Button onClick={() => go('/work')}>All work</Button></div>
      </div>}
    </Page>
  );
}
