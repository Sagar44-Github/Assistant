import { clock, dayWords, mins, names, type Op, type Plan, USUAL, usual } from '@app/domain';
import { Button, Page, Row } from '@app/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError, api } from './api.ts';
import type { Agree } from './changes.ts';
import { back, go } from './device.ts';
import { type Common, Offline, said } from './pages.tsx';
import { cap, due } from './today.tsx';

type Way = 'longer' | 'later' | 'keep';
const WAYS = [['longer', 'Longer days'], ['later', 'Later end'], ['keep', 'I choose']] as const, MOST = 90;
type Props = Common & { plan: Plan; tz: string; agree: Agree };

/** The front door: who found no room, and three ways out of it. Each says first what it does, worked out by the plan itself. Nothing changes before the yes. */
export function Full({ plan, tz, agree, onHole, say }: Props) {
  const item = new Map(plan.items.map((i) => [i.id, i])), none = plan.overflow, offered = plan.overload?.days ?? [], on = (d: string) => cap(dayWords(d, plan.day).replace(/^on /, ''));
  const [chosen, choose] = useState<Way | null>(null), [set, more] = useState<Record<string, number>>({}), [keep, protect] = useState<string[]>([]), [busy, wait] = useState(false), way = chosen ?? (plan.overload?.enough ? 'longer' : 'later');
  // who wants the same days: what found no room, and what is planned before its end
  const until = none.map((o) => item.get(o.itemId)?.day ?? plan.day).concat(plan.day).sort().at(-1)!, rivals = plan.items.filter((i) => i.type === 'work' && i.left && (none.some((o) => o.itemId === i.id) || plan.entries.some((e) => e.itemId === i.id && !e.done && e.day <= until)));
  const extra = (d: { day: string; minutes: number }) => set[d.day] ?? d.minutes, had = (d: string) => plan.changes.reduce((s, { change: c }) => s + (c.kind === 'longer' && c.day === d ? c.minutes : 0), 0);
  const all = rivals.every((i) => i.kind === 'exam' || keep.includes(i.id)); // then nothing is left that could give way
  const ops: Op[] = !none.length ? [] : way === 'longer' ? offered.filter((d) => extra(d)).map((d) => ({ op: 'day.change', change: { kind: 'longer', day: d.day, minutes: extra(d) } })) : way === 'later' ? [{ op: 'ends.later', keep: [] }] : keep.length && !all ? [{ op: 'ends.later', keep }] : [];
  const dry = useQuery({ queryKey: ['dry', plan.seq, ops], queryFn: () => api.dry(ops), enabled: ops.length > 0, placeholderData: keepPreviousData, retry: false, staleTime: Infinity }), answer = ops.length && !dry.isError ? dry.data : undefined, helps = !!answer && answer.left < none.reduce((s, o) => s + o.minutes, 0);
  const yes = () => { if (!answer) return; wait(true); void agree(answer.seq, ...ops).then((ok) => { if (ok) { more({}); protect([]); } }).catch((e) => say(said(e))).finally(() => wait(false)); };
  const up = <Button className="up" onClick={back}>Back</Button>;

  if (!none.length) return <Page onHole={onHole} head={<>{up}<h1>Everything fits</h1><p className="small">Nobody waits at the door.</p><Offline /></>}><div className="actions"><Button look="main" onClick={() => go('/today')}>To the building</Button></div></Page>;
  return (
    <Page look="scene" onHole={onHole} head={<>{up}<h1><span className="alarm">{mins(none.reduce((s, o) => s + o.minutes, 0))} too much</span></h1><p className="small">{names(none.map((o) => `${item.get(o.itemId)?.title ?? ''} (${mins(o.minutes)})`))} found no room and {none.length > 1 ? 'wait' : 'waits'} at the door.</p><Offline /></>}>
      <div className="tabs"><div role="group" aria-label="What to do">{WAYS.map(([k, words]) => <button key={k} type="button" aria-pressed={k === way} onClick={() => choose(k)}>{words}</button>)}</div></div>
      {way === 'longer' && (offered.length ? offered.map((d) => {
        const m = extra(d), to = usual(plan.routine ?? USUAL, d.day).sleep + had(d.day), day = on(d.day);
        return <div key={d.day} className="turn"><Button aria-label={`Less on ${day}`} disabled={m <= 0} onClick={() => more({ ...set, [d.day]: m - 30 })}>Less</Button><p>{day}{m ? `, ${mins(m)} longer` : ' stays as it is'}<br /><span className="small">to bed at {clock(to + m)}{m && d.day !== plan.day ? ', or up earlier' : ''}</span></p><Button aria-label={`More on ${day}`} disabled={m + had(d.day) >= MOST} onClick={() => more({ ...set, [d.day]: m + 30 })}>More</Button></div>;
      }) : <p>The days before the end cannot get any longer.</p>)}
      {way === 'longer' && plan.overload?.rest && <p className="small">I ask for three longer days in a row at most. After that you need a usual one.</p>}
      {way === 'later' && <p className="small">What found no room gets a little more time. The end moves only here. If somebody waits for it, tell them.</p>}
      {way === 'keep' && <><p className="small">Turn on what must be finished in time. The others may wait.</p><ul className="list">{rivals.map((i) => {
        const exam = i.kind === 'exam', safe = exam || keep.includes(i.id);
        return <Row key={i.id} name={i.title} note={`${mins(i.left!)}, ${due(i, plan.day, tz)}. ${exam ? 'An exam never waits' : safe ? 'Stays in time' : 'May wait'}`} {...(safe && { tone: 'lamp' as const })} on={safe} disabled={exam} onOpen={() => protect(safe ? keep.filter((k) => k !== i.id) : [...keep, i.id])} />;
      })}</ul>{all && <p className="alarm">Now nothing may wait, so it cannot fit. Leave one off, or make a day longer.</p>}</>}
      {ops.length > 0 && <div aria-live="polite" className={dry.isPlaceholderData ? 'gone' : undefined}>
        {dry.isError ? <p className="alarm">{dry.error instanceof ApiError && dry.error.code === 'VALIDATION_FAILED' ? dry.error.detail : said(dry.error)}</p> : answer ? <><p>{answer.ask}</p><p className={answer.left ? 'alarm' : 'small'}>{answer.left ? `${mins(answer.left)} would still find no room.` : 'Then everything fits.'}</p></> : <p className="small">I work it out.</p>}
      </div>}
      <div className="actions"><Button look="main" disabled={!helps || dry.isPlaceholderData || busy} onClick={yes}>Do it like this</Button><Button onClick={back}>Not now</Button></div>
    </Page>
  );
}
