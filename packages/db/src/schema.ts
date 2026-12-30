import type { Calls, Chain, Choice, City, DayChange, Find, Fresh, Hints, InverseOp, Letter, LetterPage, Limits, Op, OwnPage, Paper, Routine, Waiting } from '@app/domain';
import { sql } from 'drizzle-orm';
import { type AnyPgColumn, boolean, check, customType, date, index, integer, jsonb, pgPolicy, pgRole, pgTable, smallint, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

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
  routine: jsonb().$type<Routine>(), // the usual weekday and weekend. Empty: not said yet.
  calls: jsonb().$type<Calls>(), // when and how the app may call. Empty: USUAL_CALLS.
  areas: jsonb().$type<string[]>(), // the letter board, the first line wins. Empty: AREAS.
  missedOnTop: boolean('missed_on_top').notNull().default(true), // what was missed comes on top of the next day, also when it is full (D47)
  finishTimes: boolean('finish_times').notNull().default(true), // off: only how long things take, not when they have to be done (D48)
  away: jsonb().$type<{ from: string; to: string }>(), // the last time the user was not here for two days or more: last seen, and back again (REC-1)
  city: jsonb().$type<City>(), // whose weather is outside the window (WEA-1), only about where
  fresh: jsonb().$type<Fresh>(), // when the head is fresh, for hard work (PLN-11). Empty: not said.
  keepLetters: boolean('keep_letters').notNull().default(false), // the words of a letter stay after it was sorted
  /** The secret address of the Google Calendar, encrypted. `at`: last looked at. `mark`: so nothing is done twice */
  calendar: jsonb().$type<{ address: string; at: string; state: 'ok' | 'gone'; count: number; mark: string }>(),
  hints: jsonb().$type<Hints>(), // what the app said or asked by itself, and when the user last answered it
  limits: jsonb().$type<Limits>(), // the most work a day may hold, Sunday first. Empty: as much as fits.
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

/** `entryId`: it can be answered with Done or Need more time. `items`: whom an urgent warning was about. */
export type PushPayload = { title: string; body: string; tag: string; url: string; entryId?: string; items?: string[] };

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

// ---------- folders and papers (D30) ----------
/** Everything that belongs to one thing. `gone_at`: deleted, and thrown away for real a week later, so the undo works. */
export const folders = pgTable('folders', {
  id: uuid().primaryKey(),
  userId: user(),
  upId: uuid('up_id').references((): AnyPgColumn => folders.id, { onDelete: 'set null' }), // no loops and four levels at most, checked in the change
  name: text().notNull(),
  sort: integer().notNull().default(0),
  page: jsonb().$type<OwnPage>(), // what the user wrote on its own page
  away: boolean().notNull().default(false),
  usedAt: time('used_at').notNull().defaultNow(), // when something changed in it
  goneAt: time('gone_at'),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [owner(t.userId), index('folders_user').on(t.userId, t.upId, t.sort)]);

/** A PDF, a photo, words or a link. The file itself lies in the private storage under `stored`, never here. */
export const papers = pgTable('papers', {
  id: uuid().primaryKey(),
  userId: user(),
  folderId: uuid('folder_id').references(() => folders.id, { onDelete: 'set null' }), // empty: nobody said yet that it stays
  letterId: uuid('letter_id'), // the letter it came in with. That one goes earlier, so this is no real reference.
  kind: text().$type<Paper['kind']>().notNull().default('other'),
  form: text().$type<Paper['form']>().notNull(),
  name: text().notNull(),
  url: text(),
  stored: text(),
  size: integer().notNull().default(0),
  words: text(), // what is written in it
  used: text(), // what the app used it for
  goneAt: time('gone_at'),
  createdAt: created(),
}, (t) => [owner(t.userId), check('papers_form', sql`(${t.form} = 'link') = (${t.url} is not null)`), index('papers_user').on(t.userId, t.folderId), index('papers_letter').on(t.userId, t.letterId)]);

// ---------- what the user has to do, the plan, and every change ----------
/** Something without a clock time belongs to a calendar day, everything else to a moment. So a due day stays that day when the user travels. */
export const items = pgTable('items', {
  id: uuid().primaryKey(),
  userId: user(),
  type: text({ enum: ['work', 'event', 'fixed', 'goal', 'later'] }).notNull(),
  kind: text({ enum: ['exam', 'deadline', 'task'] }), // only for work
  title: text().notNull(),
  scene: text().notNull().default('desk'),
  day: date({ mode: 'string' }), // work: due that day. event: happens that day.
  dueAt: time('due_at'), // work with a clock time
  startAt: time('start_at'),
  endAt: time('end_at'),
  weekdays: smallint().array(), // fixed: comes every week on these days, 0 is Sunday. start_at is then the first time.
  until: date({ mode: 'string' }), // the last day it can be on. Empty: it goes on.
  every: smallint(), // 2: every second week. Empty: every week.
  again: jsonb().$type<Chain>(), // it comes every 10 days, every month (RPT-1). Not for what has weekdays.
  effortMin: integer('effort_min'),
  leftMin: integer('left_min'), // whole minutes, so nothing is lost by rounding
  guessed: boolean().notNull().default(false), // nobody said yet that the effort is right (EFF-2)
  firstGuess: integer('first_guess'), // what the app guessed before it looked at the pace of the user (EFF-3, EFF-4)
  spentMin: integer('spent_min').notNull().default(0), // in the focus room (FOC-1)
  waiting: jsonb().$type<Waiting>(), // for somebody else, and when I ask again (WAI-1)
  after: uuid('after_ids').array().notNull().default([]), // these have to be done first (PLN-10)
  heavy: boolean(), // it needs a fresh head (PLN-11). Empty: the app guesses.
  notes: text(),
  area: text(), // a line of users.areas
  folderId: uuid('folder_id').references(() => folders.id, { onDelete: 'set null' }),
  feed: jsonb().$type<{ ref: string; /** It takes no time */ free?: true; /** It is no longer in the calendar */ gone?: true }>(), // it comes from the calendar of the user and is only changed there
  status: text({ enum: ['open', 'done', 'archived'] }).notNull().default('open'),
  completedAt: time('completed_at'),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [
  owner(t.userId),
  check('items_status', sql`${t.status} in ('open','done','archived')`),
  check('items_shape', sql`coalesce(case ${t.type}
    when 'work' then ${t.kind} in ('exam','deadline','task') and num_nonnulls(${t.day}, ${t.dueAt}) = 1 and ${t.effortMin} > 0 and ${t.leftMin} between 0 and ${t.effortMin}
    when 'event' then ${t.day} is not null
    when 'fixed' then ${t.startAt} < ${t.endAt} and ${t.endAt} is not null
    when 'goal' then true
    when 'later' then true
    end, false)`),
  index('items_user').on(t.userId, t.status, t.type),
  index('items_folder').on(t.userId, t.folderId),
]);

/** The parts of the current plan, and what became of the older ones. */
export const planEntries = pgTable('plan_entries', {
  id: uuid().primaryKey(),
  userId: user(),
  itemId: uuid('item_id').notNull().references(() => items.id, { onDelete: 'cascade' }),
  planDate: date('plan_date', { mode: 'string' }).notNull(),
  kind: text({ enum: ['work', 'revision', 'goal'] }).notNull().default('work'),
  sliceIdx: integer('slice_idx').notNull(),
  plannedMin: integer('planned_min').notNull(),
  finishBy: time('finish_by'), // empty: as soon as you can
  pinned: boolean().notNull().default(false), // the user put it on this day
  reason: text().notNull().default('BALANCING'),
  status: text({ enum: ['planned', 'done', 'missed'] }).notNull().default('planned'),
  createdAt: created(),
}, (t) => [
  owner(t.userId),
  check('plan_entries_status', sql`${t.status} in ('planned','done','missed')`),
  uniqueIndex('plan_entries_slice').on(t.userId, t.itemId, t.planDate, t.kind, t.sliceIdx),
  index('plan_entries_day').on(t.userId, t.planDate),
]);

export type Overflow = { itemId: string; minutes: number }[];
export type Report = {
  risks: Record<string, number>; notToday: { itemId: string; code: string; day: string | null; by: string[] }[]; overload: { days: { day: string; minutes: number }[]; enough: boolean; choose: boolean } | null;
  /** Days that hold more than they can, because the user put it there */ full: string[]; /** Not done on the days before */ missed: string[]; /** Minutes the limit of today grew by, because of what was missed */ longer?: number;
  /** The limit of each day from today, as far as the plan looks */ caps?: number[];
};
/** One row for each user: what is true for the current plan as a whole. */
export const userRuntime = pgTable('user_runtime', {
  userId: user().primaryKey(),
  planSeq: integer('plan_seq').notNull(),
  planDay: date('plan_day', { mode: 'string' }).notNull(),
  capacityMin: integer('capacity_min').notNull(),
  overflow: jsonb().$type<Overflow>().notNull(),
  report: jsonb().$type<Report>().notNull().default({ risks: {}, notToday: [], overload: null, full: [], missed: [] }),
  nextRolloverAt: time('next_rollover_at').notNull(),
  createdAt: created(),
}, (t) => [owner(t.userId), index('user_runtime_rollover').on(t.nextRolloverAt)]);

export type PlanBefore = Pick<typeof userRuntime.$inferSelect, 'planDay' | 'capacityMin' | 'overflow' | 'report'> & { /** When it has to be made again */ next?: string; entries: (Omit<typeof planEntries.$inferSelect, 'userId' | 'finishBy' | 'createdAt'> & { finishBy: string | null })[] };
export const changeSets = pgTable('change_sets', {
  id: uuid().primaryKey(),
  userId: user(),
  proposedBy: text('proposed_by', { enum: ['ui', 'calendar'] }).notNull(),
  status: text({ enum: ['applied', 'undone'] }).notNull().default('applied'),
  idempotencyKey: uuid('idempotency_key').notNull(),
  ops: jsonb().$type<Op[]>().notNull(),
  inverseOps: jsonb('inverse_ops').$type<InverseOp[]>().notNull(),
  summary: text().notNull(),
  planBefore: jsonb('plan_before').$type<PlanBefore>(), // only the latest change keeps it
  planSeqAfter: integer('plan_seq_after').notNull(),
  createdAt: created(),
  undoneAt: time('undone_at'),
}, (t) => [owner(t.userId), check('change_sets_status', sql`${t.status} in ('applied','undone')`), uniqueIndex('change_sets_key').on(t.userId, t.idempotencyKey), index('change_sets_user').on(t.userId, t.status, t.id)]);

/** When life changes: less time, away, or a longer day. The usual day stays as it is. Never a reason. */
export const dayChanges = pgTable('day_changes', {
  id: uuid().primaryKey(),
  userId: user(),
  change: jsonb().$type<DayChange>().notNull(),
  until: date({ mode: 'string' }).notNull(), // the last day it changes something
  createdAt: created(),
}, (t) => [owner(t.userId), index('day_changes_user').on(t.userId, t.until)]);

/** One line for each question to the AI. Only numbers, never a word of what was asked or answered. */
export const llmCalls = pgTable('llm_calls', {
  id: uuid().primaryKey(),
  userId: user(),
  prompt: text().notNull(), // which question in which version, for example read/v1
  model: text().notNull(),
  status: smallint().notNull(), // what the provider said. 0: it did not answer.
  tokensIn: integer('tokens_in').notNull(),
  tokensOut: integer('tokens_out').notNull(),
  ms: integer().notNull(),
  createdAt: created(),
}, (t) => [owner(t.userId), index('llm_calls_user').on(t.userId, t.createdAt), index('llm_calls_model').on(t.model, t.createdAt)]);

/** The letters in the Inbox: what the user threw in, and what was found in it. When all of it is decided, the row goes a day later. */
export const inboxSources = pgTable('inbox_sources', {
  id: uuid().primaryKey(),
  userId: user(),
  kind: text().$type<Letter['kind']>().notNull(),
  name: text().notNull(),
  hash: text().notNull(), // the same thing twice is one letter
  pages: jsonb().$type<LetterPage[]>().notNull(), // a picture is replaced by its words as soon as it was read
  status: text().$type<Letter['status']>().notNull().default('waiting'),
  why: text().$type<NonNullable<Letter['why']>>(), // why it still waits, or could not be read
  again: time('again'), // not before
  found: jsonb().$type<Find[]>().notNull().default([]),
  part: jsonb().$type<{ round: number; found: Find[] }>(), // a long letter is read in rounds, this far it is
  skipped: integer().notNull().default(0), // parts with a day in them that nobody read, it was too long
  doneAt: time('done_at'),
  keep: boolean().notNull().default(false), // its words stay after it was sorted
  createdAt: created(),
}, (t) => [owner(t.userId), index('inbox_sources_user').on(t.userId, t.createdAt)]);

export const auditLog = pgTable('audit_log', {
  id: uuid().primaryKey(),
  userId: user(),
  action: text().notNull(),
  meta: jsonb().$type<Record<string, string | number | boolean>>().notNull().default({}),
  createdAt: created(),
}, (t) => [owner(t.userId), index('audit_log_user').on(t.userId, t.createdAt)]);

// The only table without a user: when did the timer and the backup last run?
export const heartbeats = pgTable('heartbeats', { name: text().primaryKey(), at: time('at').notNull() }, () => [everyone()]);

/** `picks`: answers to tap, `picked`: the one that was taken. `change`: what it changed. `items`: what it is about. `to`: the sentence it answers. `by`: the code or a question to the AI, `did`: what was done, without words (9.1). */
export type Told = { by?: string; did?: unknown; rows?: string[]; picks?: Choice[]; picked?: number; change?: string; items?: string[]; to?: string };
export const messages = pgTable('messages', {
  id: uuid().primaryKey(), // the phone chooses it, so sending twice is one message
  userId: user(),
  who: text({ enum: ['me', 'app'] }).notNull(),
  text: text().notNull(),
  data: jsonb().$type<Told>().notNull().default({}),
  createdAt: created(),
}, (t) => [owner(t.userId), index('messages_user').on(t.userId, t.createdAt)]);

/** "This was wrong" (9.1): what the app did and why, in numbers, days and codes. Never a title or a sentence. It goes after 90 days. */
export const mistakes = pgTable('mistakes', {
  id: uuid().primaryKey(),
  userId: user(),
  at: text({ enum: ['plan', 'chat'] }).notNull(),
  why: text().notNull(),
  data: jsonb().$type<Record<string, unknown>>().notNull(),
  createdAt: created(),
}, (t) => [owner(t.userId), index('mistakes_user').on(t.userId, t.createdAt)]);
