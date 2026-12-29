import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { createReadStream, createWriteStream, openSync, closeSync, readSync, statSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip, createGzip } from 'node:zlib';
import pg from 'pg';
import { connection } from './client.ts';

// A copy of all rows, one JSON line each, packed and locked with the password.
//   file:  MAGIC | salt 16 | iv 12 | AES-256-GCM(gzip(lines)) | tag 16
//   lines: { about }, then { t: table, r: row } for every row, then { end: rows per table }
// The tables themselves are not in it: they come from the migrations. A copy fits only the same number of migrations.
const MAGIC = Buffer.from('ASSISTANT-COPY-1'), HEAD = MAGIC.length + 28, TAG = 16;
export type Counts = Record<string, number>;
export class BackupError extends Error { override name = 'BackupError'; }

const keyOf = (password: string, salt: Buffer) => {
  if (password.length < 12) throw new BackupError('The backup password needs at least 12 characters.');
  return scryptSync(password, salt, 32, { N: 2 ** 17, r: 8, p: 1, maxmem: 2 ** 28 });
};

async function open(ownerUrl: string) {
  const c = new pg.Client(connection(ownerUrl));
  await c.connect();
  // Without this right the rows of the users are simply invisible, and the copy would be empty without an error
  const { rows: [me] } = await c.query<{ all: boolean }>('select rolsuper or rolbypassrls as all from pg_roles where rolname = current_user');
  if (!me?.all) { await c.end(); throw new BackupError('This database user cannot see all rows. Use the owner of the database (MAINTENANCE_DATABASE_URL).'); }
  const migrations = async () => Number((await c.query<{ n: string }>('select count(*) as n from drizzle.__drizzle_migrations')).rows[0]!.n);
  const tables = async () => (await c.query<{ name: string }>("select tablename as name from pg_tables where schemaname = 'public' order by 1")).rows.map((r) => r.name);
  return { c, migrations, tables, id: (name: string) => c.escapeIdentifier(name) };
}

export async function backup({ ownerUrl, file, password, commit = 'unknown' }: { ownerUrl: string; file: string; password: string; commit?: string }): Promise<Counts> {
  const salt = randomBytes(16), iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', keyOf(password, salt), iv);
  const { c, migrations, tables, id } = await open(ownerUrl), counts: Counts = {};
  async function* lines() {
    yield JSON.stringify({ about: { at: new Date().toISOString(), migrations: await migrations(), commit } }) + '\n';
    for (const t of await tables()) {
      counts[t] = 0;
      await c.query(`declare copy no scroll cursor for select row_to_json(x)::text as r from public.${id(t)} x`);
      for (;;) {
        const { rows } = await c.query<{ r: string }>('fetch 2000 from copy');
        if (!rows.length) break;
        counts[t] += rows.length;
        yield rows.map((x) => `{"t":${JSON.stringify(t)},"r":${x.r}}\n`).join('');
      }
      await c.query('close copy');
    }
    yield JSON.stringify({ end: counts }) + '\n';
  }
  async function* sealed(source: AsyncIterable<Buffer>) {
    yield Buffer.concat([MAGIC, salt, iv]);
    for await (const part of source) yield cipher.update(part);
    yield cipher.final();
    yield cipher.getAuthTag();
  }
  try {
    await c.query('begin isolation level repeatable read read only'); // all tables from the same moment
    await pipeline(Readable.from(lines()), createGzip(), sealed, createWriteStream(file));
  } finally { await c.end(); }
  await read(file, password, () => {}); // a copy nobody can open is no copy
  return counts;
}

type About = { at: string; migrations: number; commit: string };
/** Reads a copy line by line. It fails at the end when anything was changed or is missing, so nothing may be kept before it returns. */
async function read(file: string, password: string, row: (table: string, row: unknown) => unknown, start: (about: About) => unknown = () => {}): Promise<Counts> {
  const size = statSync(file).size, head = Buffer.alloc(HEAD), tag = Buffer.alloc(TAG), fd = openSync(file, 'r');
  try { readSync(fd, head, 0, HEAD, 0); if (size > HEAD + TAG) readSync(fd, tag, 0, TAG, size - TAG); } finally { closeSync(fd); }
  if (size <= HEAD + TAG || !head.subarray(0, MAGIC.length).equals(MAGIC)) throw new BackupError('This file is not a copy made by this app.');
  const decipher = createDecipheriv('aes-256-gcm', keyOf(password, head.subarray(MAGIC.length, MAGIC.length + 16)), head.subarray(MAGIC.length + 16)).setAuthTag(tag);
  const counts: Counts = {}, plain = createGunzip();
  let end: Counts | undefined;
  const reading = (async () => {
    for await (const line of createInterface({ input: plain, crlfDelay: Infinity })) {
      const x = JSON.parse(line) as { about: About } | { t: string; r: unknown } | { end: Counts };
      if ('about' in x) await start(x.about);
      else if ('end' in x) end = x.end;
      else { counts[x.t] = (counts[x.t] ?? 0) + 1; await row(x.t, x.r); }
    }
  })();
  reading.catch(() => plain.destroy()); // nobody reads the rest any more, so the file has to stop too, or this waits forever
  const results = await Promise.allSettled([pipeline(createReadStream(file, { start: HEAD, end: size - TAG - 1 }), decipher, plain), reading]);
  const own = results.map((r) => (r.status === 'rejected' ? r.reason as unknown : null)).find((e) => e instanceof BackupError || e instanceof pg.DatabaseError);
  if (own) throw own;
  if (results.some((r) => r.status === 'rejected')) throw new BackupError('The copy cannot be opened. The password is wrong or the file is damaged.');
  if (!end || Object.entries(end).some(([t, n]) => (counts[t] ?? 0) !== n)) throw new BackupError('The copy is not complete.');
  return end;
}

/** Puts a copy into an empty database that is already migrated. Everything or nothing. */
export async function restore({ ownerUrl, file, password }: { ownerUrl: string; file: string; password: string }): Promise<Counts> {
  const { c, migrations, tables, id } = await open(ownerUrl);
  try {
    for (const t of await tables()) if ((await c.query(`select 1 from public.${id(t)} limit 1`)).rowCount) throw new BackupError(`The database is not empty (${t}). A copy only goes into a new database.`);
    const columns = new Map<string, string>();
    for (const r of (await c.query<{ t: string; list: string }>("select table_name as t, string_agg(quote_ident(column_name), ', ' order by ordinal_position) as list from information_schema.columns where table_schema = 'public' and is_generated = 'NEVER' group by 1")).rows) columns.set(r.t, r.list);
    let table = '', waiting: unknown[] = [];
    const flush = async () => {
      if (!waiting.length) return;
      const list = columns.get(table);
      if (!list) throw new BackupError(`The copy has a table this version does not know (${table}).`);
      await c.query(`insert into public.${id(table)} (${list}) overriding system value select ${list} from jsonb_populate_recordset(null::public.${id(table)}, $1::jsonb)`, [JSON.stringify(waiting)]);
      waiting = [];
    };
    await c.query('begin');
    await c.query('set local session_replication_role = replica'); // the order of the tables does not matter, and "updated_at" stays as it was
    const counts = await read(file, password, async (t, row) => {
      if (t !== table || waiting.length === 500) { await flush(); table = t; }
      waiting.push(row);
    }, async (about) => {
      const here = await migrations();
      if (about.migrations !== here) throw new BackupError(`The copy belongs to migration ${about.migrations}, this database is at ${here}. Check out commit ${about.commit} first.`);
    });
    await flush();
    await c.query('commit');
    return counts;
  } finally { await c.end(); } // without the commit nothing stays
}
