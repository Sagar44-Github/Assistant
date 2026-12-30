// Takes the still pictures out of the film: for the first moment of the page, for everybody who does not want movement, and for devices without 3D.
//   node apps/landing/tools/pictures.mjs [phone]   (the page has to run: node apps/landing/tools/show.mjs)
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const AT = { evening: 0, letters: 2.55, plan: 4.62, rooms: 6.95, folders: 8.3, week: 10.95, talk: 12.4, night: 16.9 }, dir = 'apps/landing/src/pictures', phone = process.argv.includes('phone');
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: phone ? { width: 520, height: 860 } : { width: 2000, height: 1000 }, deviceScaleFactor: phone ? 1.6 : 1 }); // wider than any screen: the page only ever cuts off the sides
await page.goto('http://localhost:4700/'); await page.waitForFunction('window.ready === true', null, { timeout: 50_000 });
await page.addStyleTag({ content: '.top, .floors, .tags, .skip, main { visibility: hidden !important }' });
for (const [name, at] of Object.entries(AT)) { if (phone) await page.setViewportSize({ width: name === 'evening' ? 800 : 520, height: 860 }); // the first one also has to cover low and wide phones
  await page.evaluate((a) => { window.jump(a); window.film.quality = 1; }, at); await page.waitForTimeout(2000); writeFileSync(`${dir}/${name}${phone ? '-phone' : ''}.jpg`, await page.screenshot({ type: 'jpeg', quality: phone ? 66 : 74 })); }
await browser.close();
