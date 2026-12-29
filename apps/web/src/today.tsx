import { addDays, clock, dayWords, type Entry, type Item, longDay, mins, type NewItem, type Plan, SCENES, type Scene, wall } from '@app/domain';
import { Button, Field, Page, Picks, Row, Sheet } from '@app/ui';
import type { Day } from '@app/ui/stage';
import { type FormEvent, useState } from 'react';
import type { Send } from './changes.ts';
import { go } from './device.ts';
import { type Common, hello, Offline, said, type Step } from './pages.tsx';

const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1), names = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`);
const time = (iso: string, tz: string) => clock(wall(new Date(iso), tz).minute), over = (e: Entry) => !e.done && !!e.by && Date.parse(e.by) < Date.now();
const first = (a: Entry, b: Entry) => (a.by ?? '').localeCompare(b.by ?? '') || a.part - b.part;
/** 4 PM to 5 PM, or nothing when it has no time */
const span = (i: Item, tz: string) => (i.at && i.end ? `${time(i.at, tz)} to ${time(i.end, tz)}` : '');
const due = (i: Item, day: string, tz: string) => `due ${dayWords(i.day, day)}${i.at ? `, ${time(i.at, tz)}` : ''}`;

/** The plan as everything on the page needs it. */
function look(p: Plan) {
  const item = new Map(p.items.map((i) => [i.id, i])), today = p.entries.filter((e) => e.day === p.day).sort(first), open = today.filter((e) => !e.done), busy = new Set(open.map((e) => e.itemId));
  const things = p.items.filter((i) => i.type !== 'work').sort((a, b) => a.day.localeCompare(b.day) || (a.at ?? '').localeCompare(b.at ?? ''));
  const next = new Map<string, Entry>(); // the first part on another day, for what is not in today's list
  for (const e of p.entries) if (e.day > p.day && !busy.has(e.itemId) && !next.has(e.itemId)) next.set(e.itemId, e);
  const later = [...[...next.values()].map((e) => ({ i: item.get(e.itemId)!, day: e.day })), ...things.filter((i) => i.day > p.day).map((i) => ({ i, day: i.day }))].sort((a, b) => a.day.localeCompare(b.day));
  return { item, today, open, done: today.filter((e) => e.done), now: things.filter((i) => i.day === p.day), later, none: p.overflow.map((o) => ({ ...o, i: item.get(o.itemId)! })) };
}

/** The same day for the building: one floor for each task, one window for five minutes. */
export function building(p: Plan | undefined, tz: string, now: number, offline: boolean): Day {
  const base = { now, goals: [], sick: false, offline };
  if (!p) return { ...base, tasks: [], capacity: 0, waiting: [], event: null, late: false };
  const { item, today, open, now: things, none } = look(p), event = things.find((i) => !i.end || Date.parse(i.end) > Date.now()), risk = new Set(none.map((o) => o.itemId));
  return {
    ...base, capacity: p.capacity, waiting: none.map(({ i }) => ({ id: i.id, scene: i.scene })), event: event ? { id: event.id, scene: event.scene } : null, late: !!open[0] && over(open[0]),
    tasks: today.map((e) => ({ id: `${e.itemId}/${e.part}`, type: 'task', min: e.minutes, scene: item.get(e.itemId)!.scene, done: e.done, u: e.done ? 1 : 0, ...(e.by && { by: wall(new Date(e.by), tz).minute }), risk: risk.has(e.itemId) })),
  };
}

type Props = Common & { plan: Plan | undefined; tz: string; now: number; steps: Step[]; send: Send; onOpen(itemId: string): void; onThrow(): void; onAgain?(): void };
export function Today({ plan, tz, now, steps, onHole, say, send, onOpen, onThrow, onAgain }: Props) {
  const [showDone, fold] = useState(false);
  if (!plan) return <Page onHole={onHole} head={<><h1>{onAgain ? 'I do not know your plan yet' : 'One moment'}</h1>{onAgain && <p className="small">{said('OFFLINE')}</p>}</>}>{onAgain && <Button look="main" onClick={onAgain}>Try again</Button>}</Page>;

  const { item, today, open, done, now: things, later, none } = look(plan), work = open.reduce((s, e) => s + e.minutes, 0), total = today.reduce((s, e) => s + e.minutes, 0), lead = open[0], name = (e: Entry) => item.get(e.itemId)!.title;
  const [title, words] = !plan.items.length ? ['An empty building', 'Throw something in: a task, an appointment, a day to remember. I find the time for it.']
    : none.length ? [<span key="x" className="alarm">{mins(none.reduce((s, o) => s + o.minutes, 0))} found no room</span>, `${names(none.map((o) => o.i.title))} ${none.length > 1 ? 'have' : 'has'} too little time before the end.`]
    : lead ? [`${mins(work)} of work left`, over(lead) ? <span key="x" className="alarm">{name(lead)} should have been done by {time(lead.by!, tz)}.</span> : `${lead.by ? `${name(lead)} should be done by ${time(lead.by, tz)}` : `Start with ${name(lead)}`}.`]
    : done.length ? ['All lights are off', 'Nothing is left for today.'] : ['All clear for today', 'Nothing has to be done.'];
  const tick = (e: Entry, yes: boolean) => void send({ op: 'entry.done', id: e.id, done: yes }).catch((x) => say(said(x)));
  const row = (e: Entry) => {
    const part = e.parts > 1 ? `, part ${e.part} of ${e.parts}` : '';
    return <Row key={e.id} name={name(e)} note={e.done ? `Done, the light is off${part}` : `${mins(e.minutes)}${part}, ${e.by ? `${over(e) ? 'should be over since' : 'by'} ${time(e.by, tz)}` : 'as soon as you can'}`} done={e.done} {...(over(e) && { tone: 'alarm' as const })} onDone={(yes) => tick(e, yes)} onOpen={() => onOpen(e.itemId)} />;
  };
  const part = (s: string) => <li className="part"><h2>{s}</h2></li>;
  return (
    <Page onHole={onHole} head={<><p className="date">{hello(now)}. {longDay(plan.day)}</p><h1>{title}</h1><p className="small">{words}</p><Offline />{!plan.items.length && <Button look="main" onClick={onThrow}>Throw something in</Button>}</>}>
      <ul className="list">
        {open.map(row)}
        {things.map((i) => <Row key={i.id} name={i.title} note={span(i, tz) || 'Today'} onOpen={() => onOpen(i.id)} />)}
        {done.length > 0 && <li><Button aria-expanded={showDone} onClick={() => fold(!showDone)}>{done.length === 1 ? '1 light' : `${done.length} lights`} already off</Button></li>}
        {showDone && done.map(row)}
        {total > 0 && <li className="line small">{mins(total)} planned today. Your limit is {mins(plan.capacity)}.</li>}
        {steps.length < 3 && <Row name="Getting started" note={`${steps.length} of 3 floors have light`} tone="lamp" onOpen={() => go('/start')} />}
        {none.length > 0 && part('Found no room')}
        {none.map(({ i, minutes }) => <Row key={i.id} name={i.title} note={`${mins(minutes)} too little, ${due(i, plan.day, tz)}`} tone="alarm" onOpen={() => onOpen(i.id)} />)}
        {later.length > 0 && part('Later')}
        {later.map(({ i, day }) => <Row key={i.id} name={i.title} note={i.type === 'work' ? `${mins(i.left!)}${day === i.day ? '' : `, begins ${dayWords(day, plan.day)}`}, ${due(i, plan.day, tz)}` : [cap(dayWords(day, plan.day)), span(i, tz)].filter(Boolean).join(', ')} onOpen={() => onOpen(i.id)} />)}
      </ul>
    </Page>
  );
}

// ---------- one thing, everything I know about it ----------
export function One({ plan, id, tz, say, send, onClose }: { plan: Plan | undefined; id: string | null; tz: string; say: Common['say']; send: Send; onClose(): void }) {
  const i = plan?.items.find((x) => x.id === id);
  return <Sheet title={i?.title ?? ''} open={!!i} onClose={onClose}>{plan && i && <Known key={i.id} {...{ plan, i, tz, say, send, onClose }} />}</Sheet>;
}
function Known({ plan, i, tz, say, send, onClose }: { plan: Plan; i: Item; tz: string; say: Common['say']; send: Send; onClose(): void }) {
  const [sure, ask] = useState(false), none = plan.overflow.find((o) => o.itemId === i.id), when = cap(dayWords(i.day, plan.day));
  return (
    <>
      <p className="small">{i.type === 'work' ? `${cap(due(i, plan.day, tz))}. It takes ${mins(i.minutes!)}${i.left !== i.minutes ? `, ${i.left ? `${mins(i.left!)} to go` : 'all of it is done'}` : ''}.` : i.type === 'fixed' ? `${when}, ${span(i, tz)}. I never move it.` : `${when}. It is one thing on its day.`} In the window: {SCENES[i.scene].toLowerCase()}.</p>
      {none && <p className="alarm">{mins(none.minutes)} found no room before that.</p>}
      <ul className="list">{plan.entries.filter((e) => e.itemId === i.id).map((e) => <Row key={e.id} name={cap(dayWords(e.day, plan.day))} note={e.done ? 'Done, the light is off' : `${mins(e.minutes)}, ${e.by ? `by ${time(e.by, tz)}` : 'as soon as you can'}`} done={e.done} />)}</ul>
      <div className="actions">
        {sure ? <Button look="danger" onClick={() => { onClose(); void send({ op: 'item.archive', id: i.id }).catch((e) => say(said(e))); }}>Yes, delete it</Button> : <Button onClick={() => ask(true)}>Delete</Button>}
        <Button data-first="" onClick={onClose}>Close</Button>
      </div>
    </>
  );
}

// ---------- throw something in, by hand ----------
const LONG = [5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 300, 360, 480, 600, 900, 1200, 1800, 2400];
const KINDS = [['do', 'Something to do'], ['day', 'Something that happens']] as const;
export function ThrowIn({ open, day, send, onClose }: { open: boolean; day: string; send: Send; onClose(): void }) {
  return <Sheet title="Throw something in" open={open} onClose={onClose}><Slip day={day} send={send} onClose={onClose} /></Sheet>;
}
function Slip({ day, send, onClose }: { day: string; send: Send; onClose(): void }) {
  const [kind, choose] = useState<'do' | 'day'>('do'), [wrong, tell] = useState(''), [busy, wait] = useState(false);
  const put = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget), v = (k: string) => String(f.get(k) ?? ''), what = { title: v('title'), scene: v('scene') as Scene, day: v('day') }, from = v('from'), to = v('to');
    if (!from !== !to) return tell('Give it a start and an end, or neither of them.');
    const item: NewItem = kind === 'do' ? { type: 'work', ...what, minutes: +v('minutes'), ...(v('time') && { time: v('time') }) } : from ? { type: 'fixed', ...what, from, to } : { type: 'event', ...what };
    wait(true); tell('');
    try { await send({ op: 'item.create', item }); onClose(); } catch (x) { tell(said(x)); wait(false); } // what was typed stays
  };
  const window = <Field name="In the window"><select name="scene" defaultValue="desk">{Object.entries(SCENES).map(([k, words]) => <option key={k} value={k}>{words}</option>)}</select></Field>;
  return (
    <form className="form" onSubmit={(e) => void put(e)}>
      <Picks name="What is it?" list={KINDS} chosen={kind} onChoose={(k) => { choose(k); tell(''); }} />
      <Field name="What is it called?"><input name="title" required pattern=".*\S.*" maxLength={200} autoComplete="off" enterKeyHint="done" data-first="" /></Field>
      <div className="fields">
        <Field name={kind === 'do' ? 'Due on' : 'Day'}><input name="day" type="date" required min={day} max={addDays(day, 730)} defaultValue={day} /></Field>
        {kind === 'do' ? <>
          <Field name="Due at, if it has a time"><input name="time" type="time" /></Field>
          <Field name="How long does it take?"><select name="minutes" defaultValue={30}>{LONG.map((m) => <option key={m} value={m}>{mins(m)}</option>)}</select></Field>
          {window}
        </> : <>
          {window}
          <Field name="From, if it has a time"><input name="from" type="time" /></Field>
          <Field name="Until"><input name="to" type="time" /></Field>
        </>}
      </div>
      {wrong && <p className="alarm" role="alert">{wrong}</p>}
      <div className="actions"><Button look="main" type="submit" disabled={busy}>Put it in my plan</Button><Button onClick={onClose}>Leave it</Button></div>
    </form>
  );
}
