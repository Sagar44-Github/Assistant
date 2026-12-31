// Records the real app and the real 3D building, one picture for each thirtieth of a second. The clock of the page stands still between two pictures, so nothing ever stutters.
//   node tools/dev.ts --demo      node apps/landing/tools/show.mjs      then: node tools/film/record.ts [take …]
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import type { Locator, Page } from 'playwright';
import { at, browser, empty, enter, examPlan, HOUSE, moveIn, PHONE } from './house.ts';

export const FPS = 30;
const WIDE = { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 }, only = process.argv.slice(2), b = await browser();
type Do = [second: number, act: (p: Page, now: number) => Promise<unknown>];
let taps: { at: number; x: number; y: number }[] = [];
/** A finger: it is noted where it touches, the film draws a ring there. */
const tap = (what: (p: Page) => Locator, really = true) => async (p: Page, now: number) => { const l = what(p); await l.scrollIntoViewIfNeeded(); const r = (await l.boundingBox())!; taps.push({ at: now, x: r.x + Math.min(r.width / 2, 200), y: r.y + r.height / 2 }); if (really) await l.click(); };

/** Lets the page live for `seconds` and photographs it. */
async function record(name: string, p: Page, seconds: number, doing: Do[] = [], each?: (s: number) => Promise<unknown>) {
  const dir = at(`.cache/film/takes/${name}`), start = Date.now(); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  taps = []; const todo = [...doing].sort((a, z) => a[0] - z[0]);
  for (let i = 0; i < seconds * FPS; i++) {
    while (todo[0] && todo[0][0] <= i / FPS) await todo.shift()![1](p, i / FPS);
    await each?.(i / FPS); await p.clock.runFor(1000 / FPS);
    await p.evaluate((ms) => { for (const a of document.getAnimations()) { a.pause(); const end = Number(a.effect?.getComputedTiming().endTime ?? 0), t = Number(a.currentTime ?? 0) + ms; if (t >= end) a.finish(); else a.currentTime = t; } }, 1000 / FPS);
    await p.screenshot({ path: `${dir}/${String(i).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 93 });
  }
  writeFileSync(`${dir}/taps.json`, JSON.stringify(taps));
  console.log(name, seconds, 's of film in', Math.round((Date.now() - start) / 1000), 's');
}
const still = async (p: Page) => { await p.clock.pauseAt(new Date(await p.evaluate(() => Date.now()) + 600)); };
/** Opens a page of the app, waits until its 3D stands, then stops the clock. */
async function house(path: string, how = WIDE, wait = 5000, hour?: number) { const { page, context } = await enter(b, how, hour === undefined ? {} : { hour }); await page.clock.install(); await page.goto(HOUSE + path); await page.waitForTimeout(wait); await still(page); return { page, close: () => context.close() }; }
const type = (p: Page, text: string, from: number, each = 0.055): Do[] => [...text].map((c, i) => [from + i * each, () => p.keyboard.type(c)]);

const takes: Record<string, () => Promise<void>> = {
  async open() { await building('open', 15.8, (s) => 3.52 + (s / 15.8) ** 0.9 * 1.2); },
  async end() { await building('end', 9.5, (s) => 15.56 + Math.min(1, s / 8.4) * 1.42); },
  // A fresh house with the made-up week. The order matters: what changes something comes last.
  async fill() { await empty(b); const { page, context } = await enter(b, PHONE); await moveIn(page); await context.close(); },
  async today() { const h = await house('/today'); await record('today', h.page, 7.6); await h.close(); },
  async week() { const h = await house('/week'); await record('week', h.page, 7); await h.close(); },
  async why() { const h = await house('/why'); await record('why', h.page, 4.6); await h.close(); },
  async evening() { const h = await house('/evening', WIDE, 5000, 21); await record('evening', h.page, 4.8, [[1.2, tap((p) => p.getByRole('button', { name: '75 %' }).first())]]); await h.close(); },
  async throw() {
    await examPlan(b, at('.cache/film/Exam plan.pdf')); const h = await house('/today', PHONE);
    await record('throw', h.page, 15, [
      [1.2, tap((p) => p.getByRole('navigation').getByRole('button', { name: 'Throw in' }))],
      [2.8, tap((p) => p.getByText('Photo, PDF or file'), false)], [3.1, (p) => p.locator('input[type=file]:not([capture])').first().setInputFiles(at('.cache/film/Exam plan.pdf'))],
      [5.4, tap((p) => p.getByRole('button', { name: 'Read it' }))], [5.6, (p) => p.waitForURL(/\/inbox\/.+/, { timeout: 60_000 })],
      [11.6, tap((p) => p.getByRole('button', { name: 'Keep all' }))],
    ]);
    await h.close();
  },
  async tick() {
    const { page, context } = await enter(b, WIDE); await page.clock.install(); await page.goto(`${HOUSE}/today`); await page.getByRole('button', { name: /^Finish the report/ }).first().click(); await page.waitForTimeout(5000); await still(page);
    await record('tick', page, 9.6, [[3.6, tap((p) => p.getByRole('button', { name: 'Done, light off' }))]]); await context.close();
  },
  async chat() {
    const h = await house('/chat'); await h.page.locator('.say textarea').click();
    await record('chat', h.page, 10, [...type(h.page, 'I am ill today and tomorrow', 0.8), [2.6, (p) => p.keyboard.press('Enter')], [6.6, tap((p) => p.getByRole('button', { name: 'Yes, do it' }))], [8.4, tap((p) => p.getByRole('button', { name: 'Undo' }).last())]]); await h.close();
  },
  async full() {
    const h = await enter(b, WIDE), p = h.page; await p.goto(`${HOUSE}/chat`); await p.locator('.say textarea').fill('I am ill today and tomorrow'); await p.keyboard.press('Enter'); await p.getByRole('button', { name: 'Yes, do it' }).click(); await p.waitForTimeout(1500); await h.context.close();
    const f = await house('/today/full', WIDE, 2500); await record('full', f.page, 8.4, [[5.2, tap((q) => q.getByRole('button', { name: 'Do it like this' }))]]); await f.close();
  },
};
async function building(name: string, seconds: number, where: (s: number) => number) {
  const p = await b.newPage({ ...WIDE, deviceScaleFactor: 1.5 }); await p.clock.install(); await p.goto('http://localhost:4700/?film=on'); await p.waitForFunction('window.ready === true', null, { timeout: 40_000 });
  await p.addStyleTag({ content: 'body > :not(#stage):not(:has(#stage)), main, header, footer { visibility: hidden !important }' }); await still(p);
  await record(name, p, seconds, [], (s) => p.evaluate((t) => { (window as unknown as { jump(t: number): void }).jump(t); }, where(s))); await p.close();
}
for (const [name, take] of Object.entries(takes)) if (!only.length || only.includes(name)) await take();
await b.close();
