// The app icon as pictures, drawn from public/icon.svg with the Edge that is on this computer. Only needed when the icon changes.
//   node apps/web/scripts/icons.ts
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const at = (f: string) => fileURLToPath(new URL(`../public/${f}`, import.meta.url)), svg = readFileSync(at('icon.svg'), 'utf8');
const browser = await chromium.launch({ channel: 'msedge' });
const draw = async (name: string, size: number, picture: string) => {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>*{margin:0}svg{display:block;width:100vw;height:100vh}</style>${picture}`);
  await page.screenshot({ path: at(name), omitBackground: true });
  await page.close();
};
await draw('icon-192.png', 192, svg);
await draw('icon-512.png', 512, svg);
// Android shows only the shape of the badge, in one color
await draw('badge.png', 96, svg.replace(/<path fill="#07090d"[^>]*>/, '').replace('viewBox="0 0 512 512"', 'viewBox="106 100 300 320"').replaceAll(/#[0-9a-f]{6}/g, '#fff'));
await browser.close();
