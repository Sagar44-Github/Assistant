// Every file once more, as small as it gets. The server sends these and never has to work for it: 5 GB of traffic a month is free.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { brotliCompress, constants } from 'node:zlib';

const dist = fileURLToPath(new URL('../dist', import.meta.url)), squeeze = promisify(brotliCompress);
const files = readdirSync(dist, { recursive: true, encoding: 'utf8' }).filter((f) => /\.(m?js|css|html|svg|webmanifest|bin|wasm)$/.test(f)).map((f) => join(dist, f));
const [before, after] = (await Promise.all(files.map(async (f) => {
  const raw = readFileSync(f), small = await squeeze(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: f.endsWith('.bin') ? 9 : 11, [constants.BROTLI_PARAM_SIZE_HINT]: raw.length } });
  writeFileSync(`${f}.br`, small);
  return [raw.length, small.length] as const;
}))).reduce(([a, b], [c, d]) => [a + c, b + d], [0, 0]);
console.log(`${files.length} files: ${(before! / 1e6).toFixed(1)} MB, sent as ${(after! / 1e6).toFixed(1)} MB`);
