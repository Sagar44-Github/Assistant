import { readFileSync } from 'node:fs';
import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.ts';

export type Tx = Parameters<Parameters<NodePgDatabase<typeof schema>['transaction']>[0]>[0];

/** On this computer no encryption. Everywhere else always, and the certificate is checked. */
export function connection(url: string): pg.ClientConfig {
  const u = new URL(url);
  u.search = '';
  if (['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)) return { connectionString: u.href };
  let ca: string | undefined;
  try { ca = readFileSync(new URL('../../../infra/database-ca.crt', import.meta.url), 'utf8'); } catch { /* then the certificates every computer knows */ }
  return { connectionString: u.href, ssl: { rejectUnauthorized: true, ...(ca && { ca }) } };
}

export type Db = ReturnType<typeof createDb>;

/** Sends it now, not when somebody waits for the answer. Needed where the order counts: what is sent first is done first. */
export const send = <T>(question: PromiseLike<T>): Promise<T> => Promise.resolve(question.then((answer) => answer));

/**
 * The only way to the database. There is no way to run a query without saying for whom:
 * `asUser`, `alone` and `look` are for everything that belongs to a user, `system` holds the few questions that cannot know the user yet.
 *
 * The database can stand far away, and then every trip there costs more than the work. So questions that do not need each other's
 * answers go out together (`Promise.all`). It still answers them one after the other, in the order in which they were sent.
 */
export function createDb(url: string, { max = 5, onError = () => {} }: { max?: number; onError?: (e: Error) => void } = {}) {
  // A new connection costs about six trips, so they stay open, and keepAlive tells everybody on the way that they are still in use.
  const pool = new pg.Pool({ ...connection(url), max, pipeline: true, idleTimeoutMillis: 0, keepAlive: true, keepAliveInitialDelayMillis: 30_000, connectionTimeoutMillis: 10_000, query_timeout: 20_000 });
  pool.on('error', onError);
  const db = drizzle(pool, { schema });
  const one = async <T>(q: ReturnType<typeof sql>) => (await db.execute<{ v: T | null }>(q)).rows[0]?.v ?? null;

  const READ = 'begin isolation level repeatable read read only', ME = "select set_config('app.user_id', $1, true)";
  /** One transaction for one user. `first` goes out together with the first question of the work, so the beginning costs no trip of its own. If it fails, no wall opens: without a user no row is visible. */
  async function within<T>(first: [string, unknown[]?][], work: (tx: Tx) => Promise<T>): Promise<T> {
    const line = await pool.connect(), reads = first[0]![0] === READ;
    let over = false, broken: Error | undefined;
    const lost = (e: Error) => { broken = e; }; // without a listener a connection that breaks here would stop the whole server
    line.on('error', lost);
    // What comes after the end must not reach this connection any more, because the next one on it is somebody else.
    const mine = { query: (...q: Parameters<typeof line.query>) => (over ? Promise.reject(new Error('This transaction is over.')) : line.query(...q)) };
    const begun = Promise.all(first.map(([text, values]) => line.query(text, values)));
    begun.catch(() => undefined); // it is looked at below, after the work
    try {
      const result = await work(drizzle({ client: mine as unknown as pg.PoolClient }) as unknown as Tx);
      await begun;
      over = true;
      const end = line.query('commit');
      if (reads) end.catch(() => undefined); else await end; // nothing was written, so nobody has to wait for the end
      return result;
    } catch (e) {
      over = true;
      if (!broken) await line.query('rollback').catch(lost);
      throw broken ? Object.assign(new Error('The connection to the database broke.', { cause: broken }), { lost: true }) : e;
    } finally { line.release(broken); line.off('error', lost); }
  }
  /** Reading can simply be done again, on another connection. Writing cannot: nobody knows if it arrived. */
  const read = <T>(first: [string, unknown[]?], work: (tx: Tx) => Promise<T>): Promise<T> => {
    const once = () => within([[READ], first], work);
    return once().catch((e: { lost?: true }) => { if (e.lost) return once(); throw e; });
  };

  return {
    /** To read and to write */
    asUser: <T>(userId: string, work: (tx: Tx) => Promise<T>) => within([['begin'], [ME, [userId]]], work),
    /** The same, but one after the other for each user. The lock ends with the transaction. */
    alone: <T>(userId: string, work: (tx: Tx) => Promise<T>) => within([['begin'], [ME, [userId]], ['select pg_advisory_xact_lock(hashtextextended($1, 0))', [userId]]], work),
    /** Only to read. All questions see the same moment, and the database refuses to write. */
    look: <T>(userId: string, work: (tx: Tx) => Promise<T>) => read([ME, [userId]], work),
    /** Only to read, as the user behind a session that is still valid. For every other key nobody is there, so no row is visible. */
    lookBySession: <T>(tokenHash: Buffer, at: Date, work: (tx: Tx) => Promise<T>) => read(["select set_config('app.user_id', coalesce(system.session_user($1, $2)::text, ''), true)", [tokenHash, at.toISOString()]], work),
    /** Opens all connections, so the first visitors do not have to wait for that. */
    warm: () => Promise.all(Array.from({ length: max }, () => pool.connect().then((c) => c.release()))).then(() => undefined),
    system: {
      ping: () => db.execute(sql`select 1`).then(() => undefined),
      /** True for the owner of the database. The app must never run as the owner, because then the walls between users are gone. */
      seesEverything: () => one<boolean>(sql`select rolsuper or rolbypassrls as v from pg_roles where rolname = current_user`),
      identityUser: (provider: string, subject: string) => one<string>(sql`select system.identity_user(${provider}, ${subject}) as v`),
      /** Who has a reminder waiting? Only the ids. The reminders are then read as that user. */
      dueUsers: async (at: Date) => (await db.execute<{ v: string }>(sql`select v from system.due_users(${at.toISOString()}) as v`)).rows.map((r) => r.v),
      /** For whom has a new day begun? */
      dueRollovers: async (at: Date) => (await db.execute<{ v: string }>(sql`select v from system.due_rollovers(${at.toISOString()}) as v`)).rows.map((r) => r.v),
      /** Whose calendar was not looked at since then? */
      dueCalendars: async (since: Date) => (await db.execute<{ v: string }>(sql`select v from system.due_calendars(${since.toISOString()}) as v`)).rows.map((r) => r.v),
      /** How much of the free limit is gone? The limit is for the whole app, so everybody counts. Only two numbers come back. */
      lettersToRead: async (at: Date) => (await db.execute<{ user_id: string; id: string }>(sql`select user_id, id from system.letters_to_read(${at.toISOString()})`)).rows.map((r) => ({ userId: r.user_id, id: r.id })),
      llmUsed: async (model: string, since: Date) => (await db.execute<{ requests: number; tokens: number }>(sql`select requests, tokens from system.llm_used(${model}, ${since.toISOString()})`)).rows[0]!,
      /** Deleted a week ago, or never put into a folder */
      papersToThrow: async (at: Date) => (await db.execute<{ user_id: string; id: string; stored: string | null }>(sql`select user_id, id, stored from system.papers_to_throw(${at.toISOString()})`)).rows.map((r) => ({ userId: r.user_id, id: r.id, stored: r.stored })),
      /** Throws away what is older than the document allows. */
      cleanup: (at: Date) => db.execute(sql`select system.cleanup(${at.toISOString()})`).then(() => undefined),
      beat: (name: string, at: Date) => db.insert(schema.heartbeats).values({ name, at })
        .onConflictDoUpdate({ target: schema.heartbeats.name, set: { at } }).then(() => undefined),
      /** How much of the 500 MB is used? */
      size: async () => Number((await db.execute<{ v: string }>(sql`select pg_database_size(current_database()) as v`)).rows[0]!.v),
      heartbeats: () => db.select().from(schema.heartbeats),
    },
    close: () => pool.end(),
  };
}
