// The sound of the film: the voice where film.html wants it, a real piano under it, rain and the switch as they sound in the app. Then everything into one file.
//   node tools/film/sound.ts [--only | --sound | --preview]      after film.ts. --only mixes the sound, --sound also puts it into the finished film, --preview only makes the poster and the preview of the README
// The piano: Chopin, Nocturne op. 15 no. 2, a recording of Musopen, CC0. https://commons.wikimedia.org/wiki/File:Chopin_-_Nocturne_Op._15_no._2_in_F_sharp_major.ogg
import { spawnSync } from 'node:child_process';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { at, FFMPEG } from './house.ts';

const dir = at('.cache/film'), html = readFileSync(at('tools/film/film.html'), 'utf8');
const VOICE = Object.fromEntries([.../window\.VOICE = \{([^}]+)\}/.exec(html)![1]!.matchAll(/(\w+): ([\d.]+)/g)].map((m) => [m[1]!, Number(m[2])])), LONG = Number(/LONG = ([\d.]+)/.exec(html)![1]);
const start = (take: string) => Number(new RegExp(`take: '${take}', at: ([\\d.]+)`).exec(html)![1]), taps = (take: string) => (JSON.parse(readFileSync(`${dir}/takes/${take}/taps.json`, 'utf8')) as { at: number }[]).map((t) => start(take) + t.at);
const run = (...a: string[]) => { const r = spawnSync(FFMPEG, ['-y', '-hide_banner', '-nostats', ...a], { encoding: 'utf8' }); if (r.status) throw new Error(r.stderr.slice(-900)); return r.stderr; };

const lines = Object.entries(VOICE), ms = (s: number) => Math.round(s * 1000), off = [start('tick') + 7.35], touches = [...taps('throw'), ...taps('chat'), ...taps('full'), ...taps('evening'), ...taps('tick')];
const click = (name: string, t: number, [a, b]: [number, number], v: number) => `anoisesrc=d=0.05:c=white:r=48000:a=0.9,bandpass=f=${a}:w=${a / 1.4},afade=t=out:d=0.03:curve=exp[${name}a];anoisesrc=d=0.05:c=white:r=48000:a=0.9,bandpass=f=${b}:w=${b / 1.4},afade=t=out:d=0.03:curve=exp,adelay=35[${name}b];[${name}a][${name}b]amix=2:normalize=0,volume=${v},adelay=${ms(t)}|${ms(t)},aformat=channel_layouts=stereo[${name}]`;
const clicks = [...touches.map((t, i) => click(`c${i}`, t, [1900, 1200], 0.16)), ...off.map((t, i) => click(`o${i}`, t, [2300, 900], 0.75))], names = [...touches.map((_, i) => `[c${i}]`), ...off.map((_, i) => `[o${i}]`)];
run(...lines.flatMap(([id]) => ['-i', `${dir}/voice/${id}.wav`]), '-ss', '4.3', '-t', String(LONG), '-i', `${dir}/music/op15-2.ogg`, '-filter_complex', [
  ...lines.map(([, t], i) => `[${i}]aresample=48000,adelay=${ms(t)}[v${i}]`),
  `${lines.map((_, i) => `[v${i}]`).join('')}amix=${lines.length}:normalize=0,highpass=f=70,equalizer=f=170:t=q:w=1:g=1.5,equalizer=f=3400:t=q:w=1.4:g=1.2,acompressor=threshold=0.12:ratio=2.4:attack=8:release=140:makeup=1.7,aecho=0.9:0.5:23|41:0.05|0.035,apad=whole_dur=${LONG},aformat=channel_layouts=stereo,asplit=3[say][key][voice]`,
  `[${lines.length}]aresample=48000,loudnorm=I=-44:LRA=4:TP=-9,aresample=48000,afade=t=in:d=1.2,afade=t=out:st=${LONG - 4.2}:d=4.2,apad=whole_dur=${LONG},aformat=channel_layouts=stereo[piano]`, '[piano][key]sidechaincompress=threshold=0.02:ratio=2:attack=200:release=1800:makeup=1,asplit[under][alone]',
  `anoisesrc=d=${LONG}:c=white:r=48000:a=0.5,lowpass=f=900,volume=0.02,afade=t=in:d=2,afade=t=out:st=15.6:d=1.6,aformat=channel_layouts=stereo[rain]`, ...clicks,
  `[say][under][rain]${names.join('')}amix=${3 + names.length}:normalize=0:duration=first,atrim=0:${LONG}[out]`].join(';'), '-map', '[out]', '-ar', '48000', `${dir}/mix.wav`, '-map', '[voice]', `${dir}/voice.wav`, '-map', '[alone]', `${dir}/piano.wav`);
const measure = (f: string) => { const r = run('-i', f, '-af', 'ebur128=peak=true', '-f', 'null', '-'); return { loud: Number(/I:\s+(-[\d.]+) LUFS/.exec(r.slice(r.lastIndexOf('Summary')))![1]), peak: Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(r.slice(r.lastIndexOf('Summary')))![1]) }; };
// The recording swells, so its loudest three seconds count, not its average. They must stay far below the voice.
const swell = Math.max(...[...run('-i', `${dir}/piano.wav`, '-af', 'ebur128', '-f', 'null', '-').matchAll(/ S:\s*(-[\d.]+)/g)].map((m) => Number(m[1]))), below = measure(`${dir}/voice.wav`).loud - swell;
console.log(`the loudest piano is ${below.toFixed(1)} dB below the voice`); if (below < 12) throw new Error('The piano is too loud.');
const gain = -15 - measure(`${dir}/mix.wav`).loud;
run('-i', `${dir}/mix.wav`, '-af', `volume=${gain}dB,alimiter=limit=0.86:level=false`, '-ar', '48000', `${dir}/sound.wav`); console.log('sound', measure(`${dir}/sound.wav`));
// The same words to read, for everybody who watches without sound.
const long = JSON.parse(readFileSync(`${dir}/voice/long.json`, 'utf8')) as Record<string, number>, stamp = (t: number) => `00:${String(Math.floor(t / 60)).padStart(2, '0')}:${(t % 60).toFixed(3).padStart(6, '0')}`, page = at('apps/landing/public/film');
const said = JSON.parse(readFileSync(at('tools/film/script.json'), 'utf8')) as { id: string; say: string }[];
writeFileSync(`${page}/words.vtt`, `WEBVTT\n\n${said.flatMap(({ id, say }) => { const parts = say.replace('Late window', 'Latewindow').replace(' today, is', ' today is').split(/(?<=[.?]) (?=[A-Z])/), all = say.length; let t = VOICE[id]! + 0.2; return parts.reduce<string[]>((l, x) => (l.at(-1) && `${l.at(-1)!} ${x}`.length < 62 ? [...l.slice(0, -1), `${l.at(-1)!} ${x}`] : [...l, x]), []).map((x) => { const d = (long[id]! - 0.4) * x.length / all, cue = `${stamp(t)} --> ${stamp(t + d)}\n${x}\n`; t += d; return cue; }); }).join('\n')}`);
/** The picture before the film starts, and a short preview without sound for the README. */
function preview() {
  const film = `${page}/latewindow.mp4`, parts = [[5, 1.6], [12.4, 1.8], [27.4, 1.8], [41, 1.6], [51.8, 1.8], [87.9, 2.4]] as const, small = 'hqdn3d=6:5:9:9,scale=720:-1:flags=lanczos,fps=8';
  run('-ss', '12.6', '-i', film, '-frames:v', '1', '-vf', 'scale=1280:-1', '-q:v', '4', `${page}/poster.jpg`);
  run(...parts.flatMap(([a, d]) => ['-ss', String(a), '-t', String(d), '-i', film]), '-filter_complex', `${parts.map((_, i) => `[${i}:v]${small},setpts=PTS-STARTPTS[p${i}]`).join(';')};${parts.map((_, i) => `[p${i}]`).join('')}concat=n=${parts.length},split[a][b];[a]palettegen=max_colors=80:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`, at('docs/pictures/film.gif'));
}
if (process.argv.includes('--preview')) preview();
// Only the sound is new: the pictures stay as they are.
else if (process.argv.includes('--sound')) { run('-i', `${page}/latewindow.mp4`, '-i', `${dir}/sound.wav`, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', '-shortest', `${dir}/latewindow.mp4`); copyFileSync(`${dir}/latewindow.mp4`, `${page}/latewindow.mp4`); }
else if (!process.argv.includes('--only')) { run('-i', `${dir}/pictures.mp4`, '-i', `${dir}/sound.wav`, '-c:v', 'libx264', '-vf', 'scale=in_range=full:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709,format=yuv420p,hqdn3d=1.5:1.2:4:4', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-preset', 'medium', '-crf', '28', '-aq-mode', '3', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', '-shortest', `${page}/latewindow.mp4`); preview(); }
