import { sql } from 'drizzle-orm';
import { type AnyPgColumn, check, customType, index, integer, jsonb, pgPolicy, pgRole, pgTable, smallint, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

const citext = customType<{ data: string }>({ dataType: () => 'citext' });
const bytea = customType<{ data: Buffer }>({ dataType: () => 'bytea' });
const time = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const created = () => time('created_at').notNull().defaultNow();
const updated = () => time('updated_at').notNull().defaultNow(); // kept right by the trigger "touch"

export const app = pgRole('app').existing();

// Without app.user_id this is null, so nothing is visible and nothing can be written.
const me = sql`(select nullif(current_setting('app.user_id', true), '')::uuid)`;
const owner = (column: AnyPgColumn) => pgPolicy('owner', { to: app, using: sql`${column} = ${me}`, withCheck: sql`${column} = ${me}` });
const everyone = () => pgPolicy('everyone', { to: app, using: sql`true`, withCheck: sql`true` });

// The ids are made in the code (UUID v7), so a new user can be set as app.user_id before the row exists.
export const users = pgTable('users', {
  id: uuid().primaryKey(),
  email: citext().notNull().unique(),
  displayName: text('display_name').notNull(),
  timezone: text().notNull().default('UTC'),
  locale: text().notNull().default('en'),
  createdAt: created(),
  updatedAt: updated(),
  deletedAt: time('deleted_at'),
}, (t) => [owner(t.id)]);

const user = () => uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' });

export const authIdentities = pgTable('auth_identities', {
  id: uuid().primaryKey(),
  userId: user(),
  provider: text().notNull(),
  subject: text().notNull(),
  createdAt: created(),
}, (t) => [owner(t.userId), uniqueIndex('auth_identities_provider_subject').on(t.provider, t.subject), index('auth_identities_user').on(t.userId)]);

export const sessions = pgTable('sessions', {
  id: uuid().primaryKey(),
  userId: user(),
  tokenHash: bytea('token_hash').notNull().unique(),
  userAgent: text('user_agent').notNull(),
  createdAt: created(),
  lastSeenAt: time('last_seen_at').notNull(),
  expiresAt: time('expires_at').notNull(),
  revokedAt: time('revoked_at'),
}, (t) => [owner(t.userId), index('sessions_user').on(t.userId)]);

export const devices = pgTable('devices', {
  id: uuid().primaryKey(),
  userId: user(),
  label: text().notNull(),
  pushEndpoint: text('push_endpoint').notNull(),
  pushKeys: bytea('push_keys').notNull(), // encrypted, see packages/core/src/seal.ts
  lastSuccessAt: time('last_success_at'),
  failedCount: integer('failed_count').notNull().default(0),
  revokedAt: time('revoked_at'),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [owner(t.userId), uniqueIndex('devices_user_endpoint').on(t.userId, t.pushEndpoint)]);

export type PushPayload = { title: string; body: string; tag: string; url: string };

export const notifications = pgTable('notifications', {
  id: uuid().primaryKey(),
  userId: user(),
  kind: text().notNull(),
  level: smallint().notNull().default(0),
  dedupeKey: text('dedupe_key').notNull(),
  scheduledFor: time('scheduled_for').notNull(),
  ttlS: integer('ttl_s').notNull(),
  payload: jsonb().$type<PushPayload>().notNull(),
  status: text({ enum: ['pending', 'sending', 'sent', 'suppressed', 'failed', 'cancelled'] }).notNull().default('pending'),
  attempts: smallint().notNull().default(0),
  deliveredTo: uuid('delivered_to').array().notNull().default(sql`'{}'`), // devices that have it. A new try goes only to the others.
  claimedAt: time('claimed_at'),
  sentAt: time('sent_at'),
  readAt: time('read_at'),
  error: text(), // a code, never text of the user
  createdAt: created(),
}, (t) => [
  owner(t.userId),
  check('notifications_status', sql`${t.status} in ('pending','sending','sent','suppressed','failed','cancelled')`),
  check('notifications_level', sql`${t.level} between 0 and 3`),
  uniqueIndex('notifications_dedupe').on(t.userId, t.dedupeKey).where(sql`${t.status} in ('pending','sending')`),
  index('notifications_due').on(t.scheduledFor).where(sql`${t.status} in ('pending','sending')`),
  index('notifications_user').on(t.userId, t.scheduledFor),
]);

export const auditLog = pgTable('audit_log', {
  id: uuid().primaryKey(),
  userId: user(),
  action: text().notNull(),
  meta: jsonb().$type<Record<string, string | number | boolean>>().notNull().default({}),
  createdAt: created(),
}, (t) => [owner(t.userId), index('audit_log_user').on(t.userId, t.createdAt)]);

// The only table without a user: when did the timer and the backup last run?
export const heartbeats = pgTable('heartbeats', { name: text().primaryKey(), at: time('at').notNull() }, () => [everyone()]);
