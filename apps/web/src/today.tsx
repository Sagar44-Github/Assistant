import { addDays, clock, dayWords, type Entry, everyWeek, type Item, KINDS as FIRM, longDay, mins, names, type NewItem, type Op, type Plan, SCENES, type Scene, wall, why, whyNotToday } from '@app/domain';
import { Button, Field, Page, Picks, Row, Sheet } from '@app/ui';
import type { Day } from '@app/ui/stage';
import { type FormEvent, useState } from 'react';
import type { Send } from './changes.ts';
import { go } from './device.ts';
import { type Common, hello, Offline, said, type Step } from './pages.tsx';

const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
export const time = (iso: string, tz: string) => clock(wall(new Date(iso), tz).minute), over = (e: Entry) => !e.done && !!e.by && Date.parse(e.by) < Date.now();
const first = (a: Entry, b: Entry) => (a.by ?? '').localeCompare(b.by ?? '') || a.part - b.part;
/** 4 PM to 5 PM, or nothing when it has no time */
export const span = (i: Item, tz: string) => (i.at && i.end ? `${time(i.at, tz)} to ${time(i.end, tz)}` : '');
const due = (i: Item, day: string, tz: string) => `due ${dayWords(i.day, day)}${i.at ? `, ${time(i.at, tz)}` : ''}`;

/** The plan as everything on the page needs it. */
function look(p: Plan) {
  const item = new Map(p.items.map((i) => [i.id, i])), all = p.entries.filter((e) => e.day === p.day), today = all.filter((e) => e.kind !== 'goal').sort(first), open = today.filter((e) => !e.done), busy = new Set(open.map((e) => e.itemId));
  const things = p.items.filter((i) => i.type === 'event' || i.type === 'fixed').sort((a, b) => a.day.localeCompare(b.day) || (a.at ?? '').localeCompare(b.at ?? ''));
  const next = new Map<string, Entry>(); // the first part on another day, for what is not in today's list
  for (const e of p.entries) if (e.day > p.day && e.kind !== 'goal' && !busy.has(e.itemId) && !next.has(e.itemId)) next.set(e.itemId, e);
  const later = [...[...next.values()].map((e) => ({ i: item.get(e.itemId)!, day: e.day })), ...things.filter((i) => i.day > p.day && !i.weekdays).map((i) => ({ i, day: i.day }))].sort((a, b) => a.day.localeCompare(b.day));
  return { item, goals: all.filter((e) => e.kind === 'goal'), today, open, done: today.filter((e) => e.done), now: things.filter((i) => i.day === p.day), later, none: p.overflow.map((o) => ({ ...o, i: item.get(o.itemId)! })) };
}

/** The same day for the building: one floor for each task, one window for five minutes. */
export function building(p: Plan | undefined, tz: string, now: number, offline: boolean): Day {
  const base = { now, goals: [], sick: false, offline };
  if (!p) return { ...base, tasks: [], capacity: 0, waiting: [], event: null, late: false };
  const { item, today, open, goals, now: things, none } = look(p), event = things.find((i) => !i.end || Date.parse(i.end) > Date.now()), risk = new Set(none.map((o) => o.itemId));
  return {
    ...base, sick: p.changes.some(({ change: c }) => c.kind === 'less' && c.percent < 50 && c.from <= p.day && p.day <= c.to), goals: goals.map((e) => ({ id: `${e.itemId}/goal`, type: 'goal', min: e.minutes, scene: item.get(e.itemId)!.scene, done: e.done, u: e.done ? 1 : 0 })), capacity: p.capacity, waiting: none.map(({ i }) => ({ id: i.id, scene: i.scene })), event: event ? { id: event.id, scene: event.scene } : null, late: !!open[0] && over(open[0]),
    tasks: today.map((e) => ({ id: `${e.itemId}/${e.part}`, type: 'task', min: e.minutes, scene: item.get(e.itemId)!.scene, done: e.done, u: e.done ? 1 : 0, ...(e.by && { by: wall(new Date(e.by), tz).minute }), risk: risk.has(e.itemId) })),
  };
}

type Props = Common & { plan: Plan | undefined; tz: string; now: number; steps: Step[]; send: Send; onOpen(itemId: string): void; onThrow(): void; onLife(): void; onAgain?(): void };
export function Today({ plan, tz, now, steps, onHole, say, send, onOpen, onThrow, onLife, onAgain }: Props) {
  const [showDone, fold] = useState(false);
  if (!plan) return <Page onHole={onHole} head={<><h1>{onAgain ? 'I do not know your plan yet' : 'One moment'}</h1>{onAgain && <p className="small">{said('OFFLINE')}</p>}</>}>{onAgain && <Button look="main" onClick={onAgain}>Try again</Button>}</Page>;

  const { item, today, open, done, goals, now: things, later, none } = look(plan), offer = plan.entries.find((e) => e.id === plan.offer), more = plan.overload, work = open.reduce((s, e) => s + e.minutes, 0), total = today.reduce((s, e) => s + e.minutes, 0), lead = open[0], name = (e: Entry) => item.get(e.itemId)!.title;
  const [title, words] = !plan.items.length ? ['An empty building', 'Throw something in: a task, an appointment, a day to remember. I find the time for it.']
    : none.length ? [<span key="x" className="alarm">{mins(none.reduce((s, o) => s + o.minutes, 0))} found no room</span>, `${names(none.map((o) => o.i.title))} ${none.length > 1 ? 'have' : 'has'} too little time before the end.`]
    : lead ? [`${mins(work)} of work left`, over(lead) ? <span key="x" className="alarm">{name(lead)} should have been done by {time(lead.by!, tz)}.</span> : `${lead.by ? `${name(lead)} should be done by ${time(lead.by, tz)}` : `Start with ${name(lead)}`}.`]
    : done.length ? ['All lights are off', 'Nothing is left for today.'] : ['All clear for today', 'Nothing has to be done.'];
  const change = (...ops: Op[]) => void send(...ops).catch((x) => say(said(x))), tick = (e: Entry, yes: boolean) => change({ op: 'entry.done', id: e.id, done: yes });
  const row = (e: Entry) => {
    const part = e.parts > 1 ? `, part ${e.part} of ${e.parts}` : '';
    return <Row key={e.id} name={name(e)} note={e.done ? `Done, the light is off${part}` : `${mins(e.minutes)}${part}, ${e.by ? `${over(e) ? 'should be over since' : 'by'} ${time(e.by, tz)}` : 'as soon as you can'}`} done={e.done} {...(over(e) && { tone: 'alarm' as const })} onDone={(yes) => tick(e, yes)} onOpen={() => onOpen(e.itemId)} />;
  };
  const part = (s: string) => <li className="part"><h2>{s}</h2></li>;
  return (
    <Page onHole={onHole} head={<><p className="date">{hello(now)}. {longDay(plan.day)}</p><h1>{title}</h1><p className="small">{words}</p>{plan.missed.length > 0 && <p className="small">{names(plan.missed.map((id) => item.get(id)?.title ?? ''))} {plan.missed.length > 1 ? 'were' : 'was'} not done before today. I planned {plan.missed.length > 1 ? 'them' : 'it'} again.</p>}<Offline />
      {offer && <Button look="main" onClick={() => change({ op: 'entry.move', id: offer.id, day: plan.day })}>You are early. Take {name(offer)} now, {mins(offer.minutes)}</Button>}{!plan.items.length && <Button look="main" onClick={onThrow}>Throw something in</Button>}</>}>
      <ul className="list">
        {open.map(row)}
        {things.map((i) => <Row key={i.id} name={i.title} note={span(i, tz) || 'Today'} onOpen={() => onOpen(i.id)} />)}
        {goals.map((e) => <Row key={e.id} name={name(e)} note={e.done ? 'Done for today' : `${mins(e.minutes)}, if there is time`} done={e.done} onDone={(yes) => tick(e, yes)} onOpen={() => onOpen(e.itemId)} />)}
        {done.length > 0 && <li><Button aria-expanded={showDone} onClick={() => fold(!showDone)}>{done.length === 1 ? '1 light' : `${done.length} lights`} already off</Button></li>}
        {showDone && done.map(row)}
        {total > 0 && <li className="line small">{mins(total)} planned today. Your limit is {mins(plan.capacity)}.</li>}
        {plan.items.length > 0 && <Row name="Something changed?" note={plan.changes.length ? 'I plan around it' : 'Less time, away, or a longer day'} {...(plan.changes.length && { tone: 'lamp' as const })} onOpen={onLife} />}
        {!plan.routine && <Row name="Your usual day" note="Tell me when you sleep and eat, and your classes" tone="lamp" onOpen={() => go('/routine')} />}
        {steps.length < 3 && <Row name="Getting started" note={`${steps.length} of 3 floors have light`} tone="lamp" onOpen={() => go('/start')} />}
        {none.length > 0 && part('Found no room')}
        {more?.enough && <li><Button look="other" onClick={() => change(...more.days.map((d) => ({ op: 'day.change' as const, change: { kind: 'longer' as const, day: d.day, minutes: d.minutes } })))}>Make it fit: {names(more.days.map((d) => `${mins(d.minutes)} more ${dayWords(d.day, plan.day)}`))}</Button></li>}
        {none.length > 0 && more && !more.enough && <li className="line small">Longer days are not enough. {more.choose ? 'Something needs a later end, or less work.' : 'Something has to go.'}</li>}
        {none.map(({ i, minutes }) => <Row key={i.id} name={i.title} note={`${mins(minutes)} too little, ${due(i, plan.day, tz)}`} tone="alarm" onOpen={() => onOpen(i.id)} />)}
        {later.length > 0 && part('Later')}
        {later.map(({ i, day }) => <Row key={i.id} name={i.title} note={i.type === 'work' ? `${mins(i.left!)}${day === i.day ? '' : `, begins ${dayWords(day, plan.day)}`}, ${due(i, plan.day, tz)}` : [cap(dayWords(day, plan.day)), span(i, tz)].filter(Boolean).join(', ')} onOpen={() => onOpen(i.id)} />)}
      </ul>
    </Page>
  );
}

// ---------- one thing, everything I know about it ----------
export function One({ plan, id, tz, say, send, onChange, onClose }: { plan: Plan | undefined; id: string | null; tz: string; say: Common['say']; send: Send; onChange(i: Item): void; onClose(): void }) {
  const i = plan?.items.find((x) => x.id === id);
  return <Sheet title={i?.title ?? ''} open={!!i} onClose={onClose}>{plan && i && <Known key={i.id} {...{ plan, i, tz, say, send, onChange, onClose }} />}</Sheet>;
}
function Known({ plan, i, tz, say, send, onChange, onClose }: { plan: Plan; i: Item; tz: string; say: Common['say']; send: Send; onChange(i: Item): void; onClose(): void }) {
  const change = (op: Op, then?: () => void) => void send(op).then((ok) => { if (ok) then?.(); }).catch((e) => say(said(e))), mine = plan.entries.filter((e) => e.itemId === i.id && e.kind !== 'goal'), next = mine.find((e) => !e.done), not = plan.notToday.find((x) => x.itemId === i.id);
  const none = plan.overflow.find((o) => o.itemId === i.id), when = cap(dayWords(i.day, plan.day));
  return (
    <>
      <p className="small">{i.type === 'work' ? `${cap(due(i, plan.day, tz))}. It takes ${mins(i.minutes!)}${i.left !== i.minutes ? `, ${i.left ? `${mins(i.left!)} to go` : 'all of it is done'}` : ''}.` : i.type === 'fixed' ? `${i.weekdays ? cap(everyWeek(i.weekdays)) : when}, ${span(i, tz)}. I never move it.` : i.type === 'goal' ? 'A little of it, on every day that has time left. It never pushes anything away.' : `${when}. It is one thing on its day.`} In the window: {SCENES[i.scene].toLowerCase()}.</p>
      {none && <p className="alarm">{mins(none.minutes)} found no room before that.</p>}
      {not && <p>Not today: {whyNotToday(not, plan)}</p>}
      <ul className="list">{mine.map((e) => <Row key={e.id} name={cap(dayWords(e.day, plan.day))} note={e.done ? 'Done, the light is off' : `${mins(e.minutes)}, ${e.by ? `by ${time(e.by, tz)}` : 'as soon as you can'}. ${why(e)}`} done={e.done} />)}</ul>
      {i.type === 'work' && next && <div className="fields">
        <Field name="Do the next part on"><input type="date" key={next.day} defaultValue={next.day} min={plan.day} {...(i.kind !== 'task' && i.day >= plan.day && { max: i.day })} onBlur={(e) => { const day = e.target.value; if (day && day !== next.day) change({ op: 'entry.move', id: next.id, day }); }} /></Field>
        <Field name="How much is done?"><select value={Math.floor((1 - i.left! / i.minutes!) * 10) * 10} onChange={(e) => change({ op: 'item.progress', id: i.id, percent: +e.target.value })}>{Array.from({ length: 11 }, (_, n) => <option key={n} value={n * 10}>{n === 10 ? 'All of it' : n ? `${n * 10}%` : 'Nothing yet'}</option>)}</select></Field>
        {next.pinned && <Button onClick={() => change({ op: 'entry.move', id: next.id, day: null })}>Choose the day for me</Button>}
      </div>}
      <div className="actions">
        <Button look="other" onClick={() => onChange(i)}>Change it</Button>
        <Button onClick={() => change({ op: 'item.archive', id: i.id }, onClose)}>Delete</Button>
        <Button data-first="" onClick={onClose}>Close</Button>
      </div>
    </>
  );
}

// ---------- throw something in, by hand ----------
const LONG = [5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 300, 360, 480, 600, 900, 1200, 1800, 2400];
const KINDS = [['do', 'Something to do'], ['day', 'Something that happens'], ['goal', 'A goal']] as const;
const FIRMNESS: Record<(typeof FIRM)[number], string> = { deadline: 'It must be done by then', exam: 'It is an exam: I learn for it', task: 'It may wait a few days' };
/** Something new, something new that comes every week, or the thing that is corrected. */
export type Slip = 'new' | 'weekly' | Item;
const WEEK = [[1, 'Mo', 'Monday'], [2, 'Tu', 'Tuesday'], [3, 'We', 'Wednesday'], [4, 'Th', 'Thursday'], [5, 'Fr', 'Friday'], [6, 'Sa', 'Saturday'], [0, 'Su', 'Sunday']] as const;
export function ThrowIn({ slip, ...rest }: { slip: Slip | null; day: string; tz: string; send: Send; onClose(): void }) {
  const was = slip && typeof slip === 'object' ? slip : undefined;
  return <Sheet title={was ? 'Change it' : slip === 'weekly' ? 'Every week' : 'Throw something in'} open={!!slip} onClose={rest.onClose}><Paper {...rest} weekly={slip === 'weekly'} {...(was && { was })} /></Sheet>;
}
function Paper({ was, weekly, day, tz, send, onClose }: { was?: Item; weekly: boolean; day: string; tz: string; send: Send; onClose(): void }) {
  const at = was?.at ? wall(new Date(was.at), tz) : null, date = at?.day ?? (was && was.type !== 'goal' ? was.day : day), hhmm = (m: number | undefined) => (m === undefined ? '' : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  const [kind, choose] = useState<'do' | 'day' | 'goal'>(weekly ? 'day' : !was || was.type === 'work' ? 'do' : was.type === 'goal' ? 'goal' : 'day'), [again, repeat] = useState(weekly || !!was?.weekdays), [wrong, tell] = useState(''), [busy, wait] = useState(false);
  const put = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget), v = (k: string) => String(f.get(k) ?? ''), base = { title: v('title'), scene: v('scene') as Scene }, what = { ...base, day: v('day') || day }, days = f.getAll('on').map(Number), from = v('from'), to = v('to');
    if (!from !== !to) return tell('Give it a start and an end, or neither of them.');
    if (kind === 'day' && again && !days.length) return tell('Choose at least one day of the week.');
    if (kind === 'day' && again && !from) return tell('What comes every week needs a start and an end.');
    const item: NewItem = kind === 'goal' ? { type: 'goal', ...base } : kind === 'do' ? { type: 'work', kind: v('firm') as (typeof FIRM)[number], ...what, minutes: +v('minutes'), ...(v('time') && { time: v('time') }) } : from ? { type: 'fixed', ...what, from, to, ...(again && { weekdays: days }) } : { type: 'event', ...what };
    wait(true); tell('');
    try { if (await send(was ? { op: 'item.update', id: was.id, item } : { op: 'item.create', item })) return onClose(); } catch (x) { tell(said(x)); }
    wait(false); // what was typed stays
  };
  const window = <Field name="In the window"><select name="scene" defaultValue={was?.scene ?? (weekly ? 'board' : 'desk')}>{Object.entries(SCENES).map(([k, words]) => <option key={k} value={k}>{words}</option>)}</select></Field>;
  return (
    <form className="form" onSubmit={(e) => void put(e)}>
      {!weekly && <Picks name="What is it?" list={KINDS} chosen={kind} onChoose={(k) => { choose(k); tell(''); }} />}
      <Field name="What is it called?"><input name="title" required pattern=".*\S.*" maxLength={200} autoComplete="off" enterKeyHint="done" data-first="" defaultValue={was?.title} /></Field>
      {kind === 'day' && again && <fieldset className="picks week"><legend className="unseen">On which days</legend>{WEEK.map(([d, short, long]) => <label key={d}><input type="checkbox" className="unseen" name="on" value={d} aria-label={long} defaultChecked={(was?.weekdays ?? [new Date(date).getUTCDay()]).includes(d)} /><span aria-hidden="true">{short}</span></label>)}</fieldset>}
      <div className="fields">
        {kind !== 'goal' && !(kind === 'day' && again) && <Field name={kind === 'do' ? 'Due on' : 'Day'}><input name="day" type="date" required min={date < day ? date : day} max={addDays(day, 730)} defaultValue={date} /></Field>}
        {kind === 'goal' ? window : kind === 'do' ? <>
          <Field name="Due at, if it has a time"><input name="time" type="time" defaultValue={hhmm(was?.type === 'work' ? at?.minute : undefined)} /></Field>
          <Field name="How long does it take?"><select name="minutes" defaultValue={was?.minutes ?? 30}>{[...new Set([...LONG, was?.minutes ?? 30])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{mins(m)}</option>)}</select></Field>
          <Field name="How firm is the day?"><select name="firm" defaultValue={was?.kind ?? 'deadline'}>{Object.entries(FIRMNESS).map(([k, words]) => <option key={k} value={k}>{words}</option>)}</select></Field>
          {window}
        </> : <>
          {window}
          {!weekly && <Field name="How often?"><select value={again ? 'week' : 'once'} onChange={(e) => repeat(e.target.value === 'week')}><option value="once">Once</option><option value="week">Every week</option></select></Field>}
          <Field name={again ? 'From' : 'From, if it has a time'}><input name="from" type="time" defaultValue={hhmm(was?.type === 'fixed' ? at?.minute : undefined)} /></Field>
          <Field name="Until"><input name="to" type="time" defaultValue={hhmm(was?.end ? wall(new Date(was.end), tz).minute : undefined)} /></Field>
        </>}
      </div>
      {wrong && <p className="alarm" role="alert">{wrong}</p>}
      <div className="actions"><Button look="main" type="submit" disabled={busy}>{was ? 'Save it' : 'Put it in my plan'}</Button><Button onClick={onClose}>Leave it</Button></div>
    </form>
  );
}
