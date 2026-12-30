import { addDays, type Again, askNow, asSaid, clock, dayWords, endOfPart, type Entry, type Item, KINDS as FIRM, longDay, mins, missedWords, names, type NewItem, nextDay, type Op, type Plan, SCENES, type Scene, USUAL, usual, wall } from '@app/domain';
import { Button, Field, Page, Picks, Row, Sheet, Steps, type Swipe } from '@app/ui';
import type { Day } from '@app/ui/stage';
import { type FormEvent, type ReactNode, type Ref, useState } from 'react';
import type { Send } from './changes.ts';
import { go, remember, stored } from './device.ts';
import { Gap, useRunning } from './focus.tsx';
import { type Common, hello, Offline, said } from './pages.tsx';

export const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
export const time = (iso: string, tz: string) => clock(wall(new Date(iso), tz).minute), passed = (iso: string | null) => !!iso && Date.parse(iso) <= Date.now(), over = (e: Entry) => !e.done && passed(e.by);
/** Without finish-by times: real ends first, then the order the server gave */
const first = (p: Plan) => (a: Entry, b: Entry) => endOfPart(a, p).localeCompare(endOfPart(b, p)) || (p.times === false ? 0 : a.part - b.part);
/** When it has to be done, with the words before it. Nothing when the user wants no times. */
export const until = (e: Entry, p: Plan, tz: string, words = 'by') => (e.by ? `, ${words} ${time(e.by, tz)}` : p.times === false ? '' : ', as soon as you can');
/** 4 PM to 5 PM, or nothing when it has no time */
export const span = (i: Item, tz: string) => (i.at && i.end ? `${time(i.at, tz)} to ${time(i.end, tz)}` : '');
export const due = (i: Item, day: string, tz: string) => `due ${dayWords(i.day, day)}${i.at ? `, ${time(i.at, tz)}` : ''}`;

/** The plan as everything on the page needs it. */
function look(p: Plan) {
  const item = new Map(p.items.map((i) => [i.id, i])), all = p.entries.filter((e) => e.day === p.day), today = all.filter((e) => e.kind !== 'goal').sort(first(p)), open = today.filter((e) => !e.done), busy = new Set(open.map((e) => e.itemId));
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

type Props = Common & { plan: Plan | undefined; tz: string; now: number; /** How many floors of the first start have light. Empty: no line about it */ steps: number | null; send: Send; /** The words on the brass line of the picture */ limitRef: Ref<HTMLButtonElement>; onOpen(itemId: string): void; onThrow(): void; onLife(): void; onAgain?(): void };
const usualOf = (p: Plan, part: 'week' | 'weekend') => (p.routine ?? USUAL)[part];
const things = (n: number) => (n === 1 ? '1 thing' : `${n} things`);
export function Today({ plan, tz, now, steps, limitRef, onHole, say, send, onOpen, onThrow, onLife, onAgain }: Props) {
  const [shown, fold] = useState({ done: false, later: false }), [sum, add] = useState(false), [ask, wonder] = useState(false), [held, hold] = useState<string | null>(null), run = useRunning(), [gap, find] = useState(false), [enough, stop] = useState(() => stored('enough'));
  if (!plan) return <Page onHole={onHole} head={<><h1>{onAgain ? 'I do not know your plan yet' : 'One moment'}</h1>{onAgain && <p className="small">{said('OFFLINE')}</p>}</>}>{onAgain && <Button look="main" onClick={onAgain}>Try again</Button>}</Page>;

  const { item, today, open, done, goals, now: fixed, later, none } = look(plan), day = plan.day, lead = open[0], name = (e: Entry) => item.get(e.itemId)!.title;
  const minutes = (l: Entry[]) => l.reduce((s, e) => s + e.minutes, 0), total = minutes(today), free = plan.capacity - total, off = [...done, ...goals.filter((e) => e.done)], extra = goals.filter((e) => !e.done);
  const past = fixed.filter((i) => passed(i.end)), ahead = fixed.filter((i) => !past.includes(i)), tomorrow = plan.items.filter((i) => (i.type === 'event' || i.type === 'fixed') && i.day === addDays(day, 1)).sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''))[0];
  const change = (...ops: Op[]) => void send(...ops).catch((x) => say(said(x))), tick = (e: Entry, yes: boolean) => change({ op: 'entry.done', id: e.id, done: yes });
  const running = run && plan.items.find((i) => i.id === run.id && i.left);
  const longer = { op: 'day.change', change: { kind: 'longer', day, minutes: 30 } } satisfies Op, offer = enough === day ? undefined : plan.entries.find((e) => e.id === plan.offer);

  // The one thing to know right now. The first that is true wins: too full, falling behind, a deadline at risk.
  const less = plan.changes.find(({ change: c }) => c.kind === 'less' && c.percent < 50 && c.from <= day && day <= c.to), made = plan.changes.reduce((s, { change: c }) => s + (c.kind === 'longer' && c.day === day ? c.minutes : 0), 0), tight = plan.items.filter((i) => i.type === 'work' && i.left && i.risk === 2).sort((a, b) => a.day.localeCompare(b.day))[0];
  const night = plan.changes.find(({ change: c }) => c.kind === 'over' && c.day === day), minute = now < 240 ? now + 1440 : now, evening = !night && today.length > 0 && minute >= usual(plan.routine ?? USUAL, day).sleep - Math.max(120, plan.calls.evening);
  const risk = tight && <><span className="alarm">{tight.title} is at risk.</span> It is {due(tight, day, tz)}, and there is almost no room to spare.</>, look2 = tight && <Button onClick={() => onOpen(tight.id)}>Look at it</Button>, both = minutes(extra), idle = plan.items.filter((i) => i.type === 'later').length;
  const [title, words, act]: [ReactNode, ReactNode, ReactNode?] = !plan.items.length ? ['An empty building', 'Throw something in: a task, an appointment, a day to remember. I find the time for it.', <Button key="x" look="main" onClick={onThrow}>Throw something in</Button>]
    : plan.away ? ['Welcome back', `You were not here for ${plan.away.days} days.`, <Button key="x" look="main" onClick={() => go('/missed')}>What did I miss?</Button>]
    : none.length ? [<span key="x" className="alarm">{mins(none.reduce((s, o) => s + o.minutes, 0))} found no room</span>, `${names(none.map((o) => o.i.title))} ${none.length > 1 ? 'have' : 'has'} too little time before the end.`,
      <Button key="x" look="main" onClick={() => go('/today/full')}>See options</Button>]
    : night ? ['The day is over', nextDay(plan, tz), <Button key="x" look="other" onClick={() => change({ op: 'day.back', id: night.id })}>The day goes on</Button>]
    : lead && over(lead) ? ['You are falling behind', `${name(lead)} should have been done by ${time(lead.by!, tz)}.`, <Button key="x" look="other" onClick={onLife}>Something changed?</Button>]
    : less ? ['You have less time today', open.length ? `Only ${names([...new Set(open.map(name))])} could not wait.` : 'Everything could wait. Take care.', <Button key="x" look="other" onClick={() => change({ op: 'day.back', id: less.id })}>I have time again</Button>]
    : lead ? [`${mins(minutes(open))} of work left`, risk ?? `${made ? `You made today ${mins(made)} longer. ` : ''}${plan.times === false ? `In any order, until your day ends at ${clock(usual(plan.routine ?? USUAL, day).sleep)}.` : free > 0 ? `${mins(free)} ${free === 1 ? 'is' : 'are'} free${both ? `, ${mins(both)} of it for ${names(extra.map(name))}` : ''}.` : 'The day is full to the line.'}`, risk && look2]
    : off.length ? [extra.length ? 'Today is done' : 'All lights are off', risk ?? 'Nothing is left for today.', risk && look2] : ['All clear for today', risk ?? 'Nothing has to be done.', risk && look2];

  const row = (e: Entry) => {
    const i = item.get(e.itemId)!, part = e.parts > 1 ? `, part ${e.part} of ${e.parts}` : '', goal = e.kind === 'goal', next = addDays(day, 1), percent = Math.round((1 - (i.left ?? 0) / (i.minutes || 1)) * 100);
    const swipe: Swipe = { right: [e.done ? 'Light on' : 'Light off', () => tick(e, !e.done)], ...(!e.done && !goal && { ...((i.kind === 'task' || i.day >= next) && { left: ['Tomorrow', () => change({ op: 'entry.move', id: e.id, day: next })] as const }), hold: () => hold(held === i.id ? null : i.id) }) };
    return (
      <Row key={e.id} name={i.title} note={e.done ? `Done, the light is off${part}` : goal ? `${mins(e.minutes)}, if there is time` : `${mins(e.minutes)}${part}${until(e, plan, tz, over(e) ? 'should be over since' : 'by')}`} done={e.done} {...(over(e) && { tone: 'alarm' as const })} onDone={(yes) => tick(e, yes)} onOpen={() => onOpen(i.id)} swipe={swipe}>
        {held === i.id && !e.done && !goal && <Steps percent={percent} onChoose={(p) => { if (Math.abs(p - percent) < 3) return hold(null); if (p === 100) hold(null); change({ op: 'item.progress', id: i.id, percent: p }); }} />}
      </Row>
    );
  };
  const group = (key: keyof typeof shown, words: string) => <li><Button aria-expanded={shown[key]} onClick={() => fold({ ...shown, [key]: !shown[key] })}>{words}</Button></li>;
  return (
    <>
      <Page look="scene" onHole={onHole} head={<><p className="date">{hello(now)}. {longDay(day)}</p><h1>{title}</h1><p className="small">{words}</p>{plan.missed.length > 0 && <p className="small">{missedWords(plan)}</p>}<Offline />
        {act}{offer && <div className="actions"><Button look="main" onClick={() => change({ op: 'entry.move', id: offer.id, day })}>You are early. Take {name(offer)} now, {mins(offer.minutes)}</Button><Button onClick={() => { remember('enough', day); stop(day); }}>No, enough for today</Button></div>}</>}>
        <ul className="list">
          {open.map(row)}
          {none.map(({ i, minutes: m }) => <Row key={i.id} name={i.title} note={`${mins(m)} found no room, ${due(i, day, tz)}`} tone="alarm" onOpen={() => onOpen(i.id)} />)}
          {extra.map(row)}
          {run && running && <Row name={`${running.title} is running`} note="To the focus room" tone="lamp" onOpen={() => go(`/focus/${run.id}`)} />}
          {askNow(plan).map((i) => <Row key={i.id} name={`Is it here? ${i.title}`} note={`It waits for ${i.waiting!.for}`} tone="lamp" onOpen={() => onOpen(i.id)} />)}
          {!run && (open.length > 0 || later.some(({ i }) => i.type === 'work')) && <Row name="I have a little time" note="See what fits into it right now" onOpen={() => find(true)} />}
          {ahead.map((i) => <Row key={i.id} name={i.title} note={`${span(i, tz) || 'Today'}${passed(i.at) ? ', now' : ''}`} onOpen={() => onOpen(i.id)} />)}
          {off.length > 0 && group('done', `${off.length === 1 ? '1 light' : `${off.length} lights`} already off`)}
          {shown.done && off.map(row)}
          {(past.length > 0 || tomorrow) && <li className="line small">{past.length > 0 && `${names(past.map((i) => i.title))} ${past.length > 1 ? 'are' : 'is'} over. `}{tomorrow && `Tomorrow: ${tomorrow.title}${tomorrow.at ? `, ${span(tomorrow, tz)}` : ''}.`}</li>}
          {evening && <Row name="Close the day" note="How far you got, and where the rest goes" tone="lamp" onOpen={() => go('/evening')} />}
          {now >= 240 && now < 720 && today.length > 0 && <Row name="The day in one glance" note="In the order of the clock" onOpen={() => go('/morning')} />}
          {total > 0 && <Row name="How today adds up" note={`${mins(total)} planned. Your limit is ${mins(plan.capacity)}.`} onOpen={() => add(true)} />}
          {plan.items.some((i) => i.type === 'work') && <Row name="Why these?" note="The reason for each one, and why the others wait" onOpen={() => go('/why')} />}
          {plan.items.length > 0 && <Row name="Something changed?" note={plan.changes.length ? 'I plan around it' : 'Less time, away, or a longer day'} {...(plan.changes.length && { tone: 'lamp' as const })} onOpen={onLife} />}
          {plan.habit && <Row name={plan.habit.late ? 'You are up later than you said' : 'You are up earlier than you said'} note="Shall I change your usual day?" tone="lamp" onOpen={() => wonder(true)} />}
          {!plan.routine && <Row name="Your usual day" note="Tell me when you sleep and eat, and your classes" tone="lamp" onOpen={() => go('/routine')} />}
          {steps !== null && <Row name="Getting started" note={`${steps} of 6 floors have light`} tone="lamp" onOpen={() => go('/start')} />}
          {idle > 0 && <Row name="No date yet" note={`${idle === 1 ? '1 thing waits' : `${idle} things wait`} for a time`} onOpen={() => go('/later')} />}
          {later.length > 0 && group('later', `${things(later.length)} on other days`)}
          {shown.later && later.map(({ i, day: on }) => <Row key={i.id} name={i.title} note={i.type === 'work' ? `${mins(i.left!)}${on === i.day ? '' : `, begins ${dayWords(on, day)}`}, ${due(i, day, tz)}` : [cap(dayWords(on, day)), span(i, tz)].filter(Boolean).join(', ')} onOpen={() => onOpen(i.id)} />)}
        </ul>
      </Page>
      {total > 0 && plan.capacity > 0 && <button type="button" ref={limitRef} className="limit" hidden aria-hidden="true" tabIndex={-1} onClick={() => add(true)}>Your limit, {mins(plan.capacity)}</button>}
      {gap && <Gap plan={plan} open send={send} say={say} onOpen={onOpen} onClose={() => find(false)} />}
      <Sheet title="Is this your usual day?" open={ask && !!plan.habit} onClose={() => wonder(false)}>{plan.habit && <>
        <p>On {plan.habit.days} {plan.habit.part === 'week' ? 'weekdays' : 'weekend days'} of the last month you were still here {plan.habit.late ? `long after ${clock(usualOf(plan, plan.habit.part).sleep)}, mostly until about ${clock(plan.habit.day.sleep)}` : `long before ${clock(usualOf(plan, plan.habit.part).wake)}, mostly from about ${clock(plan.habit.day.wake)}`}.</p>
        <p className="small">I only see when you change something in the app. If it is true, I plan with the longer day.</p>
        <div className="actions"><Button look="main" data-first="" onClick={() => { const { part, day: d } = plan.habit!; wonder(false); change({ op: 'routine.set', part, day: d }); }}>Yes, my day {plan.habit.late ? `ends at ${clock(plan.habit.day.sleep)}` : `begins at ${clock(plan.habit.day.wake)}`}</Button><Button onClick={() => { wonder(false); change({ op: 'hint.seen', what: 'habit' }); }}>No, leave it</Button></div></>}
      </Sheet>
      <Sheet title={`${mins(total + minutes(goals))} of ${mins(plan.capacity)}`} open={sum} onClose={() => add(false)}>
        <ul className="adds">{[...today, ...goals].map((e) => <li key={e.id}><span>{name(e)}</span><i className={e.done ? 'off' : undefined} style={{ width: `${Math.min(100, (e.minutes / Math.max(plan.capacity, total, 1)) * 100)}%` }} /><b>{mins(e.minutes)}</b></li>)}</ul>
        <p className="small">{free > both ? `${mins(free - both)} stay free on purpose, so a surprise does not break the day.` : free < 0 ? `That is ${mins(-free)} more than your limit.` : 'The day is full to the line.'}</p>
        <div className="actions"><Button look="other" onClick={() => { add(false); change(longer); }}>30 min more today</Button><Button data-first="" onClick={() => add(false)}>Close</Button></div>
      </Sheet>
    </>
  );
}

// ---------- fill something in by hand ----------
export const LONG = [5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 300, 360, 480, 600, 900, 1200, 1800, 2400];
export const GUESS = 60; // shortcut: the same guess for everything, until the AI reads what it is about (Phase 5)
const KINDS = [['do', 'Something to do'], ['day', 'Something that happens'], ['goal', 'A goal'], ['later', 'No date yet']] as const;
export const FIRMNESS: Record<(typeof FIRM)[number], string> = { deadline: 'It must be done by then', exam: 'It is an exam: I learn for it', task: 'It may wait a few days' };

/** Something new, something new that comes every week, or the thing that is corrected. */
export type Slip = 'new' | 'weekly' | 'later' | Item;
const WEEK = [[1, 'Mo', 'Monday'], [2, 'Tu', 'Tuesday'], [3, 'We', 'Wednesday'], [4, 'Th', 'Thursday'], [5, 'Fr', 'Friday'], [6, 'Sa', 'Saturday'], [0, 'Su', 'Sunday']] as const;
export const WeekDays = ({ days }: { days: number[] }) => <fieldset className="picks week"><legend className="unseen">On which days</legend>{WEEK.map(([d, short, long]) => <label key={d}><input type="checkbox" className="unseen" name="on" value={d} aria-label={long} defaultChecked={days.includes(d)} /><span aria-hidden="true">{short}</span></label>)}</fieldset>;
/** From when until when, for what comes every week */
export const FromTo = ({ first, until, day }: { first: string; until?: string | null | undefined; day: string }) => <><Field name="First day"><input name="first" type="date" required min={day} max={addDays(day, 730)} defaultValue={first < day ? day : first} /></Field><Field name="Last day, if it ends"><input name="until" type="date" min={day} defaultValue={until ?? ''} /></Field></>;
export const HowOften = ({ every, once = false, onChange }: { every?: number | null | undefined; once?: boolean; onChange?(v: string): void }) => <Field name="How often?"><select name="often" defaultValue={every ? 'second' : 'week'} onChange={(e) => onChange?.(e.target.value)}>{once && <option value="once">Once</option>}<option value="week">Every week</option><option value="second">Every second week</option></select></Field>;
/** What the two above say */
export const weeklyOf = (f: FormData) => ({ day: String(f.get('first')), until: String(f.get('until') ?? '') || undefined, every: f.get('often') === 'second' ? 2 as const : undefined });
/** Every so many days, weeks, months or years (RPT-1). `work`: it can also count from the day it was done. */
export const AgainFields = ({ again, work, day }: { again?: Again | null | undefined; work: boolean; day: string }) => <>
  <Field name="Every"><input name="n" type="number" inputMode="numeric" required min={1} max={365} defaultValue={again?.n ?? 1} /></Field>
  <Field name="Days or months?"><select name="unit" defaultValue={again?.unit ?? 'month'}><option value="day">Days</option><option value="week">Weeks</option><option value="month">Months</option><option value="year">Years</option></select></Field>
  {work && <Field name="Counted from"><select name="after" defaultValue={again?.after ? 'yes' : ''}><option value="">The day it is due</option><option value="yes">The day I did it</option></select></Field>}
  <Field name="Last day, if it ends"><input name="stop" type="date" min={day} defaultValue={again?.until ?? ''} /></Field>
</>;
export const againFrom = (f: FormData): Again => ({ n: Number(f.get('n')), unit: String(f.get('unit')) as Again['unit'], ...(f.get('after') && { after: true as const }), ...(f.get('stop') && { until: String(f.get('stop')) }) });
export function ThrowIn({ slip, ...rest }: { slip: Slip | null; /** What is new lies in this one */ folder: string | null; areas: string[]; day: string; tz: string; send: Send; onClose(): void }) {
  const was = slip && typeof slip === 'object' ? slip : undefined;
  return <Sheet title={was ? 'Change it' : slip === 'weekly' ? 'Every week' : slip === 'later' ? 'What should wait here?' : 'Fill it in by hand'} open={!!slip} onClose={rest.onClose}><Paper areas={rest.areas} day={rest.day} onClose={rest.onClose} weekly={slip === 'weekly'} waits={slip === 'later'} onPut={(item) => rest.send(was ? { op: 'item.update', id: was.id, item } : { op: 'item.create', item: { ...item, ...(rest.folder && { folder: rest.folder }) } })} {...(was && { yes: 'Save it', was: { ...asSaid(was, rest.tz), area: was.area } })} /></Sheet>;
}
type PaperProps = { /** What it is now */ was?: NewItem; weekly?: boolean; waits?: boolean; /** The words on the button */ yes?: string; areas: string[]; day: string; onPut(item: NewItem): Promise<boolean>; onClose(): void };
/** The form for one thing. It is the same for something new, for a correction, and for something that was found in a letter. */
export function Paper({ was, weekly = false, waits = false, yes, areas, day, onPut, onClose }: PaperProps) {
  const work = was?.type === 'work' ? was : undefined, span = was?.type === 'fixed' ? was : undefined, date = was && 'day' in was ? was.day : day;
  const [kind, choose] = useState<(typeof KINDS)[number][0]>(weekly ? 'day' : waits ? 'later' : !was || was.type === 'work' ? 'do' : was.type === 'goal' || was.type === 'later' ? was.type : 'day'), [again, repeat] = useState(weekly || !!span?.weekdays), old = was && 'again' in was ? was.again : undefined, [rep, often] = useState(!!old), [wrong, tell] = useState(''), [busy, wait] = useState(false);
  const put = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget), v = (k: string) => String(f.get(k) ?? ''), base = { title: v('title'), scene: v('scene') as Scene, ...(kind !== 'day' && { area: v('area') || null }) }, what = { ...base, day: v('day') || day }, days = f.getAll('on').map(Number), from = v('from'), to = v('to');
    if (!from !== !to) return tell('Give it a start and an end, or neither of them.');
    if (kind === 'day' && again && !days.length) return tell('Choose at least one day of the week.');
    if (kind === 'day' && again && !from) return tell('What comes every week needs a start and an end.');
    const { every, until, day: first } = weeklyOf(f);
    const item: NewItem = kind === 'goal' || kind === 'later' ? { type: kind, ...base } : kind === 'do' ? { type: 'work', kind: v('firm') as (typeof FIRM)[number], ...what, minutes: +v('minutes') || GUESS, guessed: !+v('minutes') || (!!work?.guessed && +v('minutes') === work.minutes), ...(work?.guess && !!+v('minutes') && { guess: work.guess }), ...(v('time') && { time: v('time') }) } : from ? { type: 'fixed', ...what, from, to, ...(again && { weekdays: days, day: first, ...(until && { until }), ...(every && { every }) }) } : { type: 'event', ...what };
    if (rep && (item.type === 'work' || item.type === 'event' || (item.type === 'fixed' && !again))) item.again = againFrom(f);
    wait(true); tell('');
    if (was?.notes) item.notes = was.notes;
    try { if (await onPut(item)) return onClose(); } catch (x) { tell(said(x)); }
    wait(false); // what was typed stays
  };
  const window = <Field name="In the window"><select name="scene" defaultValue={was?.scene ?? (weekly ? 'board' : 'desk')}>{Object.entries(SCENES).map(([k, words]) => <option key={k} value={k}>{words}</option>)}</select></Field>;
  const belongs = <Field name="Belongs to"><select name="area" defaultValue={was?.area ?? ''}><option value="">I do not say</option>{areas.map((a) => <option key={a}>{a}</option>)}</select></Field>;
  return (
    <form className="form" onSubmit={(e) => void put(e)}>
      {!weekly && !waits && <Picks name="What is it?" list={KINDS} chosen={kind} onChoose={(k) => { choose(k); tell(''); }} />}
      <Field name="What is it called?"><input name="title" required pattern=".*\S.*" maxLength={200} autoComplete="off" enterKeyHint="done" data-first="" defaultValue={was?.title} /></Field>
      {kind === 'day' && again && <WeekDays days={span?.weekdays ?? [new Date(date).getUTCDay()]} />}
      <div className="fields">
        {(kind === 'do' || (kind === 'day' && !again)) && <Field name={kind === 'do' ? 'Due on' : 'Day'}><input name="day" type="date" required min={date < day ? date : day} max={addDays(day, 730)} defaultValue={date} /></Field>}
        {kind === 'goal' || kind === 'later' ? <>{belongs}{window}</> : kind === 'do' ? <>
          <Field name="Due at, if it has a time"><input name="time" type="time" defaultValue={work?.time} /></Field>
          <Field name="How long does it take?"><select name="minutes" defaultValue={work?.minutes ?? 30}><option value="">I do not know yet</option>{[...new Set([...LONG, work?.minutes ?? 30])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{mins(m)}</option>)}</select></Field>
          <Field name="How firm is the day?"><select name="firm" defaultValue={work?.kind ?? 'deadline'}>{Object.entries(FIRMNESS).map(([k, words]) => <option key={k} value={k}>{words}</option>)}</select></Field>
          <Field name="Does it come again?"><select value={rep ? 'again' : 'once'} onChange={(e) => often(e.target.value === 'again')}><option value="once">No</option><option value="again">Yes</option></select></Field>
          {rep && <AgainFields again={old} work day={day} />}
          {belongs}{window}
        </> : <>
          {window}
          {again ? <><HowOften key="again" every={span?.every} once={!weekly} onChange={(v) => repeat(v !== 'once')} /><FromTo first={date} until={span?.until} day={day} /></> : <Field name="How often?"><select value={rep ? 'again' : 'once'} onChange={(e) => { often(e.target.value === 'again'); if (e.target.value === 'week') repeat(true); }}><option value="once">Once</option><option value="week">Every week</option><option value="again">Every month, year or some days</option></select></Field>}
          {!again && rep && <AgainFields again={old} work={false} day={day} />}
          <Field name={again ? 'From' : 'From, if it has a time'}><input name="from" type="time" defaultValue={span?.from} /></Field>
          <Field name="Until"><input name="to" type="time" defaultValue={span?.to} /></Field>
        </>}
      </div>
      {wrong && <p className="alarm" role="alert">{wrong}</p>}
      <div className="actions"><Button look="main" type="submit" disabled={busy}>{yes ?? (kind === 'later' ? 'Put it down' : 'Put it in my plan')}</Button><Button onClick={onClose}>Leave it</Button></div>
    </form>
  );
}
