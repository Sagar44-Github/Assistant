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

/**
 * The only way to the database. There is no way to run a query without saying for whom:
 * `asUser` is for everything that belongs to a user, `system` holds the few questions that cannot know the user yet.
 */
export function createDb(url: string, { max = 5, onError = () => {} }: { max?: number; onError?: (e: Error) => void } = {}) {
  const pool = new pg.Pool({ ...connection(url), max, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000, query_timeout: 20_000 });
  pool.on('error', onError);
  const db = drizzle(pool, { schema });
  const one = async <T>(q: ReturnType<typeof sql>) => (await db.execute<{ v: T | null }>(q)).rows[0]?.v ?? null;
  return {
    asUser: <T>(userId: string, work: (tx: Tx) => Promise<T>): Promise<T> => db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
      return work(tx);
    }),
    system: {
      ping: () => db.execute(sql`select 1`).then(() => undefined),
      /** True for the owner of the database. The app must never run as the owner, because then the walls between users are gone. */
      seesEverything: () => one<boolean>(sql`select rolsuper or rolbypassrls as v from pg_roles where rolname = current_user`),
      /** Whose session is this? Only for a session that is still valid. */
      sessionUser: (tokenHash: Buffer, at: Date) => one<string>(sql`select system.session_user(${tokenHash}, ${at.toISOString()}) as v`),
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
      /** Throws away what is older than the document allows (03, section 6.4). */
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
