import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { testDatabase } from '@app/testkit';
import { expect, it } from 'vitest';
import { places } from './http/problem.ts';

// The test runner is more forgiving with imports than Node. So this starts the server exactly like the real one does.
const start = (DATABASE_URL: string, port: number) => {
  const env = {
    PATH: process.env['PATH'], SystemRoot: process.env['SystemRoot'], PUBLIC_URL: `http://localhost:${port}`, PORT: String(port), DATABASE_URL, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret', ALLOWED_EMAILS: 'me@example.com',
    TICK_SECRET: 't'.repeat(40), DATA_KEY: Buffer.alloc(32, 7).toString('base64'), VAPID_PUBLIC_KEY: 'B'.repeat(87), VAPID_PRIVATE_KEY: 'x'.repeat(43),
  };
  const p = spawn(process.execPath, [fileURLToPath(new URL('main.ts', import.meta.url))], { env }), out: string[] = [];
  for (const s of [p.stdout, p.stderr]) s.on('data', (d) => out.push(String(d)));
  return { p, out, ended: new Promise<number | null>((r) => p.once('exit', r)) };
};
const port = 20_000 + (process.pid % 20_000);

it('the server starts with plain Node, answers, and ends cleanly', async () => {
  const t = await testDatabase(), { p, out, ended } = start(t.appUrl, port);
  try {
    let ready = 0;
    for (let i = 0; i < 100 && !ready && p.exitCode === null; i++) { ready = await fetch(`http://localhost:${port}/readyz`).then((r) => r.status, () => 0); if (!ready) await new Promise((r) => setTimeout(r, 100)); }
    expect(ready, out.join('')).toBe(200);
  } finally {
    p.kill('SIGTERM');
    const code = await ended;
    if (process.platform !== 'win32') expect(code).toBe(0); // Windows has no signals and just stops it
    await t.close();
  }
});

it('does not start as the owner of the database', async () => {
  const t = await testDatabase(), { out, ended } = start(t.ownerUrl, port + 1);
  expect(await ended).toBe(1);
  expect(out.join('')).toContain('must use the role "app"');
  await t.close();
});

it('the log of an error never repeats what the user wrote', () => {
  const e = new Error('could not save: buy milk\n  at 10 the therapist\n    at grandma (note:1:2)');
  expect(places(e)!.length).toBeGreaterThan(0);
  expect(places(e)!.join()).not.toMatch(/therapist|grandma|note:1/); // not "home", on Linux every path starts with it
});
