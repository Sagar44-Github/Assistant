import * as webpush from 'web-push'; // version 4 has only named exports, its types still promise a default

export type Subscription = { endpoint: string; keys: { p256dh: string; auth: string } };
/** sent: the push service took it. gone: this device does not exist any more. retry: try again soon. failed: never try again. */
export type PushResult = 'sent' | 'gone' | 'retry' | 'failed';
export type Pusher = (to: Subscription, message: string, options: { ttlS: number; urgent: boolean }) => Promise<PushResult>;

// The address comes from the browser and the server calls it. Only real push services may be called, never something inside a network.
const SERVICES = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^web\.push\.apple\.com$/, /^[a-z0-9-]+\.notify\.windows\.com$/];
export const isPushService = (endpoint: string) => {
  if (!URL.canParse(endpoint)) return false;
  const u = new URL(endpoint);
  return u.protocol === 'https:' && u.port === '' && u.username === '' && SERVICES.some((s) => s.test(u.hostname));
};

export function resultOf(status: number | undefined): PushResult {
  if (status === 404 || status === 410) return 'gone';
  if (status === undefined || status === 429 || status >= 500) return 'retry';
  return status < 300 ? 'sent' : 'failed';
}

export function createPusher(vapid: { subject: string; publicKey: string; privateKey: string }): Pusher {
  return async (to, message, { ttlS, urgent }) => {
    if (!isPushService(to.endpoint)) return 'gone';
    try {
      const r = await webpush.sendNotification(to, message, { vapidDetails: vapid, TTL: ttlS, urgency: urgent ? 'high' : 'normal', timeout: 10_000 });
      return resultOf(r.statusCode);
    } catch (e) {
      return resultOf(e instanceof webpush.WebPushError ? e.statusCode : undefined);
    }
  };
}

/** A fresh pair of keys for a new installation. */
export const newPushKeys = () => webpush.generateVAPIDKeys();
