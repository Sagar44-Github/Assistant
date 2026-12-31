// The pictures of the README: the real app with the made-up week of house.ts, nothing is painted over.
//   node tools/dev.ts --demo      and then      node tools/film/shots.ts [only this one]
import { mkdirSync } from 'node:fs';
import type { Page } from 'playwright';
import { at, browser, enter, empty, examPlan, HOUSE, moveIn, PHONE, WIDE } from './house.ts';

const out = at('.cache/film/shots'), only = process.argv[2]; mkdirSync(out, { recursive: true });
const b = await browser(), rest = (p: Page, ms = 2200) => p.waitForTimeout(ms);
const pic = async (p: Page, name: string, ms?: number) => { await rest(p, ms); await p.screenshot({ path: `${out}/${name}.png` }); console.log(name); };
const is = (n: string) => !only || only === n;
const say = async (p: Page, text: string, ms = 2500) => { await p.locator('.say textarea').fill(text); await p.keyboard.press('Enter'); await rest(p, ms); };

if (!only) await empty(b);
const { page: p, context } = await enter(b, PHONE); p.setDefaultTimeout(15_000);
if (!only) await moveIn(p);
const open = (path: string) => p.goto(HOUSE + path);
if (is('today')) { await open('/today'); await pic(p, 'today', 6000); }
if (is('week')) { await open('/week'); await pic(p, 'week', 3000); }
const { page: w } = await enter(b, WIDE); w.setDefaultTimeout(15_000);
if (is('wide')) for (const [n, path] of [['wide-today', '/today'], ['wide-week', '/week']] as const) { await w.goto(HOUSE + path); await pic(w, n, 8000); }
if (is('found')) {
  await examPlan(b, `${out}/Exam plan.pdf`);
  await open('/today'); await p.getByRole('navigation').getByRole('button', { name: 'Throw in' }).click();
  await p.locator('input[type=file]:not([capture])').first().setInputFiles(`${out}/Exam plan.pdf`); await pic(p, 'throw', 2500);
  await p.getByRole('button', { name: 'Read it' }).click(); await p.waitForURL(/\/inbox\/.+/, { timeout: 60_000 }); await pic(p, 'found', 4000);
}
if (is('chat')) { await open('/chat'); await rest(p); await say(p, 'What do I have to do today?', 4000); await say(p, 'Call the landlord is done', 6000); await say(p, 'I am away tomorrow from 6 pm', 6000); await pic(p, 'chat', 1500); }
if (is('why')) { await open('/why'); await pic(p, 'why'); }
if (is('full')) { await open('/evening'); await pic(p, 'evening'); }
if (is('priorities')) { await open('/priorities'); await pic(p, 'priorities'); }
if (is('folders')) { await open('/folders'); await pic(p, 'folders'); }
if (is('focus')) { await open('/today'); await p.getByRole('button', { name: /Finish the report/ }).first().click(); await rest(p); await pic(p, 'one'); }
if (is('full')) { await open('/chat'); await rest(p); await say(p, 'I am ill today and tomorrow', 3000); const yes = p.getByRole('button', { name: 'Yes, do it' }); if (await yes.isVisible()) { await yes.click(); await rest(p, 3000); } await pic(p, 'ill'); await open('/today'); await pic(p, 'ill-today', 3000); await open('/today/full'); await pic(p, 'full', 6000); }
await context.close();
await b.close();
