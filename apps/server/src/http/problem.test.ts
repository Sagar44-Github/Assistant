import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Readable, Writable } from 'node:stream';
import { supabaseStore } from '@app/core';
import fastify from 'fastify';
import { expect, it } from 'vitest';
import { problems } from './problem.ts';

it('says in the log why the storage turned a file down, and never where the file lies', async () => {
  const cloud = createServer((req, res) => { req.resume(); res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ statusCode: '404', error: 'Bucket not found', message: 'no papers/someone/letter' })); });
  await new Promise<void>((go) => { cloud.listen(0, '127.0.0.1', go); });
  const log: string[] = [], app = fastify({ logger: { level: 'warn', stream: new Writable({ write(chunk, _e, done) { log.push(String(chunk)); done(); } }) } as object });
  problems(app);
  const store = supabaseStore({ url: `http://127.0.0.1:${(cloud.address() as AddressInfo).port}`, key: 'a secret key' });
  app.post('/', () => store.put('someone/letter', Readable.from([Buffer.from('%PDF')]), 'application/pdf'));
  try {
    expect((await app.inject({ method: 'POST', url: '/' })).statusCode).toBe(503);
    expect(log.join('')).toContain('storage 400 404 Bucket not found'); expect(log.join('')).not.toMatch(/someone|secret/);
  } finally { await app.close(); cloud.close(); }
});
