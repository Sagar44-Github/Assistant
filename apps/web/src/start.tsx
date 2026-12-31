import { dayFrom, hhmm, isReading, type Letter, type Me, minuteOf, type Plan, usualProblem } from '@app/domain';
import { Button, Page, Row, Sheet } from '@app/ui';
import { useQuery } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { api } from './api.ts';
import type { Send } from './changes.ts';
import { go, install, remember, stored, useInstalled, useStored } from './device.ts';
import { how } from './inbox.tsx';
import { type Common, CALLS, Offline, said, useCalls, useSwitchCalls } from './pages.tsx';
import { calls } from './push.ts';
import { sound } from './sound.ts';

// The first start: a dark building. Every step you finish lights a floor. Nothing has to be done, and all of it can be done later.

const ALL = [
  ['sign', 'Sign in', 'This building is yours', 'It is dark and empty. In a few minutes there is light in it.'],
  ['day', 'Your day', 'How does a day of yours look?', 'I only plan into the hours that are really free.'],
  ['order', 'What comes first', 'What comes first when time runs short?', 'Move the lines up or down. You can change this whenever you want.'],
  ['table', 'Your timetable', 'Do you have a timetable?', 'A photo is enough. I read it, you check it, and I plan around your classes.'],
  ['mind', 'What is on your mind', 'What is on your mind?', 'Write it the way it comes, or take a photo of it. I turn it into a plan, and you see it first.'],
  ['push', 'Calls and home screen', 'May I call you?', 'In the morning what is on, during the day when something has to end, in the evening how it went.'],
] as const;
export type Step = (typeof ALL)[number][0];
const COUNT = ['No floor has', 'One floor has', 'Two floors have', 'Three floors have', 'Four floors have', 'Five floors have'];

/** What only this phone knows: how far the guide was, that there is no timetable, and that it should not be shown any more */
type Kept = { at: number; none?: boolean; over?: boolean };
const kept = (s: string | null): Kept | null => { try { const k = JSON.parse(s ?? 'null') as Kept | null; return k && typeof k.at === 'number' ? k : null; } catch { return null; } };
const keep = (k: Partial<Kept>) => remember('first', JSON.stringify({ at: 0, ...kept(stored('first')), ...k }));
/** Somebody who never was here: nothing in the plan, no routine, and the guide was never open on this phone */
export const isNew = (plan: Plan) => !plan.items.length && !plan.routine && !kept(stored('first'));

/** The steps that are done. Nearly all of them are seen in the plan itself. */
export function useSteps(signedIn: boolean, plan: Plan | undefined): { steps: Step[]; /** Still worth a line on Today */ open: boolean } {
  const here = kept(useStored('first')), devices = useQuery({ queryKey: ['devices'], queryFn: api.devices, enabled: signedIn }), push = useQuery({ queryKey: ['calls', devices.data?.map((d) => d.id)], queryFn: () => calls(devices.data ?? []), enabled: !!devices.data });
  if (!signedIn) return { steps: [], open: false };
  const is: Record<Step, boolean> = { sign: true, day: !!plan?.routine, order: !!plan?.ordered, table: !!here?.none || !!plan?.items.some((i) => i.weekdays), mind: !!plan?.items.some((i) => !i.weekdays), push: push.data === 'on' }, steps = ALL.map(([s]) => s).filter((s) => is[s]);
  return { steps, open: !here?.over && steps.length < ALL.length };
}

type Props = Common & { me: Me; steps: Step[]; plan: Plan | undefined; letters: Letter[]; send: Send; onThrow(): void };
export function Start({ me, steps, plan, letters, send, onThrow, onHole, say }: Props) {
  const has = (s: Step) => steps.includes(s), after = (n: number) => { const i = ALL.findIndex(([s], k) => k >= n && !has(s)); return i < 0 ? null : i; };
  const [at, turn] = useState<number | null>(() => { const k = kept(stored('first')); return k ? (k.at > 5 ? null : after(k.at)) : 0; }), full = steps.length === ALL.length;
  const to = (n: number) => { const i = n > 5 ? null : after(n); keep({ at: i ?? 6 }); turn(i); }, home = () => { keep({ at: 6 }); go('/today'); }, look = () => { keep({ at: 1 }); go('/today'); };
  if (at === null) return (
    <Page look="bare" onHole={onHole} head={<><h1>{full ? 'All six floors have light' : 'Getting started'}</h1><p className="small">{full ? 'The building is yours.' : `${COUNT[steps.length]} light. Do the rest whenever you want.`}</p><Offline /></>}>
      <ul className="list">{ALL.map(([s, name], i) => <Row key={s} name={name} note={s === 'sign' ? `Done, ${me.email}` : has(s) ? 'Done' : 'Still dark'} done={has(s)} {...(!has(s) && { onOpen: () => { keep({ at: i }); turn(i); } })} />)}</ul>
      <div className="actions"><Button look="main" onClick={home}>To your building</Button>{!full && <Button onClick={() => { keep({ over: true }); home(); }}>Do not show this again</Button>}</div>
    </Page>
  );
  const [step, , title, text] = ALL[at]!, later = <Button onClick={() => to(at + 1)}>Later</Button>, next = () => { sound('switch'); to(at + 1); }, done = has(step);
  return (
    <Page look="bare" onHole={onHole} head={<><p className="date">{at + 1} of 6</p><h1>{title}</h1><p className="small">{text}</p><Offline /></>}>
      {done || !plan ? <div className="actions"><Button look="main" onClick={() => to(at + 1)}>Go on</Button>{step === 'sign' && plan?.tour && <Button onClick={look}>Look around first</Button>}</div>
        : step === 'day' ? <Day send={send} say={say} onDone={next} later={later} />
        : step === 'order' ? <Order plan={plan} send={send} say={say} onDone={next} later={later} />
        : step === 'push' ? <Ring me={me} say={say} onDone={next} later={later} />
        : <>
          {letters.length > 0 && <ul className="list">{letters.map((l) => <Row key={l.id} name={l.name} note={how(l).words} tone="lamp" {...(!isReading(l) && { onOpen: () => go(`/inbox/${l.id}`) })} />)}</ul>}
          <div className="actions"><Button look="main" onClick={onThrow}>{step === 'table' ? 'Photo or file' : 'Throw it in'}</Button>{step === 'table' && <Button onClick={() => { keep({ none: true }); next(); }}>I have none</Button>}{later}</div>
        </>}
      <div className="six" aria-hidden="true">{ALL.map(([s], i) => <i key={s} className={`${has(s) ? 'on' : ''} ${i === at ? 'me' : ''}`} />)}</div>
    </Page>
  );
}

type Part = Pick<Common, 'say'> & { send: Send; onDone(): void; later: React.ReactNode };
/** Getting up and going to sleep are enough to begin with. The meals follow them. */
function Day({ send, say, onDone, later }: Part) {
  const [wrong, tell] = useState(''), [busy, wait] = useState(false);
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget), of = (k: string) => { const n = minuteOf(String(f.get(`${k}-sleep`))); return dayFrom(minuteOf(String(f.get(`${k}-wake`))), n < 720 ? n + 1440 : n); }, week = of('week'), weekend = of('weekend'), bad = usualProblem(week) ?? usualProblem(weekend);
    if (bad) return tell(bad);
    wait(true);
    void send({ op: 'routine.set', part: 'week', day: week }, { op: 'routine.set', part: 'weekend', day: weekend }).then((ok) => { if (ok) onDone(); }).catch((x) => say(said(x))).finally(() => wait(false));
  };
  return (
    <form className="form" onSubmit={save}>
      {([['week', 'Monday to Friday', 420, 1380], ['weekend', 'At the weekend', 510, 1410]] as const).map(([k, name, wake, sleep]) => <fieldset key={k} className="pair"><legend>{name}</legend>
        <label className="field"><span>I get up</span><input type="time" name={`${k}-wake`} required defaultValue={hhmm(wake)} /></label><label className="field"><span>I go to sleep</span><input type="time" name={`${k}-sleep`} required defaultValue={hhmm(sleep % 1440)} /></label></fieldset>)}
      <p className={wrong ? 'alarm' : 'small'} role={wrong ? 'alert' : undefined}>{wrong || 'Meals, sport and everything else you add later under Routine.'}</p>
      <div className="actions"><Button look="main" type="submit" disabled={busy}>That is my day</Button>{later}</div>
    </form>
  );
}
function Order({ plan, send, say, onDone, later }: Part & { plan: Plan }) {
  const [list, put] = useState(plan.areas), up = (i: number, by: number) => { const l = [...list]; [l[i], l[i + by]] = [l[i + by]!, l[i]!]; sound('letter'); put(l); };
  return (
    <>
      <ol className="mini">{list.map((a, i) => <li key={a}><b>{a}</b><Button disabled={!i} aria-label={`${a}, one up`} onClick={() => up(i, -1)}>Up</Button><Button disabled={i === list.length - 1} aria-label={`${a}, one down`} onClick={() => up(i, 1)}>Down</Button></li>)}</ol>
      <div className="actions"><Button look="main" onClick={() => void send({ op: 'areas.set', areas: list }).then((ok) => { if (ok) onDone(); }).catch((e) => say(said(e)))}>Like this</Button>{later}</div>
    </>
  );
}
function Ring({ me, say, onDone, later }: Pick<Part, 'say' | 'onDone' | 'later'> & { me: Me }) {
  const { devices, state } = useCalls(), turn = useSwitchCalls(me, devices, state, say), home = useInstalled(), [show, tell] = useState(false);
  return (
    <>
      {!home && <ul className="list"><Row name="Put it on your home screen" note="Then it opens like an app, and calls arrive for sure" onOpen={() => void install().then((asked) => { if (!asked) tell(true); })} /></ul>}
      {state && state !== 'off' && state !== 'on' && <p className="alarm">{CALLS[state]}.</p>}
      <div className="actions">{state === 'off' && <Button look="main" disabled={turn.isPending} onClick={() => turn.mutate(undefined, { onSuccess: onDone })}>Yes, call me</Button>}{later}</div>
      <Sheet title="Put it on your home screen" open={show} onClose={() => tell(false)}><p>Open this page in Chrome on your phone, open the menu at the top right, and choose “Add to home screen”.</p><Button data-first="" onClick={() => tell(false)}>Good</Button></Sheet>
    </>
  );
}
