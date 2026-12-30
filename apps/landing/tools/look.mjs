// Takes pictures of the page at many places of the scroll bar and lays them on one sheet.
// Story time: 0 to 1 is the first part, 1 to 2 the way to the next, 2 to 3 the second part, and so on (src/story.ts).
//   node apps/landing/tools/look.mjs OUT.jpg [--at=STORY TIME[:CLICK THIS[:WAIT MS]],…] [--size=1440x900] [--dpr=1] [--wait=900] [--single] [--url=…]   (the page has to run)
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d, out = process.argv[2];
const [w, h] = arg('size', '1440x900').split('x').map(Number), cols = Number(arg('cols', w > h ? 3 : 6)), tile = Number(arg('tile', w > h ? 640 : 260));
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: Number(arg('dpr', 1)), hasTouch: w < 600, isMobile: w < 600 });
const said = []; page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) said.push(m.text().slice(0, 400)); }); page.on('pageerror', (e) => said.push(`${e}`));
const start = Date.now(); await page.goto(arg('url', 'http://localhost:4700/')); await page.waitForFunction('window.ready === true', null, { timeout: 40_000 });
console.log('ready after', Date.now() - start, 'ms', await page.evaluate(() => { const g = document.querySelector('canvas')?.getContext('webgl2'); return g?.getParameter(g.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? g.RENDERER); }));
const shots = [], list = arg('at', '0,2.2,4.6,6.95,8.2,10.9,12.8,14.4,16.2,16.95').split(','), wait = Number(arg('wait', 900));
for (const at of list) {
  { const [s, click, ms] = at.split(':'); if (s) await page.evaluate((a) => window.jump(a), Number(s)); if (click) { await page.waitForTimeout(700); await page.click(click); } if (ms) await page.waitForTimeout(Number(ms)); }
  await page.waitForTimeout(wait);
  const ms = await page.evaluate(() => new Promise((r) => { let n = 0, t; const f = (x) => { t ??= x; if (++n === 21) r((x - t) / 20); else requestAnimationFrame(f); }; requestAnimationFrame(f); }));
  shots.push([at, ms, (await page.screenshot({ type: 'jpeg', quality: 86 })).toString('base64')]);
}
console.log(shots.map(([a, ms]) => `${a}: ${ms.toFixed(1)} ms`).join(' | '), 'quality', await page.evaluate(() => window.film?.quality)); if (said.length) console.log([...new Set(said)].slice(0, 12).join('\n'));
if (process.argv.includes('--single')) shots.forEach(([, , b], i) => writeFileSync(out.replace(/\.jpg$/, `-${i}.jpg`), Buffer.from(b, 'base64')));
else {
  const sheet = await browser.newPage({ viewport: { width: cols * tile, height: 100 } });
  await sheet.setContent(`<style>body{margin:0;display:grid;grid-template-columns:repeat(${cols},1fr);gap:3px;background:#555}figure{margin:0;position:relative}img{width:100%;display:block}b{position:absolute;right:4px;top:4px;font:14px sans-serif;color:#fff;background:#000a;padding:1px 5px}</style>${shots.map(([a, , b]) => `<figure><img src="data:image/jpeg;base64,${b}"><b>${a}</b></figure>`).join('')}`);
  await sheet.screenshot({ path: out, type: 'jpeg', quality: 84, fullPage: true });
}
await browser.close();
