import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testDatabase } from '@app/testkit';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { backup, restore } from './backup.ts';

const dir = mkdtempSync(join(tmpdir(), 'copy-')), file = join(dir, 'a.copy'), password = randomBytes(12).toString('hex');
const ME = '01900000-0000-7000-8000-000000000001', name = 'Zoë "quote" \\ back\nnew line 🌙';
let from: Awaited<ReturnType<typeof testDatabase>>, to: typeof from;
type Client = typeof from.owner;
const everything = async (c: Client) => (await c.query("select (select json_agg(u) from users u) as users, (select json_agg(s) from sessions s) as sessions, (select json_agg(n order by n.id) from notifications n) as notes, (select json_agg(h) from heartbeats h) as beats")).rows[0] as unknown;

beforeAll(async () => {
  [from, to] = await Promise.all([testDatabase(), testDatabase()]);
  await from.owner.query("insert into users (id, email, display_name, updated_at) values ($1, 'me@example.com', $2, '2026-01-02T03:04:05.678901Z')", [ME, name]);
  await from.owner.query("insert into sessions (id, user_id, token_hash, user_agent, last_seen_at, expires_at) values (gen_random_uuid(), $1, $2, 'x', now(), now())", [ME, Buffer.from([0, 255, 10, 92])]);
  await from.owner.query("insert into notifications (id, user_id, kind, dedupe_key, scheduled_for, ttl_s, payload) select gen_random_uuid(), $1, 'test', 'k' || n, now(), 60, jsonb_build_object('title', 'secret words', 'n', n) from generate_series(1, 4321) n", [ME]);
  await from.owner.query("insert into heartbeats values ('timer', now())");
});
afterAll(async () => { await from.close(); await to.close(); rmSync(dir, { recursive: true }); });

it('a copy brings back every row exactly, and nobody can read it without the password', async () => {
  const counts = await backup({ ownerUrl: from.ownerUrl, file, password });
  expect(counts).toMatchObject({ users: 1, sessions: 1, notifications: 4321, heartbeats: 1, devices: 0 });
  expect(readFileSync(file).includes('secret words')).toBe(false);

  await expect(restore({ ownerUrl: to.ownerUrl, file, password: 'a wrong password' })).rejects.toThrow('password is wrong');
  const bytes = readFileSync(file), broken = join(dir, 'broken.copy');
  bytes[bytes.length - 40]! ^= 1;
  writeFileSync(broken, bytes);
  await expect(restore({ ownerUrl: to.ownerUrl, file: broken, password })).rejects.toThrow('damaged');
  expect((await to.owner.query('select 1 from users')).rowCount).toBe(0); // a failed try leaves nothing behind

  expect(await restore({ ownerUrl: to.ownerUrl, file, password })).toEqual(counts);
  expect(await everything(to.owner)).toEqual(await everything(from.owner));
  await expect(restore({ ownerUrl: to.ownerUrl, file, password })).rejects.toThrow('not empty');
});

it('refuses to make an empty copy by accident, a short password, and a copy of another version', async () => {
  await expect(backup({ ownerUrl: from.appUrl, file: join(dir, 'b'), password })).rejects.toThrow('cannot see all rows');
  await expect(backup({ ownerUrl: from.ownerUrl, file: join(dir, 'c'), password: 'short' })).rejects.toThrow('at least 12');
  const other = await testDatabase();
  await other.owner.query("insert into drizzle.__drizzle_migrations (hash, created_at) values ('later', 1)");
  await expect(restore({ ownerUrl: other.ownerUrl, file, password })).rejects.toThrow('Check out commit');
  await other.close();
});
