import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { Readable } from 'node:stream';
import { type Config, isLocal } from '@app/config';
import { type CalendarBox, type Changes, type Chat, createAccount, type Google, type HistoryBox, type Identity, type Inbox, NewPaper, type Notifications, type PaperBox, search, createWrong, type WeatherBox, type Whatsapp } from '@app/core';
import type { Db } from '@app/db';
import { AppError, type Health, Hunt, type Me, NewChange, NewDevice, MOST, NewLetter, NewLine, NewTestReminder, NewWrong } from '@app/domain';
import cookies from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import files from '@fastify/static';
import fastify, { type FastifyRequest, type FastifyServerOptions, LogController } from 'fastify';
import { z } from 'zod';
import { auth, me, stranger } from './auth.ts';
import { problems, read, sendProblem } from './problem.ts';

type Deps = {
  config: Config; db: Db; identity: Identity; google: Google; changes: Changes; notifications: Notifications; inbox: Inbox; chat: Chat; papers: PaperBox; whatsapp: Whatsapp; calendar: CalendarBox; history: HistoryBox; weather: WeatherBox;
  /** Starts the work that is due and comes back at once. */
  tick: () => void;
  startedAt: Date; webRoot: string; logger: NonNullable<FastifyServerOptions['logger']>;
};

export async function buildApp({ config, db, identity, google, changes, notifications, inbox, chat, papers, whatsapp, calendar, history, weather, tick, startedAt, webRoot, logger }: Deps) {
  const secure = !isLocal(config);
  // One proxy (Render) stands in front. Its word about the caller counts, what the caller claims does not.
  const app = fastify({ logger, logController: new LogController({ disableRequestLogging: true }), trustProxy: secure ? (_address, hop) => hop === 0 : false, bodyLimit: 64 * 1024, genReqId: () => randomUUID(), forceCloseConnections: 'idle' });
  problems(app);
  app.decorateRequest('session', null);

  // One line for each request: which route, how long, for whom (only as a hash). No addresses with contents, no bodies.
  app.addHook('onResponse', async (req, reply) => {
    const route = req.routeOptions.url;
    if (!route?.startsWith('/v1')) return;
    req.log.info({ traceId: req.id, route: `${req.method} ${route}`, status: reply.statusCode, ms: Math.round(reply.elapsedTime), ...(req.session && { user: createHash('sha256').update(req.session.userId).digest('hex').slice(0, 12) }) });
  });

  await app.register(cookies);
  await app.register(helmet, {
    // Hugging Face: only the two models that read photos on the device. They run as WebAssembly.
    contentSecurityPolicy: { useDefaults: false, directives: {
      defaultSrc: ["'none'"], scriptSrc: ["'self'", "'wasm-unsafe-eval'"], styleSrc: ["'self'"], fontSrc: ["'self'"], imgSrc: ["'self'", 'data:', 'blob:'], connectSrc: ["'self'", 'https://huggingface.co', 'https://*.hf.co'], workerSrc: ["'self'", 'blob:' /* the decoder for photos of an iPhone starts its own */], manifestSrc: ["'self'"],
      baseUri: ["'none'"], formAction: ["'self'"], frameAncestors: ["'none'"], ...(secure && { upgradeInsecureRequests: [] }),
    } },
    hsts: secure && { maxAge: 31_536_000, includeSubDomains: false },
    referrerPolicy: { policy: 'no-referrer' },
  });
  app.addHook('onRequest', async (_req, reply) => { reply.header('permissions-policy', 'camera=(self), microphone=(self), geolocation=(), payment=()'); });
  // The big files need no sign-in, and 5 GB a month is all there is. One phone needs about 70 of them, once.
  // shortcut: counted per address and in memory, use a total for all addresses if somebody ever attacks with many
  const file = (req: FastifyRequest) => req.routeOptions.url?.startsWith('/assets/') ?? false, counted = /^\/(v1|internal|assets|readyz)/;
  await app.register(rateLimit, { max: (req) => (file(req) ? 250 : 300), timeWindow: (req) => (file(req) ? 86_400_000 : 60_000), keyGenerator: (req) => `${file(req) ? 'file ' : ''}${req.ip}`, allowList: (req) => !counted.test(req.routeOptions.url ?? req.url) });

  // Another website can make the browser send a form here, with the cookie. It cannot add this header or fake where it comes from.
  app.addHook('onRequest', async (req) => {
    if (!req.url.startsWith('/v1') || req.method === 'GET' || req.method === 'HEAD') return;
    if (req.headers['x-requested-with'] !== 'assistant' || (req.headers.origin !== undefined && req.headers.origin !== config.PUBLIC_URL)) throw new AppError('REQUEST_REFUSED');
  });

  // ---------- is it alive? ----------
  app.get('/healthz', async () => ({ ok: true }));
  app.get('/readyz', async () => {
    try { await db.system.ping(); } catch (e) { throw new AppError('NOT_READY', 'The database does not answer.', { cause: e }); }
    return { ok: true };
  });

  // ---------- the timer from outside, every minute ----------
  const digest = (s: string) => createHash('sha256').update(s).digest(), expected = digest(config.TICK_SECRET);
  app.post('/internal/tick', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    const given = req.headers['x-tick-secret'];
    if (typeof given !== 'string' || !timingSafeEqual(digest(given), expected)) throw new AppError('UNAUTHENTICATED');
    tick();
    return reply.code(202).send({ ok: true });
  });

  // ---------- forwarded in WhatsApp. Meta signs what it passes on, so the bytes are needed as they came ----------
  await app.register(async (w) => {
    const often = { bodyLimit: 3_200_000, config: { rateLimit: { max: 120, timeWindow: '1 minute' } } };
    w.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_req, body, done) => done(null, body));
    w.get('/internal/whatsapp', often, async (req, reply) => {
      const q = z.object({ 'hub.mode': z.literal('subscribe'), 'hub.verify_token': z.string(), 'hub.challenge': z.string().regex(/^[\w.-]{1,200}$/) }).safeParse(req.query);
      if (!q.success || !whatsapp.knows(q.data['hub.verify_token'])) throw new AppError('REQUEST_REFUSED');
      return reply.type('text/plain').send(q.data['hub.challenge']);
    });
    w.post('/internal/whatsapp', often, async (req, reply) => {
      // Meta checks the word when it is set up, but never the secret. Without this line a wrong secret loses every message in silence.
      if (!Buffer.isBuffer(req.body) || !whatsapp.signed(req.body, req.headers['x-hub-signature-256'])) { req.log.warn({ job: 'whatsapp', refused: 'WHATSAPP_SECRET is not the app secret of the Meta app' }); throw new AppError('REQUEST_REFUSED'); }
      req.log.info({ job: 'whatsapp', ...(await whatsapp.take(req.body)) });
      return reply.code(200).send({ ok: true });
    });
  });

  // ---------- the app ----------
  const account = createAccount({ db, papers, now: () => new Date() }), wrong = createWrong({ db, changes, now: () => new Date() });
  const signedIn = auth(app, { identity, google, dataKey: config.DATA_KEY, secure, welcome: config.WELCOME_URL });
  await app.register(async (v1) => {
    v1.addHook('preHandler', signedIn);
    const id = z.strictObject({ id: z.uuid() }), few = { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } };

    v1.get('/me', async (req): Promise<Me> => { const s = me(req); return { id: s.userId, email: s.email, name: s.name, pushKey: config.VAPID_PUBLIC_KEY, timezone: s.timezone }; });
    // ---------- all of it, to take along or to delete for good ----------
    v1.get('/export', { config: { rateLimit: { max: 5, timeWindow: '1 hour' } } }, async (req, reply) => reply.headers({ 'content-type': 'application/zip', 'cache-control': 'no-store', 'content-disposition': 'attachment; filename="latewindow.zip"' }).send(await account.everything(me(req).userId)));
    v1.delete('/me', few, async (req, reply) => { read(z.strictObject({ word: z.literal('delete') }), req.body); await account.leave(me(req).userId); return reply.code(204).send(); });
    v1.get('/health', async (_req): Promise<Health> => {
      const beats = new Map((await db.system.heartbeats()).map((b) => [b.name, b.at.toISOString()]));
      return { lastTick: beats.get('tick') ?? null, lastBackup: beats.get('backup') ?? null, startedAt: startedAt.toISOString(), size: await db.system.size(), asked: await account.asked(me(_req).userId) };
    });
    // ---------- the plan, and the only two ways to change it ----------
    v1.get('/plan', (req) => changes.plan(me(req).userId));
    v1.post('/changesets', async (req) => { const { ops, yes, dry } = read(NewChange, req.body); return changes.apply(me(req).userId, read(z.uuid(), req.headers['idempotency-key']), ops, yes, dry); });
    v1.post('/undo', async (req) => changes.undo(me(req).userId, read(id, req.body).id));
    // ---------- the talk. The phone gives each sentence its id, so it can send it again after a lost connection, and read what was answered meanwhile ----------
    v1.post('/search', (req) => search(db, me(req).userId, read(Hunt, req.body).q));
    v1.get('/chat', (req) => chat.lines(me(req).userId));
    v1.post('/chat', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, (req) => chat.say(me(req).userId, read(NewLine, req.body)));
    // ---------- "This was wrong": numbers and codes for whoever repairs it ----------
    v1.get('/wrong', (req) => wrong.list(me(req).userId));
    v1.post('/wrong', few, async (req, reply) => { await wrong.keep(me(req).userId, read(NewWrong, req.body)); return reply.code(204).send(); });
    v1.delete('/wrong', few, async (req, reply) => { await wrong.drop(me(req).userId, read(z.strictObject({ ids: z.array(z.uuid()).min(1).max(100) }), req.body).ids); return reply.code(204).send(); });
    // ---------- the letters. What is found in them gets into the plan only through a change, like everything else ----------
    v1.get('/inbox', (req) => inbox.list(me(req).userId, !!read(z.strictObject({ wait: z.literal('1').optional() }), req.query).wait));
    v1.post('/inbox', { ...few, bodyLimit: 16 * 1024 * 1024 }, async (req, reply) => reply.code(201).send(await inbox.submit(me(req).userId, read(NewLetter, req.body))));
    v1.get('/inbox/kept', (req) => inbox.kept(me(req).userId));
    v1.get('/inbox/:id', (req) => inbox.text(me(req).userId, read(id, req.params).id));
    v1.post('/inbox/:id/read', few, async (req, reply) => { await inbox.again(me(req).userId, read(id, req.params).id); return reply.code(204).send(); });
    // ---------- forwarding from WhatsApp: is it connected, how to connect it, and the way out ----------
    v1.get('/done', (req) => history.finished(me(req).userId));
    v1.get('/gone', (req) => history.gone(me(req).userId));
    v1.get('/kept', (req) => history.kept(me(req).userId));
    v1.get('/review', (req) => history.review(me(req).userId, read(z.strictObject({ back: z.coerce.number().int().min(0).max(52) }), req.query).back));
    v1.get('/weather', async (req) => ({ sky: await weather.sky(me(req).userId) }));
    v1.post('/weather/places', few, (req) => weather.places(z.strictObject({ name: z.string().trim().min(2).max(80) }).parse(req.body).name)); // a POST, so the name is in no address
    v1.get('/calendar', (req) => calendar.state(me(req).userId));
    v1.post('/calendar', few, async (req) => { const { address } = z.strictObject({ address: z.string().max(500) }).parse(req.body), { userId } = me(req); await calendar.link(userId, address); return calendar.state(userId); });
    v1.post('/calendar/look', few, async (req) => { const { userId } = me(req); await calendar.again(userId); return calendar.state(userId); });
    v1.delete('/calendar', few, async (req, reply) => { await calendar.leave(me(req).userId); return reply.code(204).send(); });
    v1.get('/whatsapp', (req) => whatsapp.state(me(req).userId));
    v1.post('/whatsapp', few, async (req) => { const link = whatsapp.link(me(req).userId); if (!link) throw new AppError('NOT_FOUND'); return link; });
    v1.delete('/whatsapp', few, async (req, reply) => { await whatsapp.leave(me(req).userId); return reply.code(204).send(); });
    // ---------- papers and folders. A file comes in as it is, what it is stands in a header, so no name is ever in an address ----------
    v1.addContentTypeParser('application/octet-stream', (_req, body, done) => done(null, body));
    v1.get('/papers', (req) => papers.list(me(req).userId));
    v1.post('/papers', { bodyLimit: MOST.megabytes * 1e6 + 1, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
      let what: unknown;
      try { what = JSON.parse(decodeURIComponent(String(req.headers['x-paper']))); } catch { throw new AppError('VALIDATION_FAILED'); }
      if (!(req.body instanceof Readable)) throw new AppError('VALIDATION_FAILED');
      return reply.code(201).send(await papers.add(me(req).userId, read(NewPaper, what), req.body, Number(req.headers['content-length']) || 0));
    });
    v1.post('/papers/:id/words', { bodyLimit: MOST.letters * 4 }, async (req, reply) => { await papers.words(me(req).userId, read(id, req.params).id, read(z.strictObject({ text: z.string().min(1).max(MOST.letters) }), req.body).text); return reply.code(204).send(); });
    v1.get('/papers/:id/words', (req) => papers.read(me(req).userId, read(id, req.params).id));
    // the file never changes, so this phone may keep it. Nobody in between may.
    v1.get('/papers/:id/file', async (req, reply) => {
      const p = await papers.open(me(req).userId, read(id, req.params).id);
      return reply.headers({ 'content-type': p.type, 'content-length': p.size, 'cache-control': 'private, max-age=31536000, immutable', 'content-disposition': `inline; filename*=UTF-8''${encodeURIComponent(p.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}` }).send(p.body);
    });
    v1.post('/papers/:id/letter', async (req, reply) => { await papers.letter(me(req).userId, read(id, req.params).id, read(id, req.body).id); return reply.code(204).send(); });
    v1.get('/folders/:id', (req) => papers.inside(me(req).userId, read(id, req.params).id));
    v1.get('/devices', (req) => notifications.devices(me(req).userId));
    v1.post('/devices', few, async (req, reply) => reply.code(201).send(await notifications.addDevice(me(req).userId, read(NewDevice, req.body))));
    v1.delete('/devices/:id', async (req, reply) => { await notifications.removeDevice(me(req).userId, read(id, req.params).id); return reply.code(204).send(); });
    v1.get('/notifications', (req) => notifications.list(me(req).userId));
    v1.post('/notifications/read', async (req, reply) => { await notifications.read(me(req).userId, read(z.strictObject({ id: z.uuid().optional() }), req.body).id); return reply.code(204).send(); });
    v1.get('/notifications/test', (req) => notifications.lastTest(me(req).userId));
    v1.post('/notifications/test', few, async (req, reply) => reply.code(201).send(await notifications.test(me(req).userId, read(NewTestReminder, req.body).inSeconds)));
  }, { prefix: '/v1' });

  // Another app shared something, but the web app is not set up on that phone yet, so nobody took it there. Then it says so, instead of an error page.
  await app.register(async (s) => {
    s.addContentTypeParser('multipart/form-data', (_req, body, done) => { body.resume().on('end', () => done(null)).on('error', done); });
    s.post('/share', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, (_req, reply) => reply.redirect('/share?missed=1', 303));
  });

  // ---------- the web app from the same address ----------
  const built = existsSync(webRoot);
  if (built) await app.register(files, {
    root: webRoot, wildcard: false, preCompressed: true, index: false, cacheControl: false,
    // Files in assets have their content in the name and never change. Everything else is asked for again each time.
    setHeaders: (reply, path) => { reply.header('cache-control', /[\\/]assets[\\/]/.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache'); },
  });
  app.setNotFoundHandler((req, reply) => {
    const page = built && (req.method === 'GET' || req.method === 'HEAD') && !/^\/(v1|internal|assets)(\/|$)/.test(req.url) && !/\.\w+$/.test(req.url.split('?')[0]!);
    if (!page) return sendProblem(req, reply, 'NOT_FOUND');
    // Who has no key comes to the landing page first. The door itself and what another app shares stay open.
    if (config.WELCOME_URL && stranger(req, secure) && !/^\/(start|share)(\/|\?|$)/.test(req.url)) return reply.header('cache-control', 'no-store').redirect(config.WELCOME_URL);
    return reply.sendFile('index.html');
  });
  return app;
}
