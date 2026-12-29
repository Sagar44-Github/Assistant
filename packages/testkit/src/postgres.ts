import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startPostgres } from '@app/db/local';
import { migrate } from '@app/db/migrate';
import pg from 'pg';
import type { TestProject } from 'vitest/node';

// One real Postgres for a whole test run. It lives in .cache and is thrown away afterwards.
export default async function setup(project: TestProject) {
  const dir = fileURLToPath(new URL(`../../../.cache/test-pg-${process.pid}`, import.meta.url));
  const server = await startPostgres({ dir, keep: false });
  const c = new pg.Client(server.url('postgres'));
  await c.connect();
  await c.query('create database template_app');
  await c.end();
  await migrate({ ownerUrl: server.url('template_app'), appUrl: server.url('template_app', 'app', 'app') });
  project.provide('postgres', { owner: server.url('postgres'), app: server.url('postgres', 'app', 'app') });
  return async () => { await server.stop(); for (const f of [dir, `${dir}.log`]) rmSync(f, { recursive: true, force: true, maxRetries: 5 }); };
}
