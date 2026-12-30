import { addDays, dayWords, goneWords, lateIn, longDay, mins, type Op, type Plan } from '@app/domain';
import { Button, Page, Row, Steps } from '@app/ui';
import type { Visit } from '@app/ui/stage';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { api } from './api.ts';
import { back, go } from './device.ts';
import { type Common, Offline, said } from './pages.tsx';
import { useCallList } from './rhythm.tsx';
import { cap } from './today.tsx';

type Props = Common & { plan: Plan; /** Letters that wait on the table */ letters: number; send(...ops: Op[]): Promise<unknown>; onVisit(v: Visit | null): void; onOpen(id: string): void; onLife(): void };
/** Back after some days: what was missed, and how far it really got (REC-1). The street shows the last seven days, dark where nobody was. */
export function Missed({ plan, letters, send, onVisit, onOpen, onLife, onHole, say }: Props) {
  const today = plan.day, left = plan.items.reduce((s, i) => s + (i.left ?? 0), 0), q = useQuery({ queryKey: ['gone', plan.seq, left], queryFn: api.gone, placeholderData: keepPreviousData }), g = q.data, calls = useCallList().data?.list.filter((c) => c.isNew).length ?? 0;
  const visit = useMemo<Visit | null>(() => g ? { at: 'week', from: g.days[0]!.day, sel: 6, days: g.days.map((d) => ({ cap: Math.max(60, d.done.reduce((s, e) => s + e.min, 0) + d.missed), event: g.over.some((o) => o.day === d.day), tasks: d.done })) } : null, [g]);
  useEffect(() => { if (visit) onVisit(visit); }, [visit, onVisit]);
  useEffect(() => () => onVisit(null), [onVisit]);
  const change = (...ops: Op[]) => send(...ops).then(() => true, (e) => { say(said(e)); return false; });
  const late = g ? lateIn(g, today) : [], rest = g?.things.filter((t) => !late.includes(t)) ?? [], work = plan.entries.filter((e) => e.day === today && e.kind !== 'goal' && !e.done).reduce((s, e) => s + e.minutes, 0), over = plan.overflow.reduce((s, o) => s + o.minutes, 0);
  const soon = plan.items.filter((i) => i.type === 'work' && i.left && i.kind !== 'task' && i.day >= today && i.day <= addDays(today, 7)).sort((a, b) => a.day.localeCompare(b.day)).slice(0, 3);
  const row = (t: (typeof rest)[number], words: string, alarm = false) => { const p = Math.round((1 - t.left / (t.minutes || 1)) * 100); return (
    <Row key={t.id} name={t.title} note={t.done ? 'Done, the light is off' : words} done={t.done} {...(alarm && { tone: 'alarm' as const })} {...(!t.done && { onOpen: () => onOpen(t.id) })}>
      {!t.exam && <Steps percent={p} onChoose={(s) => { if (Math.abs(s - p) >= 3) void change({ op: 'item.progress', id: t.id, percent: s }); }} />}
    </Row>
  ); };
  return (
    <Page look="scene" onHole={onHole} head={<><Button className="up" onClick={back}>Back</Button><h1>What did you miss?</h1><p className="small">{plan.away ? `You were not here for ${plan.away.days} days, since ${longDay(plan.away.from)}.` : 'The last seven days.'}</p><Offline /></>}>
      {!g ? <p className="small">{q.isError ? said(q.error) : 'One moment'}</p> : <>
        {goneWords(g, today).map((w) => <p key={w}>{w}</p>)}
        {late.length > 0 && <><h2>Its day has passed</h2><ul className="list">{late.map((t) => row(t, t.exam ? `It was ${dayWords(t.day, today)}` : `It was due ${dayWords(t.day, today)}, ${mins(t.left)} to go`, true))}</ul></>}
        {rest.length > 0 && <><h2>Did you do some of it?</h2><ul className="list">{rest.map((t) => row(t, `${mins(t.planned)} not ticked, due ${dayWords(t.day, today)}`))}</ul></>}
        {g.over.length > 0 && <><h2>Over by now</h2><ul className="list">{g.over.map((o) => <Row key={o.id} name={o.title} note={cap(dayWords(o.day, today).replace(/^on /, ''))} done />)}</ul></>}
        {(letters > 0 || calls > 0) && <><h2>It waits for you</h2><ul className="list">
          {letters > 0 && <Row name={letters === 1 ? '1 letter in the Inbox' : `${letters} letters in the Inbox`} note="Not sorted yet" onOpen={() => go('/inbox')} />}
          {calls > 0 && <Row name={calls === 1 ? '1 message from me' : `${calls} messages from me`} note="You have not seen them" onOpen={() => go('/calls')} />}
        </ul></>}
        <h2>How it goes on</h2>
        <p>{work ? `Today holds ${mins(work)} of work.` : 'Nothing has to be done today.'}{soon.length > 0 && ` Next: ${soon.map((i) => `${i.title} ${dayWords(i.day, today)}`).join(', ')}.`}</p>
        {over > 0 && <p className="alarm">{mins(over)} found no room.</p>}
        <div className="actions">
          {over > 0 && <Button look={plan.away ? 'other' : 'main'} onClick={() => go('/today/full')}>See options</Button>}
          {plan.away && <Button look="main" onClick={() => void change({ op: 'hint.seen', what: 'away' }).then((ok) => { if (ok) go('/today', true); })}>I have seen it</Button>}
          {work > 0 && <Button onClick={onLife}>Less work today</Button>}
        </div>
      </>}
    </Page>
  );
}
