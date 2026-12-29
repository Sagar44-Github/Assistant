import { Me } from '@app/domain';
import { Button, Bar, type Hole, type Message, type Place, Sheet, Toast } from '@app/ui';
import type { Day, Sill } from '@app/ui/stage';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type MouseEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { ApiError, api } from './api.ts';
import { useChange, usePlan } from './changes.ts';
import { Life } from './life.tsx';
import { type Effects, forget, go, lastUser, useEffects, useMinutes, useOnline, usePath } from './device.ts';
import { Choose, EFFECTS, Nobody, Settings, SignIn, Start, type Step, useSteps } from './pages.tsx';
import { Picture } from './picture.tsx';
import { Routine } from './routine.tsx';
import { building, One, type Slip, ThrowIn, Today } from './today.tsx';

const PLACES: Place[] = [{ href: '/today', name: 'Today', icon: 'today' }, { href: '/settings', name: 'Settings', icon: 'set' }];
const ROOMS: Record<Step, string> = { sign: 'desk', push: 'call', home: 'read' };
const known = Me.safeParse(lastUser.read());

export function App() {
  const path = usePath(), now = useMinutes(), online = useOnline(), { effects, asks, choose } = useEffects(), q = useQueryClient();
  const [hole, setHole] = useState<Hole | null>(null), [flat, setFlat] = useState(false), [message, setMessage] = useState<Message | null>(null), [problem] = useState(() => new URLSearchParams(location.search).get('problem'));
  const say = useCallback((text: string, action?: readonly [string, () => void], stay = false) => setMessage({ id: Date.now(), text, ...(action && { action }), stay }), []);

  // Who is here? The last answer counts until the server says something else, so the app opens at once and without a connection.
  const user = useQuery({ queryKey: ['me'], queryFn: api.me, ...(known.success && { initialData: known.data, initialDataUpdatedAt: 0 }) });
  const refused = user.error instanceof ApiError && user.error.code === 'UNAUTHENTICATED', me = refused ? undefined : user.data, steps = useSteps(!!me);
  useEffect(() => { if (me) lastUser.write(me); else if (refused) forget(); }, [me, refused]);
  useEffect(() => { if (refused && path !== '/start') go('/start', true); else if (me && location.pathname !== path) go(path, true); }, [refused, me, path]);
  useEffect(() => { document.title = `${{ '/today': 'Today', '/settings': 'Settings', '/start': 'Getting started', '/routine': 'Routine' }[path]}, assistant`; }, [path]);

  const plan = usePlan(!!me), { send, question } = useChange(say), [one, look] = useState<string | null>(null), [slip, throwIn] = useState<Slip | null>(null), [sill, show] = useState<Sill | null>(null), cord = useRef<(dy: number | null) => void>(null), [life, change] = useState(false), tz = me?.timezone ?? 'UTC';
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
    const heard = (e: MessageEvent) => { if (e.data?.type === 'GO') go(String(e.data.to)); };
    navigator.serviceWorker?.addEventListener('message', heard);
    return () => navigator.serviceWorker?.removeEventListener('message', heard);
  }, [say]);

  const lit = path === '/start' ? steps.join() : '';
  const day = useMemo<Day>(() => ({ ...building(path === '/start' || !me ? undefined : plan.data, tz, now, !online), ...(lit && { tasks: (lit.split(',') as Step[]).map((s, i) => ({ id: s, type: 'task' as const, min: 45, scene: ROOMS[s], done: false, u: 0, by: 1200 + i })) }) }), [lit, path, me, plan.data, tz, now, online]);

  const common = { onHole: setHole, say };
  const page = !me ? (refused ? <SignIn now={now} problem={problem} onHole={setHole} /> : <Nobody onHole={setHole} {...(user.isError && { onAgain: () => void user.refetch() })} />)
    : path === '/start' ? <Start {...common} me={me} steps={steps} />
    : path === '/settings' ? <Settings {...common} me={me} effects={effects} onEffects={(v) => { setFlat(false); choose(v); }} onSignedOut={() => { forget(); q.clear(); location.assign('/start'); }} />
    : path === '/routine' && plan.data ? <Routine {...common} plan={plan.data} tz={tz} send={send} cordRef={cord} words={level === 'off'} onWindow={show} onOpen={look} onWeekly={() => throwIn('weekly')} />
    : <Today {...common} plan={plan.data} tz={tz} now={now} steps={steps} send={send} onOpen={look} onThrow={() => throwIn('new')} onLife={() => change(true)} {...(plan.isError && { onAgain: () => void plan.refetch() })} />;
  const tap = (id: string) => { if (!me) return; if (id === '@desk') go('/settings'); else if (path === '/start') go('/today'); else look(id === '@event' ? day.event?.id ?? null : id.split('/')[0]!); };

  // links inside the app change the page without loading it again
  const follow = (e: MouseEvent) => {
    const a = (e.target as Element).closest('a');
    if (!a || a.origin !== location.origin || a.pathname.startsWith('/v1/') || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
    e.preventDefault(); go(a.pathname);
  };
  return (
    <div onClick={follow}>
      {level !== 'off' && <Picture day={day} sill={sill} onCord={(dy) => cord.current?.(dy)} hole={hole} effects={level} hidden={!!me && path === '/settings'} onTap={tap} onImpossible={() => setFlat(true)} />}
      <div key={me ? path : 'door'}>{page}</div>
      {me && path !== '/start' && <Bar places={PLACES} current={path === '/routine' ? '/settings' : path} onThrow={() => throwIn('new')} />}
      <One plan={plan.data} id={one} tz={tz} say={say} send={send} onChange={(i) => { look(null); throwIn(i); }} onClose={() => look(null)} />
      {plan.data && <><ThrowIn slip={slip} day={plan.data.day} tz={tz} send={send} onClose={() => throwIn(null)} /><Life open={life} plan={plan.data} send={send} onClose={() => change(false)} /></>}
      <Sheet title="Is that all right?" open={!!question} onClose={() => question?.answer(false)}><p>{question?.ask}</p><div className="actions"><Button look="main" data-first="" onClick={() => question?.answer(true)}>Yes, do it</Button><Button onClick={() => question?.answer(false)}>No, leave it</Button></div></Sheet>
      <Toast message={message} onGone={() => setMessage(null)} />
      <Sheet title="How much may move?" open={asks} onClose={() => choose('light')}><p className="small">Your phone asks for less movement. The building can move, stand still, or be only words. You can change it in Settings.</p><Choose list={EFFECTS} chosen="light" onChoose={choose} /></Sheet>
    </div>
  );
}
