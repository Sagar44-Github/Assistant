// A made-up person with a believable week, for the pictures and the film. It talks to the demo house (node tools/dev.ts --demo), never to a real one.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import type { Browser, BrowserContext, BrowserContextOptions, Page } from 'playwright';
import type { NewItem, Op } from '../../packages/domain/src/index.ts';

export const HOUSE = 'http://localhost:3100', at = (p: string) => fileURLToPath(new URL(`../../${p}`, import.meta.url));
const { chromium } = createRequire(at('apps/web/package.json'))('playwright') as typeof import('playwright');
/** From `pip install imageio-ffmpeg==0.6.0 --target .cache/py`. Any other ffmpeg does it too. */
export const FFMPEG = process.env.FFMPEG ?? at('.cache/py/imageio_ffmpeg/binaries/ffmpeg-win-x86_64-v7.1.exe');
/** The browser that is already on this computer, with its real graphics chip */
export const browser = (): Promise<Browser> => chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--hide-scrollbars'] });
/** A place on earth where it is this hour now, so the pictures always show an evening with work left. */
export const zoneFor = (hour: number) => { const off = ((hour - new Date().getUTCHours() + 36) % 24) - 12; return off ? `Etc/GMT${off > 0 ? '-' : '+'}${Math.abs(off)}` : 'Etc/GMT'; };
export const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } satisfies BrowserContextOptions;
export const WIDE = { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 } satisfies BrowserContextOptions;

/** Empties the house: the account is deleted for good, and the next sign-in makes a new one. */
export async function empty(b: Browser) {
  const { page, context } = await enter(b, PHONE);
  await page.evaluate(() => fetch('/v1/me', { method: 'DELETE', headers: { 'content-type': 'application/json', 'x-requested-with': 'assistant' }, body: '{"word":"delete"}' }).then((r) => { if (!r.ok) throw new Error(String(r.status)); }));
  await context.close();
}

/** Signs in. The first start and the tour count as seen, unless `fresh` says otherwise. */
export async function enter(b: Browser, how: BrowserContextOptions, { hour = 14, fresh = false }: { hour?: number; fresh?: boolean } = {}): Promise<{ page: Page; context: BrowserContext }> {
  const context = await b.newContext({ timezoneId: zoneFor(hour), locale: 'en-GB', serviceWorkers: 'block', ...how });
  // The house counts how many files one address loads, and a morning of filming is more than it gives away. So they come from the folder.
  await context.route('**/assets/**', (r) => r.fulfill({ path: at(`apps/web/dist${new URL(r.request().url()).pathname}`) }));
  await context.addInitScript((f) => { localStorage.setItem('effects', 'full'); if (!f) localStorage.setItem('first', '{"at":6,"over":true}'); }, fresh);
  const page = await context.newPage();
  await page.goto(`${HOUSE}/start`);
  await page.getByRole('link', { name: 'Sign in with Google' }).click();
  await page.getByRole('link', { name: 'me@example.com' }).click();
  await page.waitForURL(/\/(today|start)$/);
  return { page, context };
}

/** Sends a change, exactly like the app does, and says yes when it asks. */
export const send = (page: Page, ...ops: Op[]) => page.evaluate(async (list) => {
  const key = crypto.randomUUID(), post = async (yes?: number) => { const r = await fetch('/v1/changesets', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'assistant', 'idempotency-key': key }, body: JSON.stringify({ ops: list, yes }) }); if (!r.ok) throw new Error(`${r.status} ${await r.text()}`); return r.json() as Promise<{ ask?: string; seq?: number }>; };
  let r = await post();
  for (let n = 0; r.ask && n < 3; n++) r = await post(r.seq);
  if (r.ask) throw new Error(r.ask);
}, ops);

const day = (n: number, zone: string) => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(Date.now() + n * 86_400_000);
/** Fills the empty house: a week of somebody with a job, a course and a flat. */
export async function moveIn(page: Page, hour = 14) {
  const zone = zoneFor(hour), d = (n: number) => day(n, zone), id = () => crypto.randomUUID(), [course, talk, flat] = [id(), id(), id()], add = (item: NewItem): Op => ({ op: 'item.create', item });
  await send(page, { op: 'settings.update', timezone: zone }, { op: 'hint.seen', what: 'tour' }).catch(() => send(page, { op: 'hint.seen', what: 'tour' }));
  const meals = [{ id: 'breakfast', name: 'Breakfast', kind: 'meal' as const, at: 450, len: 30 }, { id: 'lunch', name: 'Lunch', kind: 'meal' as const, at: 750, len: 45 }, { id: 'dinner', name: 'Dinner', kind: 'meal' as const, at: 1140, len: 45 }];
  await send(page, { op: 'routine.set', part: 'week', day: { wake: 420, sleep: 1410, blocks: meals } });
  await send(page, { op: 'routine.set', part: 'weekend', day: { wake: 510, sleep: 1425, blocks: meals.map((m) => (m.id === 'breakfast' ? { ...m, at: 540 } : m)) } });
  for (const [f, name] of [[course, 'Statistics'], [talk, 'The talk'], [flat, 'The flat']] as const) await send(page, { op: 'folder.create', id: f, name, up: null });
  // What is urgent goes in first: what lies on today already is not pushed away again.
  for (const item of [
    { type: 'fixed', title: 'Team meeting', scene: 'group', day: d(0), from: '10:00', to: '11:00', weekdays: [1, 3] },
    { type: 'fixed', title: 'Football', scene: 'sport', day: d(0), from: '18:30', to: '20:00', weekdays: [2] },
    { type: 'fixed', title: 'Dentist', scene: 'quiet', day: d(4), from: '15:00', to: '15:45' },
    { type: 'work', kind: 'task', title: 'Call the landlord', scene: 'call', minutes: 15, day: d(1), folder: flat },
    { type: 'work', kind: 'deadline', title: 'Fix the sign-up form', scene: 'code', minutes: 60, day: d(1) },
    { type: 'work', kind: 'task', title: 'Groceries', scene: 'shop', minutes: 45, day: d(2) },
    { type: 'work', kind: 'deadline', title: 'Finish the report', scene: 'report', minutes: 180, day: d(4), time: '18:00' },
    { type: 'work', kind: 'task', title: 'Laundry', scene: 'clean', minutes: 30, day: d(5), folder: flat },
    { type: 'work', kind: 'task', title: 'Read chapter four', scene: 'read', minutes: 45, day: d(3), folder: course },
    { type: 'work', kind: 'task', title: 'Pay the electricity', scene: 'forms', minutes: 15, day: d(4), folder: flat },
    { type: 'work', kind: 'exam', title: 'Statistics exam', scene: 'maths', minutes: 300, day: d(9), time: '09:00', folder: course },
    { type: 'work', kind: 'deadline', title: 'Slides for the talk', scene: 'talk', minutes: 90, day: d(8), folder: talk },
    { type: 'event', title: 'Mira’s birthday', scene: 'friends', day: d(6) },
    { type: 'goal', title: 'Play the guitar', scene: 'music' },
    { type: 'later', title: 'Plan the summer trip', scene: 'travel' },
    { type: 'later', title: 'Sort the old photos', scene: 'sort' },
  ] satisfies NewItem[]) await send(page, add(item));
  // The app likes to begin everything at once. This person has pulled some of it over to other days, as one does in the week.
  for (const [title, on] of [['Groceries', 1], ['Laundry', 3], ['Read chapter four', 2], ['Slides for the talk', 4], ['Pay the electricity', 1]] as const) {
    const entry = await page.evaluate(async (t) => { const p = await (await fetch('/v1/plan')).json() as { day: string; items: { id: string; title: string }[]; entries: { id: string; itemId: string }[] }; return p.entries.find((e) => e.itemId === p.items.find((i) => i.title === t)?.id)?.id; }, title);
    if (entry) await send(page, { op: 'entry.move', id: entry, day: d(on) });
  }
}

/** A page that somebody could get: an exam plan as a PDF, with dates that lie ahead. */
export async function examPlan(b: Browser, file: string, hour = 14) {
  const zone = zoneFor(hour), when = (n: number) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, day: 'numeric', month: 'long', year: 'numeric' }).format(Date.now() + n * 86_400_000), rows = [['Subject', 'Date', 'Time', 'Room'], ['Statistics', when(9), '09:00 - 11:00', 'Hall 2'], ['Economics', when(13), '14:00 - 16:00', 'B 104'], ['Spanish II', when(16), '10:00 - 11:30', 'C 210']];
  const context = await b.newContext({ deviceScaleFactor: 2, viewport: { width: 794, height: 1123 } }), page = await context.newPage();
  await page.setContent(`<style>body{margin:0;padding:80px 76px;font:17px/1.5 Georgia,serif;color:#1c1a17;background:#fbfaf6}h1{font-size:31px;margin:0 0 4px}p{margin:0 0 30px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #6d675c;padding:14px 16px;text-align:left}th{background:#ece7db}</style><h1>Exam plan, winter term</h1><p>Riverside Evening College</p><table>${rows.map((r, k) => `<tr>${r.map((c) => `<${k ? 'td' : 'th'}>${c}</${k ? 'td' : 'th'}>`).join('')}</tr>`).join('')}</table><p style="margin-top:30px">Please be there fifteen minutes early.</p>`);
  await page.pdf({ path: file, width: '794px', height: '1123px', printBackground: true }); await page.screenshot({ path: file.replace(/\.pdf$/, '.png') }); await context.close();
}
