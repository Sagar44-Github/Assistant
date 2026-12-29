import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { loadConfig } from '@app/config';
import { createGoogle, createIdentity, createNotifications } from '@app/core';
import { testDatabase } from '@app/testkit';
import { startFakeGoogle } from '@app/testkit/google';
import { type Browser, type BrowserContext, type Page, chromium } from 'playwright';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { buildApp } from '../../server/src/http/app.ts';
import { createTick } from '../../server/src/jobs/tick.ts';

const PORT = 41_000 + (process.pid % 9000), URL_ = `http://localhost:${PORT}`, now = () => new Date();
let browser: Browser, end: () => Promise<void>, stopServer: () => Promise<void>, minute: () => Promise<void>;

beforeAll(async () => {
  const [t, google] = await Promise.all([testDatabase(), startFakeGoogle([{ email: 'me@example.com', name: 'Me' }, { email: 'stranger@example.com', name: 'Stranger' }])]);
  const config = loadConfig({ PUBLIC_URL: URL_, DATABASE_URL: t.appUrl, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 's', OIDC_ISSUER: google.issuer, ALLOWED_EMAILS: 'me@example.com', TICK_SECRET: 't'.repeat(40), DATA_KEY: Buffer.alloc(32, 7).toString('base64'), VAPID_PUBLIC_KEY: 'B'.repeat(87), VAPID_PRIVATE_KEY: 'x'.repeat(43) });
  const notifications = createNotifications({ db: t.db, now, dataKey: config.DATA_KEY, push: async () => 'sent' }), tick = createTick({ db: t.db, notifications, now, onError: () => {} });
  const app = await buildApp({ config, db: t.db, notifications, tick: () => {}, startedAt: now(), webRoot: fileURLToPath(new URL('../dist', import.meta.url)), logger: false, identity: createIdentity({ db: t.db, now, allowed: config.ALLOWED_EMAILS }), google: createGoogle({ issuer: google.issuer, clientId: 'id', clientSecret: 's', redirectUri: `${URL_}/v1/auth/google/callback` }) });
  await app.listen({ port: PORT, host: 'localhost' });
  minute = async () => { await tick.minute(); await tick.settled(); };
  await minute();
  // on GitHub its own browser, on Windows the Edge that is already there. The picture is calculated without a graphics chip, so it is the same everywhere.
  browser = await chromium.launch({ ...(process.platform === 'win32' && { channel: 'msedge' }), args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  let up = true;
  stopServer = async () => { if (up) { up = false; await app.close(); } };
  end = async () => { await browser.close(); await stopServer(); await google.stop(); await t.close(); };
});
afterAll(() => end?.());

const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
/** Opens the app and writes down everything the browser complains about. */
async function open(more: { effects?: string; reducedMotion?: 'reduce'; textSize?: number } = {}) {
  const { effects = 'off', textSize, ...rest } = more, context = await browser.newContext({ ...phone, ...rest }), complaints: string[] = [];
  if (effects !== 'ask') await context.addInitScript((e) => { localStorage.setItem('effects', e); }, effects);
  if (textSize) await context.addInitScript((n) => { addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = `${n}%`; }); }, textSize);
  const page = await context.newPage();
  page.on('pageerror', (e) => complaints.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/401|ERR_CONNECTION_REFUSED/.test(m.text())) complaints.push(m.text()); });
  return { context, page, complaints };
}
async function signIn(page: Page, who = 'me@example.com') {
  await page.goto(URL_);
  await page.getByRole('link', { name: 'Sign in with Google' }).click();
  await page.getByRole('link', { name: who }).click();
}
const healthy = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
};
const worker = (c: BrowserContext, page: Page) => page.evaluate(async () => { await navigator.serviceWorker.ready; if (!navigator.serviceWorker.controller) await new Promise((r) => { navigator.serviceWorker.addEventListener('controllerchange', r); setTimeout(r, 3000); }); }).then(() => c);

it('a stranger stays outside, the owner comes in, and signing out closes the door', async () => {
  const { page, complaints, context } = await open();
  await signIn(page, 'stranger@example.com');
  expect(await page.getByRole('alert').textContent()).toContain('this account has no key');
  await healthy(page);
  await signIn(page);
  await page.getByRole('heading', { name: 'An empty building' }).waitFor();
  await healthy(page);
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByText('All lamps are fine.').waitFor();
  expect(new URL(page.url()).pathname).toBe('/settings');
  await healthy(page);
  await page.goBack();
  await page.getByRole('heading', { name: 'An empty building' }).waitFor();
  await page.getByRole('button', { name: /Getting started/ }).click();
  await page.getByText('One floor has light.').waitFor();
  await healthy(page);
  await page.getByRole('button', { name: 'To your building' }).click();
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: /Sign out/ }).click();
  await healthy(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('link', { name: 'Sign in with Google' }).waitFor();
  expect(await page.evaluate(() => localStorage.getItem('me'))).toBeNull();
  expect(complaints).toEqual([]);
  await context.close();
});

it('draws the building, and nothing breaks the security rules of the page', async () => {
  const { page, complaints, context } = await open({ effects: 'light' });
  await page.goto(URL_);
  await page.locator('.picture.ready canvas').waitFor({ timeout: 30_000 });
  await signIn(page);
  await page.locator('.picture.ready canvas').waitFor({ timeout: 30_000 });
  expect(complaints).toEqual([]);
  await context.close();
});

it('asks once how much may move when the phone wants less movement', async () => {
  const { page, context } = await open({ effects: 'ask', reducedMotion: 'reduce' });
  await page.goto(URL_);
  await page.getByRole('dialog').getByRole('button', { name: /^Off/ }).click();
  await page.locator('html[data-effects=off]').waitFor({ state: 'attached' });
  await page.reload();
  await page.getByRole('link', { name: 'Sign in with Google' }).waitFor();
  expect(await page.getByRole('dialog').count()).toBe(0);
  expect(await page.locator('canvas').count()).toBe(0);
  await context.close();
});

it('nothing is cut off with very large text on a small phone', async () => {
  const { page, context } = await open({ textSize: 200 });
  await page.setViewportSize({ width: 360, height: 640 });
  await signIn(page);
  for (const path of ['/today', '/settings', '/start']) {
    await page.goto(URL_ + path);
    await page.getByRole('heading', { level: 1 }).waitFor();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('main *')].every((e) => e.getBoundingClientRect().right <= innerWidth + 1))).toBe(true);
  }
  await context.close();
});

// the last one, because it switches the server off
it('opens without a connection and says so', async () => {
  const { page, context } = await open();
  await signIn(page);
  await page.getByRole('heading', { name: 'An empty building' }).waitFor();
  await worker(context, page);
  await stopServer();
  await context.setOffline(true);
  await page.goto(`${URL_}/today`);
  await page.getByRole('heading', { name: 'An empty building' }).waitFor();
  await page.getByText('You are offline.').waitFor();
  await page.goto(`${URL_}/settings`);
  await page.getByRole('heading', { name: 'Settings' }).waitFor();
  await context.close();
});
