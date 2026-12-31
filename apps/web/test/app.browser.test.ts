import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { loadConfig } from '@app/config';
import { createCalendar, createChanges, createHistory, createWeather, createChat, createGoogle, createIdentity, createInbox, createNotifications, createPapers, createWhatsapp, folderStore } from '@app/core';
import { testDatabase } from '@app/testkit';
import { startFakeGoogle } from '@app/testkit/google';
import { strToU8, zipSync } from 'fflate';
import { type Browser, type BrowserContext, type Locator, type Page, chromium } from 'playwright';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { buildApp } from '../../server/src/http/app.ts';
import { createTick } from '../../server/src/jobs/tick.ts';

const PORT = 41_000 + (process.pid % 9000), URL_ = `http://localhost:${PORT}`, now = () => new Date();
/** Stands in for the AI: it copies what the test put into the letter. */
const seen: { text: string; images: number }[] = [], found = (more: object) => ({ title: '', kind: 'task', day_words: null, day_guess: null, from_words: null, to_words: null, minutes: 30, minutes_said: false, scene: 'desk', area: null, parts: [], quote: '', unclear: 'no', ...more });
const reader = { on: true, complete: async ({ text, images = [] }: { text: string; images?: string[] }) => {
  seen.push({ text, images: images.length });
  if (text.includes('<plan>')) return { ok: true, prompt: 'x', data: { say: null, add: [], acts: [{ do: 'away', thing: null, or: null, day: null, until: null, from: '8', to: null, amount: null, name: null, maybe: false }] } };
  if (text.includes('Timetable')) return { ok: true, prompt: 'x', data: { things: [['Maths', 'Mon and Wed', '9:00', '10:00'], ['Physics', 'Tue', '11:00', '12:30'], ['Art', 'Tue', '12:00', '1:00 pm']].map(([title, day_words, from_words, to_words]) => found({ title, kind: 'weekly', day_words, from_words, to_words, quote: title })) } };
  return { ok: true, prompt: 'x', data: images.length ? { text: 'Pay for the bus by Friday', clear: false } : { things: [found({ title: 'Bring the kite', day_words: 'tomorrow', quote: 'Bring the kite tomorrow' }), found({ title: 'Museum trip', kind: 'event', day_guess: new Date(Date.now() + 9 * 86_400_000).toISOString().slice(0, 10), quote: 'The museum trip is soon' }), found({ title: 'Pay for the bus', kind: 'deadline', day_words: 'Friday', quote: 'Pay for the bus by Friday' })] } };
} } as unknown as Parameters<typeof createInbox>[0]['llm'];
/** Two pages: one with words, and one where the letters are only drawn. */
const PDF = `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R 5 0 R]/Count 2>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F 6 0 R>>>>>>endobj\n4 0 obj<</Length 57>>stream\nBT /F 14 Tf 20 100 Td (The museum trip is soon, it says) Tj ET\nendstream endobj\n5 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 7 0 R>>endobj\n7 0 obj<</Length 171>>stream\n20 50 m 25 120 45 120 50 50 c f 60 50 m 65 120 85 120 90 50 c f 100 50 m 105 120 125 120 130 50 c f 140 50 m 145 120 165 120 170 50 c f 180 50 m 185 120 205 120 210 50 c f\nendstream endobj\n6 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>`;
let browser: Browser, end: () => Promise<void>, stopServer: () => Promise<void>, minute: () => Promise<void>;

beforeAll(async () => {
  const [t, google] = await Promise.all([testDatabase(), startFakeGoogle([{ email: 'me@example.com', name: 'Me' }, { email: 'stranger@example.com', name: 'Stranger' }])]);
  const config = loadConfig({ PUBLIC_URL: URL_, DATABASE_URL: t.appUrl, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 's', OIDC_ISSUER: google.issuer, ALLOWED_EMAILS: 'me@example.com', TICK_SECRET: 't'.repeat(40), DATA_KEY: Buffer.alloc(32, 7).toString('base64'), VAPID_PUBLIC_KEY: 'B'.repeat(87), VAPID_PRIVATE_KEY: 'x'.repeat(43) });
  const notifications = createNotifications({ db: t.db, now, dataKey: config.DATA_KEY, push: async () => 'sent' }), changes = createChanges({ db: t.db, now }), inbox = createInbox({ db: t.db, now, llm: reader, onError: (e) => { throw e; } }), papers = createPapers({ db: t.db, now, store: folderStore(mkdtempSync(join(tmpdir(), 'papers-'))) }), tick = createTick({ db: t.db, changes, calendar: { lookDue: async () => {} }, notifications, inbox, papers, now, onError: () => {} });
  const app = await buildApp({ config, db: t.db, changes, notifications, inbox, papers, history: createHistory({ db: t.db, now: () => new Date() }), weather: createWeather({ db: t.db, now: () => new Date(), load: async () => { throw new Error('no network in tests'); }, onError: () => {} }), calendar: createCalendar({ db: t.db, changes, dataKey: config.DATA_KEY, now: () => new Date(), onError: () => {}, load: async () => ({ status: 404, text: '' }) }), whatsapp: createWhatsapp({ db: t.db, inbox, dataKey: config.DATA_KEY, allowed: config.ALLOWED_EMAILS, now, settings: { number: '15551234567', secret: 'a'.repeat(32), word: 'a word of mine' } }), chat: createChat({ db: t.db, changes, inbox, llm: reader, now }), tick: () => {}, startedAt: now(), webRoot: fileURLToPath(new URL('../dist', import.meta.url)), logger: false, identity: createIdentity({ db: t.db, now, allowed: config.ALLOWED_EMAILS }), google: createGoogle({ issuer: google.issuer, clientId: 'id', clientSecret: 's', redirectUri: `${URL_}/v1/auth/google/callback` }) });
  let phones = 0; // one address may only load 250 files a day, and every test here is a new phone
  app.server.on('connection', (s) => Object.defineProperty(s, 'remoteAddress', { value: `10.0.0.${++phones % 250}` }));
  await app.listen({ port: PORT, host: 'localhost' });
  minute = async () => { await tick.minute(); await tick.settled(); };
  await minute();
  // the browser that is already there: Edge on Windows, Chrome on GitHub. The picture is calculated without a graphics chip, so it is the same everywhere.
  browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : 'chrome', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  let up = true;
  stopServer = async () => { if (up) { up = false; await app.close(); } };
  end = async () => { await browser.close(); await stopServer(); await google.stop(); await t.close(); };
});
afterAll(() => end?.());

const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
/** Opens the app and writes down everything the browser complains about. */
async function open(more: { effects?: string; reducedMotion?: 'reduce'; textSize?: number; timezoneId?: string } = {}) {
  const { effects = 'off', textSize, ...rest } = more, context = await browser.newContext({ ...phone, ...rest }), complaints: string[] = [];
  if (effects !== 'ask') await context.addInitScript((e) => { localStorage.setItem('effects', e); }, effects);
  if (textSize) await context.addInitScript((n) => { addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = `${n}%`; }); }, textSize);
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  page.on('pageerror', (e) => complaints.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/401|ERR_CONNECTION_REFUSED/.test(m.text())) complaints.push(m.text()); });
  return { context, page, complaints };
}
async function signIn(page: Page, who = 'me@example.com', guide = false) {
  await page.goto(URL_);
  await page.getByRole('link', { name: 'Sign in with Google' }).waitFor();
  if (!guide) await page.evaluate(() => localStorage.setItem('first', '{"at":6}')); // the guide of the first start was here already
  await page.getByRole('link', { name: 'Sign in with Google' }).click();
  await page.getByRole('link', { name: who }).click();
}
const healthy = async (page: Page) => {
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished))); // colors count when a sheet is there, not while it fades in
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
};
/** A place on earth where it is ten in the morning now, so there is always enough day left for the test. */
const morning = () => { const off = ((10 - new Date().getUTCHours() + 36) % 24) - 12; return off ? `Etc/GMT${off > 0 ? '-' : '+'}${Math.abs(off)}` : 'Etc/GMT'; };
const throwIn = async (page: Page) => { await page.getByRole('navigation').getByRole('button', { name: 'Throw in' }).click(); await page.getByRole('button', { name: 'Fill it in by hand' }).click(); };
const more = async (page: Page, place: string) => { await page.getByRole('button', { name: 'More' }).click(); await page.getByRole('link', { name: place }).click(); };
const line = (page: Page, text: string | RegExp) => page.getByRole('status').filter({ hasText: text }).waitFor();
/** What other tests left can be in the way, a class at the same time for example. Then the app asks first, and the answer is yes. */
const agree = async (page: Page, done: Locator) => { const yes = page.getByRole('button', { name: 'Yes, do it' }); await yes.or(done).first().waitFor(); if (await yes.isVisible()) await yes.click(); await done.waitFor(); };
const worker = (c: BrowserContext, page: Page) => page.evaluate(async () => { await navigator.serviceWorker.ready; if (!navigator.serviceWorker.controller) await new Promise((r) => { navigator.serviceWorker.addEventListener('controllerchange', r); setTimeout(r, 3000); }); }).then(() => c);

it('a stranger stays outside, the owner comes in, and signing out closes the door', async () => {
  const { page, complaints, context } = await open();
  await signIn(page, 'stranger@example.com');
  expect(await page.getByRole('alert').textContent()).toContain('has no key here yet');
  await healthy(page);
  await signIn(page);
  await page.getByRole('heading', { name: 'An empty building' }).waitFor();
  // Somebody new is shown around: forth and back, over three pages, and a reload does not begin again
  const stop = (n: number) => page.getByRole('dialog', { name: `Tour, ${n} of 6` }), next = (name = 'Next') => page.getByRole('button', { name, exact: true }).click();
  await stop(1).waitFor(); await healthy(page);
  await next('Show me around'); await stop(2).waitFor(); await next(); await stop(3).waitFor(); await next('Previous'); await stop(2).waitFor();
  await page.reload(); await stop(2).waitFor(); await next(); await next(); await stop(4).waitFor();
  expect(new URL(page.url()).pathname).toBe('/week');
  await next(); await stop(5).waitFor(); await healthy(page); await next(); await stop(6).waitFor(); await next('Finish');
  await line(page, 'The tour waits for you in Settings.');
  expect(new URL(page.url()).pathname).toBe('/today');
  await page.reload(); await page.getByRole('heading', { name: 'An empty building' }).waitFor();
  expect(await page.locator('.tour').count()).toBe(0); // once is enough
  await page.getByRole('button', { name: 'More' }).click();
  await healthy(page);
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByText('All lamps are fine.').waitFor();
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('MAIN'); // the keys begin at the top of the new page
  expect(new URL(page.url()).pathname).toBe('/settings');
  await healthy(page);
  await page.goBack();
  await page.getByRole('heading', { name: 'An empty building' }).waitFor();
  await page.getByRole('button', { name: /Getting started/ }).click();
  await page.getByText('One floor has light.').waitFor();
  await healthy(page);
  await page.getByRole('button', { name: 'To your building' }).click();
  await more(page, 'Settings');
  await page.getByRole('button', { name: /Sign out/ }).click();
  await healthy(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('link', { name: 'Sign in with Google' }).waitFor();
  expect(await page.evaluate(() => localStorage.getItem('me'))).toBeNull();
  expect(complaints).toEqual([]);
  await context.close();
});

it('the first start: a dark building, a day, an order, and every step can wait', async () => {
  const { page, complaints, context } = await open();
  await signIn(page, undefined, true);
  await page.getByRole('heading', { name: 'This building is yours' }).waitFor();
  await page.getByRole('button', { name: 'Go on' }).click();
  await healthy(page);
  await page.getByRole('group', { name: 'At the weekend' }).getByLabel('I get up').fill('10:30');
  await page.getByRole('button', { name: 'That is my day' }).click();
  await page.getByRole('heading', { name: /What comes first/ }).waitFor();
  await page.getByRole('button', { name: 'Undo' }).click(); // the other tests want the usual day
  await line(page, /^Taken back/); // colors do not count while it fades in
  await healthy(page);
  await page.getByRole('button', { name: 'Like this' }).click();
  await page.getByRole('button', { name: 'I have none' }).click();
  await page.getByRole('heading', { name: 'What is on your mind?' }).waitFor();
  await page.getByRole('button', { name: 'Later' }).click();
  await page.getByRole('button', { name: 'Later' }).click();
  await page.getByText('Three floors have light.').waitFor();
  await healthy(page);
  await page.getByRole('button', { name: 'Do not show this again' }).click();
  await page.getByRole('heading', { name: 'An empty building' }).waitFor();
  expect(await page.getByRole('button', { name: /Getting started/ }).count()).toBe(0);
  expect(complaints).toEqual([]);
  await context.close();
});

it('draws the building, the window of the Routine page and the street of the week, and nothing breaks the security rules of the page', { timeout: 150_000 }, async () => {
  const { page, complaints, context } = await open({ effects: 'light' });
  await page.goto(URL_);
  await page.locator('.picture.ready canvas').waitFor({ timeout: 30_000 });
  await signIn(page);
  await page.locator('.picture.ready canvas').waitFor({ timeout: 30_000 });
  for (const path of ['/routine', '/settings', '/later', '/month', '/priorities', '/week']) { // only the place itself can make this picture ready
    await page.goto(URL_ + path);
    await page.locator('.picture.ready canvas').waitFor({ timeout: 40_000 });
    if (path === '/priorities') await page.locator('.picture[data-at=prio]').waitFor(); // from here on the letters are the words
  }
  await page.locator('.street[data-at]').waitFor(); // the days lie under their buildings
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
  await page.goto(`${URL_}/today`);
  await throwIn(page);
  expect(await page.evaluate(() => [...document.querySelectorAll('dialog[open] *')].every((e) => e.getBoundingClientRect().right <= innerWidth + 1))).toBe(true);
  for (const path of ['/today', '/today/full', '/why', '/week', '/settings', '/start', '/routine']) {
    await page.goto(URL_ + path);
    await page.getByRole('heading', { level: 1 }).waitFor();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('main *:not(.which *)')].every((e) => e.getBoundingClientRect().right <= innerWidth + 1))).toBe(true);
  }
  await context.close();
});

it('the whole loop: throw something in, see its time, tick it, take it back, tick it again', async () => {
  const { page, complaints, context } = await open({ timezoneId: morning() });
  await signIn(page);
  await throwIn(page);
  await healthy(page);
  await page.getByLabel('What is it called?').fill('Read chapter 3');
  await page.getByLabel('How long does it take?').selectOption('45');
  await page.getByLabel('In the window').selectOption('Reading');
  await page.getByRole('button', { name: 'Put it in my plan' }).click();
  await line(page, /^Read chapter 3 is today, by .+\sPM\./);
  await page.getByRole('heading', { name: /^45\smin of work left/ }).waitFor();
  await page.getByRole('button', { name: /^Read chapter 3 45\smin, by .+\sPM$/ }).waitFor();
  await healthy(page);

  await page.reload();
  const light = page.getByRole('switch', { name: 'Read chapter 3: done' });
  await light.click();
  await line(page, 'Read chapter 3 is done.');
  await page.getByRole('heading', { name: 'All lights are off' }).waitFor();
  await page.getByRole('button', { name: 'Undo' }).click();
  await line(page, 'Taken back');
  expect(await light.getAttribute('aria-checked')).toBe('false');
  await light.click();
  await page.getByRole('button', { name: '1 light already off' }).click();
  expect(await light.getAttribute('aria-checked')).toBe('true');

  // an event is one thing on its day, and nothing comes before it
  await throwIn(page);
  await page.getByText('Something that happens').click();
  await page.getByLabel('What is it called?').fill('Fishing');
  const next = new Date(); next.setUTCMonth(next.getUTCMonth() + 1, 12);
  await page.getByLabel('Day', { exact: true }).fill(next.toISOString().slice(0, 10));
  await page.getByRole('button', { name: 'Put it in my plan' }).click();
  await line(page, /^Fishing is on 12 /);
  await page.getByRole('button', { name: '1 thing on other days' }).click();
  await page.getByRole('button', { name: /^Fishing On 12 / }).click();
  await page.getByText('It is one thing on its day.').waitFor();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('heading', { name: 'All lights are off' }).waitFor();
  await page.goForward();
  await page.getByRole('heading', { name: 'Fishing' }).waitFor();
  await healthy(page);
  const plan = await page.evaluate(async () => (await fetch('/v1/plan')).json()) as { items: { id: string; title: string }[]; entries: { itemId: string }[] }, fishing = plan.items.filter((i) => i.title === 'Fishing');
  expect(fishing).toHaveLength(1);
  expect(plan.entries.filter((e) => e.itemId === fishing[0]!.id)).toEqual([]);

  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Yes, do it' }).click();
  await line(page, 'Fishing is deleted.');
  await page.getByRole('heading', { name: 'All lights are off' }).waitFor(); // and it goes back by itself
  expect(await page.getByText('Fishing', { exact: true }).count()).toBe(0);
  expect(complaints).toEqual([]);
  await context.close();
});

it('Today by hand: push a row aside, hold it, and see how the day adds up', async () => {
  const { page, complaints, context } = await open({ timezoneId: morning() });
  await signIn(page);
  await throwIn(page);
  await page.getByLabel('What is it called?').fill('Sort the photos');
  await page.getByLabel('How firm is the day?').selectOption('It may wait a few days');
  await page.getByRole('button', { name: 'Put it in my plan' }).click();
  await line(page, /^Sort the photos is today/);
  const row = page.getByRole('button', { name: /^Sort the photos/ }), hand = async (dx: number, rest = 0) => {
    const b = (await row.boundingBox())!, x = b.x + b.width / 2, y = b.y + b.height / 2;
    await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(rest); if (dx) await page.mouse.move(x + dx, y, { steps: 6 }); await page.mouse.up();
  };
  await hand(30); // too little: it goes back, and nothing is opened
  expect(new URL(page.url()).pathname).toBe('/today');
  await hand(0, 600);
  await healthy(page);
  await page.getByRole('group', { name: 'How much of it is done?' }).getByRole('button', { name: '50 %' }).click();
  await line(page, /Sort the photos/);
  await page.getByRole('heading', { name: /^15\smin of work left/ }).waitFor();
  await hand(-200);
  await line(page, /^Sort the photos is tomorrow now/);
  await page.getByRole('button', { name: 'Undo' }).click();
  await line(page, 'Taken back');
  await page.getByRole('button', { name: /^How today adds up/ }).click();
  await page.getByRole('heading', { name: /^15\smin of / }).waitFor();
  await healthy(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await hand(200);
  await line(page, 'Sort the photos is done.');
  await page.getByRole('heading', { name: 'All lights are off' }).waitFor();
  expect(complaints).toEqual([]);
  await context.close();
});

it('One task: every fact is changed right on its page', async () => {
  const { page, complaints, context } = await open({ timezoneId: morning() });
  await signIn(page);
  await throwIn(page);
  await page.getByLabel('What is it called?').fill('Write the letter');
  await page.getByLabel('How long does it take?').selectOption('I do not know yet');
  await page.getByRole('button', { name: 'Put it in my plan' }).click();
  await line(page, /^Write the letter is today/);
  await page.getByRole('button', { name: /^Write the letter/ }).click();
  const fact = (name: RegExp) => page.locator('.facts').getByRole('button', { name }), day = async (n: number) => { await page.getByRole('button', { name: 'Today', exact: true }).click(); await page.getByRole('button', { name: 'Next month' }).click(); await page.getByRole('button', { name: new RegExp(`^\\w+,? ${n} `) }).click(); };
  await fact(/^Takes 1\sh my guess/).waitFor();
  await page.getByRole('button', { name: 'Your guess is right' }).click();
  await line(page, /^Write the letter takes 1\sh\./);
  await healthy(page);
  await fact(/^Due/).click();
  await day(15);
  await healthy(page);
  await page.getByRole('button', { name: 'That day' }).click();
  await line(page, /^Write the letter is /);
  await fact(/^Planned for/).click();
  await day(10);
  await page.getByRole('button', { name: 'Move it' }).click();
  await line(page, /^Write the letter is .* now, and stays there\./);
  await fact(/^Planned for .* you put it there/).waitFor();
  await fact(/^Notes/).click();
  await page.getByLabel('Only you see them').fill('Two pages');
  await page.getByRole('button', { name: 'Save it' }).click();
  await line(page, 'The note on Write the letter is saved.');
  await fact(/^In the window/).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Writing' }).click();
  await line(page, 'In the window of Write the letter: Writing.');
  await page.getByRole('button', { name: 'Change the name' }).click();
  await page.getByLabel('Name').fill('Write to grandma');
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: 'Write to grandma' }).waitFor();
  await fact(/^Notes Two pages/).waitFor(); // nothing else was lost on the way
  await page.getByRole('button', { name: '50 %' }).click();
  await fact(/^Takes 1\sh 30\smin to go/).waitFor();
  expect(complaints).toEqual([]);
  await context.close();
});

it('Week: a task goes to another day by a tap or by its handle, and says before what that costs', async () => {
  const { page, complaints, context } = await open({ timezoneId: morning() });
  await signIn(page);
  await throwIn(page);
  await page.getByLabel('What is it called?').fill('Paint the fence');
  await page.getByLabel('How firm is the day?').selectOption('It may wait a few days');
  await page.getByRole('button', { name: 'Put it in my plan' }).click();
  await line(page, /^Paint the fence is today/);
  await page.getByRole('navigation').getByRole('link', { name: 'Week' }).click();
  const day = (k: number) => page.locator('.street button').nth(k), handle = page.getByRole('button', { name: 'Move Paint the fence' });
  await handle.click();
  await day(3).click();
  await page.getByText(/ then has .* That is later than you wanted, but it may wait\.$/).waitFor();
  await healthy(page);
  await page.getByRole('button', { name: 'Move it' }).click();
  await line(page, /^Paint the fence is .* now, and stays there\./);
  await page.locator('.street [aria-pressed=true]').and(day(3)).waitFor(); // the page goes with it
  await page.getByText(/You put it here$/).waitFor();
  const from = (await handle.boundingBox())!, to = (await day(5).boundingBox())!;
  await page.mouse.move(from.x + from.width - 10, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + 10, { steps: 6 });
  expect(await page.locator('.ghost').textContent()).toBe('Paint the fence');
  await page.mouse.up();
  await page.getByRole('button', { name: 'Move it' }).click();
  await page.locator('.street [aria-pressed=true]').and(day(5)).waitFor();
  await page.getByRole('button', { name: 'Undo' }).click();
  await line(page, /^Taken back: “Paint the fence is/);
  await day(3).click();
  await handle.waitFor();
  expect(complaints).toEqual([]);
  await context.close();
});

it('Priorities, No date yet, Month, a changed day and the limit: all by hand, and all of it can be taken back', { timeout: 90_000 }, async () => {
  const { page, complaints, context } = await open({ timezoneId: morning() });
  await signIn(page);
  await more(page, 'Priorities');
  const letter = (name: string) => page.locator('.rank button').filter({ hasText: name }), order = () => page.locator('.rank b').allTextContents();
  await letter('Studies').press('ArrowDown');
  await line(page, 'Health comes before Studies now.');
  const a = (await letter('Hobbies').boundingBox())!, b = (await letter('Family').boundingBox())!;
  await page.mouse.move(a.x + 20, a.y + 20); await page.mouse.down(); await page.mouse.move(b.x + 20, b.y + 20, { steps: 8 }); await page.mouse.up();
  await line(page, 'Hobbies comes before Family now.');
  expect(await order()).toEqual(['Health', 'Studies', 'Hobbies', 'Family', 'Money', 'Errands']);
  await healthy(page);
  await page.getByRole('button', { name: 'Add a line' }).click(); await page.getByLabel('What part of your life is it?').fill('health'); await page.getByRole('button', { name: 'Save it' }).click();
  await page.getByText('It is on the board already.').waitFor();
  await page.getByLabel('What part of your life is it?').fill('Music'); await page.getByRole('button', { name: 'Save it' }).click();
  await line(page, 'Music is on the board now.');

  await throwIn(page);
  await page.getByText('No date yet', { exact: true }).last().click();
  await page.getByRole('textbox', { name: 'What is it called?' }).fill('Learn a new song'); await page.getByLabel('Belongs to').selectOption('Music');
  await page.getByRole('button', { name: 'Put it down' }).click();
  await line(page, 'Learn a new song waits without a date.');
  await letter('Music').click(); await page.getByText('1 open thing belongs to it.').waitFor();
  await page.getByRole('button', { name: 'Take it off the board' }).click(); await page.getByText('It belongs to Errands then.').waitFor(); await healthy(page);
  await page.getByRole('button', { name: 'Take it off', exact: true }).click(); await line(page, /What belonged there belongs to Errands now\./);

  await more(page, 'No date yet');
  await page.getByText('New, Errands').waitFor(); await healthy(page);
  await page.getByRole('button', { name: 'Give Learn a new song a time' }).click(); await page.getByRole('button', { name: 'Tomorrow' }).click(); await page.getByRole('button', { name: 'Take it along' }).click();
  await page.getByRole('heading', { name: 'Nothing vague' }).waitFor();
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('heading', { name: 'No date yet' }).waitFor();

  await page.getByRole('navigation').getByRole('link', { name: 'Week' }).click(); await page.getByRole('button', { name: 'Month' }).click();
  await page.getByRole('button', { name: 'The month after' }).click();
  await page.locator('.wins button').nth(14).click(); await page.locator('.wins [aria-pressed=true]').and(page.locator('.wins button').nth(14)).waitFor();
  await healthy(page);

  await page.getByRole('navigation').getByRole('link', { name: 'Today' }).click();
  await page.getByRole('button', { name: /^Something changed\?/ }).click(); await healthy(page);
  await page.getByRole('button', { name: /^I have less time today/ }).click(); await page.getByRole('button', { name: 'Half of it' }).click();
  await page.getByRole('button', { name: 'Yes, do it' }).click();
  await page.getByRole('heading', { name: 'You have less time today' }).or(page.getByRole('button', { name: /^Something changed\?.*I plan around it/ })).first().waitFor();
  await page.getByRole('button', { name: 'Undo' }).click(); await line(page, /^Taken back/);

  await more(page, 'Settings');
  const top = (on: boolean) => page.getByRole('switch', { name: 'Missed work goes on top', checked: on });
  await top(true).click(); await top(false).waitFor(); await page.getByRole('button', { name: 'Undo' }).click(); await top(true).waitFor();
  const times = (on: boolean) => page.getByRole('switch', { name: 'Times to finish by', checked: on });
  await times(true).click(); await times(false).waitFor();
  await page.getByRole('link', { name: 'Today' }).click(); await page.getByRole('heading', { level: 1 }).waitFor(); await healthy(page);
  expect(await page.getByRole('main').innerText()).not.toMatch(/as soon as you can|\d(?: min| h), by \d/); await page.screenshot({ path: '.cache/today-without-times.png' });
  await more(page, 'Settings'); await page.getByRole('button', { name: /^How long things take you/ }).click(); await page.getByText('Only my guesses follow your pace').waitFor(); await page.getByRole('button', { name: 'Good', exact: true }).click();
  await times(false).click(); await times(true).waitFor();
  await page.getByRole('button', { name: /^Your limit for a day/ }).click(); await page.getByRole('button', { name: 'Monday, less' }).click(); await healthy(page);
  await page.getByRole('button', { name: 'Save it' }).click();
  const sure = page.getByRole('button', { name: 'Yes, do it' }); await sure.or(page.getByRole('button', { name: 'Undo' })).first().waitFor(); if (await sure.isVisible()) await sure.click();
  await line(page, /^Monday holds .* at most/);
  await page.getByRole('button', { name: 'Undo' }).click(); await line(page, /^Taken back/);
  await page.getByRole('switch', { name: 'Sound' }).click(); await page.getByText('On. Rain, switches, cases').waitFor();
  await more(page, 'No date yet');
  await page.getByRole('button', { name: 'Learn a new song', exact: true }).click(); await page.getByText('It waits without a date.').waitFor(); await page.getByRole('button', { name: 'Delete' }).click(); await page.getByRole('button', { name: 'Yes, do it' }).click();
  await page.getByRole('heading', { name: 'Nothing vague' }).waitFor();
  expect(complaints).toEqual([]);
  await context.close();
});

it('Why today: a reason beside every key, and bringing one in says its price first', async () => {
  const { page, complaints, context } = await open({ timezoneId: morning() });
  await signIn(page);
  for (const name of ['Water the plants', 'Frame the pictures']) {
    await throwIn(page);
    await page.getByLabel('What is it called?').fill(name);
    if (name === 'Frame the pictures') await page.getByLabel('How firm is the day?').selectOption('It may wait a few days');
    await page.getByRole('button', { name: 'Put it in my plan' }).click();
    await line(page, new RegExp(`^${name} `));
  }
  // what other tests left may make a day too full. Then the app asks first, and the answer is yes.
  const send = (op: object) => page.evaluate(async (o) => {
    const post = async (yes?: number) => (await fetch('/v1/changesets', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'assistant', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify({ ops: [o], ...(yes !== undefined && { yes }) }) })).json(), r = await post();
    if ('ask' in r) await post(r.seq);
  }, op);
  const plan = await page.evaluate(async () => (await fetch('/v1/plan')).json()), id = (name: string) => plan.items.find((i: { title: string }) => i.title === name).id;
  await send({ op: 'entry.move', id: plan.entries.find((e: { itemId: string }) => e.itemId === id('Frame the pictures')).id, day: new Date(Date.parse(plan.day) + 86_400_000).toISOString().slice(0, 10) });
  await page.reload();
  await page.getByRole('button', { name: /^Why these\?/ }).click();
  await page.getByRole('heading', { name: /^Why .* today\?$/ }).waitFor();
  const key = (name: string) => page.locator('[data-key]').filter({ hasText: name });
  await key('Water the plants').getByText('It is due today.').waitFor();
  await key('Water the plants').getByRole('button', { name: /^What decided it/ }).click();
  await key('Water the plants').getByText('The last day').waitFor();
  await key('Water the plants').getByRole('button', { name: 'This was wrong, Water the plants' }).click();
  await healthy(page);
  await page.getByRole('button', { name: 'This should come later' }).click();
  await line(page, /^Noted\./);
  await key('Frame the pictures').getByText('You moved it to tomorrow.').waitFor();
  await healthy(page);
  await key('Frame the pictures').getByRole('button', { name: /into today$/ }).click();
  await key('Frame the pictures').getByText(/^Frame the pictures is today now/).waitFor();
  await page.getByRole('button', { name: 'Bring it in' }).click();
  await line(page, /^Frame the pictures is today now/);
  await key('Frame the pictures').getByText(/^Today, /).waitFor(); // its key is gone from the hook
  await healthy(page);
  for (const name of ['Water the plants', 'Frame the pictures']) await send({ op: 'item.progress', id: id(name), percent: 100 }); // the other tests need free days
  expect(complaints).toEqual([]);
  await context.close();
});

it('Too full: three ways out, each says first what it does', async () => {
  const { page, complaints, context } = await open({ timezoneId: morning() });
  await signIn(page);
  await throwIn(page);
  await page.getByLabel('What is it called?').fill('Build the shed');
  await page.getByLabel('How long does it take?').selectOption('1800');
  await page.getByRole('button', { name: 'Put it in my plan' }).click();
  await line(page, /found no room in time/);
  await page.getByRole('button', { name: 'See options' }).click();
  await page.getByRole('heading', { name: /too much$/ }).waitFor();
  const way = (name: string) => page.getByRole('button', { name, exact: true }).click(), yes = page.getByRole('button', { name: 'Do it like this' });
  await way('Longer days');
  await healthy(page);
  await way('I choose');
  await page.getByRole('switch', { name: /^Build the shed/ }).click();
  await page.getByRole('switch', { name: /^Build the shed.*Stays in time$/ }).waitFor();
  await page.getByText(/^Now nothing may wait|would still find no room\.$/).waitFor();
  await healthy(page);
  await way('Later end');
  await page.getByText(/^Build the shed gets until /).waitFor();
  await page.getByText('Then everything fits.').waitFor();
  await yes.click();
  await page.getByRole('heading', { name: 'Everything fits' }).waitFor(); // one yes is enough, no second question
  await line(page, /^Build the shed gets until /);
  // the other tests need free days
  await page.evaluate(async () => {
    const { items } = await (await fetch('/v1/plan')).json(), id = items.find((i: { title: string }) => i.title === 'Build the shed').id;
    await fetch('/v1/changesets', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'assistant', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify({ ops: [{ op: 'item.progress', id, percent: 100 }] }) });
  });
  expect(complaints).toEqual([]);
  await context.close();
});

it('the usual day: a later bedtime, a class every week, and both are still there afterwards', async () => {
  const { page, complaints, context } = await open({ timezoneId: morning() });
  await signIn(page);
  await page.goto(`${URL_}/routine`);
  await page.getByRole('heading', { name: /^Awake from 7\sAM to 11\sPM$/ }).waitFor();
  await healthy(page);
  await page.getByRole('button', { name: 'Lunch' }).click();
  await page.getByRole('button', { name: /^Sleep/ }).click();
  await page.getByRole('slider', { name: 'Sleep' }).press('ArrowRight');
  await page.getByRole('button', { name: '15 minutes later' }).click();
  await page.getByRole('button', { name: 'Save for all weekdays' }).click();
  await page.getByRole('button', { name: 'Yes, do it' }).click();
  await line(page, /^Your weekdays go from 7\sAM to 11:30\sPM\./);

  await page.getByRole('button', { name: /^Classes and all/ }).click();
  await page.getByRole('button', { name: 'Add the first one' }).click();
  await healthy(page);
  await page.getByLabel('What is it called?').fill('Physics');
  for (const day of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']) await page.getByLabel(day).setChecked(day === 'Monday' || day === 'Thursday', { force: true });
  await page.getByLabel('From').fill('10:00'); await page.getByLabel('Until').fill('11:30');
  await page.getByRole('button', { name: 'Put it in my plan' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^Physics Every Monday and Thursday, 10\sAM to 11:30\sAM$/ }).waitFor();
  await page.reload();
  await page.getByRole('heading', { name: /^Awake from 7\sAM to 11:30\sPM$/ }).waitFor();
  await page.getByText('1 thing every week. I plan around it.').waitFor();
  expect(complaints).toEqual([]);
  await context.close();
});

it('the rhythm of a day: morning, a message with buttons, the call board, and good night', async () => {
  const { page, complaints, context } = await open({ effects: 'off', timezoneId: morning() });
  await context.grantPermissions(['notifications'], { origin: URL_ });
  await signIn(page);
  for (const name of ['Polish the shoes', 'Oil the bicycle']) { await throwIn(page); await page.getByLabel('What is it called?').fill(name); await page.getByRole('button', { name: 'Put it in my plan' }).click(); await line(page, new RegExp(`^${name} is today`)); }
  await page.getByRole('button', { name: /^The day in one glance/ }).click();
  await page.getByRole('heading', { name: 'Good morning' }).waitFor();
  await page.getByRole('button', { name: /^Polish the shoes/ }).waitFor();
  await healthy(page);
  await page.getByRole('button', { name: 'Looks good' }).click();

  // the message rings, and Done is answered in the message itself
  await worker(context, page);
  const id = await page.evaluate(async () => { const p = await (await fetch('/v1/plan')).json() as { items: { id: string; title: string }[]; entries: { id: string; itemId: string }[] }; return p.entries.find((e) => e.itemId === p.items.find((i) => i.title === 'Polish the shoes')!.id)!.id; });
  const phone = context.serviceWorkers()[0]!;
  await phone.evaluate((entryId) => { dispatchEvent(new (globalThis as unknown as { PushEvent: new (t: string, o: object) => Event }).PushEvent('push', { data: JSON.stringify({ title: 'Polish the shoes', body: 'It should be done now.', tag: `entry:${entryId}`, url: '/today', entryId }) })); }, id);
  await line(page, 'Polish the shoes. It should be done now.');
  const tap = (action: string) => phone.evaluate(async (action) => {
    const sw = globalThis as unknown as { registration: ServiceWorkerRegistration; NotificationEvent: new (t: string, o: object) => Event }, all = await sw.registration.getNotifications();
    dispatchEvent(new sw.NotificationEvent('notificationclick', { notification: all.at(-1), action }));
  }, action), shown = (title: string) => expect.poll(() => phone.evaluate(async () => (await (globalThis as unknown as { registration: ServiceWorkerRegistration }).registration.getNotifications()).map((n) => n.title)), { timeout: 8000 }).toContain(title);
  await shown('Polish the shoes'); await tap('done'); await shown('Polish the shoes is done.');
  await page.getByRole('button', { name: /light.* already off/ }).waitFor(); // the open page knows it too

  await more(page, 'Notifications');
  await page.getByRole('heading', { name: /Nothing new|new message/ }).waitFor();
  await healthy(page);
  await more(page, 'Settings');
  await page.getByRole('button', { name: /^How I talk to you/ }).click(); await page.getByRole('button', { name: /^Gentle/ }).click();
  await line(page, 'I talk gently now.');
  await page.getByRole('switch', { name: /^Before each finish-by time/ }).click(); await line(page, 'Before each finish-by time: I stay silent.');
  await healthy(page);

  await page.goto(`${URL_}/evening`);
  await page.getByRole('heading', { name: 'How was today?' }).waitFor();
  await page.getByText(/You call it a day at/).waitFor();
  await healthy(page);
  await page.getByRole('button', { name: 'Good night' }).click();
  await page.getByRole('heading', { name: 'Good night' }).waitFor();
  await page.getByRole('button', { name: 'The day goes on' }).click();
  await page.getByRole('button', { name: 'Yes, do it' }).click();
  await line(page, /Your usual time counts again today/);
  expect(complaints).toEqual([]);
  await context.close();
});

it('a letter can be any kind of file, and it is opened here on the device', async () => {
  const { page, complaints, context } = await open();
  await signIn(page);
  await page.getByRole('navigation').waitFor();
  await page.keyboard.press('n');
  const word = zipSync({ 'word/document.xml': strToU8('<w:document><w:body><w:p><w:r><w:t>Bring the kite</w:t></w:r></w:p></w:body></w:document>') });
  await page.locator('input[multiple]').setInputFiles([
    { name: 'kite.docx', mimeType: 'application/octet-stream', buffer: Buffer.from(word) },
    { name: 'term.ics', mimeType: 'text/calendar', buffer: Buffer.from('BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nSUMMARY:Sports day\r\nDTSTART;VALUE=DATE:20270126\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nSUMMARY:Off\r\nSTATUS:CANCELLED\r\nDTSTART;VALUE=DATE:20270127\r\nEND:VEVENT\r\nEND:VCALENDAR') },
    { name: 'phone.heic', mimeType: '', buffer: readFileSync(new URL('../../../tools/samples/notice.heic', import.meta.url)) },
  ]);
  await page.getByText('1 cancelled entry is left out.').waitFor();
  await page.getByText('phone.heic', { exact: true }).waitFor({ timeout: 30_000 });
  await healthy(page);
  await page.locator('input[multiple]').setInputFiles({ name: 'old.doc', mimeType: 'application/msword', buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0, 0]) });
  await page.getByText('Open it and save it as DOCX or PDF').waitFor();
  expect(complaints).toEqual([]);
  await context.close();
});

it('a text and a PDF are read, looked through one by one, and nothing is in the plan before the yes', async () => {
  const { page, complaints, context } = await open({ timezoneId: morning() });
  await signIn(page);
  await page.getByRole('navigation').waitFor();
  await page.keyboard.press('n');
  await page.getByRole('textbox', { name: 'What is it?' }).fill('Bring the kite tomorrow');
  await page.locator('input[multiple]').setInputFiles({ name: 'notice.pdf', mimeType: 'application/pdf', buffer: Buffer.from(PDF) });
  await page.getByText('2 pages').waitFor();
  await page.getByText('I can read photos here').waitFor(); // one page is only a picture, and nothing is loaded without a yes
  await healthy(page);
  await page.getByRole('button', { name: 'Not now' }).click();
  await page.getByRole('button', { name: 'Read it' }).click();
  await page.getByRole('heading', { name: 'Bring the kite' }).waitFor(); // the letter opens by itself
  expect(seen.map((s) => s.images)).toEqual([1, 0]);
  expect(seen[1]!.text).toContain('The museum trip is soon');
  await healthy(page);

  await page.getByRole('button', { name: 'Keep all' }).click();
  await line(page, 'Look at this one first');
  await page.getByRole('heading', { name: 'Museum trip' }).waitFor();
  await page.getByText('Which day is it?').waitFor();
  await healthy(page);
  await page.getByAltText('This stands on page 1: The museum trip is soon').waitFor(); // the piece of the page, drawn from the file on this device
  await page.getByRole('button', { name: 'Another day' }).click();
  await page.getByLabel('What is it called?').fill('Trip to the museum');
  await page.getByRole('button', { name: 'Put it in my plan' }).click();
  await line(page, /^Trip to the museum is on/);
  await page.getByRole('button', { name: /Pay for the bus/ }).click();
  await page.getByRole('button', { name: 'Throw it away' }).click();
  await line(page, 'Pay for the bus is thrown away.');
  await page.getByRole('button', { name: 'Yes, keep it' }).click();
  await page.getByRole('heading', { name: 'Nothing to look through' }).waitFor();
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('heading', { name: '1 letter to look through' }).waitFor();
  expect(complaints).toEqual([]);
  await context.close();
});

it('a timetable is checked as a week, corrected in it, and kept with one yes', async () => {
  const { page, complaints, context } = await open({ timezoneId: morning() });
  await signIn(page);
  await page.getByRole('navigation').getByRole('button', { name: 'Throw in' }).click();
  await page.getByRole('textbox', { name: 'What is it?' }).fill('Timetable\nMon and Wed 9:00 - 10:00 Maths\nTue 11:00 - 12:30 Physics\nTue 12:00 - 1:00 pm Art');
  await page.getByRole('button', { name: 'Read it' }).click();
  await page.getByRole('heading', { name: '4 classes every week. Is it right?' }).waitFor();
  await page.getByText('Physics and Art are at the same time').waitFor();
  expect(await page.getByText('I made nothing of').count()).toBe(0);
  await healthy(page);
  await page.getByRole('button', { name: /^Art, 12 noon/ }).click();
  await page.getByRole('button', { name: 'Change this one' }).click();
  await page.getByLabel('From').fill('14:00'); await page.getByLabel('Until').fill('15:00');
  await page.getByRole('button', { name: 'Put it in the week' }).click();
  await page.getByRole('button', { name: /^Art, 2\sPM to 3\sPM/ }).waitFor();
  expect(await page.getByText('are at the same time').count()).toBe(0);
  await page.getByRole('button', { name: 'Yes, every week' }).click();
  await agree(page, page.getByRole('heading', { name: /^(Nothing|1 letter) to look through$/ })); // the test before leaves one letter
  await page.goto(`${URL_}/routine`);
  await page.getByRole('button', { name: /^Classes and all that comes every week \d things/ }).click(); // an earlier test may have left one. Each of these three is there once.
  for (const name of [/^Maths Every Monday and Wednesday, 9\sAM/, /^Physics Every Tuesday, 11\sAM/, /^Art Every Tuesday, 2\sPM/]) await page.getByRole('dialog').getByRole('button', { name }).waitFor();
  expect(complaints).toEqual([]);
  await context.close();
});

it('Folders: a paper, a thing to do and your own page lie together, a letter goes in, and deleting can be taken back', { timeout: 90_000 }, async () => {
  const { page, complaints, context } = await open({ timezoneId: morning() });
  await signIn(page);
  await page.getByRole('link', { name: 'Folders' }).click();
  await page.getByRole('button', { name: 'New folder' }).click();
  await page.getByRole('dialog').getByRole('textbox').fill('Observatory');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await page.getByRole('heading', { name: 'Observatory' }).waitFor();
  await page.getByRole('button', { name: 'Put something in' }).click();
  await page.locator('dialog[open] input[multiple], dialog[open] input[type=file]').last().setInputFiles({ name: 'Star map.pdf', mimeType: 'application/pdf', buffer: Buffer.from(PDF) });
  await page.getByRole('button', { name: 'Put it into Observatory' }).click();
  await page.locator('.list').getByRole('button', { name: /Star map/ }).click();
  await page.getByRole('dialog').getByText('Lies in').waitFor();
  await healthy(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Yes, do it' }).click();
  await page.locator('.list').getByRole('button', { name: /Star map/ }).waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.locator('.list').getByRole('button', { name: /Star map/ }).waitFor();

  await page.getByRole('button', { name: /^To do/ }).click();
  await page.getByRole('button', { name: 'New task in here' }).click();
  await page.getByLabel('What is it called?').fill('Count the comets');
  await page.getByRole('button', { name: 'Put it in my plan' }).click();
  await page.locator('.list').getByRole('button', { name: /Count the comets/ }).waitFor();

  await page.getByRole('button', { name: 'Your page' }).click();
  await page.getByRole('textbox', { name: 'Your page in Observatory' }).click();
  await page.keyboard.type('/ti');
  await page.getByRole('button', { name: /Tick box/ }).waitFor();
  await page.keyboard.press('Enter');
  await page.keyboard.type('Bring a red lamp');
  await healthy(page);
  await page.getByRole('button', { name: /^Papers/ }).click();
  await page.waitForTimeout(500);
  await page.reload();
  await page.getByRole('button', { name: 'Your page' }).click();
  await page.getByRole('checkbox', { name: /Bring a red lamp/ }).waitFor();

  // Found again: a thing in the plan, a line on the page, and words inside the PDF
  await page.keyboard.press('Control+k');
  const hunt = page.getByRole('combobox', { name: 'What are you looking for?' }), found = page.getByRole('option');
  await hunt.fill('comets');
  await found.filter({ hasText: 'Count the comets' }).waitFor();
  await hunt.fill('red lamp');
  await found.filter({ hasText: 'Your page in Observatory' }).waitFor();
  await healthy(page);
  await hunt.fill('museum trip soon');
  await found.filter({ hasText: 'Star map' }).waitFor();
  await hunt.fill('star map');
  await page.getByRole('option', { name: /^Star map/, selected: true }).waitFor();
  await page.keyboard.press('Enter');
  await page.getByRole('dialog').getByText('Lies in').waitFor();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();

  await page.getByRole('navigation').getByRole('button', { name: 'Throw in' }).click();
  await page.getByRole('textbox', { name: 'What is it?' }).fill('Observatory: bring the kite tomorrow');
  await page.getByRole('button', { name: 'Read it' }).click();
  await page.getByRole('button', { name: 'Put the letter into Observatory' }).click();
  await page.getByText('and what you keep out of it too').waitFor();
  expect(complaints).toEqual([]);
  await context.close();
});

it('Chat: done, a plan that changes with one yes, taken back, and a sentence that did not arrive', async () => {
  const { page, complaints, context } = await open({ timezoneId: morning() });
  await signIn(page);
  await throwIn(page);
  await page.getByLabel('What is it called?').fill('Polish the trumpet');
  await page.getByRole('button', { name: 'Put it in my plan' }).click();
  await line(page, /^Polish the trumpet /);
  await page.getByRole('link', { name: 'Chat' }).click();
  const field = page.getByRole('textbox', { name: 'What is going on?' }), log = page.getByRole('log'), say = async (s: string) => { await field.fill(s); await field.press('Enter'); };
  await healthy(page);
  await say('done with the trumpet');
  await log.getByText('Polish the trumpet is done.').waitFor();
  await log.getByRole('button', { name: 'Undo' }).click();
  await log.getByText(/^Taken back/).waitFor();
  await log.getByRole('button', { name: /^This was wrong/ }).click(); // the answer before the undo is meant
  await page.getByRole('button', { name: 'You took the wrong thing' }).click();
  await line(page, /^Noted\./);
  expect((await page.evaluate(async () => (await fetch('/v1/wrong')).json()))[0]).toMatchObject({ at: 'chat', why: 'thing', said: 'done with the trumpet', data: { did: [{ do: 'done' }] } });
  await more(page, 'Settings');
  await page.getByRole('button', { name: /^What was wrong/ }).click();
  await page.getByText('You said: done with the trumpet').waitFor();
  await healthy(page);
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('link', { name: 'Chat' }).click();
  await say('Nah, I meet some people from 8');
  await page.getByRole('button', { name: 'Yes, do it' }).click(); // away is always asked first
  await log.getByRole('button', { name: 'Undo' }).waitFor();
  expect((await page.evaluate(async () => (await fetch('/v1/plan')).json())).changes).toHaveLength(1);
  await say('undo');
  await log.getByRole('button', { name: 'Undo' }).waitFor({ state: 'detached' });
  await context.setOffline(true);
  await say('what is tomorrow');
  await page.getByText('Not sent.').waitFor();
  await context.setOffline(false);
  await page.reload(); // it is still there after the app was closed
  await page.getByRole('button', { name: 'Try again' }).click();
  await log.getByText(/^Tomorrow /).waitFor();
  await field.fill('/');
  await page.getByRole('button', { name: /^\/undo/ }).waitFor();
  await healthy(page);
  expect(complaints.filter((c) => !/ERR_INTERNET_DISCONNECTED/.test(c))).toEqual([]);
  await context.close();
});

it('what another app shares is safe on the phone, signed out and offline, and is read later', async () => {
  const { page, complaints, context } = await open({ timezoneId: morning() });
  /** The way Android does it: a form that is sent to the app */
  const share = (text: string, file?: string) => page.evaluate(([words, content]) => {
    const f = Object.assign(document.createElement('form'), { method: 'POST', action: '/share', enctype: 'multipart/form-data' }), t = Object.assign(document.createElement('input'), { name: 'text', value: words! });
    f.append(t);
    if (content) { const i = Object.assign(document.createElement('input'), { type: 'file', name: 'files' }), d = new DataTransfer(); d.items.add(new File([content], 'notice.txt', { type: 'text/plain' })); i.files = d.files; f.append(i); }
    document.body.append(f); f.submit();
  }, [text, file] as const);
  await page.goto(`${URL_}/start`); await worker(context, page); // the door: only the installed app is offered for sharing, and it never shows the landing page first
  await share('Bring the kite tomorrow');
  await page.getByText('What you shared is safe on this phone.').waitFor(); // signed out
  await page.getByRole('link', { name: 'Sign in with Google' }).click(); await page.getByRole('link', { name: 'me@example.com' }).click();
  await line(page, /Bring the kite tomorrow( is in your Inbox now|: )/); // the second one says what was found, it follows at once
  await context.setOffline(true);
  await share('', 'The museum trip is on 14 January');
  await page.getByRole('heading', { name: 'Still on this phone' }).waitFor();
  await page.getByText('notice.txt').waitFor();
  await healthy(page);
  await page.getByRole('navigation').getByRole('button', { name: 'Throw in' }).click();
  await page.getByRole('textbox', { name: 'What is it?' }).fill('Water the plants tomorrow'); await page.getByRole('button', { name: 'Read it' }).click();
  await line(page, 'No connection. It is safe on this phone');
  await context.setOffline(false);
  await page.getByRole('heading', { name: 'Still on this phone' }).waitFor({ state: 'detached' });
  await page.goto(`${URL_}/inbox`);
  for (const name of [/^notice.txt/, /^Water the plants tomorrow/, /^Bring the kite tomorrow/]) await page.getByRole('button', { name }).waitFor();
  expect(complaints.filter((c) => !/ERR_INTERNET_DISCONNECTED/.test(c))).toEqual([]);
  await context.close();
});

it('takes what was copied in another app, and shows how to forward from WhatsApp', async () => {
  const { page, context } = await open();
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: URL_ });
  await signIn(page);
  await page.evaluate(() => navigator.clipboard.writeText('[28/12, 9:05 pm] Mum: bring the kite'));
  await page.goto(`${URL_}/today?paste`); // the way of the shortcut on the icon
  await expect.poll(() => page.getByRole('dialog').locator('textarea').inputValue()).toBe('[28/12, 9:05 pm] Mum: bring the kite');
  expect(new URL(page.url()).search).toBe('');
  await page.goto(`${URL_}/settings`);
  await page.getByRole('button', { name: /^Forward from WhatsApp/ }).click();
  expect(await page.getByRole('link', { name: 'Open WhatsApp' }).getAttribute('href')).toMatch(/^https:\/\/wa\.me\/15551234567\?text=Connect%20/);
  await healthy(page);
  await context.close();
});

// the last one, because it switches the server off
it('opens without a connection and says so', async () => {
  const { page, context } = await open();
  await signIn(page);
  await throwIn(page);
  await page.getByText('Something that happens').click();
  await page.getByLabel('What is it called?').fill('A long walk');
  await page.getByRole('button', { name: 'Put it in my plan' }).click();
  await agree(page, page.getByRole('status').filter({ hasText: 'A long walk is today.' }));
  await worker(context, page);
  // ticked without a connection: it counts here at once, and goes to the server later (10.5)
  await context.setOffline(true);
  const lamp = page.getByRole('switch', { name: 'A long walk: done' });
  if (await lamp.count()) { await lamp.click(); await line(page, 'Ticked off here.'); await context.setOffline(false); await line(page, 'Your tick is safe now.'); expect(await lamp.getAttribute('aria-checked')).toBe('true'); await lamp.click(); }
  await stopServer();
  await context.setOffline(true);
  await page.goto(`${URL_}/today`);
  await page.getByRole('button', { name: /^A long walk/ }).waitFor();
  await page.getByText('You are offline.').waitFor();
  for (const [path, title] of [['week', /./], ['month', /20\d\d/], ['later', 'Nothing vague'], ['inbox', 'Nothing to look through'], ['settings', 'Settings']] as const) { await page.goto(`${URL_}/${path}`); await page.getByRole('heading', { level: 1, name: title }).waitFor(); await page.getByText('You are offline.').waitFor(); }
  await page.goto(`${URL_}/week`); await page.getByRole('button', { name: /^A long walk/ }).waitFor();
  await context.close();
});
