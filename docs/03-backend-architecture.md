# Master Backend Architecture: AI Personal Assistant App (working title)

Backend Architecture Specification · Version 1.1 · updated 29 December 2026 · Companion to the PRD and the TRD

**What changed in 1.1:** this is a personal app on free plans only. The API and worker run in one process on Render, with Supabase for the database, files and the minute timer, and a free AI provider behind the gateway (D19 to D23). Everything that existed only for many users was cut.

Release tags match the PRD: **\[V1\]**, **\[V1.5\]**, **\[LATER\]**. Requirement IDs (PLN-3, CHT-1 and so on) refer to the PRD. Frontend is out of scope: the PWA is treated as one client of the API in section 7. Where a fact depends on a provider's current limits, pricing or behavior it is marked **verify**.

## 0. Document control

**Purpose.** This is the single reference for building the whole backend: services, data, APIs, the planner, the AI layer, jobs, notifications, integrations, security, operations and delivery. It goes deeper than the TRD and replaces the TRD's backend sections where they differ.

**Deviations from the TRD**

| Topic | TRD | This document | Why |
| --- | --- | --- | --- |
| API host | Next.js route handlers | Standalone Fastify API service | The backend becomes independent of the frontend, easier to test, deploy and reuse for another client |
| Auth | Supabase Auth or Auth.js | API-owned Google OIDC with server-side sessions | Calendar tokens live in the backend anyway, and it removes a dependency |
| Row-level security | Provider-specific | Plain PostgreSQL RLS driven by a per-transaction setting | Works on any managed Postgres |
| Change sets, planner, AI layer, notifications | As described | Unchanged in intent, specified in more detail below |  |

## 1. Goals, constraints and targets

**Goals**

1. Make the deterministic planner the trusted core, with everything else feeding it or presenting its output.
2. Route every change to user data through one change-set engine (confirm, undo, audit).
3. Keep the AI layer replaceable and safe: no model output can change data on its own.
4. Run reminders reliably, because a missed push breaks the product promise.
5. Stay simple enough for one person to build and run, at no cost.

**Constraints.** No spending at all, one builder, one main user, an Android PWA client and a single region. The design still keeps `user_id` and row-level security on every table, because they are cheap now and painful to add later.

**Targets** (design point: one user with up to 300 open items)

| Area | Target |
| --- | --- |
| API latency, non-AI endpoints | p95 under 300 ms |
| Replan | p95 under 500 ms for 300 open items over 60 days |
| Chat | First streamed token under 2 s at p95 |
| Extraction | Typical text PDF under 30 s. Scanned pages take longer, because the free plan limits tokens per minute. Always show progress. |
| Notification punctuality | 99% sent within 90 s of scheduled time |
| Durability | One encrypted backup every day, kept for 14 days. The free database plan has no automatic backups. |

## 2. Architecture style

The backend is a **modular monolith** that runs as **one process**, `apps/server`. Inside it, the HTTP side (`src/http`) and the job side (`src/jobs`) are separate folders that share the same service modules. They can be split into two processes later without touching the modules.

```
        Android PWA (client)                 Supabase Cron, every minute
               |  HTTPS, SSE                        |  POST /internal/tick (secret)
               v                                    v
+-----------------------------------------------------------------+
| apps/server on Render's free plan (one Node process)            |
|  src/http  Fastify: routes, sign-in, SSE, serves the web app    |
|  src/jobs  pg-boss: extraction, rollover, notification dispatch |
|            both call packages/core -> packages/db               |
+-------------+-----------------------+--------------------+------+
              |                       |                    |
     Supabase Postgres        Supabase Storage     LLM gateway --> free AI provider
     (+ job queue)            (private files)              |
                                                    Web Push services
```

**Dependency rules**

- The `planner` package has **no** dependencies on the database, network or clock. Time is passed in.
- A module may read or write only its own tables. Everything else goes through the owning module's public interface.
- Route handlers and job handlers are thin: they validate input, call one service function and shape the output.
- The LLM gateway is the only code that talks to a model provider.
- Modules never import from `apps/*`.
- `src/http` and `src/jobs` never import each other. They meet only in `packages/core`.

## 3. Repository layout

```
repo/
  apps/
    server/       one process: src/http (routes, hooks, SSE, OpenAPI) and src/jobs (handlers, schedules, tick)
    web/          React + Vite PWA, specified in the UI/UX document
  packages/
    planner/      pure planning engine
    domain/       shared types, Zod schemas, operation catalog, reason codes
    db/           Drizzle schema, migrations, RLS setup, query helpers
    core/         service modules (identity, items, planning, changesets ...)
    llm/          LLM gateway, prompt registry, tool schemas, eval harness
    notify/       push client, templates, escalation rules
    config/       typed environment config
    testkit/      fixtures, fake clock, scenario builders
    ui/           design tokens, 3D parts, icons, components
  prompts/        versioned prompt files, one folder per task
  infra/          the timer for Supabase, the certificate of the database (Render config is `render.yaml`, the checks are in `.github`, backup and deploy in `infra/private`, they run in the private repository, D43)
  docs/           PRD, TRD, this document, runbooks
```

## 4. Runtime and deployment topology

### 4.1 Environments

| Environment | Purpose | Composition |
| --- | --- | --- |
| Local | Development and all testing, including on the phone | Postgres from npm inside the project (`pnpm dev`, D40), a stand-in for Google, a local file folder instead of Storage, the server, a fake push sink. A temporary HTTPS tunnel lets the phone open it. |
| Production | The real app | One Render service, one Supabase project |

There is no always-on staging copy. Render's free hours cover only one service that runs all month (`08-free-setup.md`), so a second one would switch the real app off before the month ends.

### 4.2 Production components (V1)

| Component | Choice | Notes |
| --- | --- | --- |
| Compute | One free Render web service | It sleeps after 15 minutes without a request. The minute tick prevents that and wakes it if it ever happens. |
| Database | Supabase free Postgres | 500 MB. Paused after a week without use, which the tick also prevents. Connect through the session pooler (**verify** the connection string in the dashboard). |
| Timer | Supabase Cron (`pg_cron` with `pg_net`) | Calls `POST /internal/tick` every minute with a secret header |
| Object storage | Supabase Storage, private bucket | Signed URLs, no public access. Files are deleted after extraction unless they lie in a folder (D30). |
| Web app | Served by the same Fastify server | One origin, so cookies stay simple and no CORS is needed |
| Secrets | Render environment variables | Never in the repository |
| TLS and address | Render's free `onrender.com` address with HTTPS | No domain to buy |
| CI and backup | GitHub Actions | Checks on every push, one encrypted copy a day (`packages/db/src/backup.ts`) |

### 4.3 Process behavior

- **Config.** Typed environment config validated at boot. A missing or malformed value stops the process (fail fast).
- **Clock.** All servers run in UTC. Time is injected into services so tests can use a fake clock.
- **Restarts are normal.** The free host may restart or sleep at any time, and its disk is wiped. Nothing important may live only in memory or on disk. On start, the job side picks up whatever is due.
- **Graceful shutdown.** On a termination signal the server stops accepting requests, lets open streams finish up to a timeout, and finishes or releases in-flight jobs.
- **Health.** `/healthz` (process alive) and `/readyz` (database and queue reachable). Each tick writes a heartbeat row.
- **Network.** Everything is HTTPS. `/internal/*` needs the tick secret, compared in constant time. Outbound traffic goes only to the AI provider, push services, Supabase and Google.

### 4.4 If a free plan stops being enough

One user does not need scaling. If a limit is ever hit, move that one part using the second choices in `08-free-setup.md`. Per-user advisory locks and `FOR UPDATE SKIP LOCKED` stay, because they also protect a single user who taps twice.

## 5. Module catalog

| Module | Responsibility | Owns tables | Key interface | Depends on |
| --- | --- | --- | --- | --- |
| identity | Sign-in, sessions, devices, account lifecycle | users, auth\_identities, sessions, devices, user\_settings, user\_runtime | `signIn`, `requireSession`, `registerDevice`, `deleteAccount` | none |
| routine | Routine blocks, day types, exceptions, capacity calculation | routine\_blocks, day\_type\_rules, routine\_exceptions | `getCapacity(user, dateRange)`, `addException` | identity |
| taxonomy | Categories, areas, area notes, files | categories, areas, files | `proposeRanking`, `attachFile`, `searchAreaNotes` | identity |
| items | The single store of everything the user dumps | items, effort\_corrections | `createItem`, `updateItem`, `listOpen`, `recordProgress` | taxonomy |
| inbox | Dump intake, extraction state machine, review | inbox\_sources | `submit`, `list`, `text`, `again`, `readWaiting` | llm |
| planning | Runs the planner, stores plan versions, produces diffs and load reports | plan\_entries, plan\_versions | `replan(user, cause)`, `getPlan(range)`, `restoreVersion` | planner, items, routine |
| changesets | The only path for mutations: validate, policy, apply, undo | change\_sets | `propose`, `apply`, `reject`, `undo` | items, routine, planning, audit |
| chat | Conversation orchestration, context building | messages | `say`, `lines` | llm, changesets, planning |
| notifications | Building, dispatching and escalating notifications | notifications | `rebuildFor(user, planSeq)`, `dispatchDue` | planning, identity, notify |
| scheduling | Job definitions, cron, rollover | user\_runtime (shared with identity) | `enqueue`, schedule registry | all |
| calendar \[V1.5\] | Google Calendar connection and sync | calendar\_connections, calendar\_sources | `connect`, `syncUser` | items, identity |
| learning \[V1.5\] | Pace (built, `packages/core/src/pace.ts`) and habit drift | items.first\_guess, habit\_observations | `paceNow`, `detectDrift` | items, routine |
| audit and ops | Audit log, LLM call log, idempotency keys, feature flags | audit\_log, llm\_calls, idempotency\_keys, feature\_flags, heartbeats | `record`, `flag`, `beat` | none |

## 6. Data architecture

### 6.1 Conventions

- Primary keys are UUIDs (v7, time-ordered). Timestamps are `timestamptz` in UTC. A user's calendar day is a `date` interpreted in `users.timezone`.
- Every user-owned table has `user_id`, `created_at` and `updated_at` (set by trigger). Deletes are soft (`deleted_at`) except for sessions, notifications and idempotency keys, which expire.
- Enumerations are `text` with check constraints. Free-form structures are `jsonb`, always validated by a Zod schema before write.
- Use `citext` for email and `tsvector` generated columns for search.

### 6.2 Row-level security

Every request and every job runs inside a transaction that first sets the acting user. Policies compare to that setting, so a bug in application code cannot read another user's rows.

```sql
SELECT set_config('app.user_id', $1, true);   -- once per transaction

ALTER TABLE items ENABLE ROW LEVEL SECURITY;
CREATE POLICY items_owner ON items
  USING (user_id = current_setting('app.user_id')::uuid)
  WITH CHECK (user_id = current_setting('app.user_id')::uuid);
```

The application connects as a role without the right to bypass RLS. A separate maintenance role, used only by migrations and a few cross-user worker queries (for example finding users due for rollover), is the only one that can bypass it.

### 6.3 Schema

**Identity and settings**

| Table | Columns | Constraints and indexes |
| --- | --- | --- |
| users | id, email (citext), display\_name, timezone, locale, deleted\_at | unique(email) |
| auth\_identities | id, user\_id, provider, subject | unique(provider, subject) |
| sessions | id, user\_id, token\_hash (bytea), user\_agent, last\_seen\_at, expires\_at, revoked\_at | unique(token\_hash), index(user\_id) |
| devices | id, user\_id, label, push\_endpoint, push\_keys (bytea, encrypted), last\_success\_at, failed\_count, revoked\_at | unique(user\_id, push\_endpoint) |
| user\_settings | user\_id (pk), event\_reminders (default true), hold\_pings\_during\_sleep (default true), density, sound (default false), haptics (default false), tone (gentle, normal, firm, default normal), notify\_kinds (jsonb, all on), fixed\_lead\_min (default 30), keep\_all\_files (default false), wind\_down\_minutes, stretch\_max\_min (default 90), briefing\_offset\_min (default 30), checkin\_before\_sleep\_min (default 120), planner\_config (jsonb) |  |
| user\_runtime | user\_id (pk), plan\_seq (bigint), next\_rollover\_at, last\_rollover\_at, behind\_debt\_min | index(next\_rollover\_at) |

**Routine**

| Table | Columns | Constraints and indexes |
| --- | --- | --- |
| users.routine | JSON: `week` and `weekend`, each with wake, sleep (up to 4 AM = 1680) and blocks (name, kind meal, sport, away or own, start, length) | Built in slice 4.4. Empty until the user said it, then the default counts. More kinds of days (V1.5) fit into the same column. |
| day\_changes | id, user\_id, change (JSON: `less` with days, percent and ease-in days, `away` with a day and two times, `longer` with a day and minutes), until | When life changes. One table for exceptions and stretch, built in Phase 3. The reason is never stored. |

**Context**

| Table | Columns | Constraints and indexes |
| --- | --- | --- |
| categories | id, user\_id, name, rank | unique(user\_id, name) |
| areas (folders) | id, user\_id, parent\_id (nullable), category\_id, name, notes\_md, sort\_key, status, tsv (generated), archived\_at | GIN(tsv), index(user\_id, parent\_id, sort\_key). No loops and at most four levels, checked in the operation. |
| files (papers) | id, user\_id, area\_id (nullable), kind (syllabus, timetable, material, notes, other), storage\_key (nullable), url (nullable, for links), label, mime, size\_bytes, sha256, original\_name, status, used\_note (what the app used it for), extracted\_text, deleted\_at | unique(user\_id, sha256) where not deleted, check: either storage\_key or url |

**Items and learning signals**

| Table | Columns | Constraints and indexes |
| --- | --- | --- |
| items | id, user\_id, area\_id, category\_id, type (event, work, vague, goal, fixed), title, description, tier\_override, deadline\_at, start\_at, end\_at, all\_day, rrule, rrule\_until, effort\_est\_min, effort\_est\_source (ai, user), effort\_parts (jsonb), progress\_pct (0 to 100), status (open, done, archived), completed\_at, source\_id, external\_ref (jsonb), scene (one of the 27 names, default desk), version, tsv | index(user\_id, status, type), partial index(user\_id, deadline\_at) where status = open |
| effort\_corrections | id, user\_id, item\_id, area\_id, category\_id, ai\_estimate\_min, user\_estimate\_min, outcome (done\_on\_time, partial, missed) | index(user\_id, area\_id) |

**Plan and changes**

As built in Phase 2 (migration 0003), columns are added when a slice needs them:

- `items`: type work, event or fixed; `day` for a thing without a time or `due_at` with one, never both; `start_at` and `end_at` for fixed things; `effort_min` and `left_min` instead of a percentage, so that a finished part is exactly its minutes; `guessed` while nobody said that the effort is right (instead of `effort_est_source`); `notes` (instead of `description`). A corrected effort has both numbers in its change set, so there is no table `effort_corrections` until something learns from it. A check in the table keeps the shape of each type.
- `plan_entries`: without `plan_version_id`, `pinned`, `order_idx` and `reason_code`.
- `change_sets`: applied or undone. The idempotency key is a column here, there is no table of its own. `plan_before` holds the plan before the newest change, so an undo puts back exactly the same plan.
- `user_runtime`: also `plan_day`, `capacity_min` (the limit of today) and `overflow`.

| Table | Columns | Constraints and indexes |
| --- | --- | --- |
| plan\_versions | id, user\_id, seq, cause, change\_set\_id, planner\_version, config\_hash, diff (jsonb), snapshot (jsonb), overflow (jsonb), load\_report (jsonb), not\_today (jsonb) | unique(user\_id, seq). Only the last 50 snapshots per user are kept. Diffs are kept 30 days. |
| plan\_entries | id, user\_id, item\_id, plan\_version\_id, plan\_date, kind (work, revision, event, goal), slice\_idx, planned\_min, finish\_by, status (planned, done, missed, moved, skipped), pinned (default false), order\_idx, reason\_code | unique(user\_id, item\_id, plan\_date, kind, slice\_idx), index(user\_id, plan\_date) |
| change\_sets | id, user\_id, proposed\_by (chat, system, ui), status (proposed, applied, rejected, undone, expired), ops (jsonb), inverse\_ops (jsonb), summary, policy\_decision, expected\_plan\_seq, plan\_seq\_before, plan\_seq\_after, idempotency\_key, llm\_call\_id, applied\_at, undone\_at | index(user\_id, status, created\_at) |

**Conversation, inbox, notifications**

| Table | Columns | Constraints and indexes |
| --- | --- | --- |
| inbox\_sources | id, user\_id, kind (text, photo, pdf, file), name, hash, pages (jsonb), status, why, again, found (jsonb), done\_at | Deleted one day after `done_at` |
| messages | id, user\_id, role (user, assistant, system\_event), content (jsonb), change\_set\_id, llm\_call\_id | index(user\_id, created\_at) |
| mistakes | id, user\_id, at (plan, chat), why, data (jsonb: only numbers, days and codes, things are called T1, T2) | index(user\_id, created\_at). Deleted after 90 days |
| notifications | id, user\_id, device\_id, kind, level, item\_id, entry\_id, dedupe\_key, scheduled\_for, ttl\_s, payload (jsonb), status (pending, sending, sent, suppressed, failed, cancelled), attempts, delivered\_to, claimed\_at, sent\_at, read\_at, error. Phase 1 has no device\_id, item\_id and entry\_id yet. | unique(user\_id, dedupe\_key) where status in (pending, sending), index(scheduled\_for) where status = pending |

**Operations**

| Table | Columns | Notes |
| --- | --- | --- |
| llm\_calls | id, user\_id, task, prompt\_version, model, input\_tokens, output\_tokens, cache\_read\_tokens, latency\_ms, status, error\_code | No raw prompt text by default |
| audit\_log | id, user\_id, action, meta (jsonb) | Append only |
| idempotency\_keys | user\_id, key, request\_hash, response (jsonb), status, expires\_at | 24 hour life |
| feature\_flags | key, enabled, user\_id (nullable) | Per-user overrides |
| heartbeats | name (pk), at | Last tick, last backup. Read by the health page in Settings. |

**V1.5 tables:** calendar\_connections (user\_id, provider, account\_email, access\_token\_enc, refresh\_token\_enc, scopes, sync\_token, status, last\_sync\_at, error), calendar\_sources (connection\_id, external\_calendar\_id, include), habit\_observations (user\_id, day\_type, metric, value, observed\_on). The pace of the user needs no table (section 15.2).

The job queue (pg-boss, from Phase 2) keeps its own tables in a separate schema. The schema `system` holds the few functions that must look something up before the user is known. They give back ids only.

### 6.4 Migrations, retention and search

- **Migrations** are forward-only, reviewed, and use expand-then-contract so a deploy never breaks the running version. They run as a separate step before the new containers start.
- **Retention.** Only the newest change keeps the plan before it. Changes 30 days, the newest one stays so it can be undone. Messages kept until the user deletes them. Notifications and idempotency keys purged after 14 days and 24 hours, sessions 7 days after their end, the audit log after 1 year. Raw uploaded files are deleted after extraction, except those in a folder or when `keep_all_files` is on. Before an upload is stored, the used space is checked against 1 GB.
- **Search.** V1 uses Postgres full-text search for area notes and items. Embeddings (pgvector) are considered only if retrieval quality proves poor (V1.5).

## 7. API specification

### 7.1 Conventions

- **Base path** `/v1`. JSON bodies, camelCase fields. Timestamps are ISO 8601 UTC. Calendar days are `YYYY-MM-DD` in the user's time zone. The OpenAPI document is generated from the Zod schemas, so it cannot drift from the code.
- **Authentication.** Session cookie (`HttpOnly`, `Secure`, `SameSite=Lax`). State-changing requests also need a custom header (`X-Requested-With`) as a CSRF guard.
- **Idempotency.** `Idempotency-Key` is required on every POST that creates or applies something. A repeat with the same key and body returns the stored response. The same key with a different body is rejected.
- **Concurrency.** Items carry a `version`. Edits send `If-Match`. Plan-affecting requests may send `expectedPlanSeq`, and a mismatch returns a conflict.
- **Errors.** `application/problem+json` with `type`, `title`, `status`, `detail`, a stable machine `code`, and a `traceId`.
- **Pagination.** Cursor based (`limit`, `cursor`), never offset.
- **Rate limits.** Per user, with `RateLimit-*` headers. Stricter limits on chat, upload and push registration.

| Code | Status | Meaning |
| --- | --- | --- |
| VALIDATION\_FAILED | 422 | Body or query did not match the schema |
| UNAUTHENTICATED | 401 | No valid session |
| NOT\_FOUND | 404 | Missing, or not owned by the user |
| PLAN\_STALE | 409 | `expectedPlanSeq` is behind the current plan |
| CHANGED\_MEANWHILE | 409 | A tick on an entry that a newer plan replaced, or an undo of a change that is not the last one. The app loads the plan again and says so. |
| VERSION\_CONFLICT | 409 | Item changed since it was read |
| RATE\_LIMITED | 429 | Slow down, `Retry-After` is set |
| LLM\_UNAVAILABLE | 503 | The AI layer is down or over budget. Non-AI endpoints still work. |
| EXTRACTION\_FAILED | 422 | The upload could not be read |
| NOT\_ALLOWED, SIGN\_IN\_FAILED | shown on /start | The account is not on the list, or Google refused |
| REQUEST\_REFUSED, TOO\_LARGE, NOT\_READY, INTERNAL | 403, 413, 503, 500 | Missing CSRF header, body too big, database away, anything else |

### 7.2 Endpoint catalog

| Endpoint | Purpose | Release |
| --- | --- | --- |
| GET /v1/auth/google/start, GET /v1/auth/google/callback | Sign-in with Google | V1 |
| POST /v1/auth/logout, GET /v1/me | End session, current user and settings | V1 |
| DELETE /v1/me | Deletes the account at once, only with the typed word | V1 |
| GET, PUT /v1/routine | Routine blocks and day-type rules | V1 |
| POST /v1/routine/exceptions | Temporary capacity change (normally created through a change set) | V1 |
| GET, POST, PATCH /v1/categories | Category ranking, including the proposed ranking | V1 |
| GET, POST, PATCH /v1/areas, POST /v1/areas/:id/files, POST /v1/areas/:id/links | Folders with parent and order, notes, papers and links | V1 |
| PATCH, DELETE /v1/files/:id, GET /v1/storage | Kind, folder and name of a paper, take it out, used space | V1 |
| GET /v1/items?status&type&cursor | List items | V1 |
| POST /v1/items | Create an item (builds a change set internally) | V1 |
| PATCH /v1/items/:id | Edit (with If-Match) | V1 |
| POST /v1/items/:id/progress | Done or partial progress (`{done}` or `{pct}`) | V1 |
| POST /v1/items/:id/estimate/confirm | Accept or change an effort estimate | V1 |
| GET /v1/vague | Items without a usable date | V1 |
| GET /v1/inbox | The open letters with what was found. `?wait=1` answers when one was read | V1 |
| POST /v1/inbox | Submit a letter: pages of text or JPEG as JSON, at most 16 MB | V1 |
| POST /v1/inbox/share | Android share target receiver | V1 |
| GET /v1/inbox/:id | The words of one letter | V1 |
| POST /v1/inbox/:id/read | Try again now | V1 |
| GET /v1/plan?from&to | Plan entries, load report, overflow, risk flags | V1 |
| GET /v1/plan/explain?entryId, GET /v1/plan/explain?date | Reasons for one entry, or for a whole day including what is **not** on it | V1 |
| POST /v1/chat | One sentence and its answer (section 7.3) | V1 |
| GET /v1/chat | The last lines of the talk, also after a lost connection | V1 |
| POST /v1/wrong; GET /v1/wrong; DELETE /v1/wrong | "This was wrong" (9.1): the phone sends the reason and what is meant, the server adds what the app did and why. The user's own sentence is only read from `messages` for the list, it is not stored a second time | V1 |
| GET /v1/plan | Everything Today needs: the day the user is in, its limit, the open things, their parts, and what found no room (Phase 2) | V1 |
| GET /v1/changesets/:id | One proposal with its diff | V1 |
| POST /v1/changesets (propose from the UI); POST /v1/changesets/:id/apply, /reject | Propose operations from the UI; confirm or reject a proposal | V1 |
| POST /v1/undo | Undo the most recent applied change set. It takes the id of that change set and refuses any other, so nothing is undone by accident. Until proposals exist (Phase 7), `POST /v1/changesets` with `Idempotency-Key` applies at once. Both answer with the summary and the new plan. | V1 |
| POST /v1/devices, DELETE /v1/devices/:id | Register or remove a push subscription | V1 |
| POST /v1/notifications/:id/action | Done or need-more-time from a notification | V1 |
| GET, PATCH /v1/settings | Per-user settings | V1 |
| GET /v1/export; POST /v1/search; GET /v1/notifications | Everything as one zip file, written while it is sent; search on pages, in papers and in what is done (the words go in the body, because addresses end up in logs); notification history with read state | V1 |
| POST /v1/calendar/connect, GET /v1/calendar/status, DELETE /v1/calendar | Google Calendar link | V1.5 |
| GET /healthz, GET /readyz | Liveness and readiness | V1 |
| POST /internal/tick | Called every minute by the timer with a secret. Starts due rollovers and reminders. Safe to call twice. | V1 |
| GET, POST /internal/whatsapp | Only for Meta: the check of the address, and signed messages (section 15.4) | V1.5 |
| GET, POST, DELETE /v1/whatsapp | Is it connected, the link that connects it, and the way out | V1.5 |

### 7.3 The chat (D41)

`POST /v1/chat` takes `{ id, text, pick? }`. The phone makes the `id`, `pick` is the tapped answer to a question (`{ id, n }`). `GET /v1/chat` and `POST` both answer with the last lines of the talk.

| Field of a line | Meaning |
| --- | --- |
| who, text, rows | Who said it, the sentence, and lists such as the parts of a day |
| picks | Answers to tap. Only the newest open question has any. `go` opens a page instead. |
| change | The change set behind it, only while it is the latest one, so Undo is right there |
| items | What it was about, so "it" can be understood |

The same `id` a second time changes nothing and gives the same answer, also when the server stopped in between: the message id is the idempotency key of its change set.

### 7.4 Core shapes

```ts
type PlanEntry = {
  id: string; itemId: string; date: string;       // YYYY-MM-DD
  kind: 'work' | 'revision' | 'event' | 'goal';
  plannedMin: number; finishBy: string | null;   // ISO UTC
  status: 'planned' | 'done' | 'missed' | 'moved' | 'skipped';
  reasonCode: string;
};
type PlanResponse = {
  planSeq: number; entries: PlanEntry[];
  load: { date: string; usedMin: number; capacityMin: number }[];
  overflow: { itemId: string; minutes: number }[];
  risks: { itemId: string; level: 1 | 2 | 3; slackDays: number }[];
};
type DayExplained = {
  date: string; planSeq: number;
  chosen: { itemId: string; entryId: string; reasonCode: string; weights: { importance: number; closeness: number; work: number; waiting: number } }[];
  notToday: { itemId: string; code: string; nextDate: string | null; blockedBy: string[] }[];
};
type ChangeSetProposal = {
  id: string; summary: string; requiresConfirmation: boolean;
  ops: Op[];                                       // section 10.1
  diff: { moved: number; newlyOverCapacity: string[]; newlyAtRisk: string[] };
};
```

## 8. Authentication and sessions

- **Sign-in.** OpenID Connect authorization code flow with PKCE against Google, with `state` and `nonce` checked. First sign-in creates the user. For the prototype, an `ALLOWED_EMAILS` list limits who can sign in.
- **Sessions.** An opaque random 256-bit token in the cookie. Only its SHA-256 hash is stored. Expiry slides for 30 days with an absolute limit of 90 days. Logout revokes the row. Sign-in from a new device is logged.
- **Devices.** A push subscription is a device record, separate from the session. It is removed when the push service reports it gone or when the user removes it.
- **Authorization.** There are no roles in V1. Every query runs under the user's RLS context (section 6.2). The worker sets the same context per user before touching their data.
- **Account deletion.** After a typed word, first the files go, then the user with all rows, phones and sessions. If the storage does not answer, nothing is deleted and it can be tried again.
- **Google tokens \[V1.5\].** Encrypted with AES-256-GCM using a key held in the secret store, separate from the database. They are never returned by any API or written to logs.

## 9. Planner service internals

The planner is the `planner` package. It is the most heavily tested code in the system. The Planner Specification is the authority for its exact behavior and wins over this section wherever they differ.

### 9.1 Contract and algorithm

The input and output types, the stages and all numbers are in `07-planner-spec.md`, sections 1 to 3. They are not repeated here, so there is only one version.

### 9.2 What the `planning` module prepares before calling `plan()`

The planner knows nothing about clocks, calendars or databases. The caller does this work:

| Preparation | Rule |
| --- | --- |
| Days | Day 0 is the user's current **waking day**, not the calendar date. At 1 AM, before going to sleep, it is still yesterday's date. |
| Minute 0 | On a normal day it is the wake time. On **day 0 it is now**, rounded up to 5 minutes, and `wakeLen` is the time left until sleep. Shift fixed intervals and `deadlineMin` for day 0 by the same amount, and drop intervals that are already over. |
| Fixed items | Expand repeating items (RRULE) into dated intervals. Merge overlapping intervals first, so shared time is not subtracted twice. |
| Part-day changes | "Going out from 8" becomes a fixed interval from 8 PM to the end of that waking day. |
| Exceptions | Multiply the factors of all exceptions on the day. Ease-in days rise evenly back to 1. |
| All-day events | Pass `allDayEventPenalty` (360 minutes, tunable) instead of the default 180. |
| Remaining effort | `effort x (100 - progress) / 100`, rounded up to 5 minutes |
| Pinned entries | An entry the user moved by hand is **pinned**. Pass it as frozen on its new day until it is done, missed or moved again. If the day can no longer hold it, tell the user. Never move it silently. |
| Clock times | Turn the returned minutes back into times in the user's time zone |

### 9.3 Reason codes

| Code | Meaning |
| --- | --- |
| TASK\_MISSED | Moved because an earlier slice was missed |
| PROGRESS\_REDUCED | Remaining effort fell after partial progress |
| CAPACITY\_REDUCED | An exception or event shrank the day |
| DEADLINE\_CHANGED | The deadline moved |
| NEW\_HIGHER\_PRIORITY | A higher-tier item took the slot |
| BALANCING | Moved to even out the load |
| GUARANTEE\_SLICE | Placed by the no-drop rule |
| PULLED\_FORWARD | The user accepted an early-finish offer |
| STRETCH\_ACCEPTED | Extra time was accepted |
| OVERFLOW\_DEFERRED | Deferred because it did not fit |

**Reasons for what is not on a day.** The planner returns them for open work items (`notToday`, Planner Specification, section 3.13). The `planning` module adds the ones the planner does not see:

| Code | When | Words |
| --- | --- | --- |
| IS\_EVENT | An event on another day | It happens on the 12th. |
| NO\_DATE | A vague item | It has no date yet. |
| GOAL\_NO\_TIME | A goal without an entry today | Less than 20 minutes were left today. |

The sentences are templates in code. The four weights are the terms of the planner's score, from 0 to 1.

### 9.4 Determinism and versioning

The planner uses no randomness, no clock and no I/O. The same input always returns the same output. Every plan version records `plannerVersion` and a hash of the config, so an old plan can be reproduced exactly. Changes to scoring or defaults ship as a new planner version and must keep all golden tests green or update them deliberately.

### 9.5 Orchestration (the `planning` module)

`replan(user, cause)`:

1. Take the per-user advisory lock.
2. Load a consistent snapshot (items, routine, fixed events, current plan, frozen entries).
3. Call `plan()`.
4. In one transaction write the new `plan_versions` row (with snapshot and diff), replace `plan_entries`, and increment `user_runtime.plan_seq`.
5. Call `notifications.rebuild` in the same transaction, so a reminder for something done or moved can never go out.
6. Return the result, including the overload report.

Replans are triggered by change sets, the rollover job, the inbox commit, and the calendar sync (V1.5). Nothing else calls the planner.

## 10. Change-set engine

### 10.1 Operation catalog

| Op | Payload | Inverse | Notes |
| --- | --- | --- | --- |
| item.create | item fields | item.archive | Source items come from the inbox or the UI |
| item.update | id, patch | item.update with the old values | Respects `version` |
| item.progress | id, pct or done | item.progress with the old value | Writes an effort\_corrections outcome when relevant |
| item.archive | id | item.restore | Always requires confirmation |
| entry.move | entryId, toDate | entry.move back, with the old pinned value | A manual override by the user. Sets `pinned`, so later replans respect it. |
| routine.exception.add | kind, dates (or a start and end time for part of a day), multiplier, easeInDays | routine.exception.remove | Used for sudden changes. The reason is not stored. |
| routine.stretch.add | date, extraMin, via | routine.stretch.remove | Accepted overload stretch |
| routine.blocks.set | blocks | routine.blocks.set with the old blocks | Setup form and confirmed drift updates |
| category.rank.set | ranking | the old ranking |  |
| area.note.append | areaId, text | area.note.remove |  |
| area.create, area.update | name, parentId, categoryId, sortKey, notes | area.archive, area.update with the old values | Refuses loops and a fifth level |
| area.archive | id | area.restore | Always requires confirmation. Its tasks and folders move up one level. |
| file.attach, file.update | areaId, kind, label | file.detach, file.update with the old values | A detached file is really deleted after 7 days, so undo works |
| decision.overload.resolve | choice, details | none | Records how an overload was resolved, for audit |
| settings.update | patch | the old values |  |
| letter.sort | letter, what was kept, what is thrown away | letter.put | Sent together with the `item.create` of what was kept, so there is no own commit endpoint |

`routine.blocks.set` is `routine.set` in the code, for the weekdays or for the weekend. Something that comes every week is an item of type fixed with `weekdays` (0 is Sunday), `until` (the last day) and `every` (2 is every second week) instead of an `rrule`.

In the code, `routine.exception.add` and `routine.stretch.add` are one operation, `day.change`, and its opposite is `day.back`. `decision.overload.resolve` is `ends.later { keep }`: what is not kept gets a later end, as little as possible, and an exam never does. With `dry: true` a change only says what it would do. A change that needs a yes is tried out and taken back completely. The answer is a proposal with the number of the plan. The same request with that number as `yes` really does it, so no proposal is ever stored.

Inverse operations are generated at apply time from the real before-state, never guessed from the payload.

### 10.2 Lifecycle

`proposed` becomes `applied`, `rejected` or `expired` (after 15 minutes without an answer). `applied` can become `undone`. A proposal never touches user data.

### 10.3 Policy engine

The policy engine is deterministic code that runs on the proposed plan diff. The model has no say in it.

| Rule | Default |
| --- | --- |
| Auto-apply allowed only for | item.progress and the done flag |
| Maximum entries moved for auto-apply | 2 |
| Auto-apply blocked if a day becomes newly over capacity | yes |
| Auto-apply blocked if a deadline becomes newly at risk | yes |
| Always require confirmation | item.archive, routine.blocks.set, routine.exception.add, routine.stretch.add, any create from external content |

### 10.4 Apply algorithm

1. Check the idempotency key. If seen, return the stored result.
2. Take the per-user advisory lock.
3. Check `expectedPlanSeq` against `user_runtime.plan_seq`. A mismatch returns PLAN\_STALE and the chat layer re-proposes.
4. Validate every operation against its schema and business rules, and against the current item versions.
5. Compute the inverse operations from the current state.
6. Apply the operations.
7. Run `replan` inside the same transaction.
8. Store plan\_seq before and after, the summary, and the inverse operations.
9. Write the audit record.
10. Commit, then enqueue the notification rebuild.

The summary line is built by the `chat` or `changesets` layer from the diff facts. The model only polishes the wording, and the numbers always come from the diff.

### 10.5 Undo

`undo` targets the most recent applied change set of the user. It applies the stored inverse operations and restores the previous plan snapshot, so the plan returns exactly to its earlier state rather than being recomputed. It then marks the change set `undone`. Notifications already sent cannot be recalled, but pending ones are rebuilt. In V1 only the latest change set can be undone, and a newer change set blocks undo of an older one.

### 10.6 Failure modes

| Failure | Behavior |
| --- | --- |
| Stale plan | 409, the proposal is re-run against the current plan |
| Validation fails | The whole change set is rejected, nothing is applied |
| Planner error | The transaction rolls back, the user sees a safe message, an alert fires |
| Double submit | Idempotency key returns the first result |
| Overload found | The apply succeeds but returns the overload report, and the chat layer starts the decision conversation |

## 11. LLM gateway and orchestration

### 11.1 Gateway

The gateway is the only code that talks to a model provider.

```ts
complete({
  task: 'extract' | 'classify' | 'estimate' | 'chat' | 'phrase',
  promptId: string, promptVersion: string,
  input: unknown, tools?: ToolDef[], schema?: ZodSchema,
  userId: string, budget: { maxInputTokens: number; maxOutputTokens: number },
  stream?: boolean
}): Promise<LlmResult>
```

In the code it is smaller: `complete({ prompt, text, images, schema, book })`. It gives back data or one of four reasons (`off`, `full`, `down`, `unclear`). The count over all users is `system.llm_used`, which only gives back two numbers. The AI copies the words of a date and the code reads them, so `dateTime` in 12.3 is never taken from the model as it is.

It owns model routing, timeouts, retries, prompt caching, token accounting, validation, redaction and logging. It speaks the OpenAI-compatible chat format, which most free providers support, so changing provider means changing configuration. Model identifiers come from configuration, never from code (**verify** the current IDs and limits at build time).

The gateway also **counts requests and tokens per minute and per day** in `llm_calls`, reads the provider's rate-limit headers, and queues or refuses a call before the free limit is broken.

### 11.2 Routing

| Task | Model slot | Timeout | Retries |
| --- | --- | --- | --- |
| extract (text) | `main` | 60 s | 2 on rate limit or server error, 1 repair attempt on invalid output |
| extract (photo or scanned page) | `vision`, at most 3 images in one request, one request at a time | 60 s | 2, waiting as long as `retry-after` says |
| classify | `light` | 20 s | 2 |
| estimate | `main` | 30 s | 2 |
| chat | `main`, one structured answer (D41) | 60 s | 1 |
| phrase | no model call by default. Templates filled from planner facts. | n/a | n/a |

The models and their order are in `08-free-setup.md`, section 4 (D44). If one is used up, does not answer or gives nonsense twice, the next one of its slot is asked. After the last one comes degraded mode (11.8). There is no `light` slot any more, the small model is only the last one of `main`.

### 11.3 Prompt registry

Prompts are files in `prompts/<task>/v<N>.md` with a header holding the output schema, the model class and the evaluation set it must pass. The active version of each task is set by configuration, so a rollback is a config change. Every call records the prompt version in `llm_calls` and, for chat, on the resulting change set.

### 11.4 Chat tools

| Tool | Arguments | Result |
| --- | --- | --- |
| mark\_done | itemRef | Builds a change set with item.progress |
| set\_progress | itemRef, pct | Builds a change set with item.progress |
| add\_item | title, type, date and time, area, effort hint | Builds a change set with item.create |
| update\_item | itemRef, patch | Builds a change set with item.update |
| report\_disruption | startDate, endDate, severity, easeIn | Builds a change set with routine.exception.add. The reason is not passed. |
| answer\_from\_plan | question | The server returns plan facts and the model phrases them |
| undo\_last | none | Calls undo |
| ask\_user | question, options | Emits a question event and ends the turn |

Tools never write. They return a proposal id and the facts the model needs to talk about it.

### 11.5 Context builder

The free plan allows about 8,000 tokens a minute for one model, so **one chat call must stay under 5,000 tokens in total**, reply included.

| Part | Budget (tunable) | Source |
| --- | --- | --- |
| System prompt and tool definitions | 1,200 tokens | Prompt registry |
| Routine summary | 200 tokens | routine module |
| Plan window (today and tomorrow) | 900 tokens | planning module |
| Open item digest (due soon, at risk, recently changed) | 800 tokens | items module |
| Relevant area notes | 500 tokens | Full-text search on the user's words |
| Recent messages | The last 6, up to 600 tokens | messages |
| Reply | 800 tokens | |

Item references in the model's output (`itemRef`) are resolved by the server by id or by fuzzy match against open items. Ambiguity becomes an `ask_user` question.

### 11.6 Turn algorithm

1. An answer to an open question is taken as that answer. Simple sentences are understood by code (`understand` in `packages/domain/src/talk.ts`), without AI.
2. Otherwise one call: the numbered things of the plan, the last six lines and the sentence. The AI says what was meant in fixed fields (`Meant` in `packages/core/src/meaning.ts`).
3. Code checks it: words that were never said do not count. What is unclear becomes one short question.
4. Everything together is one change set. The planner tries it out and the policy decides: small is applied with undo, big waits for a yes. More than three changes, and a text that was passed on, always wait.
5. Code writes the answer from the plan. The message is stored with it.

### 11.7 Cost and budgets

The budget is the provider's free daily limit. At 80% the app says so in Settings. At 100% it switches to degraded mode (11.8) until the limit resets. Ticks, plan questions that a template can answer, and notifications never call the model. Common chat phrases ("done with …", "undo", "what's my day") are matched by code first and reach the model only if that fails.

### 11.8 Degraded mode

| Failure | Behavior |
| --- | --- |
| Model API down or over budget | Chat answers with a clear status. A small set of deterministic commands still works (done, progress, undo, what is my day). Manual item entry and every view work. Uploads queue and are extracted later. |
| Invalid model output | One repair attempt, then a plain error and nothing applied |
| Push service down | Notifications retry. The in-app plan is unaffected. |

### 11.9 Safety

- Extraction calls have **no tools**. Their only output is validated candidates.
- Personal data goes only to a provider that does not train on it or keep it (D23). Turn on the provider's zero-retention setting before first real use.
- External text (PDFs, images, forwarded messages) is passed as marked data, never as instructions.
- Chat calls contain only the user's own words and system facts.
- Everything that comes from external content is shown for confirmation before it becomes an item.
- Logs hold token counts and hashes, not message text. Raw text logging is available only in development.

### 11.10 Evaluation harness

A labeled set of realistic inputs covers dumps, chat messages and timetable files. It starts with 30 cases and grows to 100. The runner spreads cases over the free daily limit and can continue where it stopped. It measures classification accuracy, date accuracy, intent accuracy and tool-argument accuracy. A prompt or model change must meet the thresholds before release, and the release gate allows **zero** cases of a large or destructive change applied without confirmation.

## 12. Ingestion pipeline

### 12.1 State machine

| State | Meaning | Next |
| --- | --- | --- |
| received | Request accepted, bytes read | stored |
| stored | File in private storage, hash computed | extracting |
| extracting | Job running | extracted or failed |
| extracted | Candidates ready | awaiting\_review |
| awaiting\_review | The user must confirm | committed or discarded |
| committed | Candidates became a change set | none |
| failed | Error with a user-readable reason | retry or discarded |

### 12.2 Intake rules

- The limits stand in `MOST` (`packages/domain/src/inbox.ts`): 20 MB, 200 pages, 30 scanned pages, 400,000 letters. A zip inside an office file may unpack to 80 MB. Every limit is checked before a file is opened.
- **Reading happens on the device** (D45), in a web worker: `packages/reader` is pure code, the adapters are in `apps/web/src/reading`. Text pages come from pdf.js, photos and scans from the OCR models on the phone (once, after a yes). Without the models a scan goes as a picture of at most 1,600 px. The small free server never opens a file. The original only leaves the phone if the user keeps it in a folder.
- **Every word keeps its origin:** page, box, reader, how sure, doubtful letters (`from` on a page of the letter). Up to 24 doubtful lines go in one picture to the photo model (prompt `lines`), and only a second reading that says the same makes a word sure.
- **Code first, then AI:** `packages/core/src/finds.ts` takes timetables, calendars and tables with dates without AI. Of a long text only the parts with a date or something to hand in are asked, three questions at most (`packages/domain/src/long.ts`), and the user is told.
- Allowed types: PDF, photos (also HEIC), calendar, Excel, CSV, Word, PowerPoint, mail, web page, plain text. No macro, script, link or outside part is touched. The type is detected from the file's first bytes, not its extension.
- A file with the same hash for the same user is detected as a duplicate and the earlier result is offered instead.
- Pictures are drawn again on the device, so the place and other hidden facts never leave it. The server reads them one at a time (prompt `look`, 10 at most in one letter), keeps only the words and forgets the picture.
- Optional malware scanning of uploads is a \[LATER\] addition.

### 12.3 Extraction output

```ts
type Candidate = {
  type: 'event' | 'work' | 'vague' | 'goal' | 'fixed';
  title: string;
  dateTime: { start?: string; end?: string; deadline?: string; allDay?: boolean } | null;
  recurrence?: string;                 // RRULE for timetables
  areaHint?: string; scene?: SceneName; importance?: 1 | 2 | 3 | 4 | 5;   // unknown scene = desk
  parts?: { title: string; effortHintMin?: number }[];
  confidence: number;                  // 0 to 1
  sourceSpan?: string;                 // where in the file, for review
};
```

Candidates under a confidence threshold are marked for the user to check. Dates without a year use the nearest sensible future date, and the review screen always shows the resolved date.

### 12.4 Timetables

A weekly grid becomes recurring fixed candidates (an RRULE, start and end time, and optional term start and end dates). The backend checks overlaps and impossible times and returns warnings with the candidates. Nothing is saved until the user confirms.

### 12.5 Commit

The user's confirmed set is converted into `item.create` operations in one change set. External content always requires confirmation (section 10.3), so a commit never bypasses review. Items without a usable date are created as vague.

### 12.6 Errors the user can understand

| Internal cause | Message |
| --- | --- |
| Unreadable or scanned too poorly | Could not read this file, try a clearer photo or paste the text |
| Too large | The file is over the size limit |
| Model unavailable | Saved, will be read as soon as the service is back |
| Nothing found | Found no dates or tasks, add them by text |

## 13. Worker and scheduler

### 13.1 Queues and schedules

The job side runs pg-boss queues plus two timers. A loop inside the process sends due reminders every 15 seconds while the server is awake. `POST /internal/tick`, called from outside every minute, is the safety net: it wakes the server, starts due rollovers and sends anything the loop missed. Both use the same code and claim rows with `SKIP LOCKED`, so nothing is sent twice.

**Polling costs traffic.** pg-boss asks the database every 2 seconds by default, for every queue. That alone could use most of the free 5 GB a month. Set every queue to 60 seconds, and start a job directly after it is added, since both run in one process.

| Job | Trigger | Concurrency | Retry | Idempotency |
| --- | --- | --- | --- | --- |
| inbox.extract | On upload | 1, because of the free AI limit | 3, exponential backoff | Keyed by inbox source id |
| plan.rollover.tick | From `/internal/tick`, every minute | 1 | Next tick covers it | Selects users with `next_rollover_at <= now()` using `SKIP LOCKED` |
| plan.rollover.user | From the tick | 10 | 5 | Keyed by user and day |
| notifications.rebuild | After every plan commit | 10 | 5 | Singleton key `user:planSeq`, so a newer plan replaces a queued older one |
| notifications.dispatch | Loop every 15 s, plus `/internal/tick` every minute | 1 | n/a | Claims rows with `SKIP LOCKED` |
| maintenance.cleanup | Hourly | 1 | 3 | Deletes expired idempotency keys, old notifications, old snapshots |
| account.purge | On request | 1 | 5 | Keyed by user |
| files.cleanup | Daily | 1 | 3 | Deletes orphaned storage objects |
| integrity.check | Nightly | 1 | 1 | Read-only checks (section 18) |
| calendar.sync.user \[V1.5\] | Every 15 minutes per connected user | 5 | 5 | Keyed by connection |
| learning.drift \[V1.5\] | Weekly | 2 | 3 | Keyed by user and week |

### 13.2 Per-user serialization

Any job or request that changes a user's plan first takes `pg_advisory_xact_lock(hashtextextended(user_id::text, 0))`. Two replans for the same user therefore never run at once, and different users never block each other. Locks are held only for the transaction.

### 13.3 Failure handling

Jobs retry with exponential backoff and jitter. After the last attempt a job moves to a dead-letter state, raises an alert, and keeps its payload for inspection. Handlers are written to be safe to run twice.

### 13.4 Day rollover

Each user has `next_rollover_at`, the **middle of their sleep block** in their time zone, 3 AM with the default routine. So late in the evening and at 1 AM it is still the day they are in, and a late tick still counts for it. As built in Phase 2: whoever comes first makes the plan new, the minute tick or the next request of the user. Step 1 without the learning signals, step 3 and step 5 exist, the rest comes with Phase 5.

When due, the rollover job:

1. Marks still-open planned entries of the finished day as `missed` and records an `effort_corrections` outcome (missed or partial).
2. Recomputes `behind_debt_min` over a rolling 3 days.
3. Calls `replan(user, 'rollover')`.
4. Evaluates falling-behind levels and enqueues the matching notifications.
5. Computes the next `next_rollover_at`, handling daylight-saving changes and time zone changes.

If the worker was down, the job processes every missed day in order, so debts and misses are still correct.

## 14. Notification subsystem

**As built in Phase 5.** This wins over the tables below where they differ.

- No pg-boss and no `notifications.rebuild` job. `remind` (`packages/core/src/reminders.ts`) runs in the same transaction as every change and at the change of the day. It writes the messages of **today** only, up to the end of the day.
- The choices of the user are one column, `users.calls` (which kinds, tone, quiet at night, times), changed with the operation `calls.set`. There is no table `user_settings`.
- Two more columns of the same kind: `users.areas` (the lines on the letter board in their order, changed with `areas.set`, the plan stays as it is) and `users.limits` (minutes for each day of the week, changed with `limits.set`, which plans again). `users.missed_on_top` (changed with `missed.set`) says where missed work goes (07, section 3.14), and `report.longer` holds the minutes the limit of today grew by. `users.finish_times` (changed with `times.set`, the plan stays as it is) hides the finish-by times (07, section 3.15). `items.area` names the line. An item of the type `later` has no date and is never planned until an `item.update` turns it into work.
- `event_reminder` comes the evening before, and `lead` minutes before a one-time appointment with a time. Weekly classes get none.
- New kind `late`: at most one a day, when a message went out more than 5 minutes late.
- `GET /v1/notifications` lists the last week and says how many came on time, `POST /v1/notifications/read` marks one or all as seen.
- The buttons of a message do not have their own endpoint. The service worker sends the same change set as the app (`entry.done`, `entry.move`) or `/v1/undo`. "Need more time" opens the thing, because the chat comes in Phase 7.
- Good night is a day change of the kind `over`. After it, only what is urgent is sent.

### 14.1 What gets scheduled

| Kind | `scheduled_for` | Dedupe key | TTL | Urgency |
| --- | --- | --- | --- | --- |
| briefing | Wake time plus the briefing offset | briefing:date | 3 hours | normal |
| pre\_deadline | Finish-by minus max(45 min, 15% of the task's effort) | pre:entryId | Until the finish-by | normal |
| due | At the finish-by, if the entry is not done | due:entryId | 1 hour | normal |
| event\_reminder | Evening before the event, if enabled | event:itemId:date | Until the event | normal |
| checkin | Sleep time minus the check-in offset | checkin:date | 2 hours | normal |
| behind | After rollover when level 2 applies | behind:date | 6 hours | high |
| urgent | When a deadline's slack falls under the level 3 threshold | urgent:itemId:date | 3 hours | high |
| weekly\_review \[LATER\] | Weekly | weekly:week | 12 hours | normal |

### 14.2 Rebuild

After every plan commit, `notifications.rebuild` compares the notifications the new plan **should** have with those already pending. It cancels pending ones that no longer apply, inserts new ones, and leaves sent ones alone. The dedupe key plus the partial unique index make the rebuild idempotent.

### 14.3 Dispatch

1. Claim up to 100 due rows with `FOR UPDATE SKIP LOCKED` and mark them `sending`.
2. **Re-validate** each one against current data: the entry still planned and not done, the item still open, the user still has the device. Otherwise mark `suppressed`.
3. If `hold_pings_during_sleep` is on and the user is inside a sleep block, defer non-urgent items until the user wakes. Level 3 is never deferred.
4. Send through Web Push with the stored TTL and urgency.
5. On success mark `sent`. A 404 or 410 revokes that device. Rate limits and server errors retry with backoff up to a maximum, then mark `failed` and count it for alerting.

### 14.4 Escalation levels

| Level | Meaning | Condition (tunable) |
| --- | --- | --- |
| 0 | Nudge | A finish-by is near |
| 1 | Reminder | The finish-by passed and the entry is open |
| 2 | Falling behind | Missed and overflow effort over 3 days exceeds 25% of one average day's capacity |
| 3 | Urgent | A deadline's slack is under 1 day, or the plan can no longer fit it |

Every level 2 and 3 message includes the consequence, built from planner facts (for example the item and how many hours are at risk).

### 14.5 Payload and actions

```json
{ "title": "Chemistry due in 45 min", "body": "Ch. 4, about 2.5 h planned",
  "tag": "entry:<id>", "data": { "url": "/today", "entryId": "<id>" },
  "actions": [ { "action": "done", "title": "Done" },
               { "action": "more_time", "title": "Need more time" } ] }
```

The `tag` lets a newer message for the same entry replace the older one. `POST /v1/notifications/:id/action` handles the buttons: `done` builds and auto-applies an `item.progress` change set, and `more_time` returns a link that opens chat with the task pre-filled. Typed replies from the notification are not possible on the web, so they are not offered.

### 14.6 Measures

Punctuality (time from `scheduled_for` to `sent_at`), failure rate by push service response, revoked-device rate, and suppression reasons are all recorded and dashboarded.

## 15. Integrations and learning \[V1.5\]

### 15.1 Google Calendar (read-only first)

- **Mapping**

| Google event | Result |
| --- | --- |
| Timed event | Fixed item, `items.feed` says where it comes from |
| All-day event | Event item on that date |
| Cancelled | The fixed item is archived |
| Declined by the user | Skipped |
| Marked free (transparent) | Skipped by default, configurable |

- **The way in** (D50, `packages/core/src/calendar.ts`). The user pastes the "secret address in iCal format" once. It lies encrypted in `users.calendar`. The timer looks every three hours (`system.due_calendars`). Only addresses of the form `https://calendar.google.com/calendar/ical/.../private-.../basic.ics` are opened, no redirects, 8 MB at most.
- **What comes out** (`appointmentsOf` in `packages/reader`). A plain weekly thing is one item. With an exception in the next 60 days, and for every other rhythm, each time is an item of its own. `items.feed` holds where it comes from. All-day things marked free are shown but take no time.
- **One change set** for each look that found something, with `proposed_by = 'calendar'`. The undo of the user goes past it.
- **Read-only rule.** Name and time cannot be changed in the app. Folder, note and picture can. What the user leaves out here stays out.
- **When the address stops working,** Settings says so. What came from it stays until the user disconnects.

### 15.2 Effort learning

Built in Phase 10 (slice 10.1), smaller than first planned: no own table and no nightly job. Every guess of the app keeps its first value (`items.first_guess`). What became of it (corrected, agreed to, done, or "it took" on the page of a done thing, `item.took`) is the signal, not a stopwatch. `paceOf` in `packages/domain/src/pace.ts` makes one factor for each area with three things or more, and one for everything together: `exp(EMA(ln ratio))`, shrunk toward 1.0 by `n / (n + 5)`, between 0.5 and 2.5. It is worked out when it is needed, so an undo is forgotten too.

The factor changes **only new guesses of the app**, in letters, in the chat and in the form. A number the user said is never changed, and neither the AI nor the planner knows the factor. Missed things do not count: being late is not the same as being slow. The numbers are a start, to be tuned on real days.

### 15.3 Habit drift

The system records the time of the last tick on each day. Tick times show when the user is active, not when they sleep, so drift detection is only a **suggestion generator**. If the median last-active time is at least 60 minutes past the routine's sleep start for 10 days, the app asks in chat whether to update the routine. A confirmed answer becomes a `routine.blocks.set` change set. The routine is never changed silently.

### 15.4 Forwarding from WhatsApp (D49)

`packages/core/src/whatsapp.ts`. Meta calls `GET /internal/whatsapp` once with a word we chose, and then `POST /internal/whatsapp` for every message, signed with the app secret (`X-Hub-Signature-256`, checked over the bytes as they came). We answer 200 only when the message is stored. Otherwise Meta tries again for up to seven days, so a sleeping server loses nothing.

- **Who is it?** Settings makes a sentence, sealed with `DATA_KEY`, that names the user and counts for 15 minutes. When it comes back from WhatsApp, the sender's ID (`from_user_id`) is kept in `auth_identities` with the provider `whatsapp`. Messages of anybody else are dropped and only counted.
- **What happens to it?** `inbox.pass` puts words that come within 20 seconds into one letter, and the timer reads it. A photo or file leaves one letter that says to use Share. Logs hold only counts.
- **Copied messages** (`[30/12, 10:05 am] Mum: …`): `copied` in `packages/domain` takes the clocks away and remembers the day of each message, so "tomorrow" counts from there.

### 15.5 The weather outside (WEA-1, D53)

- `packages/core/src/weather.ts`. The city is `users.city` (name and a point rounded to 0.1 degrees), set with the operation `city.set`. Its opposite is the city before.
- `GET /v1/weather` asks Open-Meteo at most once an hour for each place, and only when the app is open. The answer is kept in memory. No answer means the usual fine rain, and five minutes of quiet.
- `POST /v1/weather/places` looks for a city. A POST, so the name is in no address and in no log.
- `skyOf` in `packages/domain` turns the numbers into rain, snow, clouds, fog and the season. The stage only draws them. The planner knows nothing about it.

### 15.6 Some days away (REC-1)

- Every visit moves `sessions.last_seen_at`. When the newest one of all devices is more than two days old, `identity.ts` writes both moments to `users.away` (last seen, back again) before it moves on. Nothing else is stored.
- `goneNow` in `planning.ts` decides if it is still news: at least two whole days between, for three days, and until the user says "I have seen it" (`hint.seen`, `away`).
- `goneOf` in `packages/core/src/gone.ts` counts everything fresh from the plan (`GET /v1/gone`). Without an absence it answers for the last seven days, so the page `/missed` and "what did I miss?" in the chat always work.

### 15.7 Later

Two-way calendar sync needs the write scope and conflict rules. Voice input is a client capability that arrives as ordinary chat text.

## 16. Security architecture

### 16.1 Threat model

| Threat | Example | Control |
| --- | --- | --- |
| Account takeover | Stolen session cookie | HttpOnly Secure cookies, hashed session tokens, expiry, revocation, new-device logging |
| Cross-user access | A bug returns another user's rows | RLS on every table, per-transaction user context, non-bypass application role, tests that attempt cross-user reads |
| Prompt injection | A PDF says to delete all tasks | No tools in extraction, external text as data, confirmation for external-origin creates, policy engine independent of the model |
| Data exfiltration through the model | Model output leaks other data | The model sees only the acting user's data, outputs are validated, no outbound actions exist |
| Strangers finding the address | Scripted sign-ins or floods | Email allow-list, rate limits, size limits, daily AI limit |
| Fake timer calls | Someone calls `/internal/tick` | Secret header compared in constant time, and the handler is harmless if repeated |
| Secret leakage | Keys in logs or the repository | Secret store, log redaction, secret scanning in CI |
| Supply chain | A malicious dependency | Lockfile, dependency audit, update review, minimal dependencies in the planner |
| Push hijack | A forged subscription | Subscriptions are created only under a session and tied to that user |
| Data loss | A mistake or a bad migration | Daily encrypted backup, an extra backup before every migration, reviewed migrations, a rehearsed restore |

### 16.2 Data protection

| Data | Protection |
| --- | --- |
| In transit | TLS 1.2 or newer, HSTS |
| At rest | Provider disk encryption for the database, storage and backups |
| Google tokens, push keys | Field-level AES-256-GCM, with the key outside the database and rotation supported |
| Sessions | Only a hash is stored |
| Uploaded files | Private bucket, short-lived signed URLs, optional deletion after extraction |
| Medical or sensitive reasons | Not stored. Only the effect on capacity is kept. |

### 16.3 Request hardening

- All input passes Zod validation with body size limits. Unknown fields are rejected.
- The web app and API share one origin, so CORS stays off. Standard security headers and a content security policy that allows WebGL workers and local 3D assets are set.
- The backend never fetches a URL on a user's behalf in V1, also not the links in folders, which removes server-side request forgery risk.
- Uploads are type-checked by content, size-limited, and never executed or rendered by the server.

### 16.4 Privacy

| Data held | Purpose | Retention | Deletion |
| --- | --- | --- | --- |
| Account, settings, routine | Operate the product | While the account exists | With account deletion |
| Items, plan, change sets, messages | Planning, undo, history | While the account exists | With account deletion or user action |
| Files and extracted text | Extraction, estimates, folders | Until the user removes them from the folder, otherwise deleted after reading | With account deletion or user action |
| LLM call metadata | Debugging and cost control | 90 days | Automatic |
| Notes from "This was wrong" | To repair the planner and the chat | 90 days | Automatic, or by the user after copying |
| Audit log | Accountability | 1 year | With account deletion |

The user can export everything and delete everything. Recheck the AI provider's data terms before first real use (`08-free-setup.md`).

## 17. Observability and operations

### 17.1 Logging, metrics, tracing

- **Logs.** Structured JSON with timestamp, level, `traceId`, hashed user id, module, route, duration and error code. No message text, no file contents, no tokens.
- **Errors.** Sentry's free plan, with personal data removed before sending.
- **Health page.** Settings shows: last tick, last backup, how many messages came on time, the size of the database (red over 400 MB), and the questions to the AI today. This replaces dashboards. Failed jobs stand in Render's log.

### 17.2 Service objectives and alerts

One user does not need a pager. The app sends **you** a push notification when something it cannot fix by itself happens:

| Alert | Condition |
| --- | --- |
| Reminders were late | More than 3 minutes between two ticks while something was due. Sent once, after recovery. |
| Push failing | 3 failures in a row for a device |
| Job gave up | Any new dead letter |
| Backup missing | No backup for 48 hours |
| Database filling up | Over 400 MB of the 500 MB |

### 17.3 Runbooks

The steps in simple words, for the user: `09-when-something-breaks.md`.

| Situation | First steps |
| --- | --- |
| Notifications not arriving | Check the last tick on the health page, then the cron history in Supabase, then dispatch logs, then push responses by status code, then the device's subscription state |
| Plans look wrong | Open the plan version for the user, read the diff and reason codes, reproduce with the stored input and planner version |
| Model outage | Confirm degraded mode is active, check provider status, watch the extraction backlog, communicate to the user if long |
| Bad migration | Stop the rollout, roll back the application version (expand-then-contract keeps it compatible), then fix forward |
| Suspected data exposure | End all sessions, change every key, read the audit log |
| App is asleep or slow to open | Check Render's status and its remaining free hours, then the cron job |
| Database paused | Restore it from the Supabase dashboard, then find out why the tick stopped |

## 18. Reliability and recovery

| Failure | Effect | Mitigation |
| --- | --- | --- |
| Server restart or sleep | Short delay | The minute tick wakes it, clients retry, idempotency keys make retries safe, rollover catches up in order |
| Database failure | Outage | Restore from the last daily backup, clients show the cached plan |
| Object storage failure | Uploads and files unavailable | Retry, the rest of the app keeps working |
| Model provider outage | No AI features | Degraded mode (section 11.8) |
| Push service outage | No push | Retries, the in-app plan is the fallback |
| Bad deploy | Errors | Health check, one-click rollback in Render |
| Corrupt plan state | Wrong plan | Restore from snapshot or replan from items, which are the source of truth |

- **Traffic.** The free host allows 5 GB out a month and switches the app off above that. See the rules in `08-free-setup.md`, section 2.
- **Backups and recovery.** A GitHub Actions job in the private repository makes one encrypted dump a day and keeps 14. In the worst case one day of changes is lost. A restore is rehearsed before the app is used for real.
- **Source of truth.** Items, routine and fixed events are the truth. The plan is derived and can always be rebuilt.
- **Integrity check (nightly).** Looks for entries pointing at archived items, plan sequence gaps, notifications for deleted entries, and stuck jobs, and alerts on any finding.
- **Deploys.** Back up, run migrations (expand-then-contract), then deploy. The health check must pass.

## 19. Testing and delivery

### 19.1 Test layers

| Layer | Scope |
| --- | --- |
| Unit | Pure functions in domain, planner and notify |
| Planner property tests | No entry outside a waking window or on a fixed item, no day over capacity except flagged overflow, every open item meets the no-drop rule, an unchanged input returns an identical plan, undo restores the exact plan |
| Golden scenarios | The PRD examples (exam timetable, fishing event, missed task, everything-is-a-deadline) with fixed expected outputs |
| Integration | Real Postgres in a container: RLS (including attempted cross-user access), change-set apply and undo, idempotency, advisory locks, job handlers |
| Contract | Responses checked against the generated OpenAPI document |
| LLM evaluation | The labeled set from section 11.10, run on prompt or model change |
| Notification simulation | A fake clock drives the worker through days to test timing, dedupe and escalation |
| Speed | One user with 300 open items: replan and open Today within the targets |
| End to end | A run with a real Android phone for push, share and 3D |

### 19.2 Pipeline

1. On every pull request: lint, type check, unit, property and golden tests, integration tests, OpenAPI contract check, secret scan, dependency audit.
2. On merge to `main`: the same checks again, then a deploy that you start by hand.
3. Before a prompt or model change: the evaluation set, spread over the free daily limit.
4. Release: the checklist below.

**Release checklist.** Backup made, migrations reviewed, planner golden tests green, evaluation thresholds met with zero unconfirmed large changes, rollback known, a real phone received a push.

**Feature flags.** The `feature_flags` table gates V1.5 modules (calendar, learning) so they can ship dark and be enabled per user.

## 20. Capacity and cost

| Driver | Estimate or approach |
| --- | --- |
| Live plan rows | Up to about 2,000 `plan_entries` |
| Snapshot size | Tens to a few hundred KB per snapshot, compressed by Postgres. Retention is refined to the **last 50 snapshots per user** (diffs are kept for 30 days), which supersedes the 30-day snapshot rule in section 6. |
| Memory | The free server has 512 MB. Keep the server under 350 MB, and never load whole files into memory. |
| AI calls | About 100 requests a day for each model. Code handles simple commands first, and templates write the summaries. |
| Download size | 3D files are cached by the service worker after the first load, so they do not use up the host's free traffic. |
| Storage | Uploaded files dominate. Limits per file, deleting after reading, and the shown use of the free 1 GB keep this bounded. |

Everything must stay inside the free plans in `08-free-setup.md`. If one of them runs short, tell the user and use the second choice listed there. Never add a paid plan or a card without a clear yes.

## 21. Release mapping and build sequence

| Module | V1 | V1.5 | Later |
| --- | --- | --- | --- |
| identity | Google sign-in, sessions, devices, deletion, export |  | Additional sign-in methods |
| routine | Setup form, weekday and weekend, exceptions, stretch | More day types, drift-confirmed updates |  |
| taxonomy | Categories with proposed ranking, areas, notes, files | Richer project status |  |
| items | All item types, progress, estimates | Calendar-managed items |  |
| inbox | Text, PDF, image, share target, review, timetable | Smarter long-document handling |  |
| planning and planner | Full pipeline, overload report, stability, reasons | Estimate factors applied | Stretch cap, trend-aware planning |
| changesets | Full engine, policy, undo | Multi-step undo |  |
| chat and llm | Tools, streaming, context, degraded mode, evaluation | Richer clarifying questions | Voice (client side) |
| notifications | Full set with escalation and actions |  | Weekly review |
| scheduling | All V1 jobs | Calendar sync, learning jobs |  |
| calendar |  | Read-only import | Two-way sync |
| learning | Stores corrections | Factors and drift suggestions |  |
| audit and ops | Logs, metrics, alerts, flags |  |  |

The build order is in `05-phase-plan.md` and the phase files.

## 22. Decision log and open questions

### Decisions

| ID | Decision | Alternatives considered | Reason |
| --- | --- | --- | --- |
| B1 | Modular monolith, one process | Microservices, separate worker | One builder, one user, one free server |
| B2 | Deterministic planner package | LLM scheduling, solver library | Testable, explainable, fast. A solver stays an option. |
| B3 | All mutations as change sets | Direct writes with ad hoc undo | One mechanism for confirm, undo, audit |
| B4 | Policy engine on plan diffs | Let the model decide when to confirm | Predictable and testable |
| B5 | PostgreSQL for data and queue (pg-boss) | Redis plus a separate queue | One dependency fewer |
| B6 | Plain Postgres RLS with a per-transaction user setting | Provider-specific policies | Portable |
| B7 | Standalone Fastify API | Next.js route handlers | Backend independent of frontend |
| B8 | API-owned Google OIDC and server sessions | Third-party auth service | Fewer moving parts, tokens already needed |
| B9 | Plan is derived, items are truth | Persist the plan as truth | Rebuildable, simpler recovery |
| B10 | No medical reasons stored | Store the stated reason | Privacy by minimization |
| B11 | Notification buttons, not typed replies | Typed inline reply | The web platform does not support it |
| B12 | Snapshot undo plus inverse operations | Recompute only | Exact restoration of the prior plan |

### Open questions

1. **Hosting.** Decided: free plans only, Render plus Supabase (D21, D22).
2. **Sign-in policy.** Decided: allow-list only for the prototype (D2).
3. **Raw file retention.** Decided: delete after extraction, keep what lies in a folder, one setting keeps everything (D12, D30).
4. **Sleep hold default** Decided: on by default for non-urgent pings, urgent never held (D10).
5. **Time zone travel.** Decided: one time zone per user in V1 (D8).
6. **Region and data residency.** Decided: put the server and the database in the same region, the nearest one that both free plans offer (D3).
7. **Notification buttons** instead of typed reply (D11): accepted, and PRD requirement CHT-7 is amended.
8. **Planner quality gate.** Decided: the Planner Specification examples must pass, plus PRD success criteria 1, 2 and 5 in real use (D7).
