import { fileURLToPath } from 'node:url';
import { ConfigError, isLocal, loadConfig } from '@app/config';
import { createCalendar, createChanges, createHistory, createChat, createGoogle, createIdentity, createInbox, createNotifications, createPapers, createWeather, createWhatsapp, chooseStore } from '@app/core';
import { createDb } from '@app/db';
import { createLlm, freeModels } from '@app/llm';
import { createPusher } from '@app/notify';
import { buildApp } from './http/app.ts';
import { createTick } from './jobs/tick.ts';

let config;
try { config = loadConfig(process.env); } catch (e) {
  if (!(e instanceof ConfigError)) throw e;
  console.error(e.message);
  process.exit(1);
}

const now = () => new Date();
const db = createDb(config.DATABASE_URL, { onError: (e) => app.log.error({ kind: e.name }, 'database connection lost') });
void db.warm().catch(() => undefined); // if the database does not answer, the next line says so
if (await db.system.seesEverything()) {
  console.error('The app cannot start. DATABASE_URL must use the role "app", not the owner of the database.');
  process.exit(1);
}
const push = createPusher({ subject: config.PUBLIC_URL.startsWith('https:') ? config.PUBLIC_URL : 'https://example.com', publicKey: config.VAPID_PUBLIC_KEY, privateKey: config.VAPID_PRIVATE_KEY });
const notifications = createNotifications({ db, now, push, dataKey: config.DATA_KEY });
const changes = createChanges({ db, now });
const failed = (job: string, e: unknown) => app.log.error({ job, kind: e instanceof Error ? e.name : 'unknown', code: (e as { cause?: { code?: string } }).cause?.code }, 'job failed');
const llm = createLlm({ models: freeModels({ groq: config.AI_KEY, openrouter: config.AI_KEY_OPENROUTER, cloudflare: config.AI_KEY_CLOUDFLARE, account: config.AI_ACCOUNT_CLOUDFLARE }) });
const inbox = createInbox({ db, now, onError: (e) => failed('letter', e), llm }), chat = createChat({ db, changes, inbox, llm, now });
const papers = createPapers({ db, now, store: chooseStore({ url: config.FILES_URL, key: config.FILES_KEY, dir: isLocal(config) ? (config.FILES_DIR ?? fileURLToPath(new URL('../../../.cache/files', import.meta.url))) : undefined }) });
const { WHATSAPP_NUMBER: number, WHATSAPP_SECRET: secret, WHATSAPP_WORD: word } = config;
const whatsapp = createWhatsapp({ db, inbox, dataKey: config.DATA_KEY, allowed: config.ALLOWED_EMAILS, now, settings: number && secret && word ? { number, secret, word } : undefined });
const calendar = createCalendar({ db, changes, dataKey: config.DATA_KEY, now, onError: (e) => failed('calendar', e) });
const tick = createTick({ db, changes, calendar, notifications, inbox, papers, now, onError: failed });
const app = await buildApp({
  config, db, changes, notifications, inbox, chat, papers, whatsapp, calendar, history: createHistory({ db, now }), weather: createWeather({ db, now, onError: (e) => failed('weather', e) }), startedAt: now(), tick: () => void tick.minute(),
  identity: createIdentity({ db, now, allowed: config.ALLOWED_EMAILS }),
  google: createGoogle({ issuer: config.OIDC_ISSUER, clientId: config.GOOGLE_CLIENT_ID, clientSecret: config.GOOGLE_CLIENT_SECRET, redirectUri: `${config.PUBLIC_URL}/v1/auth/google/callback` }),
  webRoot: fileURLToPath(new URL('../../web/dist', import.meta.url)), logger: { level: 'info' },
});
const loop = setInterval(() => void tick.reminders(), 15_000);

let stopping = false;
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, async () => {
  if (stopping) return;
  stopping = true;
  clearInterval(loop);
  setTimeout(() => process.exit(1), 20_000).unref(); // Render waits 30 seconds, then it cuts everything off
  await app.close();
  await tick.settled();
  await db.close();
  process.exit(0);
});

await app.listen({ port: config.PORT, host: config.PUBLIC_URL.startsWith('https:') ? '0.0.0.0' : '127.0.0.1' });
