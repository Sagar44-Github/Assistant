import { type Device, freshWords, type Health, limitWords, type Limits, type Me, mins, paceWords, type Plan, type TestReminder } from '@app/domain';
import { Button, Field, type Hole, Page, Row, Sheet } from '@app/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Visit } from '@app/ui/stage';
import { type ReactNode, useRef, useState } from 'react';
import { ApiError, api } from './api.ts';
import { fuse, useBoard } from './board.ts';
import { type Effects, go, remember, useOnline, useStored } from './device.ts';
import { sound } from './sound.ts';
import { broken, FileRoomSheet, roomNote, useFileRoom } from './store.tsx';
import type { Send } from './changes.ts';
import { type Calls, callMe, calls, stayQuiet } from './push.ts';
import { useCallList, useCallRows } from './rhythm.tsx';
import { GoogleCalendar, useCalendar } from './gcal.tsx';
import { Weather, useWeather } from './weather.tsx';
import { useWhatsapp, Whatsapp } from './whatsapp.tsx';
import { Write } from './one.tsx';
import { useWrong, WrongList } from './wrong.tsx';

export type Say = (text: string, action?: readonly [string, () => void]) => void;
export type Common = { onHole(hole: Hole): void; say: Say };
export const hello = (now: number) => (now < 300 ? 'Good evening' : now < 720 ? 'Good morning' : now < 1050 ? 'Good afternoon' : 'Good evening');
export const Offline = () => (useOnline() ? null : <p className="small lamp">You are offline. I show what I knew last.</p>);

/** What went wrong, in words that say what to do. */
export const said = (e: unknown) => ({
  OFFLINE: 'I cannot reach the building right now. Try it again in a moment.', RATE_LIMITED: 'That was a few times too often. Wait a minute, then try again.',
  NOT_ALLOWED: 'This building is private, and this account has no key. Ask the owner, or take another account.', SIGN_IN_FAILED: 'The sign-in did not work. Nothing happened. Please try again.',
}[e instanceof ApiError ? e.code : String(e)] ?? (e instanceof ApiError ? e.detail : undefined) ?? 'Something went wrong on my side. Nothing was changed.');

// ---------- reminders on this phone ----------
export const useCalls = () => {
  const devices = useQuery({ queryKey: ['devices'], queryFn: api.devices });
  const state = useQuery({ queryKey: ['calls', devices.data?.map((d) => d.id)], queryFn: () => calls(devices.data ?? []), enabled: !!devices.data });
  return { devices: devices.data ?? [], state: state.data };
};
export const CALLS: Record<Calls, string> = { on: 'On', off: 'Off. I stay silent', blocked: 'Blocked by the browser', impossible: 'This browser cannot do it' };
export function useSwitchCalls(me: Me, devices: Device[], state: Calls | undefined, say: Say) {
  const q = useQueryClient();
  return useMutation({
    mutationFn: async () => (state === 'on' ? (await stayQuiet(devices), 'off' as const) : callMe(me.pushKey)),
    onSuccess: (now) => { void q.invalidateQueries({ queryKey: ['devices'] }); say({ on: 'I may call you on this phone now.', off: state === 'on' ? 'I do not call you on this phone any more.' : 'I stay silent. You can change it any time.', blocked: 'The browser blocks it. Open its settings for this page and allow notifications.', impossible: 'This browser cannot do it. Open the app in Chrome on your phone.' }[now]); },
    onError: (e) => say(said(e)),
  });
}

// ---------- the door ----------
export const SignIn = ({ now, problem, waits, onHole }: { now: number; problem: string | null; /** Something lies on this phone */ waits: boolean; onHole(hole: Hole): void }) => (
  <Page look="bare" onHole={onHole} head={problem === 'NOT_ALLOWED' ? <><h1>This building is by invitation</h1><p className="small" role="alert">Your Google account has no key here yet. Only the owner can make one. Was it the wrong account? Then take another one.</p></> : <><h1>{hello(now)}</h1><p className="small">This building is private. Come in with your key.</p></>}>
    {problem && problem !== 'NOT_ALLOWED' && <p className="alarm" role="alert">{said(problem)}</p>}
    {waits && <p>What you shared is safe on this phone. Sign in, and I read it.</p>}
    <div className="actions"><a className="button main" href="/v1/auth/google/start">{problem === 'NOT_ALLOWED' ? 'Take another account' : 'Sign in with Google'}</a><a className="button" href="/welcome">What is Latewindow?</a></div>
  </Page>
);
export const Nobody = ({ onAgain, onHole }: { onAgain?(): void; onHole(hole: Hole): void }) => (
  <Page look="bare" onHole={onHole} head={onAgain ? <><h1>No connection</h1><p className="small">I need the internet once to know who you are.</p></> : <h1>One moment</h1>}>
    {onAgain && <Button look="main" onClick={onAgain}>Try again</Button>}
  </Page>
);

// ---------- settings ----------
export const EFFECTS: [Effects, string, string][] = [['full', 'Full', 'Everything moves'], ['light', 'Light', 'The building stands still, changes fade'], ['off', 'Off', 'Only words, nothing is missing']];
export const Choose = <T extends string>({ list, chosen, onChoose }: { list: [T, string, string][]; chosen?: T; onChoose(v: T): void }) => <ul className="list">{list.map(([v, name, note]) => <Row key={v} name={name} note={note} current={v === chosen} onOpen={() => onChoose(v)} />)}</ul>;

function ago(iso: string | null | undefined, never: string) {
  if (!iso) return never;
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000)), [n, unit] = s < 90 ? [s, 'second'] : s < 5400 ? [Math.round(s / 60), 'minute'] : s < 129_600 ? [Math.round(s / 3600), 'hour'] : [Math.round(s / 86_400), 'day'];
  return `${n} ${unit}${n === 1 ? '' : 's'} ago`;
}
const old = (iso: string | null | undefined, minutes: number) => !iso || Date.now() - Date.parse(iso) > minutes * 60_000;
function test(t: TestReminder | null | undefined): [string, 'alarm'?] {
  if (!t) return ['One line in a minute, to see that it arrives'];
  if (t.status === 'pending' || t.status === 'sending') return ['On its way. Close the app and switch the screen off.'];
  if (t.status === 'sent') return [`The last one left ${ago(t.sentAt, '')}`];
  return [{ TOO_OLD: 'The last one came too late, so I did not send it.', NO_DEVICE: 'No phone is registered. Switch messages on first.', REFUSED: 'The phone does not take my messages any more. Switch them off and on again.' }[t.error ?? ''] ?? 'The last one did not get out.', 'alarm'];
}

export function Settings({ me, plan, send: save, effects, onEffects, onSignedOut, say, onHole, onVisit }: Common & { onVisit(v: Visit | null): void; me: Me; plan: Plan | undefined; send: Send; effects: Effects; onEffects(v: Effects): void; onSignedOut(): void }) {
  const [open, ask] = useState<'effects' | 'out' | 'clock' | 'copy' | 'limit' | 'fresh' | 'size' | 'files' | 'all' | 'gone' | 'wrong' | 'whatsapp' | 'gcal' | 'pace' | 'city' | null>(null), board = useRef<HTMLDivElement>(null), loud = useStored('sound') === 'on', shake = useStored('vibration') === 'on', { devices, state } = useCalls(), turn = useSwitchCalls(me, devices, state, say), q = useQueryClient();
  const health = useQuery({ queryKey: ['health'], queryFn: api.health }), h: Health | undefined = health.data, files = useFileRoom(), homeless = broken(files.data);
  // asks again only while a test is on its way: every question costs a little of the free traffic
  const last = useQuery({ queryKey: ['test'], queryFn: api.lastTest, refetchInterval: (r) => (['pending', 'sending'].includes(r.state.data?.status ?? '') ? 10_000 : false) });
  const send = useMutation({ mutationFn: () => api.test(60), onSuccess: (t) => { q.setQueryData(['test'], t); say('It comes in one minute. Close the app and switch the screen off.'); }, onError: (e) => say(said(e)) });
  const out = useMutation({ mutationFn: async () => { await stayQuiet(devices).catch(() => {}); await api.signOut(); }, onSuccess: onSignedOut, onError: (e) => { ask(null); say(said(e)); } });
  const gone = useMutation({ mutationFn: async () => { await api.leave(); await stayQuiet(devices).catch(() => {}); }, onSuccess: onSignedOut, onError: (e) => { ask(null); say(said(e)); } }), [typed, type] = useState('');
  const { rows, sheet } = useCallRows(plan, save, say), week = useCallList().data, wrong = useWrong().data, forward = useWhatsapp().data, cal = useCalendar().data, sky = useWeather(!!plan, plan?.city ?? null).data;
  const [words, tone] = test(last.data), late = !!h && old(h.lastTick, 3), stale = !!h?.lastBackup && old(h.lastBackup, 2 * 1440), full = !!h && h.size > 400e6, close = () => ask(null), part = (s: string): ReactNode => <li className="part"><h2>{s}</h2></li>, turnOn = (what: 'sound' | 'vibration', on: boolean) => { remember(what, on ? 'on' : null); sound('bell'); };
  useBoard(board, String(!!plan), onVisit, (rows, rest) => ({ at: 'settings', ...rest, rows: rows.map(({ data: d, ...r }) => ({ ...r, fix: d['fix'] as 'dial', on: Number(d['on']), ...(d['n'] && { n: Number(d['n']) }), bad: 'bad' in d, red: 'red' in d })) }), (r) => [r.left + 58, r.top + r.height / 2]);
  return (
    <Page look="board" onHole={onHole} head={<><h1>Settings</h1><p className="small">{late || stale || full || homeless ? <span className="alarm">Something needs a look.</span> : h ? 'All lamps are fine.' : health.isError ? said(health.error) : 'One moment'}</p><Offline /></>}>
      <div ref={board} className="keys fuses"><ul className="list">
        {part('The building')}
        <Row mark={fuse('effects', 'dial', EFFECTS.findIndex((e) => e[0] === effects), { n: 3 })} name="Effects" note={EFFECTS.find((e) => e[0] === effects)![1]} onOpen={() => ask('effects')} />
        {plan && <Row mark={fuse('city', 'switch', !!plan.city)} name="Weather outside" note={plan.city ? `${plan.city.name}. ${sky?.words ?? 'Not known right now, so it rains a little'}` : 'Made up. Name your city, and its weather is outside the window'} onOpen={() => ask('city')} />}
        <Row mark={fuse('sound', 'switch', loud)} name="Sound" note={loud ? 'On. Rain, switches, cases' : 'Off'} on={loud} onOpen={() => turnOn('sound', !loud)} />
        <Row mark={fuse('shake', 'switch', shake)} name="Vibration" note={shake ? 'On, where the phone can do it' : 'Off'} on={shake} onOpen={() => turnOn('vibration', !shake)} />
        {part('When I may call you')}
        <Row mark={fuse('push', 'switch', state === 'on')} name="Messages on this phone" note={state ? CALLS[state] : 'One moment'} on={state === 'on'} disabled={!state || turn.isPending} onOpen={() => turn.mutate()} />
        <Row mark={fuse('test', 'push')} name="Send me a test" note={words} {...(tone && { tone })} disabled={send.isPending || state !== 'on'} onOpen={() => send.mutate()} />
        {rows}
        {plan && <>{part('Your days')}
        <Row mark={fuse('days', 'push')} name="Your usual day" note="Sleep, meals, classes" onOpen={() => go('/routine')} />
        <Row mark={fuse('gcal', 'lamp', !!cal?.linked, { bad: cal?.state === 'gone' })} name="Google Calendar" note={cal?.state === 'gone' ? 'The address does not work any more. Paste the new one' : cal?.linked ? `${cal.count} things from it. Looked at ${ago(cal.at!, '')}` : 'Not connected. I can read it and plan around it'} {...(cal?.state === 'gone' && { tone: 'alarm' as const })} onOpen={() => ask('gcal')} />
        <Row mark={fuse('limit', 'gauge', Math.min(1, plan.capacity / 600))} name="Your limit for a day" note={plan.limits ? limitWords(null, plan.limits) : `As much as fits. Today ${mins(plan.capacity)}`} onOpen={() => ask('limit')} />
        <Row mark={fuse('pace', 'gauge', Math.min(1, (plan.pace[0]?.times ?? 1) / 2))} name="How long things take you" note={plan.pace[0] ? paceWords(plan.pace[0].times) : 'I learn it when you correct my guesses'} onOpen={() => ask('pace')} />
        <Row mark={fuse('times', 'switch', plan.times)} name="Times to finish by" note={plan.times ? 'On. Every task says when it should be done' : 'Off. Only how long it takes. You choose when'} on={plan.times} onOpen={() => void save({ op: 'times.set', show: !plan.times }).catch((e) => say(said(e)))} />
        <Row mark={fuse('fresh', 'switch', !!plan.fresh)} name="When your head is fresh" note={plan.fresh ? `${freshWords(plan.fresh)}. Hard work goes there` : 'You did not say. Hard work can be at any time'} onOpen={() => ask('fresh')} />
        <Row mark={fuse('ontop', 'switch', plan.onTop)} name="Missed work goes on top" note={plan.onTop ? 'On. The next day takes it, even when it is full' : 'Off. It goes to a day with more room'} on={plan.onTop} onOpen={() => void save({ op: 'missed.set', top: !plan.onTop }).catch((e) => say(said(e)))} />
        <Row mark={fuse('prio', 'push')} name="What comes first" note={plan.areas.join(', ')} onOpen={() => go('/priorities')} /></>}
        {plan && <>{part('Your letters')}
        {forward?.on && <Row mark={fuse('whatsapp', 'lamp', forward.connected)} name="Forward from WhatsApp" note={forward.connected ? 'Connected. What you forward lands in your Inbox' : 'Not connected yet'} onOpen={() => ask('whatsapp')} />}
        <Row mark={fuse('keep', 'switch', plan.keep)} name="Keep the words of my letters" note={plan.keep ? 'On. They lie at the end of all folders' : 'Off. They go a day after you sorted them'} on={plan.keep} onOpen={() => void save({ op: 'letters.keep', keep: !plan.keep }).catch((e) => say(said(e)))} /></>}
        {part('Is everything all right?')}
        <Row mark={fuse('week', 'lamp', !!week, { bad: !!week && week.onTime < week.sent * 0.9 })} name="Messages of the last week" note={week ? (week.sent ? `${week.onTime} of ${week.sent} came on time` : 'None yet') : 'I do not know'} {...(!!week && week.onTime < week.sent * 0.9 && { tone: 'alarm' as const })} onOpen={() => go('/calls')} />
        <Row mark={fuse('clock', 'lamp', !!h, { bad: late })} name="Clock of the building" note={h ? `Ran ${ago(h.lastTick, 'never')}` : 'I do not know'} {...(late && { tone: 'alarm' as const })} onOpen={() => ask('clock')} />
        <Row mark={fuse('copy', 'lamp', !!h?.lastBackup, { bad: stale })} name="Last copy of everything" note={h ? ago(h.lastBackup, 'None yet') : 'I do not know'} {...(stale && { tone: 'alarm' as const })} onOpen={() => ask('copy')} />
        <Row mark={fuse('size', 'lamp', !!h, { bad: full })} name="Room in the building" note={h ? `${Math.round(h.size / 1e6)} of 500 MB used, ${h.asked} questions to the AI today` : 'I do not know'} {...(full && { tone: 'alarm' as const })} onOpen={() => ask('size')} />
        <Row mark={fuse('files', 'lamp', !!files.data, { bad: homeless })} name="Place for photos and files" note={files.isPending ? 'One moment' : roomNote(files.data)} {...(homeless && { tone: 'alarm' as const })} onOpen={() => ask('files')} />
        <Row mark={fuse('wrong', 'push')} name="What was wrong" note={wrong ? (wrong.length ? `${wrong.length} noted, to give to Claude` : 'Nothing noted') : 'I do not know'} onOpen={() => ask('wrong')} />
        {part('You')}
        <Row mark={fuse('all', 'push')} name="Take everything with you" note="Your plan, your talk, your papers, as one file" onOpen={() => ask('all')} />
        <Row mark={fuse('start', 'push')} name="Getting started" note="Six steps" onOpen={() => go('/start')} />
        <Row mark={fuse('tour', 'push')} name="Show me around" note="The tour, six short stops" onOpen={() => { remember('tour', '0'); go('/today'); }} />
        <Row mark={fuse('out', 'push', 0, { red: true })} name="Sign out" note={me.email} onOpen={() => ask('out')} />
        <Row mark={fuse('gone', 'push', 0, { red: true })} name="Delete my account" note="Everything, for good" onOpen={() => { type(''); ask('gone'); }} />
      </ul></div>
      {sheet}
      <Sheet title="Effects" open={open === 'effects'} onClose={close}><Choose list={EFFECTS} chosen={effects} onChoose={(v) => { onEffects(v); close(); say(`Effects: ${EFFECTS.find((e) => e[0] === v)![1].toLowerCase()}.`); }} /><Button onClick={close}>Cancel</Button></Sheet>
      <Sheet title="How much work may a day hold?" open={open === 'limit'} onClose={close}>{plan && <DayLimits plan={plan} onLeave={close} onSave={(limits) => { close(); void save({ op: 'limits.set', limits }).catch((e) => say(said(e))); }} />}</Sheet>
      <Sheet title="When is your head fresh?" open={open === 'fresh'} onClose={close}>{plan && <Write onLeave={close} onSave={(f) => { const from = String(f.get('from')), to = String(f.get('to')); if (!from || !to || from === to) return 'Give it a start and an end.'; close(); void save({ op: 'fresh.set', fresh: { from, to } }).catch((e) => say(said(e))); }}><p className="small">Hard work is finished in this time, as much of it as fits. Easy things take the rest of the day. On the page of a task you can say if it is hard.</p><div className="fields"><Field name="From"><input name="from" type="time" data-first="" defaultValue={plan.fresh?.from ?? '09:00'} /></Field><Field name="Until"><input name="to" type="time" defaultValue={plan.fresh?.to ?? '12:00'} /></Field></div></Write>}{plan?.fresh && <Button onClick={() => { close(); void save({ op: 'fresh.set', fresh: null }).catch((e) => say(said(e))); }}>No special time</Button>}</Sheet>
      <Sheet title="How long things take you" open={open === 'pace'} onClose={close}><p>I compare my first guess with what you made of it. Only my guesses follow your pace, never a number you gave me.</p>{plan?.pace.map((p) => <p key={p.area ?? ''}><b>{p.area ?? 'Everything together'}</b><br />{paceWords(p.times)}, from {p.n} {p.n === 1 ? 'thing' : 'things'}.</p>)}<p className="small">After something is done you can open it and say how long it really took.</p><Button data-first="" onClick={close}>Good</Button></Sheet>
      <Sheet title="The clock" open={open === 'clock'} onClose={close}><p>Once a minute something looks at your day and rings the bell in time. {late ? 'It has not run for a while, so reminders can come late.' : `It ran ${ago(h?.lastTick, 'never')}.`}</p><Button data-first="" onClick={close}>Good</Button></Sheet>
      <Sheet title="The copy" open={open === 'copy'} onClose={close}><p>Every night a full copy is made, locked with your password, and kept for 14 days. {h?.lastBackup ? `The last one was made ${ago(h.lastBackup, '')}.${stale ? ' That is too long ago. Look at “Backup” on GitHub.' : ''}` : 'There is none yet.'}</p><Button data-first="" onClick={close}>Good</Button></Sheet>
      <Sheet title="Place for photos and files" open={open === 'files'} onClose={close}><FileRoomSheet room={files.data} busy={files.isFetching} onAgain={() => void files.refetch()} onClose={close} /></Sheet>
      <Sheet title="Room in the building" open={open === 'size'} onClose={close}><p>{full ? 'The database is nearly full. Take everything with you as a file, and tell the person who runs the building.' : 'There is enough room. What nobody needs any more goes by itself: old messages after two weeks, old changes after a month.'}</p><p className="small">Your papers have their own room, 1 GB. You see it under Folders.</p><Button data-first="" onClick={close}>Good</Button></Sheet>
      <Whatsapp open={open === 'whatsapp'} onClose={close} say={say} />
      {plan && <Weather open={open === 'city'} onClose={close} plan={plan} save={save} say={say} />}
      <GoogleCalendar open={open === 'gcal'} onClose={close} say={say} />
      <WrongList open={open === 'wrong'} onClose={close} say={say} />
      <Sheet title="Take everything with you" open={open === 'all'} onClose={close}><p>You get one zip file with all that I know about you, and your papers in their folders. Keep it safe, it is not locked.</p><div className="actions"><a className="button main" href="/v1/export" download="latewindow.zip" onClick={close}>Get the file</a><Button data-first="" onClick={close}>Not now</Button></div></Sheet>
      <Sheet title="Delete my account?" open={open === 'gone'} onClose={close}><form className="form" onSubmit={(e) => { e.preventDefault(); if (typed.trim().toLowerCase() === 'delete') gone.mutate(); }}><p>Your plan, your talk, your folders and your papers are gone at once, on every device. Nobody can bring them back. In the locked copies they stay for up to 14 days.</p><Field name="Type “delete” if you are sure"><input data-first="" autoComplete="off" autoCapitalize="none" value={typed} onChange={(e) => type(e.target.value)} /></Field><div className="actions"><Button look="danger" type="submit" disabled={gone.isPending || typed.trim().toLowerCase() !== 'delete'}>Delete everything</Button><Button onClick={close}>Keep it</Button></div></form></Sheet>
      <Sheet title="Sign out on this phone?" open={open === 'out'} onClose={close}><p>Your plan stays safe. I do not call you here any more. You need your Google account to come back.</p><div className="actions"><Button look="main" disabled={out.isPending} onClick={() => out.mutate()}>Sign out</Button><Button data-first="" onClick={close}>Stay</Button></div></Sheet>
    </Page>
  );
}

/** The brass line, day by day. Without a number a day holds as much as fits. */
function DayLimits({ plan, onSave, onLeave }: { plan: Plan; onSave(l: Limits | null): void; onLeave(): void }) {
  const [all, set] = useState<Limits>(plan.limits ?? Array<null>(7).fill(null)), today = new Date(plan.day).getUTCDay();
  const step = (d: number, by: number) => { sound('tap'); set(all.map((v, i) => { if (i !== d) return v; const next = v === null ? Math.floor((plan.caps[(d - today + 7) % 7] ?? 0) / 30) * 30 : v + by; return next > 720 ? null : Math.max(0, next); })); };
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); onSave(all.every((v) => v === null) ? null : all); }}>
      <p className="small">This is the brass line on your building. I never plan more than really fits.</p>
      <ul className="limits">{[1, 2, 3, 4, 5, 6, 0].map((d) => { const v = all[d]!, name = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d]!; return <li key={d}><span>{name}</span><Button aria-label={`${name}, less`} disabled={v === 0} onClick={() => step(d, -30)}>Less</Button><b aria-live="polite">{v === null ? 'as it fits' : v ? mins(v) : 'free'}</b><Button aria-label={`${name}, more`} disabled={v === null} onClick={() => step(d, 30)}>More</Button></li>; })}</ul>
      <div className="actions"><Button look="main" type="submit">Save it</Button><Button data-first="" onClick={onLeave}>Leave it</Button></div>
    </form>
  );
}
