// The whole app on this computer, with nothing to install and no account:
//   pnpm dev          changes show at once            http://localhost:5173
//   pnpm dev:built    the way it runs in the internet http://localhost:3000  (needed for offline and reminders)
//   ... --demo        a second, empty house for trying the first visit and for taking pictures. It is new every time. http://localhost:3100
// Database, sign-in and secrets are stand-ins that live in .cache. No real data, no real keys.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fresh, startPostgres } from '../packages/db/src/local.ts';
import { migrate } from '../packages/db/src/migrate.ts';
import { startFakeGoogle } from '../packages/testkit/src/google.ts';
import { newSecrets } from './secrets.ts';

const at = (p: string) => fileURLToPath(new URL(`../${p}`, import.meta.url)), demo = process.argv.includes('--demo'), built = demo || process.argv.includes('--built'), port = demo ? 3100 : 3000, address = `http://localhost:${built ? port : 5173}`;
const vite = at('apps/web/node_modules/vite/bin/vite.js'), web = { cwd: at('apps/web'), stdio: 'inherit' } as const;
if (built && !process.argv.includes('--no-build')) {
  for (const args of [[vite, 'build', '--logLevel', 'warn'], ['scripts/compress.ts']]) if (spawnSync(process.execPath, args, web).status !== 0) process.exit(1);
}

mkdirSync(at('.cache'), { recursive: true });
if (demo) rmSync(at('.cache/files-demo'), { recursive: true, force: true });
const kept = at('.cache/dev.json');
if (!existsSync(kept)) writeFileSync(kept, JSON.stringify(newSecrets()));
const secrets = JSON.parse(readFileSync(kept, 'utf8')) as ReturnType<typeof newSecrets>;

const [pg, google] = await Promise.all([
  startPostgres({ dir: at(demo ? '.cache/pg-demo' : '.cache/pg'), keep: true }),
  startFakeGoogle([{ email: 'me@example.com', name: demo ? 'Alex' : 'You' }, { email: 'stranger@example.com', name: 'Somebody without a key' }]),
]);
const house = demo ? await fresh(pg.url('postgres')) : 'postgres', appUrl = pg.url(house, 'app', 'local-app');
await migrate({ ownerUrl: pg.url(house), appUrl });

if (existsSync(at('.env.local'))) process.loadEnvFile(at('.env.local')); // here the user puts the AI key, see docs/setup.md
const env = { ...process.env, ...secrets, PUBLIC_URL: address, PORT: String(port), DATABASE_URL: appUrl, OIDC_ISSUER: google.issuer, GOOGLE_CLIENT_ID: 'local', GOOGLE_CLIENT_SECRET: 'local', ALLOWED_EMAILS: 'me@example.com', ...(demo && { FILES_DIR: at('.cache/files-demo') }) };
const parts = [spawn(process.execPath, [...(built ? [] : ['--watch', '--watch-preserve-output']), 'apps/server/src/main.ts'], { cwd: at('.'), env, stdio: 'inherit' })];
if (!built) parts.push(spawn(process.execPath, [vite], web));

// In the internet the database rings once a minute. Here this does.
const tick = () => void fetch(`http://localhost:${port}/internal/tick`, { method: 'POST', headers: { 'x-tick-secret': secrets.TICK_SECRET } }).catch(() => undefined);
setTimeout(tick, 3000); setInterval(tick, 60_000);
console.log(`\n  The app: ${address}\n`);

let ending = false;
async function end() {
  if (ending) return;
  ending = true;
  for (const p of parts) p.kill();
  await google.stop();
  await pg.stop();
  process.exit(0);
}
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => void end());
for (const p of parts) p.on('exit', () => void end());
