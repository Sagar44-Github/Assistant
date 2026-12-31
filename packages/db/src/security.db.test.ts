import { randomUUIDv7 } from 'node:crypto';
import { testDatabase } from '@app/testkit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auditLog, authIdentities, changeSets, dayChanges, llmCalls, devices, mistakes, folders, inboxSources, items, messages, notifications, papers, planEntries, send, sessions, sql, type Tx, userRuntime, users } from './index.ts';

let t: Awaited<ReturnType<typeof testDatabase>>;
beforeAll(async () => { t = await testDatabase(); });
afterAll(() => t.close());

/** Reads from the database itself what is wrong with its tables. A forgotten policy on a new table shows up here. */
async function holes() {
  const { rows } = await t.owner.query<{ name: string; on: boolean; forced: boolean; has_user: boolean; policies: { using: string | null; check: string | null }[] }>(`
    select c.relname as name, c.relrowsecurity as on, c.relforcerowsecurity as forced,
      exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'user_id' and not a.attisdropped) as has_user,
      coalesce((select json_agg(json_build_object('using', p.qual, 'check', p.with_check)) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname), '[]') as policies
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') order by 1`);
  return rows.flatMap((r) => {
    const mine = (s: string | null) => !!s?.includes(r.name === 'users' ? '(id = ' : '(user_id = ') && s.includes('app.user_id');
    const bad = [];
    if (!r.on) bad.push('security is off');
    if (!r.forced) bad.push('security is not forced');
    if (r.policies.length !== 1) bad.push(`${r.policies.length} policies`);
    if (r.has_user || r.name === 'users') { if (!r.policies.every((p) => mine(p.using) && mine(p.check))) bad.push('a policy does not ask for the user'); }
    else if (r.name !== 'heartbeats') bad.push('has no user_id and is not on the list of exceptions');
    return bad.map((b) => `${r.name}: ${b}`);
  });
}

describe('every table is closed', () => {
  it('has no holes', async () => expect(await holes()).toEqual([]));

  it('notices a new table without a policy', async () => {
    await t.owner.query('create table forgotten (id uuid primary key, user_id uuid)');
    expect(await holes()).toEqual(['forgotten: security is off', 'forgotten: security is not forced', 'forgotten: 0 policies']);
    await t.owner.query('drop table forgotten');
  });
  it('notices when a policy is removed, and is happy when it is back', async () => {
    const { rows: [p] } = await t.owner.query("select qual, with_check from pg_policies where tablename = 'devices'");
    await t.owner.query('drop policy owner on devices');
    expect(await holes()).toEqual(['devices: 0 policies']);
    await t.owner.query('create policy owner on devices to app using (true) with check (true)');
    expect(await holes()).toEqual(['devices: a policy does not ask for the user']);
    await t.owner.query(`drop policy owner on devices; create policy owner on devices to app using (${p.qual}) with check (${p.with_check})`);
    expect(await holes()).toEqual([]);
  });
});

describe('one user cannot reach another', () => {
  const a = randomUUIDv7(), b = randomUUIDv7(), now = new Date();
  // One row in every table. The test below fails when a table is missing here.
  const fill = (id: string) => t.db.asUser(id, async (tx) => {
    const row = () => ({ id: randomUUIDv7(), userId: id });
    await tx.insert(users).values({ id, email: `${id}@example.com`, displayName: 'Someone' });
    await tx.insert(authIdentities).values({ ...row(), provider: 'google', subject: id });
    await tx.insert(sessions).values({ ...row(), tokenHash: Buffer.from(id), userAgent: 'x', lastSeenAt: now, expiresAt: now });
    await tx.insert(devices).values({ ...row(), label: 'x', pushEndpoint: 'x', pushKeys: Buffer.from('x') });
    await tx.insert(notifications).values({ ...row(), kind: 'test', dedupeKey: 'x', scheduledFor: now, ttlS: 1, payload: { title: '', body: '', tag: '', url: '' } });
    await tx.insert(auditLog).values({ ...row(), action: 'x' });
    const item = { ...row(), type: 'event', title: 'x', day: '2026-12-29' } as const;
    await tx.insert(items).values(item);
    await tx.insert(planEntries).values({ ...row(), itemId: item.id, planDate: '2026-12-29', sliceIdx: 0, plannedMin: 5 });
    await tx.insert(userRuntime).values({ userId: id, planSeq: 1, planDay: '2026-12-29', capacityMin: 0, overflow: [], nextRolloverAt: now });
    await tx.insert(changeSets).values({ ...row(), proposedBy: 'ui', idempotencyKey: row().id, ops: [], inverseOps: [], summary: 'x', planSeqAfter: 1 });
    await tx.insert(llmCalls).values({ ...row(), prompt: 'x', model: 'm', status: 200, tokensIn: 3, tokensOut: 2, ms: 1 });
    await tx.insert(inboxSources).values({ ...row(), kind: 'text', name: 'x', hash: 'x', pages: [] });
    await tx.insert(folders).values({ ...row(), name: 'x' });
    await tx.insert(papers).values({ ...row(), form: 'text', name: 'x' });
    await tx.insert(messages).values({ ...row(), who: 'me', text: 'x' });
    await tx.insert(mistakes).values({ ...row(), at: 'plan', why: 'much', data: {} });
    await tx.insert(dayChanges).values({ ...row(), change: { kind: 'longer', day: '2026-12-29', minutes: 30 }, until: '2026-12-29' });
  });
  const tables = ['audit_log', 'auth_identities', 'change_sets', 'day_changes', 'devices', 'folders', 'inbox_sources', 'items', 'llm_calls', 'messages', 'mistakes', 'notifications', 'papers', 'plan_entries', 'sessions', 'user_runtime', 'users'] as const;
  const key = (name: string) => sql.raw(name === 'users' ? 'id' : 'user_id');
  beforeAll(async () => { await fill(a); await fill(b); });

  it('covers every table that has a user', async () => {
    const { rows } = await t.owner.query("select table_name from information_schema.columns where table_schema = 'public' and column_name = 'user_id' order by 1");
    expect([...rows.map((r) => r.table_name), 'users']).toEqual(tables);
  });

  it.each(tables)('%s: sees only its own row, even when it asks for all', async (name) => {
    const see = (who: string) => t.db.asUser(who, async (tx) => (await tx.execute<{ owner: string }>(sql`select ${key(name)} as owner from ${sql.identifier(name)}`)).rows.map((r) => r.owner));
    expect(await see(a)).toEqual([a]);
    expect(await see(b)).toEqual([b]);
  });
  it.each(tables.filter((n) => !['audit_log', 'llm_calls'].includes(n)))('%s: cannot change or delete a row of somebody else', async (name) => {
    await t.db.asUser(a, async (tx) => {
      expect((await tx.execute(sql`update ${sql.identifier(name)} set created_at = now() where ${key(name)} = ${b}`)).rowCount).toBe(0);
      expect((await tx.execute(sql`delete from ${sql.identifier(name)} where ${key(name)} = ${b}`)).rowCount).toBe(0);
    });
  });
  it('cannot write a row in the name of somebody else', async () => {
    const write = t.db.asUser(a, (tx) => tx.insert(devices).values({ id: randomUUIDv7(), userId: b, label: 'x', pushEndpoint: 'y', pushKeys: Buffer.from('x') }));
    await expect(write).rejects.toMatchObject({ cause: { message: expect.stringContaining('row-level security') } });
  });
  it('the count of the AI limit sees everybody, but only as two numbers', async () => {
    expect(await t.db.system.llmUsed('m', new Date(0))).toEqual({ requests: 2, tokens: 10 }); expect(await t.db.system.llmUsed('other', new Date(0))).toEqual({ requests: 0, tokens: 0 });
  });
  it('the history cannot be rewritten', async () => {
    await expect(t.db.asUser(a, (tx) => tx.execute(sql`delete from audit_log`))).rejects.toMatchObject({ cause: { message: expect.stringContaining('permission denied') } });
  });
  it('without a user there is nothing, and an id that is none is refused', async () => {
    const { rows: [r] } = await t.owner.query("select rolsuper, rolbypassrls from pg_roles where rolname = 'app'");
    expect(r).toEqual({ rolsuper: false, rolbypassrls: false });
    const { default: pg } = await import('pg'), raw = new pg.Client(t.appUrl);
    await raw.connect();
    for (const name of tables) expect((await raw.query(`select * from ${name}`)).rowCount).toBe(0);
    await expect(raw.query('create table public.x (id int)')).rejects.toThrow('permission denied');
    await raw.end();
    await expect(t.db.asUser("' or true", (tx) => tx.select().from(users))).rejects.toThrow();
  });
  it('the user of one request does not stay for the next one', async () => {
    const one = (await import('./index.ts')).createDb(t.appUrl, { max: 1 });
    expect(await one.asUser(a, (tx) => tx.select().from(users))).toHaveLength(1);
    expect(await one.asUser(randomUUIDv7(), (tx) => tx.select().from(users))).toHaveLength(0);
    // the same when the end of a reading is not waited for, and after something went wrong
    for (const who of [a, b, a]) expect(await one.look(who, (tx) => tx.select({ id: users.id }).from(users))).toEqual([{ id: who }]);
    await expect(one.asUser(a, (tx) => Promise.all([tx.execute(sql`select 1/0`), tx.select().from(users)]))).rejects.toThrow();
    expect(await one.look(b, (tx) => tx.select({ id: users.id }).from(users))).toEqual([{ id: b }]);
    await one.close();
  });
  it('who only looks cannot write, and a question that comes too late reaches nobody', async () => {
    await expect(t.db.look(a, (tx) => tx.update(users).set({ displayName: 'x' }))).rejects.toMatchObject({ cause: { message: expect.stringContaining('read-only transaction') } });
    const late = await t.db.asUser(a, async (tx) => ({ tx }));
    await expect(late.tx.select().from(users)).rejects.toMatchObject({ cause: { message: 'This transaction is over.' } });
  });
  it('behind a session stands its own user, behind every other key nobody', async () => {
    const at = new Date(), key = (n: number) => Buffer.alloc(32, n), later = new Date(at.getTime() + 60_000);
    const row = (userId: string, n: number, more = {}) => t.db.asUser(userId, (tx) => tx.insert(sessions).values({ id: randomUUIDv7(), userId, tokenHash: key(n), userAgent: '', createdAt: at, lastSeenAt: at, expiresAt: later, ...more }));
    await row(a, 201); await row(b, 202); await row(a, 203, { revokedAt: at });
    const who = (n: number, when = at) => t.db.lookBySession(key(n), when, async (tx) => (await tx.select({ id: users.id }).from(users)).map((u) => u.id));
    expect(await Promise.all([who(201), who(202), who(203), who(204), who(201, new Date(later.getTime() + 1))])).toEqual([[a], [b], [], [], []]);
  });
  it('what is sent first is done first, and one user waits for itself only', async () => {
    const name = (tx: Tx) => tx.select({ n: users.displayName }).from(users), order: string[] = [];
    expect(await t.db.asUser(a, async (tx) => { const set = send(tx.update(users).set({ displayName: 'first' })); return (await Promise.all([name(tx), set]))[0]; })).toEqual([{ n: 'first' }]);
    let go = () => {}, inside = () => {}; const gate = new Promise<void>((r) => { go = r; }), begun = new Promise<void>((r) => { inside = r; });
    const one = t.db.alone(a, async (tx) => { await tx.execute(sql`select 1`); inside(); await gate; order.push('one'); });
    await begun;
    const two = t.db.alone(a, async (tx) => { await name(tx); order.push('two'); });
    await t.db.alone(b, async (tx) => { await name(tx); order.push('other'); });
    go(); await Promise.all([one, two]);
    expect(order).toEqual(['other', 'one', 'two']);
  });
  it('when a connection breaks, reading is done again, writing is not, and the server lives on', async () => {
    const pid = async (tx: Tx) => (await tx.execute<{ v: number }>(sql`select pg_backend_pid() as v`)).rows[0]!.v, cut = (v: number) => t.db.asUser(b, (tx) => tx.execute(sql`select pg_terminate_backend(${v})`));
    let tries = 0; const work = async (tx: Tx) => { if (!tries++) await cut(await pid(tx)); return tx.select({ n: users.displayName }).from(users); };
    expect(await t.db.look(a, work)).toHaveLength(1); expect(tries).toBe(2);
    tries = 0; await expect(t.db.asUser(a, work)).rejects.toThrow('broke'); expect(tries).toBe(1);
    expect(await t.db.asUser(a, work)).toHaveLength(1);
  });
});
