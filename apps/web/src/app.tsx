import { type Letter, Me } from '@app/domain';
import { Button, Bar, type Hole, type Message, type Place, Sheet, Toast } from '@app/ui';
import type { Day, Visit } from '@app/ui/stage';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type MouseEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { ApiError, api } from './api.ts';
import { Focus } from './focus.tsx';
import { Garden, usePlants } from './garden.tsx';
import { Missed } from './gone.tsx';
import { Review } from './review.tsx';
import { Work } from './work.tsx';
import { useChange, usePlan, useTicks } from './changes.ts';
import { Dump } from './dump.tsx';
import { Talk } from './chat.tsx';
import { Folders } from './folders.tsx';
import { Search } from './search.tsx';
import { isNew, Start, type Step, useSteps } from './start.tsx';
import { Full } from './full.tsx';
import { Life } from './life.tsx';
import { type Effects, forget, go, lastUser, useEffects, useMinutes, useOnline, usePath, useStored, remember, stored } from './device.ts';
import { STOPS, Tour } from './tour.tsx';
import { how, Inbox, OneLetter, toSort, useInbox } from './inbox.tsx';
import { Later } from './later.tsx';
import { Month } from './month.tsx';
import { Net } from './net.tsx';
import { Choose, EFFECTS, Nobody, Settings, SignIn } from './pages.tsx';
import { type Eye, Picture } from './picture.tsx';
import { Priorities } from './prio.tsx';
import { Routine } from './routine.tsx';
import { Board, Evening, Morning } from './rhythm.tsx';
import { One } from './one.tsx';
import { sound, useRain } from './sound.ts';
import { useWeather } from './weather.tsx';
import { useOutbox } from './share.ts';
import { Try } from './try.tsx';
import { building, type Slip, ThrowIn, Today } from './today.tsx';
import { Week } from './week.tsx';
import { Why } from './why.tsx';

// A place gets its sign when it is built, so nothing leads nowhere
const PLACES: Place[] = [{ href: '/today', name: 'Today', icon: 'today' }, { href: '/week', name: 'Week', icon: 'week' }, { href: '/chat', name: 'Chat', icon: 'chat' }, { href: '/folders', name: 'Folders', icon: 'folders' }], MORE: Place[] = [{ href: '/search', name: 'Search', icon: 'search' }, { href: '/inbox', name: 'Inbox', icon: 'inbox' }, { href: '/priorities', name: 'Priorities', icon: 'prio' }, { href: '/later', name: 'No date yet', icon: 'later' }, { href: '/routine', name: 'Routine', icon: 'routine' }, { href: '/calls', name: 'Notifications', icon: 'log' }, { href: '/settings', name: 'Settings', icon: 'set' }], FIRST: Place = { href: '/start', name: 'Getting started', icon: 'start' };
const NAMES: Record<string, string> = { '/today': 'Today', '/today/full': 'Too full', '/why': 'Why today', '/week': 'Week', '/settings': 'Settings', '/start': 'Getting started', '/routine': 'Routine', '/morning': 'Good morning', '/evening': 'Good night', '/calls': 'Notifications', '/priorities': 'Priorities', '/later': 'No date yet', '/month': 'Month', '/inbox': 'Inbox', '/share': 'Inbox', '/chat': 'Chat', '/folders': 'Folders', '/search': 'Search', '/work': 'All work', '/try': 'What if', '/finished': 'What you have finished', '/missed': 'What you missed', '/review': 'Your week' };
/** Where the search can lead to */
const WAYS = Object.entries(NAMES).filter(([p]) => !['/today/full', '/start', '/morning', '/evening', '/share', '/search'].includes(p)).map(([href, name]) => ({ href, name }));
const ROOMS: Record<Step, string> = { sign: 'desk', day: 'sport', order: 'sort', table: 'board', mind: 'write', push: 'call' };
const known = Me.safeParse(lastUser.read());
const PASTE = new URLSearchParams(location.search).has('paste'); // "Paste what I copied", held on the icon of the app
if (PASTE) history.replaceState(null, '', location.pathname);
const NONE: Letter[] = []; // always the same one: a new list on every drawing would make the table draw again, without an end

export function App() {
  const path = usePath(), now = useMinutes(), online = useOnline(), { effects, asks, choose } = useEffects(), q = useQueryClient();
  const [hole, setHole] = useState<Hole | null>(null), [flat, setFlat] = useState(false), [message, setMessage] = useState<Message | null>(() => (new URLSearchParams(location.search).has('missed') ? { id: 0, text: 'That did not arrive here. Share it once more, now it works.', stay: true } : null)), [problem] = useState(() => new URLSearchParams(location.search).get('problem'));
  const say = useCallback((text: string, action?: readonly [string, () => void], stay = false) => setMessage({ id: Date.now(), text, ...(action && { action }), stay }), []);

  // Who is here? The last answer counts until the server says something else, so the app opens at once and without a connection.
  const user = useQuery({ queryKey: ['me'], queryFn: api.me, ...(known.success && { initialData: known.data, initialDataUpdatedAt: 0 }) });
  const refused = user.error instanceof ApiError && user.error.code === 'UNAUTHENTICATED', me = refused ? undefined : user.data;
  useEffect(() => { if (me) { lastUser.write(me); remember('been', 'yes'); } else if (refused) forget(); }, [me, refused]);
  // Somebody who never was in here sees the landing page first. On the home screen, or with a letter in the hand, it is always the door.
  const door = known.success || stored('been') || matchMedia('(display-mode: standalone)').matches || path === '/share';
  useEffect(() => { if (refused && path !== '/start') { if (door) go('/start', true); else location.replace('/welcome'); } else if (me && location.pathname !== path) go(path, true); }, [refused, me, path, door]);
  useEffect(() => { document.title = `${NAMES[path] ?? (path.startsWith('/inbox/') ? 'One letter' : path.startsWith('/folders/') ? 'One folder' : 'One thing')}, Latewindow`; }, [path]);
  // on a new page the keys and the screen reader begin at its top
  const was = useRef(path);
  useEffect(() => { if (was.current !== path) { sound('slide'); (document.querySelector<HTMLElement>('.tour') ?? document.querySelector('main'))?.focus({ preventScroll: true }); } was.current = path; }, [path]);


  const plan = usePlan(!!me), { send, agree, question } = useChange(say), focus = path.startsWith('/focus/'), thing = focus || path.startsWith('/items/') ? path.slice(7) : null, look = (id: string) => go(`/items/${id}`), limit = useRef<HTMLButtonElement>(null), [slip, fillIn] = useState<Slip | null>(null), [dump, throwIn] = useState(() => PASTE), [visit, show] = useState<Visit | null>(null), street = useRef<HTMLDivElement>(null), house = useRef<(k: number) => void>(null), cord = useRef<(dy: number | null) => void>(null), [life, change] = useState(false), tz = me?.timezone ?? 'UTC';
  // The days follow the time of this phone, also on a journey
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone, moved = !!me && user.isFetchedAfterMount && me.timezone !== zone, asked = useRef(false);
  useEffect(() => { if (moved && !asked.current) { asked.current = true; void send({ op: 'settings.update', timezone: zone }).catch(() => {}); } }, [moved, zone, send]);

  // Only words: the user wants it like that, or this device cannot draw the building
  const level: Effects = flat ? 'off' : effects;
  useEffect(() => { document.documentElement.dataset['effects'] = level; }, [level]);

  // A new version waits until you say yes
  useEffect(() => {
    let checked = Date.now();
    const update = registerSW({
      onNeedRefresh: () => say('A new version is ready.', ['Load it', () => void update(true)], true),
      onRegisteredSW: (_url, r) => document.addEventListener('visibilitychange', () => { if (!document.hidden && navigator.onLine && Date.now() - checked > 3_600_000) { checked = Date.now(); void r?.update(); } }),
    });
    const heard = ({ data: d }: MessageEvent) => {
      if (d?.type === 'GO') go(String(d.to));
      if (d?.type === 'CHANGED') void q.invalidateQueries({ queryKey: ['plan'] }); // answered in the message itself
      if (d?.type === 'RANG') { sound('bell'); void q.invalidateQueries({ queryKey: ['notifications'] }); say(`${d.title}. ${d.body}`, ['Open', () => go(String(d.url))]); }
    };
    navigator.serviceWorker?.addEventListener('message', heard);
    return () => navigator.serviceWorker?.removeEventListener('message', heard);
  }, [say, q]);

  const { steps, open: floors } = useSteps(!!me, plan.data), fresh = !!me && !!plan.data && isNew(plan.data);
  useEffect(() => { if (fresh && path === '/today') go('/start', true); }, [fresh, path]);
  // The tour begins by itself once, for somebody new, and goes on where they were. Who walks off is met at the next stop, or not at all.
  const stop = useStored('tour'), [shown, seen] = useState(false), step = stop !== null ? Math.min(Math.max(0, +stop || 0), STOPS.length - 1) : plan.data?.tour && !shown && !fresh && path === '/today' ? 0 : null, tour = step === null || !me || !plan.data ? -1 : STOPS[step]!.path === path ? step : STOPS.findIndex((s) => s.path === path);
  const toured = (all: boolean) => { seen(true); remember('tour', null); if (plan.data?.tour) void send({ op: 'hint.seen', what: 'tour' }).catch(() => undefined); if (all) go('/today'); };
  const lit = path === '/start' ? steps.join() : '';
  const plants = usePlants(!!me && path !== '/start', plan.data), sky = useWeather(!!me && path !== '/start', plan.data?.city ?? null).data ?? null, day = useMemo<Day>(() => ({ plants, sky, ...building(path === '/start' || !me ? undefined : plan.data, tz, now, !online), ...(lit && { tasks: (lit.split(',') as Step[]).map((s, i) => ({ id: s, type: 'task' as const, min: 45, scene: ROOMS[s], done: false, u: 0, by: 1200 + i })) }) }), [lit, path, me, plan.data, plants, sky, tz, now, online]);
  useRain(useStored('sound') === 'on' && (!sky || sky.rain > 0));

  // Something was read. On the table the letter opens by itself, anywhere else one line says it.
  const arrived = useCallback((l: Letter) => { sound('slide'); if (location.pathname === '/inbox' && l.status === 'found') go(`/inbox/${l.id}`); else if (!location.pathname.startsWith('/inbox')) say(`${l.name}: ${how(l).words.toLowerCase().replace(/^i /, 'I ')}.`, ['Look', () => go(`/inbox/${l.id}`)]); }, [say]);
  const { letters = NONE, sent } = useInbox(!!me, arrived), letter = path.startsWith('/inbox/') ? letters.find((l) => l.id === path.slice(7)) : undefined, pickFind = useRef<(n: number) => void>(null), paper = useRef<(id: string) => void>(null), folder = path.startsWith('/folders/') ? path.slice(9) : null, byHand = () => { throwIn(false); fillIn('new'); };
  // Something was thrown in from the guide. When it is sorted, the guide goes on.
  const guide = useRef(false), had = useRef(false), open = toSort(letters);
  useEffect(() => { if (guide.current && had.current && !open && path === '/inbox') { guide.current = false; go('/start', true); } had.current = open > 0; }, [open, path]);
  // What was shared or thrown in without a connection goes by itself, as soon as it can
  const waiting = useOutbox(!!me && online, plan.dataUpdatedAt, (id, name) => { sent(id); if (location.pathname === '/share') go(`/inbox/${id}`, true); else say(`${name} is in your Inbox now.`, ['Look', () => go(`/inbox/${id}`)]); });
  useTicks(!!me && online, plan.dataUpdatedAt, say);
  // N is the mail slot and / the chat, on every page
  const ready = !!me && path !== '/start';
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (ready && (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]')) { e.preventDefault(); return go('/search'); } const chat = e.key === '/'; if (!ready || (!chat && e.key.toLowerCase() !== 'n') || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || (e.target as Element).closest('input, textarea, select, [contenteditable=true]')) return; e.preventDefault(); if (!chat) return throwIn(true); go('/chat'); requestAnimationFrame(() => document.querySelector<HTMLElement>('.say textarea')?.focus()); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [ready]);

  const { scene, type } = plan.data?.items.find((i) => i.id === thing) ?? {}, queue = path === '/today/full' && !!plan.data?.overflow.length, eye = useMemo<Eye>(() => (queue ? 'door' : thing && scene ? { id: thing, scene, task: type === 'work' } : null), [queue, thing, scene, type]);
  // the words on the brass line go where the line goes
  const onLine = useCallback((y: number | null) => { const e = limit.current; if (!e) return; e.hidden = y === null; if (y !== null) e.style.transform = `translateY(${Math.round(y)}px)`; }, []);

  // the days of the week lie under their buildings
  const onStreet = useCallback((x: number, step: number) => { const e = street.current, key = `${Math.round(x)} ${Math.round(step * 7)}`; if (!e || e.dataset['at'] === key) return; e.dataset['at'] = key; e.style.left = `${Math.round(x - e.parentElement!.getBoundingClientRect().left)}px`; e.style.width = `${Math.round(step * 7)}px`; }, []);

  const common = { onHole: setHole, say };
  const page = !me ? (refused ? <SignIn now={now} problem={problem} waits={waiting.length > 0} onHole={setHole} /> : <Nobody onHole={setHole} {...(user.isError && { onAgain: () => void user.refetch() })} />)
    : path === '/start' ? <Start {...common} me={me} steps={steps} plan={plan.data} letters={letters} send={send} onThrow={() => { guide.current = true; throwIn(true); }} />
    : path === '/settings' ? <Settings {...common} me={me} plan={plan.data} send={send} onVisit={show} effects={effects} onEffects={(v) => { setFlat(false); choose(v); }} onSignedOut={() => { forget(); q.clear(); location.assign('/start'); }} />
    : path === '/routine' && plan.data ? <Routine {...common} plan={plan.data} tz={tz} send={send} cordRef={cord} words={level === 'off'} onWindow={show} onOpen={look} onWeekly={() => fillIn('weekly')} />
    : path === '/today/full' && plan.data ? <Full {...common} plan={plan.data} tz={tz} agree={agree} />
    : path === '/why' && plan.data ? <Why {...common} plan={plan.data} agree={agree} onVisit={show} onOpen={look} />
    : path === '/morning' && plan.data ? <Morning {...common} plan={plan.data} tz={tz} now={now} onOpen={look} onLife={() => change(true)} />
    : path === '/evening' && plan.data ? <Evening {...common} plan={plan.data} tz={tz} now={now} agree={agree} send={send} />
    : path === '/calls' && plan.data ? <Board {...common} plan={plan.data} tz={tz} send={send} onVisit={show} />
    : path === '/week' && plan.data ? <Week {...common} plan={plan.data} tz={tz} send={send} rowRef={street} tapRef={house} onVisit={show} onOpen={look} />
    : path === '/month' && plan.data ? <Month {...common} plan={plan.data} tz={tz} send={send} onVisit={show} onOpen={look} />
    : path === '/work' && plan.data ? <Work {...common} plan={plan.data} onVisit={show} onOpen={look} />
    : path === '/missed' && plan.data ? <Missed {...common} plan={plan.data} letters={toSort(letters)} send={send} onVisit={show} onOpen={look} onLife={() => change(true)} />
    : path === '/finished' && plan.data ? <Garden {...common} plan={plan.data} onVisit={show} />
    : path === '/try' && plan.data ? <Try {...common} plan={plan.data} agree={agree} rowRef={street} onVisit={show} />
    : path === '/review' && plan.data ? <Review {...common} plan={plan.data} onVisit={show} />
    : path === '/priorities' && plan.data ? <Priorities {...common} plan={plan.data} send={send} onVisit={show} />
    : path === '/chat' && plan.data ? <Talk {...common} plan={plan.data} onVisit={show} />
    : path === '/search' && plan.data ? <Search key={path} plan={plan.data} tz={tz} places={WAYS} onHole={common.onHole} />
    : path.startsWith('/folders') && plan.data ? <Folders {...common} plan={plan.data} at={folder} tz={tz} send={send} onOpen={look} onNew={() => fillIn('new')} onRead={sent} onVisit={show} tapRef={paper} />
    : path === '/later' && plan.data ? <Later {...common} plan={plan.data} send={send} onVisit={show} onOpen={look} onAdd={() => fillIn('later')} />
    : letter && plan.data ? <OneLetter {...common} letter={letter} letters={letters} plan={plan.data} send={send} onVisit={show} onHand={byHand} pickRef={pickFind} />
    : (path.startsWith('/inbox') || path === '/share') && plan.data ? <Inbox {...common} letters={letters} waiting={waiting} plan={plan.data} onVisit={show} onThrow={() => throwIn(true)} />
    : focus && plan.data ? <Focus key={path} {...common} plan={plan.data} id={path.slice(7)} tz={tz} send={send} />
    : thing && plan.data ? <One {...common} plan={plan.data} id={thing} tz={tz} send={send} onChange={fillIn} />
    : <Today {...common} plan={plan.data} tz={tz} now={now} steps={floors ? steps.length : null} send={send} limitRef={limit} onOpen={look} onThrow={() => throwIn(true)} onLife={() => change(true)} {...(plan.isError && { onAgain: () => void plan.refetch() })} />;
  const tap = (id: string) => { if (!me || thing) return; if (id.startsWith('@letter/')) return go(`/inbox/${id.slice(8)}`); if (id.startsWith('@find/')) return pickFind.current?.(+id.slice(6)); if (id.startsWith('@folder/')) return go(`/folders/${id.slice(8)}`); if (id.startsWith('@paper/')) return paper.current?.(id.slice(7)); if (id.startsWith('@day/')) house.current?.(+id.slice(5)); else if (id === '@desk') go('/settings'); else if (path === '/start') go('/today'); else if (id !== '@event') look(id.split('/')[0]!); else if (day.event) look(day.event.id); };

  // links inside the app change the page without loading it again
  const follow = (e: MouseEvent) => {
    const a = (e.target as Element).closest('a');
    if (!a || a.origin !== location.origin || /^\/(v1\/|welcome$|enter$)/.test(a.pathname) || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
    e.preventDefault(); go(a.pathname + a.hash);
  };
  return (
    <div onClick={follow}>
      {level !== 'off' && <Picture day={day} visit={visit} eye={eye} onLine={onLine} onStreet={onStreet} onCord={(dy) => cord.current?.(dy)} hole={hole} effects={level} onTap={tap} onImpossible={() => setFlat(true)} />}
      <div key={me ? path : 'door'}><Net page>{page}</Net></div>
      {me && path !== '/start' && !focus && <Bar places={PLACES} more={[...MORE.map((p) => (p.href === '/inbox' ? { ...p, count: toSort(letters) } : p)), ...(floors ? [FIRST] : [])]} current={letter || path === '/share' ? '/inbox' : thing || ['/today/full', '/why', '/morning', '/evening'].includes(path) ? '/today' : ['/month', '/work', '/review', '/try', '/finished', '/missed'].includes(path) ? '/week' : folder ? '/folders' : path} onThrow={() => throwIn(true)} />}
      {me && <Dump open={dump} paste={PASTE} onSent={(id) => { throwIn(false); sent(id); go('/inbox'); }} onSafe={() => { throwIn(false); void q.invalidateQueries({ queryKey: ['outbox'] }); say('No connection. It is safe on this phone, and I read it as soon as I can.'); }} onHand={byHand} onClose={() => throwIn(false)} />}
      {plan.data && <><ThrowIn slip={slip} folder={folder} areas={plan.data.areas} day={plan.data.day} tz={tz} send={send} onClose={() => fillIn(null)} /><Life open={life} plan={plan.data} send={send} onThrow={() => { change(false); fillIn('new'); }} onClose={() => change(false)} /></>}
      <Sheet title="Is that all right?" open={!!question} onClose={() => question?.answer(false)}><p>{question?.ask}</p><div className="actions"><Button look="main" data-first="" onClick={() => question?.answer(true)}>Yes, do it</Button><Button onClick={() => question?.answer(false)}>No, leave it</Button></div></Sheet>
      {tour >= 0 && <Tour at={tour} onStep={(n) => remember('tour', String(n))} onEnd={toured} />}
      <Toast message={message} onGone={() => setMessage(null)} />
      <Sheet title="How much may move?" open={asks} onClose={() => choose('light')}><p className="small">Your phone asks for less movement. The building can move, stand still, or be only words. You can change it in Settings.</p><Choose list={EFFECTS} chosen="light" onChoose={choose} /></Sheet>
    </div>
  );
}
