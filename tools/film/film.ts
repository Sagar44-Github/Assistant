// Puts the film together: pictures from record.ts, words from film.html, the voice from voice.mjs, and a real piano.
//   node tools/film/film.ts --look [from] [to]     twelve moments on one sheet, into .cache/look/film.jpg
//   node tools/film/film.ts                        the whole film into .cache/film/latewindow.mp4
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { at, browser, FFMPEG } from './house.ts';

const FPS = 30, look = process.argv.includes('--look'), [from, to] = process.argv.slice(3).map(Number), b = await browser(), dir = at('.cache/film'), ff = (...a: string[]) => execFileSync(FFMPEG, ['-y', '-loglevel', 'error', ...a]);
declare global { interface Window { TAKES: unknown; ICON: string; LONG: number; VOICE: Record<string, number>; ready: Promise<void>; seek(t: number): Promise<void> } }
const TAKES = Object.fromEntries(readdirSync(`${dir}/takes`).map((t) => [t, { n: readdirSync(`${dir}/takes/${t}`).filter((f) => f.endsWith('.jpg')).length, taps: JSON.parse(readFileSync(`${dir}/takes/${t}/taps.json`, 'utf8')) as unknown }])), ICON = readFileSync(at('apps/web/public/icon.svg'), 'utf8');
async function open() {
  const p = await b.newPage({ viewport: { width: 1920, height: 1080 } }); p.on('pageerror', (e) => { console.log(String(e)); });
  await p.addInitScript(([t, i]) => { window.TAKES = t; window.ICON = i; }, [TAKES, ICON] as const); await p.goto(pathToFileURL(at('tools/film/film.html')).href); await p.evaluate(() => window.ready); return p;
}
if (look) {
  const p = await open(), a = from || 0, z = to || await p.evaluate(() => window.LONG), n = 12; mkdirSync(`${dir}/look`, { recursive: true });
  for (let i = 0; i < n; i++) { const t = a + (z - a) * (i + 0.5) / n; await p.evaluate((x) => window.seek(x), t); await p.screenshot({ path: `${dir}/look/${String(i).padStart(2, '0')}.jpg`, type: 'jpeg', quality: 85 }); }
  ff('-i', `${dir}/look/%02d.jpg`, '-vf', 'scale=640:-1,tile=3x4', '-frames:v', '1', at('.cache/look/film.jpg'));
} else {
  const parts = 3, long = await (await open()).evaluate(() => window.LONG), total = Math.round(long * FPS);
  await Promise.all(Array.from({ length: parts }, async (_, k) => {
    const p = await open(), a = Math.floor(total * k / parts), z = Math.floor(total * (k + 1) / parts), pipe = spawn(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '12', '-pix_fmt', 'yuv420p', `${dir}/part${k}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] }), done = new Promise((r) => pipe.on('close', r));
    for (let i = a; i < z; i++) { await p.evaluate((t) => window.seek(t), i / FPS); const im = await p.screenshot({ type: 'jpeg', quality: 97 }); if (!pipe.stdin.write(im)) await new Promise((r) => pipe.stdin.once('drain', r)); }
    pipe.stdin.end(); await done; console.log('part', k, 'done');
  }));
  writeFileSync(`${dir}/parts.txt`, Array.from({ length: parts }, (_, k) => `file part${k}.mp4`).join('\n'));
  ff('-f', 'concat', '-safe', '0', '-i', `${dir}/parts.txt`, '-c', 'copy', `${dir}/pictures.mp4`);
}
await b.close();
