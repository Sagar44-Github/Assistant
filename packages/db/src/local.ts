import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { basename, dirname, join } from 'node:path';
import pg from 'pg';

const freePort = () => new Promise<number>((done, fail) => {
  const s = createServer().once('error', fail).listen(0, '127.0.0.1', () => {
    const { port } = s.address() as { port: number };
    s.close(() => done(port));
  });
});

// Its output is not read: the server keeps running and would hold the line open forever. The log file has everything.
const run = (file: string, args: string[]) => new Promise<void>((done, fail) => {
  spawn(file, args, { windowsHide: true, stdio: 'ignore' }).once('error', fail).once('exit', (code) => (code === 0 ? done() : fail(new Error(`${basename(file)} ended with ${code}`))));
});

/**
 * A real Postgres that lives in a folder of this project. Nothing is installed.
 * It is started with pg_ctl, because Postgres refuses to run with administrator rights and pg_ctl gives them up by itself.
 */
export async function startPostgres({ dir, keep }: { dir: string; keep: boolean }) {
  const { initdb, pg_ctl } = await import(`@embedded-postgres/${process.platform === 'win32' ? 'windows' : process.platform}-${process.arch}`) as { initdb: string; pg_ctl: string };
  const log = `${dir}.log`, secret = `${dir}.pw`, port = await freePort();
  const stop = () => run(pg_ctl, ['stop', '-D', dir, '-w', '-m', keep ? 'fast' : 'immediate']);
  try {
    if (!existsSync(join(dir, 'PG_VERSION'))) {
      mkdirSync(dirname(dir), { recursive: true });
      writeFileSync(secret, 'postgres');
      await run(initdb, ['-D', dir, '-U', 'postgres', '--auth=scram-sha-256', `--pwfile=${secret}`, '--encoding=UTF8', '--locale=C', ...(keep ? [] : ['--no-sync'])]).finally(() => rmSync(secret));
    } else if (existsSync(join(dir, 'postmaster.pid'))) await stop().catch(() => undefined); // left over when the last run was cut off
    await run(pg_ctl, ['start', '-D', dir, '-l', log, '-w', '-t', '30', '-o', `-p ${port} -c listen_addresses=127.0.0.1${keep ? '' : ' -c fsync=off -c full_page_writes=off'}`]);
  } catch (e) {
    throw new Error(`The local database did not start.\n${existsSync(log) ? readFileSync(log, 'utf8').slice(-1500) : ''}`, { cause: e });
  }
  const url = (database: string, role = 'postgres', password = 'postgres') => `postgresql://${role}:${password}@127.0.0.1:${port}/${database}`;
  return { url, stop };
}

/** An empty database beside the others, for the demo house. The ones from earlier demos go. Gives back its name. */
export async function fresh(ownerUrl: string) {
  const c = new pg.Client(ownerUrl), name = `demo_${Date.now()}`;
  await c.connect();
  try {
    for (const { n } of (await c.query<{ n: string }>("select datname as n from pg_database where datname like 'demo\\_%'")).rows) await c.query(`drop database ${c.escapeIdentifier(n)} with (force)`);
    await c.query(`create database ${name}`);
    return name;
  } finally { await c.end(); }
}
