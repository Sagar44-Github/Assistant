// Speaks script.json, one file for each line, into .cache/film/voice. The voice runs on this computer: Kokoro 82M (Apache 2.0), nothing is sent anywhere.
//   once:  npm install kokoro-js@1.2.1 --prefix .cache/voice      then:  node tools/film/voice.mjs [id …]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const at = (p) => fileURLToPath(new URL(`../../${p}`, import.meta.url)), out = at('.cache/film/voice'), only = process.argv.slice(2);
const load = (file) => import(pathToFileURL(at(`.cache/voice/node_modules/${file}`)).href);
const { env } = await load('@huggingface/transformers/dist/transformers.node.mjs'); env.cacheDir = at('.cache/voice/models');
const { KokoroTTS } = await load('kokoro-js/dist/kokoro.js'), voice = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'fp32', device: 'cpu' });
mkdirSync(out, { recursive: true });
const lines = JSON.parse(readFileSync(at('tools/film/script.json'), 'utf8')), long = {};
for (const { id, say } of lines) {
  if (only.length && !only.includes(id)) continue;
  const a = await voice.generate(say, { voice: 'af_heart', speed: 0.94 }); await a.save(`${out}/${id}.wav`);
  long[id] = +(a.audio.length / a.sampling_rate).toFixed(2); console.log(id, long[id]);
}
if (!only.length) writeFileSync(`${out}/long.json`, JSON.stringify(long));
