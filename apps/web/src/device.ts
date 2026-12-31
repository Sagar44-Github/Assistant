import { useEffect, useState, useSyncExternalStore } from 'react';

// What this phone knows and remembers. All of it works without a connection.

// ---------- where we are ----------
const PATHS = ['/today', '/today/full', '/why', '/week', '/settings', '/start', '/routine', '/morning', '/evening', '/calls', '/priorities', '/later', '/month', '/inbox', '/share', '/chat', '/folders', '/search', '/work', '/review', '/try', '/finished', '/missed'];
const known = (p: string) => PATHS.includes(p) || /^\/(items|inbox|folders|focus)\/[\w-]{1,64}$/.test(p);
const listen = (...events: string[]) => (f: () => void) => { for (const e of events) addEventListener(e, f); return () => { for (const e of events) removeEventListener(e, f); }; };
const onMove = listen('popstate');
export function go(to: string, replace = false) {
  if (to === location.pathname + location.search + location.hash) return;
  history[replace ? 'replaceState' : 'pushState'](replace ? history.state : { in: true }, '', to);
  dispatchEvent(new PopStateEvent('popstate'));
}
/** The same as the back button of the phone. Who came in from outside, from a message for example, goes to Today. */
export const back = () => ((history.state as { in?: boolean } | null)?.in ? history.back() : go('/today', true));
export const usePath = () => { const p = useSyncExternalStore(onMove, () => location.pathname); return known(p) ? p : '/today'; };

// ---------- effects: full, light (it stands still), off (only words) ----------
export type Effects = 'full' | 'light' | 'off';
export const stored = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
export const remember = (key: string, value: string | null) => { try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* private window: then it only counts until the app is closed */ } dispatchEvent(new Event('kept')); };
const onKept = listen('kept');
/** The same value everywhere in the app, also when it changes. */
export const useStored = (key: string) => useSyncExternalStore(onKept, () => stored(key));
export function useEffects() {
  const [chosen, choose] = useState<Effects | null>(() => { const v = stored('effects'); return v === 'full' || v === 'light' || v === 'off' ? v : null; });
  // Many phones and computers ask for less movement by accident, so the app asks once
  const asks = chosen === null && matchMedia('(prefers-reduced-motion: reduce)').matches;
  return { effects: chosen ?? (asks ? 'light' : 'full'), asks, choose: (v: Effects) => { remember('effects', v); choose(v); } } as const;
}

// ---------- the time and the connection ----------
const minutes = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
export function useMinutes() {
  const [now, tell] = useState(minutes);
  useEffect(() => { const t = setInterval(() => tell(minutes()), 10_000); return () => clearInterval(t); }, []);
  return now;
}
const onLine = listen('online', 'offline');
export const useOnline = () => useSyncExternalStore(onLine, () => navigator.onLine);

// ---------- the home screen ----------
type InstallEvent = Event & { prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }> };
let offer: InstallEvent | null = null, installed = matchMedia('(display-mode: standalone)').matches;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); offer = e as InstallEvent; dispatchEvent(new Event('install-changed')); });
addEventListener('appinstalled', () => { installed = true; offer = null; dispatchEvent(new Event('install-changed')); });
const onInstall = listen('install-changed');
export const useInstalled = () => useSyncExternalStore(onInstall, () => installed);
/** Says false when the browser has no question of its own. Then the user has to use its menu. */
export async function install() {
  if (!offer) return false;
  const o = offer; offer = null;
  await o.prompt();
  return true;
}

// ---------- who was here last and what the plan was, so the app opens without a connection ----------
const last = (key: string) => ({ read: () => { try { return JSON.parse(stored(key) ?? 'null') as unknown; } catch { return null; } }, write: (v: unknown) => remember(key, v ? JSON.stringify(v) : null) });
export const lastUser = last('me'), lastPlan = last('plan'), /** What was corrected in a timetable before it was kept */ fixes = last('fixes'), /** Ticks from a time without a connection (10.5) */ ticks = last('ticks');
export const forget = () => { lastUser.write(null); lastPlan.write(null); fixes.write(null); ticks.write(null); remember('unsent', null); remember('searched', null); remember('first', null); remember('tour', null); try { indexedDB.deleteDatabase('views'); /* the pages of letters (views.ts) */ for (const k of Object.keys(localStorage)) if (k.startsWith('page/')) remember(k, null); } catch { /* private window */ } };
