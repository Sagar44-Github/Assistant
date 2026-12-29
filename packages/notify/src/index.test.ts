import { describe, expect, it } from 'vitest';
import { isPushService, resultOf } from './index.ts';

describe('push services', () => {
  it('knows the real ones', () => {
    for (const u of ['https://fcm.googleapis.com/fcm/send/abc', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://wns2-pn1p.notify.windows.com/w/?token=x']) expect(isPushService(u)).toBe(true);
  });
  it('calls nothing else, however it is dressed up', () => {
    for (const u of ['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.example/x', 'https://evil.example/fcm.googleapis.com', 'https://fcm.googleapis.com@evil.example/', 'https://fcm.googleapis.com:8443/x', 'https://127.0.0.1/', 'https://169.254.169.254/latest', 'nonsense']) expect(isPushService(u)).toBe(false);
  });
});

it('says what an answer means', () => {
  expect([201, 404, 410, 429, 500, 503, undefined, 400, 403, 413].map(resultOf)).toEqual(['sent', 'gone', 'gone', 'retry', 'retry', 'retry', 'retry', 'failed', 'failed', 'failed']);
});
