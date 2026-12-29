import { randomUUIDv7 } from 'node:crypto';
import { createDb } from '@app/db';
import pg from 'pg';
import { inject } from 'vitest';

declare module 'vitest' {
  interface ProvidedContext { postgres: { owner: string; app: string } }
}

/** A clock that only moves when the test says so. */
export function fakeClock(start = '2026-12-29T08:00:00Z') {
  let at = Date.parse(start);
  return { now: () => new Date(at), add: (d: { seconds?: number; minutes?: number; hours?: number; days?: number }) => { at += 1000 * ((d.seconds ?? 0) + 60 * ((d.minutes ?? 0) + 60 * ((d.hours ?? 0) + 24 * (d.days ?? 0)))); } };
}

/**
 * An own empty database for one test file, copied from one that is already migrated.
 * `db` connects as the app role, exactly like the real server. `owner` is only for looking behind the curtain.
 */
export async function testDatabase() {
  const at = inject('postgres'), name = `t_${randomUUIDv7().replaceAll('-', '')}`;
  const admin = new pg.Client(at.owner);
  await admin.connect();
  await admin.query(`create database ${name} template template_app`);
  await admin.end();
  const to = (url: string) => { const u = new URL(url); u.pathname = `/${name}`; return u.href; };
  const db = createDb(to(at.app)), owner = new pg.Client(to(at.owner));
  await owner.connect();
  return { db, owner, appUrl: to(at.app), ownerUrl: to(at.owner), close: async () => { await db.close(); await owner.end(); } };
}
