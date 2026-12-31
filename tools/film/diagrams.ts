// The three moving diagrams of docs/architecture.md and the README. Drawn in diagrams.html, photographed picture by picture.
//   node tools/film/diagrams.ts [name] [--look]      --look only lays six moments side by side into .cache
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { at, browser, FFMPEG } from './house.ts';

const only = process.argv[2]?.startsWith('--') ? undefined : process.argv[2], look = process.argv.includes('--look'), FPS = 10, out = at('docs/pictures');
type Size = { w: number; h: number; long: number; still: number };
declare global { interface Window { sizes: Record<string, Size>; show(name: string, t: number): void } }
mkdirSync(out, { recursive: true });
const b = await browser(), page = await b.newPage();
await page.goto(pathToFileURL(at('tools/film/diagrams.html')).href); await page.evaluate(() => document.fonts.load('500 20px Barlow').then(() => document.fonts.load('400 20px Barlow')));
for (const [name, s] of Object.entries(await page.evaluate(() => window.sizes))) {
  if (only && only !== name) continue;
  const dir = at(`.cache/film/${name}`); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  await page.setViewportSize({ width: s.w, height: s.h });
  const shot = async (t: number, path: string) => { await page.evaluate(([n, x]) => { window.show(n, x); }, [name, t] as const); await page.screenshot({ path }); };
  const n = look ? 6 : Math.round(s.long * FPS);
  for (let i = 0; i < n; i++) await shot(look ? s.long * (i + 0.55) / 6 : i / FPS, `${dir}/${String(i).padStart(4, '0')}.png`);
  if (look) { execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', `${dir}/%04d.png`, '-vf', 'scale=900:-1,tile=2x3', '-frames:v', '1', at(`.cache/look/${name}.png`)]); continue; }
  await shot(s.still, `${out}/${name}.png`);
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', `${dir}/%04d.png`, '-vf', 'split[a][b];[a]palettegen=max_colors=160:stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle', '-loop', '0', `${out}/${name}.gif`]);
  console.log(name, 'done');
}
await b.close();
