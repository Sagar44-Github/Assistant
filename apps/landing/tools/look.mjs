// Takes pictures of the page at many places of the scroll bar and lays them on one sheet.
//   node apps/landing/tools/look.mjs OUT.jpg [--at=0,0.1,…] [--size=1440x900] [--lab='[{"x":5}, …]'] [--reduce] [--url=…]
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d, out = process.argv[2];
const [w, h] = arg('size', '1440x900').split('x').map(Number), lab = arg('lab'), cols = Number(arg('cols', w > h ? 3 : 6)), tile = Number(arg('tile', w > h ? 640 : 260));
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: Number(arg('dpr', 1)), reducedMotion: process.argv.includes('--reduce') ? 'reduce' : 'no-preference', hasTouch: w < 600, isMobile: w < 600 });
const said = []; page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) said.push(m.text().slice(0, 400)); }); page.on('pageerror', (e) => said.push(`${e}`));
const start = Date.now(); await page.goto(arg('url', `http://localhost:4700/${lab ? 'lab.html' : ''}`)); await page.waitForFunction('window.ready === true', null, { timeout: 60_000 });
console.log('ready after', Date.now() - start, 'ms', await page.evaluate(() => { const g = document.querySelector('canvas')?.getContext('webgl2'); return g?.getParameter(g.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? g.RENDERER); }));
const shots = [], list = lab ? JSON.parse(lab) : arg('at', '0,0.1,0.2,0.3,0.4,0.5,0.6,0.7,0.8,0.9,1').split(',').map(Number), wait = Number(arg('wait', 900));
for (const at of list) {
  if (lab) await page.evaluate((o) => { for (const [k, x] of Object.entries(o)) { if (k === 'run') new Function('film', 'v', x)(window.film, window.v); else window.v[k] = ['w', 'h', 'd'].includes(k) ? Math.log(x) : x; } }, at);
  else await page.evaluate((a) => window.jump(a), at);
  await page.waitForTimeout(wait);
  const ms = await page.evaluate(() => new Promise((r) => { let n = 0, t; const f = (x) => { t ??= x; if (++n === 21) r((x - t) / 20); else requestAnimationFrame(f); }; requestAnimationFrame(f); }));
  shots.push([lab ? `${list.indexOf(at)}` : at, ms, (await page.screenshot({ type: 'jpeg', quality: 86 })).toString('base64')]);
}
console.log(shots.map(([a, ms]) => `${a}: ${ms.toFixed(1)} ms`).join(' | '), 'quality', await page.evaluate(() => window.film?.quality)); if (said.length) console.log([...new Set(said)].slice(0, 12).join('\n'));
if (process.argv.includes('--single')) shots.forEach(([a, , b], i) => writeFileSync(out.replace(/\.jpg$/, `-${i}.jpg`), Buffer.from(b, 'base64')));
else {
  const sheet = await browser.newPage({ viewport: { width: cols * tile, height: 100 } });
  await sheet.setContent(`<style>body{margin:0;display:grid;grid-template-columns:repeat(${cols},1fr);gap:3px;background:#555}figure{margin:0;position:relative}img{width:100%;display:block}b{position:absolute;right:4px;top:4px;font:14px sans-serif;color:#fff;background:#000a;padding:1px 5px}</style>${shots.map(([a, , b]) => `<figure><img src="data:image/jpeg;base64,${b}"><b>${a}</b></figure>`).join('')}`);
  await sheet.screenshot({ path: out, type: 'jpeg', quality: 84, fullPage: true });
}
await browser.close();
