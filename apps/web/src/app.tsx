import { Me } from '@app/domain';
import { Bar, type Hole, type Message, type Place, Sheet, Toast } from '@app/ui';
import type { Day } from '@app/ui/stage';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type MouseEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { ApiError, api } from './api.ts';
import { type Effects, go, lastUser, useEffects, useMinutes, useOnline, usePath } from './device.ts';
import { Choose, EFFECTS, Nobody, Settings, SignIn, Start, type Step, Today, useSteps } from './pages.tsx';
import { Picture } from './picture.tsx';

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
  useEffect(() => { if (me) lastUser.write(me); else if (refused) lastUser.write(null); }, [me, refused]);
  useEffect(() => { if (refused && path !== '/start') go('/start', true); else if (me && location.pathname !== path) go(path, true); }, [refused, me, path]);
  useEffect(() => { document.title = `${{ '/today': 'Today', '/settings': 'Settings', '/start': 'Getting started' }[path]}, assistant`; }, [path]);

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
  const day = useMemo<Day>(() => ({ now, goals: [], capacity: 0, waiting: [], event: null, late: false, offline: !online, sick: false, tasks: (lit ? lit.split(',') as Step[] : []).map((s, i) => ({ id: s, type: 'task', min: 45, scene: ROOMS[s], done: false, u: 0, by: 1200 + i })) }), [lit, now, online]);

  const common = { onHole: setHole, say };
  const page = !me ? (refused ? <SignIn now={now} problem={problem} onHole={setHole} /> : <Nobody onHole={setHole} {...(user.isError && { onAgain: () => void user.refetch() })} />)
    : path === '/start' ? <Start {...common} me={me} steps={steps} />
    : path === '/settings' ? <Settings {...common} me={me} effects={effects} onEffects={(v) => { setFlat(false); choose(v); }} onSignedOut={() => { lastUser.write(null); q.clear(); location.assign('/start'); }} />
    : <Today {...common} now={now} steps={steps} />;

  // links inside the app change the page without loading it again
  const follow = (e: MouseEvent) => {
    const a = (e.target as Element).closest('a');
    if (!a || a.origin !== location.origin || a.pathname.startsWith('/v1/') || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
    e.preventDefault(); go(a.pathname);
  };
  return (
    <div onClick={follow}>
      {level !== 'off' && <Picture day={day} hole={hole} effects={level} hidden={!!me && path === '/settings'} onTap={(id) => { if (me) go(id === '@desk' ? '/settings' : '/start'); }} onImpossible={() => setFlat(true)} />}
      <div key={me ? path : 'door'}>{page}</div>
      {me && path !== '/start' && <Bar places={PLACES} current={path} />}
      <Toast message={message} onGone={() => setMessage(null)} />
      <Sheet title="How much may move?" open={asks} onClose={() => choose('light')}><p className="small">Your phone asks for less movement. The building can move, stand still, or be only words. You can change it in Settings.</p><Choose list={EFFECTS} chosen="light" onChoose={choose} /></Sheet>
    </div>
  );
}
