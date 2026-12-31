import { addDays, compare, dayWords, daysBetween, mins, type NewItem, type Op, type Plan } from '@app/domain';
import { Button, Field, Page, Picks, Row } from '@app/ui';
import type { Visit } from '@app/ui/stage';
import { useQuery } from '@tanstack/react-query';
import { type FormEvent, type Ref, useEffect, useMemo, useState } from 'react';
import { ApiError, api } from './api.ts';
import type { Agree } from './changes.ts';
import { weekday } from './days.tsx';
import { back, go } from './device.ts';
import { type Common, Offline, said } from './pages.tsx';
import { cap, LONG } from './today.tsx';
import { SHORT, streetOf } from './week.tsx';

const KINDS = [['gone', 'I am gone'], ['hours', 'Away for some hours'], ['less', 'Less time'], ['more', 'One more task'], ['longer', 'A longer day']] as const;
type Kind = (typeof KINDS)[number][0];
type Props = Common & { plan: Plan; agree: Agree; onVisit(v: Visit | null): void; /** The days lie under their buildings */ rowRef: Ref<HTMLDivElement> };

/** Try it first. The planner really makes the plan, everything of it is thrown away again, and the street shows how it would be. */
export function Try({ plan, agree, onVisit, onHole, say, rowRef }: Props) {
  const today = plan.day, saturday = addDays(today, (6 - new Date(today).getUTCDay() + 7) % 7), [kind, choose] = useState<Kind>('gone'), [idea, think] = useState<{ ops: Op[]; day: string } | null>(null), [then, look] = useState(true), [busy, wait] = useState(false), [wrong, tell] = useState('');
  const dry = useQuery({ queryKey: ['dry', plan.seq, idea?.ops], queryFn: () => api.dry(idea!.ops), enabled: !!idea, retry: false, staleTime: Infinity }), would = idea ? dry.data?.plan : undefined, seen = would && then ? would : plan, diff = would && compare(plan, would);
  const at = diff?.lands ?? idea?.day ?? today, from = addDays(today, Math.max(0, Math.floor(daysBetween(today, at) / 7) * 7)), sel = Math.min(6, Math.max(0, daysBetween(from, at))), visit = useMemo(() => streetOf(seen, from, sel), [seen, from, sel]);
  useEffect(() => { onVisit(visit); }, [visit, onVisit]);
  useEffect(() => () => onVisit(null), [onVisit]);
  const make = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); tell('');
    const f = new FormData(e.currentTarget), v = (k: string) => String(f.get(k) ?? ''), day = v('day'), last = v('last') < day ? day : v('last');
    if (kind === 'hours' && v('from') === v('to')) return tell('Give it a start and an end.');
    const op: Op = kind === 'more' ? { op: 'item.create', item: { type: 'work', kind: 'deadline', title: v('title').trim() || 'The new task', scene: 'desk', day, minutes: +v('minutes') } satisfies NewItem }
      : { op: 'day.change', change: kind === 'gone' ? { kind: 'less', from: day, to: last, percent: 0, ease: 0 } : kind === 'less' ? { kind: 'less', from: day, to: last, percent: +v('percent'), ease: 0 } : kind === 'hours' ? { kind: 'away', day, from: v('from'), to: v('to') } : { kind: 'longer', day, minutes: +v('longer') } };
    think({ ops: [op], day: kind === 'more' ? today : day }); look(true); // a new task is shown where it lands, not where it is due
  };
  const yes = () => { if (!idea || !dry.data) return; wait(true); void agree(dry.data.seq, ...idea.ops).then((ok) => { if (ok) go('/week'); }).catch((x) => say(said(x))).finally(() => wait(false)); };
  const on = (l: string[]) => (l.length ? l.map((d) => dayWords(d, today).replace(/^on /, '')).join(', ') : 'nowhere'), load = (d: string) => seen.entries.reduce((s, e) => s + (e.day === d && e.kind !== 'goal' ? e.minutes : 0), 0), room = (d: string) => seen.caps[daysBetween(today, d)] ?? 0;
  const date = (name: string, label: string, first: string) => <Field name={label}><input name={name} type="date" required min={today} max={addDays(today, 365)} defaultValue={first} /></Field>;
  return (
    <Page look="scene" onHole={onHole} head={<><Button className="up" onClick={back}>Back</Button><h1>{would ? (then ? 'It would be like this' : 'It is like this now') : 'What if …?'}</h1><p className="small">{would ? 'Nothing has changed yet.' : 'Try it first. Nothing changes before you say so.'}</p>
      {would && <div className="span"><Button aria-pressed={!then} onClick={() => look(false)}>Now</Button><Button aria-pressed={then} onClick={() => look(true)}>What if</Button></div>}<Offline /></>}
      below={<div className="days street" ref={rowRef} role="group" aria-label="Days">{[0, 1, 2, 3, 4, 5, 6].map((k) => { const d = addDays(from, k), m = load(d), c = room(d); return <button key={k} type="button" disabled aria-label={`${cap(dayWords(d, today))}, ${mins(m)} of ${mins(c)}`} className={m > c ? 'full' : undefined}><b>{SHORT[weekday(d)]}</b><i><i style={{ width: `${Math.round(Math.min(1, m / Math.max(1, c)) * 100)}%` }} /></i><span>{+d.slice(8)}</span></button>; })}</div>}>
      {idea ? <div aria-live="polite">
        {dry.isError ? <p className="alarm">{dry.error instanceof ApiError && dry.error.code === 'VALIDATION_FAILED' ? dry.error.detail : said(dry.error)}</p> : !dry.data || !diff ? <p className="small">I work it out.</p> : <>
          <p>{dry.data.ask}</p>
          <ul className="list">
            {diff.short.map((x) => <Row key={`!${x.id}`} name={x.title} note={`${mins(x.minutes)} would find no room`} tone="alarm" />)}
            {diff.moved.map((x) => <Row key={x.id} name={x.title} note={`From ${on(x.from)} to ${on(x.to)}`} />)}
          </ul>
          {!diff.short.length && <p className="small">{dry.data.left ? 'Nothing else would lose its room.' : 'Then everything fits.'}</p>}</>}
        <div className="actions"><Button look="main" disabled={!dry.data || busy} onClick={yes}>Do it like this</Button><Button onClick={() => think(null)}>Try something else</Button></div>
      </div> : <form className="form" onSubmit={make}>
        <Picks name="What if" list={KINDS} chosen={kind} onChoose={(k) => { choose(k); tell(''); }} />
        <div className="fields" key={kind}>
          {kind === 'more' && <Field name="What is it?"><input name="title" maxLength={200} autoComplete="off" placeholder="It does not need a name" /></Field>}
          {date('day', kind === 'more' ? 'Due on' : kind === 'gone' || kind === 'less' ? 'From' : 'Day', kind === 'gone' ? saturday : kind === 'more' ? addDays(today, 7) : today)}
          {(kind === 'gone' || kind === 'less') && date('last', 'Until', kind === 'gone' ? addDays(saturday, 1) : today)}
          {kind === 'less' && <Field name="How much can you do?"><select name="percent" defaultValue="50"><option value="25">A little</option><option value="50">Half of it</option><option value="75">Most of it</option></select></Field>}
          {kind === 'hours' && <><Field name="From"><input name="from" type="time" required defaultValue="18:00" /></Field><Field name="Until"><input name="to" type="time" required defaultValue="22:00" /></Field></>}
          {kind === 'more' && <Field name="How long does it take?"><select name="minutes" defaultValue="120">{LONG.map((m) => <option key={m} value={m}>{mins(m)}</option>)}</select></Field>}
          {kind === 'longer' && <Field name="How much longer?"><select name="longer" defaultValue="30">{[30, 60, 90].map((m) => <option key={m} value={m}>{mins(m)}</option>)}</select></Field>}
        </div>
        {wrong && <p className="alarm" role="alert">{wrong}</p>}
        <div className="actions"><Button look="main" type="submit">Try it</Button></div>
      </form>}
    </Page>
  );
}
