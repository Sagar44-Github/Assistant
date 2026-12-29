/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { ExpirationPlugin } from 'workbox-expiration';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: (string | { url: string; revision: string | null })[] };

// ---------- the app is there without a connection ----------
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html'), { denylist: [/^\/(v1|internal|healthz|readyz)(\/|$)/] }));
// Their names change when their content does, so one download is enough.
registerRoute(({ url }) => url.origin === self.location.origin && url.pathname.startsWith('/assets/') && /\.(bin|woff2)$/.test(url.pathname), new CacheFirst({ cacheName: 'people-and-fonts', plugins: [new ExpirationPlugin({ maxEntries: 80, purgeOnQuotaError: true })] }));
// A new version waits until the user says yes.
self.addEventListener('message', (e) => { if (e.data?.type === 'SKIP_WAITING') void self.skipWaiting(); });

// ---------- reminders ----------
type Reminder = { title: string; body: string; tag: string; url: string };
const parse = (e: PushEvent): Reminder => {
  try { const d = e.data?.json(); if (typeof d?.title === 'string') return d; } catch { /* the phone shows its own line if nothing is shown, so always show something */ }
  return { title: 'Something is due', body: 'Open the app to see it.', tag: 'unknown', url: '/today' };
};
self.addEventListener('push', (e) => {
  const { title, body, tag, url } = parse(e);
  e.waitUntil(self.registration.showNotification(title, { body, tag, data: url, icon: '/icon-192.png', badge: '/badge.png' }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const to = new URL(String(e.notification.data ?? '/today'), self.location.origin);
  if (to.origin !== self.location.origin) return;
  e.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true }))[0];
    if (!open) return self.clients.openWindow(to.href);
    open.postMessage({ type: 'GO', to: to.pathname });
    return open.focus();
  })());
});
