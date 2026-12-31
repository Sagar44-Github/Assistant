import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { loadConfig } from '@app/config';
import { type Changes, createCalendar, createChanges, createHistory, createChat, createGoogle, createIdentity, createInbox, createNotifications, createPapers, createWeather, createWhatsapp, folderStore } from '@app/core';
import { addDays, Changed, Device, Plan, TestReminder } from '@app/domain';
import { createHmac, randomUUID } from 'node:crypto';
import { createLlm } from '@app/llm';
import type { PushResult, Subscription } from '@app/notify';
import { fakeClock, testDatabase } from '@app/testkit';
import { startFakeGoogle } from '@app/testkit/google';
import type { FastifyInstance, InjectOptions } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './http/app.ts';
import { createTick } from './jobs/tick.ts';

const ME = 'me@example.com', FRIEND = 'friend@example.com', STRANGER = 'stranger@example.com', URL_ = 'http://localhost:3000';
const clock = fakeClock(), log: string[] = [], pushed: { to: Subscription; message: string; ttlS: number }[] = [];
let answer: PushResult | ((to: Subscription) => Promise<PushResult>) = 'sent', t: Awaited<ReturnType<typeof testDatabase>>, google: Awaited<ReturnType<typeof startFakeGoogle>>, app: FastifyInstance, changes: Changes, tick: ReturnType<typeof createTick>;
let deps: Parameters<typeof buildApp>[0];
const problemsOfJobs: string[] = [];

beforeAll(async () => {
  [t, google] = await Promise.all([testDatabase(), startFakeGoogle([{ email: ME, name: 'Me' }, { email: FRIEND, name: 'Friend' }, { email: STRANGER, name: 'Stranger' }, { email: 'ME@example.com', name: 'Not checked', verified: false }])]);
  const config = loadConfig({
    PUBLIC_URL: URL_, DATABASE_URL: t.appUrl, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret', OIDC_ISSUER: google.issuer, ALLOWED_EMAILS: `${ME},${FRIEND}`,
    TICK_SECRET: 't'.repeat(40), DATA_KEY: Buffer.alloc(32, 7).toString('base64'), VAPID_PUBLIC_KEY: 'B'.repeat(87), VAPID_PRIVATE_KEY: 'x'.repeat(43),
  });
  const webRoot = mkdtempSync(join(tmpdir(), 'web-'));
  mkdirSync(join(webRoot, 'assets'));
  writeFileSync(join(webRoot, 'index.html'), '<!doctype html><title>the app</title>');
  writeFileSync(join(webRoot, 'assets', 'a-123.js'), 'let a');
  const { now } = clock, notifications = createNotifications({ db: t.db, now, dataKey: config.DATA_KEY, push: async (to, message, { ttlS }) => { pushed.push({ to, message, ttlS }); return typeof answer === 'function' ? answer(to) : answer; } });
  changes = createChanges({ db: t.db, now });
  const llm = createLlm({ models: { main: [], vision: [] } }), inbox = createInbox({ db: t.db, now, onError: () => problemsOfJobs.push('letter'), llm }); // no key: a letter is only kept
  const papers = createPapers({ db: t.db, now, store: folderStore(mkdtempSync(join(tmpdir(), 'papers-'))) });
  tick = createTick({ db: t.db, changes, calendar: { lookDue: async () => {} }, notifications, inbox, papers, now, onError: (job) => problemsOfJobs.push(job) });
  deps = {
    config, db: t.db, changes, notifications, inbox, papers, history: createHistory({ db: t.db, now }), weather: createWeather({ db: t.db, now, onError: () => {} }), calendar: createCalendar({ db: t.db, changes, dataKey: config.DATA_KEY, now: () => new Date(), onError: () => {}, load: async () => ({ status: 404, text: '' }) }), whatsapp: createWhatsapp({ db: t.db, inbox, dataKey: config.DATA_KEY, allowed: config.ALLOWED_EMAILS, now, settings: { number: '15551234567', secret: 'a'.repeat(32), word: 'a word of mine' } }), chat: createChat({ db: t.db, changes, inbox, llm, now }), tick: () => void tick.minute(), startedAt: now(), webRoot,
    identity: createIdentity({ db: t.db, now, allowed: config.ALLOWED_EMAILS }), google: createGoogle({ issuer: google.issuer, clientId: 'id', clientSecret: 'secret', redirectUri: `${URL_}/v1/auth/google/callback` }),
    logger: { level: 'info', stream: new Writable({ write(chunk, _e, done) { log.push(String(chunk)); done(); } }) } as object,
  };
  app = await buildApp(deps);
});
afterAll(async () => { await app.close(); await tick.settled(); await google.stop(); await t.close(); });
beforeEach(() => { pushed.length = 0; answer = 'sent'; });

let caller = 0; // every person has an own address, so the limits of one test do not reach the next
const from = () => `10.0.${Math.floor(++caller / 250)}.${caller % 250}`;
async function begin() {
  const remoteAddress = from(), r = await app.inject({ url: '/v1/auth/google/start', remoteAddress });
  return { to: r.headers.location as string, signin: r.cookies[0]!.value, remoteAddress };
}
async function signIn(email: string) {
  const s = await begin(), back = new URL(await google.choose(s.to, email));
  const r = await app.inject({ url: back.pathname + back.search, cookies: { signin: s.signin }, remoteAddress: s.remoteAddress });
  const session = r.cookies.find((c) => c.name === 'session');
  return { to: r.headers.location, session, call: (o: InjectOptions) => app.inject({ remoteAddress: s.remoteAddress, ...o, cookies: { session: session?.value ?? '' }, headers: { 'x-requested-with': 'assistant', origin: URL_, ...o.headers } }) };
}
const code = (r: { json: () => { code: string } }) => r.json().code;

describe('the address', () => {
  it('says that it is alive and ready', async () => {
    expect((await app.inject('/healthz')).json()).toEqual({ ok: true });
    expect((await app.inject('/readyz')).statusCode).toBe(200);
  });
  it('gives the web app for every page, and keeps files with a content name forever', async () => {
    for (const url of ['/', '/today', '/items/1?x=1']) {
      const r = await app.inject(url);
      expect(r.body).toContain('the app');
      expect(r.headers['cache-control']).toBe('no-cache');
    }
    expect((await app.inject('/assets/a-123.js')).headers['cache-control']).toContain('immutable');
    expect((await app.inject('/assets/old.js')).statusCode).toBe(404);
    expect((await app.inject('/../package.json')).statusCode).toBe(404);
  });
  it('nobody can use up the free traffic with the big files', async () => {
    const remoteAddress = from(), get = () => app.inject({ url: '/assets/a-123.js', remoteAddress });
    for (let i = 0; i < 250; i++) expect((await get()).statusCode).toBe(200);
    expect(code(await get())).toBe('RATE_LIMITED');
    expect((await app.inject({ url: '/today', remoteAddress })).statusCode).toBe(200);
  });
  it('answers every problem in the same form', async () => {
    const r = await app.inject('/v1/nothing-here');
    expect(r.headers['content-type']).toContain('application/problem+json');
    expect(r.json()).toEqual({ type: '/problems/not-found', title: 'Not found', status: 404, code: 'NOT_FOUND', traceId: expect.stringMatching(/^[0-9a-f-]{36}$/) });
  });
  it('sends the security headers', async () => {
    const { headers } = await app.inject('/today');
    expect(headers['content-security-policy']).toContain("default-src 'none'");
    expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('the door', () => {
  it('sends a stranger to the landing page, and nobody else', async () => {
    const root = mkdtempSync(join(tmpdir(), 'web-')), welcome = 'https://example.com/house/';
    writeFileSync(join(root, 'index.html'), '<title>the app</title>');
    const house = await buildApp({ ...deps, config: { ...deps.config, WELCOME_URL: welcome }, webRoot: root }), go = async (url: string, cookies = {}) => { const r = await house.inject({ url, cookies }); return r.headers.location ?? r.body; };
    for (const path of ['/', '/today', '/chat?x=1', '/startle', '/welcome']) expect(await go(path)).toBe(welcome);
    for (const path of ['/start', '/start?problem=NOT_ALLOWED', '/share?missed=1']) expect(await go(path)).toContain('the app');
    expect(await go('/enter')).toBe('/start');
    expect(await go('/enter', { session: 'x' })).toBe('/today');
    expect(await go('/today', { session: 'x' })).toContain('the app'); // if the key fits is asked by the app itself
    expect((await house.inject('/v1/plan')).statusCode).toBe(401);
    await house.close(); rmSync(root, { recursive: true, force: true });
  });
  it('without a landing page it is the sign-in page', async () => { expect((await app.inject('/welcome')).headers.location).toBe('/start'); });
});

describe('signing in', () => {
  it('lets the right account in and knows it again', async () => {
    const u = await signIn(ME);
    expect(u.to).toBe('/today');
    expect(u.session).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/' });
    expect((await u.call({ url: '/v1/me' })).json()).toMatchObject({ email: ME, name: 'Me' });
  });
  it('shows somebody new around once, and nobody who was here before', async () => {
    const u = await signIn(FRIEND), plan = async (x = u) => Plan.parse((await x.call({ url: '/v1/plan' })).json()).tour;
    expect(await plan()).toBe(true);
    await u.call({ method: 'POST', url: '/v1/changesets', headers: { 'idempotency-key': randomUUID() }, payload: { ops: [{ op: 'hint.seen', what: 'tour' }] } });
    expect(await plan()).toBe(false);
    expect(await plan(await signIn(FRIEND))).toBe(false); // on another phone too
    await t.owner.query("update users set hints = null where email = $1", [FRIEND]);
    expect(await plan()).toBe(false);
  });
  it('is the same person the next time', async () => {
    const [a, b] = [await signIn(ME), await signIn(ME)];
    expect((await a.call({ url: '/v1/me' })).json().id).toBe((await b.call({ url: '/v1/me' })).json().id);
  });
  it('refuses another account, and an address that Google did not check', async () => {
    for (const who of [STRANGER, 'ME@example.com']) {
      const u = await signIn(who);
      expect(u.to).toBe('/start?problem=NOT_ALLOWED');
      expect(u.session).toBeUndefined();
    }
    expect((await t.owner.query('select 1 from users where email = $1', [STRANGER])).rowCount).toBe(0);
  });
  it('refuses an answer that belongs to another browser or was changed', async () => {
    const a = await begin(), b = await begin(), back = new URL(await google.choose(a.to, ME)), path = back.pathname + back.search;
    const go = (url: string, cookies: Record<string, string>) => app.inject({ url, cookies, remoteAddress: from() }).then((r) => r.headers.location);
    expect(await go(path, {})).toBe('/start?problem=SIGN_IN_FAILED');
    expect(await go(path, { signin: b.signin })).toBe('/start?problem=SIGN_IN_FAILED');
    expect(await go(path, { signin: `${a.signin.slice(0, -4)}AAAA` })).toBe('/start?problem=SIGN_IN_FAILED');
    expect(await go(path.replace(/state=[^&]+/, 'state=x'), { signin: a.signin })).toBe('/start?problem=SIGN_IN_FAILED');
    expect(await go('/v1/auth/google/callback?error=access_denied', { signin: a.signin })).toBe('/start?problem=SIGN_IN_FAILED');
  });
  it('without a session there is nothing to see', async () => {
    for (const url of ['/v1/me', '/v1/health', '/v1/files', '/v1/devices', '/v1/notifications/test']) expect(code(await app.inject({ url, cookies: { session: 'made-up' } }))).toBe('UNAUTHENTICATED');
  });
  it('signing out ends the session on the server, not only in the browser', async () => {
    const u = await signIn(ME);
    expect((await u.call({ method: 'POST', url: '/v1/auth/logout' })).statusCode).toBe(204);
    expect((await u.call({ url: '/v1/me' })).statusCode).toBe(401);
  });
  it('a session lives 30 days after the last visit, and 90 days at most', async () => {
    const u = await signIn(ME), ok = async () => (await u.call({ url: '/v1/me' })).statusCode;
    for (const days of [29, 29, 29]) { clock.add({ days }); expect(await ok()).toBe(200); }
    clock.add({ days: 4 }); // day 91
    expect(await ok()).toBe(401);
    const lazy = await signIn(ME);
    clock.add({ days: 31 });
    expect((await lazy.call({ url: '/v1/me' })).statusCode).toBe(401);
  });
  it('the database holds no usable session', async () => {
    const u = await signIn(ME), { rows } = await t.owner.query("select encode(token_hash, 'escape') as h from sessions");
    expect(rows.map((r) => r.h).join()).not.toContain(u.session!.value);
  });
  it('a request from another website is refused', async () => {
    const u = await signIn(ME), post = (headers: Record<string, string>) => app.inject({ method: 'POST', url: '/v1/auth/logout', cookies: { session: u.session!.value }, headers });
    expect(code(await post({}))).toBe('REQUEST_REFUSED');
    expect(code(await post({ 'x-requested-with': 'assistant', origin: 'https://evil.example' }))).toBe('REQUEST_REFUSED');
    expect((await u.call({ url: '/v1/me' })).statusCode).toBe(200);
  });
  it('stops somebody who tries too often', async () => {
    const all = await Promise.all(Array.from({ length: 25 }, () => app.inject({ url: '/v1/auth/google/callback?x=1', remoteAddress: '10.9.9.9' })));
    expect(all.filter((r) => r.statusCode === 429)).toHaveLength(5);
    expect(code(all.at(-1)!)).toBe('RATE_LIMITED');
  });
});

describe('changes', () => {
  const change = (u: Awaited<ReturnType<typeof signIn>>, op: object, key?: string) => u.call({ method: 'POST', url: '/v1/changesets', payload: { ops: [op] }, headers: { 'idempotency-key': key ?? randomUUID() } });
  const gift = { type: 'work', title: 'Buy a secret gift', scene: 'shop', minutes: 30, get day() { return addDays(clock.now().toISOString().slice(0, 10), 30); } };

  it('adds something, shows it in the plan and takes it back', async () => {
    const u = await signIn(ME), r = Changed.parse((await change(u, { op: 'item.create', item: gift })).json());
    expect(Plan.parse((await u.call({ url: '/v1/plan' })).json())).toEqual(r.plan);
    expect(r.plan.items.map((i) => i.title)).toEqual([gift.title]);
    const back = Changed.parse((await u.call({ method: 'POST', url: '/v1/undo', payload: { id: r.id } })).json());
    expect(back.plan.items).toEqual([]);
    expect(log.join('')).not.toContain('secret gift');
  });
  it('refuses a change without a key, and one that nobody should send', async () => {
    const u = await signIn(ME);
    expect(code(await u.call({ method: 'POST', url: '/v1/changesets', payload: { ops: [{ op: 'item.create', item: gift }] } }))).toBe('VALIDATION_FAILED');
    for (const op of [{ op: 'item.restore', id: randomUUID(), status: 'open' }, { op: 'item.create', item: { ...gift, title: ' ' } }, { op: 'item.create', item: { ...gift, minutes: 7 } }, { op: 'settings.update', timezone: 'Mars/Base' }]) expect(code(await change(u, op))).toBe('VALIDATION_FAILED');
  });
  it('nobody reaches the things of somebody else', async () => {
    const u = await signIn(ME), friend = await signIn(FRIEND), r = Changed.parse((await change(u, { op: 'item.create', item: gift })).json());
    expect(code(await change(friend, { op: 'item.archive', id: r.plan.items[0]!.id }))).toBe('NOT_FOUND');
    expect((await change(friend, { op: 'entry.done', id: r.plan.entries[0]!.id, done: true })).statusCode).toBe(409);
    expect(code(await friend.call({ method: 'POST', url: '/v1/undo', payload: { id: r.id } }))).toBe('CHANGED_MEANWHILE');
    expect(Plan.parse((await friend.call({ url: '/v1/plan' })).json()).items).toEqual([]);
  });
});

describe('reminders', () => {
  const device = (n = 1) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/device-${n}`, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) }, label: 'My phone' });
  const minute = async () => { await app.inject({ method: 'POST', url: '/internal/tick', headers: { 'x-tick-secret': 't'.repeat(40) }, remoteAddress: from() }); await tick.settled(); };
  const fresh = async (email = ME) => { await t.owner.query('truncate notifications, devices'); const u = await signIn(email); return { ...u, add: (d: object = device()) => u.call({ method: 'POST', url: '/v1/devices', payload: d }), test: (inSeconds = 60) => u.call({ method: 'POST', url: '/v1/notifications/test', payload: { inSeconds } }), last: async () => (await u.call({ url: '/v1/notifications/test' })).json() }; };

  it('goes out with the first tick after its time, once, and not before', async () => {
    const u = await fresh();
    expect((await u.add()).statusCode).toBe(201);
    await u.test(60);
    await minute();
    expect(pushed).toHaveLength(0);
    clock.add({ seconds: 61 });
    await minute(); await minute();
    expect(pushed).toHaveLength(1);
    expect(pushed[0]!.to).toEqual({ endpoint: device().endpoint, keys: device().keys });
    expect(JSON.parse(pushed[0]!.message)).toMatchObject({ title: 'It works', url: '/settings' });
    expect(await u.last()).toMatchObject({ status: 'sent', sentAt: clock.now().toISOString() });
    expect((await u.call({ url: '/v1/devices' })).json()).toMatchObject([{ label: 'My phone', lastSuccessAt: clock.now().toISOString() }]);
  });
  it('the timer and the loop at the same moment still send it once', async () => {
    const u = await fresh(); await u.add(); await u.test(0);
    const second = createTick({ db: t.db, changes, calendar: { lookDue: async () => {} }, inbox: { readWaiting: async () => {} }, papers: { clean: async () => {} }, notifications: createNotifications({ db: t.db, now: clock.now, dataKey: Buffer.alloc(32, 7), push: async (to, message, { ttlS }) => { pushed.push({ to, message, ttlS }); return 'sent'; } }), now: clock.now, onError: (j) => problemsOfJobs.push(j) });
    await Promise.all([minute(), tick.reminders(), second.minute(), second.reminders()]);
    expect(pushed).toHaveLength(1);
  });
  it('after a long sleep an old one is not sent, and that is written down', async () => {
    const u = await fresh(); await u.add(); await u.test(0);
    clock.add({ hours: 2 }); await minute();
    expect(pushed).toHaveLength(0);
    expect(await u.last()).toMatchObject({ status: 'suppressed', error: 'TOO_OLD' });
  });
  it('tries again later when the push service is busy', async () => {
    const u = await fresh(); await u.add(); await u.test(0);
    answer = 'retry'; await minute(); await minute();
    expect(pushed).toHaveLength(1); // the second tick came too soon
    answer = 'sent'; clock.add({ seconds: 31 }); await minute();
    expect(await u.last()).toMatchObject({ status: 'sent' });
  });
  it('the app understands the answers when the switch and the test are used', async () => {
    const u = await fresh();
    Device.parse((await u.add()).json());
    expect(TestReminder.parse((await u.test()).json()).status).toBe('pending');
  });
  it('a busy phone gets it later, and the other device does not get it twice', async () => {
    const u = await fresh(); await u.add(); await u.add(device(2)); await u.test(0);
    answer = async (to) => (to.endpoint === device(2).endpoint ? 'retry' : 'sent'); await minute();
    expect(await u.last()).toMatchObject({ status: 'pending' });
    answer = 'sent'; clock.add({ seconds: 31 }); await minute();
    expect(pushed.map((p) => p.to.endpoint).sort()).toEqual([device(1), device(2), device(2)].map((d) => d.endpoint));
    expect(await u.last()).toMatchObject({ status: 'sent' });
  });
  it('one that is moved while it is on its way still comes at the new time', async () => {
    const u = await fresh(); await u.add(); await u.test(0);
    answer = async () => { await u.test(60); return 'sent'; }; await minute();
    expect(await u.last()).toMatchObject({ status: 'pending' });
    answer = 'sent'; clock.add({ seconds: 61 }); await minute();
    expect(pushed).toHaveLength(2);
  });
  it('finishes what a server left behind that was switched off in the middle', async () => {
    const u = await fresh(); await u.add(); await u.test(0);
    await t.owner.query("update notifications set status = 'sending', claimed_at = $1, attempts = 1", [clock.now()]);
    await minute(); expect(pushed).toHaveLength(0);
    clock.add({ minutes: 3 }); await minute(); expect(pushed).toHaveLength(1);
  });
  it('forgets a device that does not exist any more', async () => {
    const u = await fresh(); await u.add(); await u.add(device(2)); await u.test(0);
    answer = 'gone'; await minute();
    expect((await u.call({ url: '/v1/devices' })).json()).toEqual([]);
    expect(await u.last()).toMatchObject({ status: 'failed', error: 'REFUSED' });
    await u.test(0); await minute();
    expect(await u.last()).toMatchObject({ status: 'failed', error: 'NO_DEVICE' });
  });
  it('the same phone twice is one device, and one person cannot remove the phone of another', async () => {
    const u = await fresh(), { id } = (await u.add()).json();
    expect((await u.add()).json().id).toBe(id);
    const other = await signIn(FRIEND), remove = (x: typeof other) => x.call({ method: 'DELETE', url: `/v1/devices/${id}` });
    expect((await other.call({ url: '/v1/devices' })).json()).toEqual([]);
    expect((await remove(other)).statusCode).toBe(404);
    expect((await remove(u as never)).statusCode).toBe(204);
  });
  it('takes only real push services and complete devices', async () => {
    const u = await fresh();
    for (const bad of [{ ...device(), endpoint: 'https://127.0.0.1/x' }, { ...device(), endpoint: 'https://evil.example/' }, { ...device(), extra: 1 }, { endpoint: device().endpoint }, null]) expect(code(await u.add(bad as object))).toBe('VALIDATION_FAILED');
  });
  it('the push keys are not readable in the database', async () => {
    const u = await fresh(); await u.add();
    const { rows: [r] } = await t.owner.query('select push_keys from devices');
    expect(r.push_keys.toString('latin1')).not.toContain('aaaaaaaa');
  });
});

describe('the timer', () => {
  it('needs its secret', async () => {
    for (const headers of [{}, { 'x-tick-secret': 'wrong' }, { 'x-tick-secret': 't'.repeat(39) }]) expect((await app.inject({ method: 'POST', url: '/internal/tick', headers, remoteAddress: from() })).statusCode).toBe(401);
  });
  it('leaves a sign of life that Settings can show', async () => {
    await tick.minute();
    const u = await signIn(ME);
    expect((await u.call({ url: '/v1/health' })).json()).toMatchObject({ lastTick: clock.now().toISOString(), lastBackup: null });
    expect((await u.call({ url: '/v1/files' })).json()).toEqual({ state: 'here', missing: [] });
  });
  it('throws old things away once a day', async () => {
    const u = await signIn(ME), id = (await u.call({ url: '/v1/me' })).json().id, old = new Date(clock.now().getTime() - 15 * 86_400_000);
    await t.owner.query("insert into notifications (id, user_id, kind, dedupe_key, scheduled_for, ttl_s, payload, status, created_at) values (gen_random_uuid(), $1, 'old', 'old', $2, 1, '{}', 'sent', $2)", [id, old]);
    clock.add({ days: 1, minutes: 1 }); await tick.minute();
    expect((await t.owner.query("select 1 from notifications where kind = 'old'")).rowCount).toBe(0);
  });
  it('no job failed in all of this', () => expect(problemsOfJobs).toEqual([]));
});

it('a paper comes in as it is, only its owner can open it, and its name is never logged', async () => {
  const u = await signIn(ME), other = await signIn(FRIEND), payload = Buffer.from('%PDF-1.7 secret plan'), send = (what: object, body = payload) => u.call({ method: 'POST', url: '/v1/papers', payload: body, headers: { 'content-type': 'application/octet-stream', 'x-paper': encodeURIComponent(JSON.stringify(what)) } });
  const made = await send({ form: 'pdf', name: 'Zürich plan.pdf' }), { id } = made.json();
  expect(made.statusCode).toBe(201);
  expect((await u.call({ method: 'POST', url: `/v1/papers/${id}/words`, payload: { text: 'secret plan' } })).statusCode).toBe(204);
  const back = await u.call({ url: `/v1/papers/${id}/file` });
  expect([back.rawPayload.equals(payload), back.headers['content-type'], back.headers['cache-control'], back.headers['x-content-type-options']]).toEqual([true, 'application/pdf', 'private, max-age=31536000, immutable', 'nosniff']);
  expect((await other.call({ url: `/v1/papers/${id}/file` })).statusCode).toBe(404);
  expect((await other.call({ url: `/v1/papers/${id}/words` })).statusCode).toBe(404);
  expect((await app.inject({ url: `/v1/papers/${id}/file` })).statusCode).toBe(401);
  expect((await send({ form: 'photo', name: 'x' })).statusCode).toBe(422);
  expect((await send({ form: 'exe', name: 'x' })).statusCode).toBe(422);
  expect(log.join('')).not.toMatch(/rich plan|secret plan/);
});

it('the talk: a sentence is answered once, only its owner can read it, and it is never logged', async () => {
  const a = await signIn('me@example.com'), id = randomUUID(), say = (payload: object) => a.call({ method: 'POST', url: '/v1/chat', payload });
  const first = await say({ id, text: 'my secret surprise is done' }), again = await say({ id, text: 'my secret surprise is done' });
  expect(first.statusCode, first.body).toBe(200);
  expect(again.json()).toEqual(first.json());
  expect((await a.call({ url: '/v1/chat' })).json()).toEqual(first.json());
  expect((await app.inject('/v1/chat')).statusCode).toBe(401);
  expect((await say({ id: randomUUID(), text: '' })).statusCode).toBe(422);
  expect(log.join('')).not.toContain('secret surprise');
});

it('everything can be taken along, and an account goes for good only with the typed word', async () => {
  const f = await signIn(FRIEND);
  expect((await app.inject('/v1/export')).statusCode).toBe(401);
  const file = await f.call({ url: '/v1/export' });
  expect([file.statusCode, file.headers['content-type'], file.rawPayload.subarray(0, 2).toString()]).toEqual([200, 'application/zip', 'PK']);
  expect((await f.call({ method: 'DELETE', url: '/v1/me', payload: { word: 'yes' } })).statusCode).toBe(422);
  expect((await f.call({ url: '/v1/me' })).statusCode).toBe(200);
  expect((await f.call({ method: 'DELETE', url: '/v1/me', payload: { word: 'delete' } })).statusCode).toBe(204);
  expect((await f.call({ url: '/v1/me' })).statusCode).toBe(401);
  expect((await (await signIn(FRIEND)).call({ url: '/v1/plan' })).json()).toMatchObject({ items: [], routine: null }); // a new account, and an empty one
});

it('the log holds no address, no name, no code from the sign-in and no key', () => {
  const all = log.join('');
  expect(all).toContain('"route":"GET /v1/me"');
  for (const secret of [ME, FRIEND, STRANGER, 'code=', 'state=', 'fcm.googleapis.com', 'My phone', 't'.repeat(40)]) expect(all).not.toContain(secret);
});

describe('forwarding from WhatsApp', () => {
  let n = 0;
  const post = (body: unknown, secret = 'a'.repeat(32)) => { const raw = JSON.stringify(body); return app.inject({ method: 'POST', url: '/internal/whatsapp', payload: raw, remoteAddress: from(), headers: { 'content-type': 'application/json', 'x-hub-signature-256': `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}` } }); };
  const pack = (...messages: object[]) => ({ object: 'whatsapp_business_account', entry: [{ id: '1', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', messages } }] }] });
  const text = (who: string, body: string, id = `wamid.${++n}`) => ({ id, from: '919800000000', from_user_id: who, timestamp: '1', type: 'text', text: { body } });

  it('Meta proves itself with the word, and nobody else gets an answer', async () => {
    const ask = (word: string) => app.inject({ url: `/internal/whatsapp?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(word)}&hub.challenge=12345`, remoteAddress: from() });
    expect((await ask('a word of mine')).body).toBe('12345'); expect((await ask('another word')).statusCode).toBe(403);
    expect(log.join('')).not.toContain('WHATSAPP_SECRET');
    expect((await post(pack(text('IN.1', 'x')), 'b'.repeat(32))).statusCode).toBe(403); expect(log.join('')).toContain('WHATSAPP_SECRET');
  });
  it('connect, forward three things, get one letter. A stranger, a double and a photo do no harm', async () => {
    const me = await signIn(ME), letters = async () => (await me.call({ url: '/v1/inbox' })).json() as { name: string; status: string; id: string }[], state = async () => (await me.call({ url: '/v1/whatsapp' })).json();
    expect(await state()).toEqual({ on: true, connected: false });
    await post(pack(text('IN.me', 'Too early'))); expect(await letters()).toEqual([]);
    const { url, words } = (await me.call({ method: 'POST', url: '/v1/whatsapp' })).json() as { url: string; words: string };
    expect(url.startsWith('https://wa.me/15551234567?text=Connect%20')).toBe(true);
    await post(pack(text('IN.me', words.replace(/.$/, (c) => (c === 'A' ? 'Q' : 'A'))))); expect((await state()).connected).toBe(false);
    await post(pack(text('IN.me', words))); expect((await state()).connected).toBe(true);
    const form = text('IN.me', 'Bring the form on Monday');
    await post(pack(form)); await post(pack(form)); await post(pack(text('IN.me', 'And the photo'), text('IN.other', 'Not mine')));
    await post(pack({ id: 'p1', from_user_id: 'IN.me', type: 'image', image: { id: '9', caption: 'Exam on Friday' } }, { id: 'p2', from_user_id: 'IN.me', type: 'audio', audio: { id: '8' } }, { id: 'p3', type: 'odd' }));
    const all = await letters(), kept = all.find((l) => l.name.startsWith('WhatsApp'))!;
    expect(all.map((l) => l.status).sort()).toEqual(['failed', 'waiting']); expect(kept.name).toBe('WhatsApp: Bring the form on Monday');
    expect((await me.call({ url: `/v1/inbox/${kept.id}` })).json().text).toBe('Bring the form on Monday\n\nAnd the photo\n\nExam on Friday');
    expect(log.join('')).not.toMatch(/Bring the form|IN\.me|919800000000/);
    // later messages are a letter of their own, and after the way out nothing comes any more
    clock.add({ minutes: 20 }); await post(pack(text('IN.me', words))); expect((await letters()).length).toBe(2); // the sentence counts only once, and not for ever
    await me.call({ method: 'DELETE', url: '/v1/whatsapp' }); await post(pack(text('IN.me', 'Too late')));
    expect(await state()).toEqual({ on: true, connected: false }); expect((await letters()).length).toBe(2);
  });
});
