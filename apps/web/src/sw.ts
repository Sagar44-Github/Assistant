/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { ExpirationPlugin } from 'workbox-expiration';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import { outbox } from './outbox.ts';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: (string | { url: string; revision: string | null })[] };

// ---------- the app is there without a connection ----------
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html'), { denylist: [/^\/(v1|internal|healthz|readyz|enter|welcome)(\/|$)/] }));
// Their names change when their content does, so one download is enough.
registerRoute(({ url }) => url.origin === self.location.origin && url.pathname.startsWith('/assets/') && /\.(bin|woff2|wasm)$/.test(url.pathname), new CacheFirst({ cacheName: 'people-and-fonts', plugins: [new ExpirationPlugin({ maxEntries: 80, purgeOnQuotaError: true })] }));
// A new version waits until the user says yes.
self.addEventListener('message', (e) => { if (e.data?.type === 'SKIP_WAITING') void self.skipWaiting(); });

// ---------- shared from another app ----------
// Kept on this phone first, so it is safe without a connection and without being signed in. The page reads and sends it.
registerRoute(({ url }) => url.pathname === '/share', async ({ request }) => {
  let missed = '';
  try {
    const f = await request.formData(), files = f.getAll('files').filter((x) => x instanceof File && x.size > 0) as File[], said = [...new Set((files.length ? ['text', 'url'] : ['title', 'text', 'url']).map((k) => String(f.get(k) ?? '').trim()).filter(Boolean))];
    const text = said.filter((s) => !said.some((o) => o !== s && o.includes(s))).join('\n'); // many apps put the link into the text as well
    if (text || files.length) await outbox.put({ name: files[0]?.name || text.split('\n')[0]!.slice(0, 60) || 'A photo', text, files }); else missed = '?missed=1';
  } catch { missed = '?missed=1'; }
  return Response.redirect(`/share${missed}`, 303);
}, 'POST');

// ---------- reminders ----------
type Reminder = { title: string; body: string; tag: string; url: string; entryId?: string };
type Answer = { action: string; title: string };
type Note = { url: string; tag: string; entryId?: string; /** The way back of what was just done */ undo?: string; /** The part that could come today */ take?: { id: string; day: string } };
const parse = (e: PushEvent): Reminder => {
  try { const d = e.data?.json(); if (typeof d?.title === 'string') return d; } catch { /* the phone shows its own line if nothing is shown, so always show something */ }
  return { title: 'Something is due', body: 'Open the app to see it.', tag: 'unknown', url: '/today' };
};
/** A newer message about the same thing takes the place of the older one, and is heard again unless it only answers a tap. */
const show = (title: string, body: string, data: Note, actions: Answer[] = [], silent = false) => self.registration.showNotification(title, { body, tag: data.tag, data, actions, silent, renotify: !silent, icon: '/icon-192.png', badge: '/badge.png' } as NotificationOptions);
/** Also a page from the very first visit, which this worker does not control yet. */
const tell = async (message: Record<string, string>) => { for (const c of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) c.postMessage(message); };
self.addEventListener('push', (e) => {
  const { title, body, tag, url, entryId } = parse(e);
  e.waitUntil(Promise.all([show(title, body, { url, tag, ...(entryId && { entryId }) }, entryId ? [{ action: 'done', title: 'Done' }, { action: 'more', title: 'Need more time' }] : []), tell({ type: 'RANG', title, body, url })]));
});

const long = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);
/** A button of the message. It is the same change as in the app, so it can be taken back too. */
async function answer(path: string, body: unknown, { tag }: Note) {
  try {
    const r = await fetch(`/v1${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'assistant', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(body) });
    const c = await r.json() as { id: string; summary?: string; plan: { day: string; offer: string | null; items: { id: string; title: string }[]; entries: { id: string; itemId: string; minutes: number }[] } };
    if (!r.ok || !c.summary) throw new Error();
    await tell({ type: 'CHANGED' });
    const e = path === '/undo' ? undefined : c.plan.entries.find((x) => x.id === c.plan.offer);
    if (e) await show(c.summary, `You are early. Do you want to take ${c.plan.items.find((i) => i.id === e.itemId)?.title ?? 'the next part'} now, ${long(e.minutes)}?`, { url: '/today', tag, take: { id: e.id, day: c.plan.day } }, [{ action: 'take', title: 'Take it' }, { action: 'no', title: 'No, enough' }], true);
    else await show(c.summary, path === '/undo' ? 'Everything is as it was.' : 'The light is off.', { url: '/today', tag, ...(path !== '/undo' && { undo: c.id }) }, path === '/undo' ? [] : [{ action: 'undo', title: 'Undo' }], true);
  } catch { await show('I could not save that', 'Nothing was changed. Open the app and try it there.', { url: '/today', tag }); }
}
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const n = e.notification.data as Note | null;
  if (n && e.action === 'done' && n.entryId) return e.waitUntil(answer('/changesets', { ops: [{ op: 'entry.done', id: n.entryId, done: true }] }, n));
  if (n?.take && e.action === 'take') return e.waitUntil(answer('/changesets', { ops: [{ op: 'entry.move', ...n.take }] }, n));
  if (n?.undo && e.action === 'undo') return e.waitUntil(answer('/undo', { id: n.undo }, n));
  if (e.action === 'no') return;
  const to = new URL(n?.url ?? '/today', self.location.origin);
  if (to.origin !== self.location.origin) return;
  e.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true }))[0];
    if (!open) return self.clients.openWindow(to.href);
    open.postMessage({ type: 'GO', to: to.pathname });
    return open.focus();
  })());
});
