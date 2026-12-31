// The work on the database that the app itself must never do. It needs the owner of the database.
//   migrate          brings the tables up to date
//   look             only counts: how much lies in which table, for whom, and what looks like a trial. It shows no words and changes nothing.
//   backup FILE      makes a locked copy of everything
//   backed-up        writes down that the copy is in a safe place (shown in the settings)
//   restore FILE     puts a copy into a new database on this computer and shows what is in it
//   restore FILE cloud   puts it into the database of MAINTENANCE_DATABASE_URL, which has to be new and empty
import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { backup, BackupError, restore } from './backup.ts';
import { connection } from './client.ts';
import { startPostgres } from './local.ts';
import { migrate } from './migrate.ts';

const { MAINTENANCE_DATABASE_URL: ownerUrl, DATABASE_URL: appUrl, BACKUP_PASSWORD, GITHUB_SHA } = process.env, [command, file, where] = process.argv.slice(2);
const need = (value: string | undefined, what: string) => { if (value) return value; console.error(`${what} is needed.`); process.exit(1); };
const owner = () => need(ownerUrl, 'MAINTENANCE_DATABASE_URL (the owner of the database)');

/** Asks in the terminal and shows nothing of what is typed. */
async function password() {
  if (BACKUP_PASSWORD) return BACKUP_PASSWORD;
  process.stdout.write('The backup password (nothing is shown while you type): ');
  const rl = createInterface({ input: process.stdin, output: new Writable({ write: (_c, _e, done) => done() }), terminal: true });
  try { return await rl.question(''); } finally { rl.close(); process.stdout.write('\n'); }
}

const commands: Record<string, () => Promise<void>> = {
  async migrate() {
    await migrate({ ownerUrl: owner(), appUrl: need(appUrl, 'DATABASE_URL (the app role)') });
    console.log('The database is up to date.');
  },
  async look() {
    const c = new pg.Client(connection(owner()));
    await c.connect();
    try {
      await c.query('begin transaction read only'); // the database itself refuses every change from here on
      const people = (await c.query<{ id: string }>('select id from users order by created_at')).rows.map((r) => r.id), rows: Record<string, Record<string, number>> = {};
      for (const { t } of (await c.query<{ t: string }>("select table_name as t from information_schema.columns where table_schema = 'public' and column_name = 'user_id' order by 1")).rows)
        for (const { u, n } of (await c.query<{ u: string; n: number }>(`select user_id as u, count(*)::int as n from ${c.escapeIdentifier(t)} group by 1`)).rows) (rows[t] ??= {})[`person ${people.indexOf(u) + 1}`] = n;
      console.log(`${people.length} ${people.length === 1 ? 'person' : 'people'}, ${(await c.query<{ s: string }>('select pg_size_pretty(pg_database_size(current_database())) as s')).rows[0]!.s} in all.`);
      console.table(rows);
      const { rows: [odd] } = await c.query("select count(*) filter (where title ~* '^(test|asdf|abc|xyz|foo|hello|try|123)') ::int as \"look like a trial\", count(*) filter (where status = 'archived')::int as \"put away\", count(*)::int as \"all things\" from items");
      console.table(odd);
      // A photo from the inbox has its file in `papers` as soon as the phone was online. Without one it may be left from an upload that broke off, but only the user can know that.
      const { rows: [left] } = await c.query("select count(*) filter (where s.done_at is null)::int as \"in the inbox without their file\", count(*) filter (where s.done_at is not null)::int as \"sorted already\" from inbox_sources s where s.kind in ('photo', 'pdf') and s.created_at < now() - interval '1 day' and not exists (select 1 from papers p where p.letter_id = s.id)");
      console.table(left);
    } finally { await c.end(); }
  },
  async backup() {
    const counts = await backup({ ownerUrl: owner(), file: need(file, 'A file name'), password: need(BACKUP_PASSWORD, 'BACKUP_PASSWORD'), ...(GITHUB_SHA && { commit: GITHUB_SHA }) });
    console.log(`Copied and opened again to check: ${Object.values(counts).reduce((a, b) => a + b, 0)} rows in ${Object.keys(counts).length} tables.`);
  },
  async 'backed-up'() {
    const c = new pg.Client(connection(owner()));
    await c.connect();
    try { await c.query("insert into heartbeats values ('backup', now()) on conflict (name) do update set at = now()"); } finally { await c.end(); }
  },
  async restore() {
    const copy = need(file, 'The file with the copy'), dir = fileURLToPath(new URL(`../../../.cache/restored-${new Date().toISOString().slice(0, 19).replace(/\D/g, '')}`, import.meta.url));
    if (!existsSync(copy)) throw new BackupError(`There is no file ${copy}`);
    if (where === 'cloud') { await commands['migrate']!(); console.table(await restore({ ownerUrl: owner(), file: copy, password: await password() })); return console.log('Everything is back.'); }
    const secret = await password(), server = await startPostgres({ dir, keep: true });
    try {
      await migrate({ ownerUrl: server.url('postgres'), appUrl: server.url('postgres', 'app', 'local-app') });
      console.table(await restore({ ownerUrl: server.url('postgres'), file: copy, password: secret }));
      console.log(`Everything is back, in a new database in ${dir}\nIt holds your real data. Delete the folder when you do not need it any more.`);
    } finally { await server.stop(); }
  },
};
try { await (commands[command ?? ''] ?? (() => { throw new BackupError(`Use one of: ${Object.keys(commands).join(', ')}`); }))(); } catch (e) {
  if (!(e instanceof BackupError)) throw e;
  console.error(e.message);
  process.exit(1);
}
