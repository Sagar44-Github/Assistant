import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate as run } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { connection } from './client.ts';

export const migrationsFolder = fileURLToPath(new URL('../migrations', import.meta.url));

/**
 * Brings the database up to date. Runs as the owner of the database, never as the app.
 * The role "app" gets the password that is written in the app's own address, so it is stored nowhere else.
 */
export async function migrate({ ownerUrl, appUrl }: { ownerUrl: string; appUrl: string }) {
  const password = decodeURIComponent(new URL(appUrl).password);
  if (!password) throw new Error('DATABASE_URL has no password for the app role');
  const c = new pg.Client(connection(ownerUrl));
  await c.connect();
  try {
    // The lookups before sign-in run with the rights of the owner. Without this right they find nobody, and nobody can sign in.
    const { rows: [me] } = await c.query<{ all: boolean }>('select rolsuper or rolbypassrls as all from pg_roles where rolname = current_user');
    if (!me?.all) throw new Error('MAINTENANCE_DATABASE_URL must be the owner of the database (on Supabase the user "postgres")');
    await c.query("select pg_advisory_lock(hashtext('assistant migrations'))"); // two at the same time wait for each other
    const { rowCount } = await c.query("select 1 from pg_roles where rolname = 'app'");
    await c.query(`${rowCount ? 'alter' : 'create'} role app login password ${c.escapeLiteral(password)}`);
    await run(drizzle(c), { migrationsFolder });
  } finally {
    await c.end();
  }
}
