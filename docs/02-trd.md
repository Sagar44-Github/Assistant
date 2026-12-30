# TRD: AI Personal Assistant App (working title)

Technical Requirements Document · Version 1.1 · updated 29 December 2026 · Companion to the PRD

**This is the overview only.** The exact rules live in `03-backend-architecture.md`, `04-ui-ux-spec.md` and `07-planner-spec.md`. Where they are more detailed, they win.

Release tags match the PRD: **\[V1\]** first prototype, **\[V1.5\]** right after the core works, **\[LATER\]** planned but not scheduled. Requirement IDs such as PLN-3 or CHT-1 refer to the PRD. Every technology choice below is a recommendation for the prototype and can be swapped. Where a fact depends on a provider's current limits or pricing, it is marked **verify**.

## 1. Purpose and scope

This document says how the PRD will be built: architecture, stack, data model, the planning engine, the AI layer, notifications, security and testing. It covers V1 in full and sketches the technical work for V1.5 and later so V1 does not block them.

**Out of scope here:** UI visual design, and anything the PRD lists as out of scope.

## 2. Architecture overview

```
Android PWA (React UI + service worker)
   |  chat (SSE)      |  uploads / share target      ^  push
   v                  v                              |
API service (Fastify, TypeScript)
   |-- Auth + row-level security
   |-- Inbox service  --> LLM gateway (free AI, D23) --> candidate items
   |-- Chat service   --> LLM service (tool calls) --> change-set proposals
   |-- Change-set service (validate, policy check, apply, undo)
   |-- Planner engine (pure TypeScript, deterministic)
   v
PostgreSQL (items, plan, change sets, routine, notifications) + private file storage
   ^
Worker (job queue, same process as the API): notification dispatch, day rollover, replans, V1.5 jobs
```

### Design principles

1. **The planner is deterministic code.** The AI model never writes the schedule. It reads messy input, estimates effort, maps chat to actions and phrases explanations.
2. **The plan is derived state.** Items, routine, fixed events and progress go in, a plan comes out. A replan is a recomputation, with a bias toward changing as little as possible.
3. **One door for changes.** Every mutation is a change set. That single path gives confirm-before-big-changes (TRU-1), undo (TRU-2), one-line summaries (TRU-3) and an audit trail.
4. **External content is untrusted data.** PDFs, images and forwarded messages never get to trigger actions on their own.
5. **Facts come from the system, words from the model.** Numbers and dates in any message come from the planner or database. The model only phrases them.
6. **Single user first, multi-tenant safe.** Every table carries a user\_id and is protected by row-level security from day one.

## 3. Technology stack

| Layer | Choice | Why | Alternatives |
| --- | --- | --- | --- |
| Frontend | Vite and React with TypeScript and Tailwind, as an installable single-page PWA | The whole app is behind sign-in, so server rendering adds nothing | Next.js, SvelteKit |
| Client data | TanStack Query, IndexedDB cache for the today view | Fast views, readable offline | SWR |
| Backend | A Fastify API and a job worker that run in **one Node process** (`apps/server`), in a pnpm monorepo with shared packages (planner, schemas) | The planner and schemas are shared by API, worker and tests | Next.js route handlers |
| Database | PostgreSQL on Supabase's free plan, Drizzle ORM, Zod for validation | Relational fits plans and constraints, JSONB for flexible payloads | SQLite for a local-only prototype |
| Auth | Google sign-in owned by the API, with server-side sessions and an email allow-list for the prototype | Needed later for Calendar anyway | Email magic links |
| Files | Private object storage with signed URLs | Uploaded PDFs and images are personal | Local disk for a dev prototype |
| LLM | Several free plans in a fixed order (OpenRouter, Groq, Cloudflare) through one OpenAI-compatible adapter. The list is `freeModels` in `packages/llm` (`08-free-setup.md`, section 4). | Free, does not keep personal data by default, reads text and images, supports tools | The Claude API, if paying ever becomes acceptable. It needs only a new adapter. |
| Push | Web Push with VAPID keys, the web-push library, service worker | Works on Android Chrome without an app store | Firebase Cloud Messaging directly |
| Jobs | pg-boss (queue on Postgres) in the worker | No extra infrastructure | BullMQ with Redis |
| Hosting | One free Render web service running the API and the worker, plus Supabase for the database and files. Supabase Cron calls `/internal/tick` every minute. | Free. The minute call sends due reminders and also stops the free server from going to sleep. | Oracle Cloud's Always Free server (needs a card) |
| 3D and motion | Plain three.js 0.188.0, own places and people made in code, CSS for the interface | Exists and is approved in `design-lab/05-complete` (D33, D34) | React Three Fiber, GSAP and Motion if a slice ever needs them |
| Quality | Vitest, fast-check, Playwright, structured logs, Sentry's free plan | Property tests suit a planner | Jest |

## 4. Key technical decisions

| Decision | Choice | Reason |
| --- | --- | --- |
| Who schedules | Deterministic planner, LLM excluded | Consistent, testable, explainable. LLMs are unreliable at scheduling arithmetic. |
| How changes happen | Change sets with inverse operations | Gives confirm, undo, audit and summaries with one mechanism |
| What the LLM can do in chat | Propose change sets through tools. It cannot write to the database directly. | Limits the damage of a misunderstanding |
| When a change needs confirmation | Policy engine on the resulting plan diff, not on the LLM's opinion | Predictable and testable |
| Day boundary | The user's waking day, not midnight | Someone who sleeps at 3 AM still has a "today" at 1 AM |
| Effort learning | Learned from corrections and outcomes, not a stopwatch | The PRD says the app does not track minutes |
| Medical detail | Store "low capacity from X to Y", never the reason | Privacy: the plan needs the effect, not the diagnosis |

## 5. Data model

All tables have id, user\_id, created\_at and updated\_at. Times are stored as UTC timestamps. Dates that mean a day for the user are stored as plain dates in the user's time zone.

| Table | Key fields | Notes |
| --- | --- | --- |
| users | email, timezone | Time zone is per user and changeable |
| routine\_blocks | day\_type (weekday, weekend, later: class day, exam week), kind (sleep, meal, gym, commute, other), start, end, movable | Setup form output. Sleep and wake define the waking window. |
| routine\_exceptions | start\_date, end\_date, kind (low\_capacity, holiday, exam\_week), capacity\_multiplier, ease\_in\_days | Temporary changes that never overwrite the baseline (RTN-6) |
| categories | name, rank | App proposes the ranking, user adjusts |
| areas | name, parent\_id, category\_id, notes (markdown), sort\_key, status | Folders, also inside each other (FLD) |
| files | area\_id, kind, storage\_key or url, mime, extracted\_text, used\_note | Syllabus, timetable, material, notes and links. Kept while they lie in a folder. |
| items | area\_id, type (event, work, vague, goal, fixed), title, deadline\_at, starts\_at, ends\_at, recurrence (RRULE), effort\_est\_min, effort\_est\_source (ai, user), progress\_pct, tier\_override, status (open, done, archived), source\_id | The single table for everything the user dumps |
| plan\_entries | item\_id, plan\_date, kind (work, revision, event), planned\_min, finish\_by, status (planned, done, missed, moved), plan\_version\_id | Output of the planner, replaced on every replan |
| plan\_versions | cause, created\_at, diff (JSONB), parent\_id | One row per plan state, used for undo and explanations |
| change\_sets | proposed\_by (chat, system, ui), ops (JSONB), inverse\_ops (JSONB), status (proposed, applied, rejected, undone), summary, plan\_version\_before, plan\_version\_after | The single door for changes |
| inbox\_sources | kind (text, pdf, image, share), storage\_key, status, extracted (JSONB) | Raw dumps and what was extracted from them |
| messages | role, content, change\_set\_id | Chat history |
| effort\_corrections | item\_id, area\_id, ai\_estimate\_min, user\_estimate\_min, outcome (done\_on\_time, partial, missed) | Signal for V1.5 learning, stored from day one (EFF-3) |
| notifications | item\_id, kind, level, scheduled\_for, sent\_at, status, payload | Rebuilt from the plan after each replan |
| push\_subscriptions | endpoint, keys, user\_agent | One per installed device |
| settings | event\_reminders (default on), hold\_pings\_during\_sleep, stretch\_max\_min | Per-user switches |

## 6. Time handling

- **Waking day.** A plan day runs from wake time to the next sleep time and is labeled by the date it starts. A user who sleeps at 3 AM has a day that ends at 3 AM.
- **Capacity.** Per day: waking minutes, minus routine blocks, minus fixed items, minus event-day reductions, multiplied by any exception factor.
- **Time zone.** Stored per user. All scheduling math runs in the user's zone, with daylight-saving-safe date libraries. Travel across zones is a known edge case (section 18).
- **Recurrence.** The class timetable is stored as recurring fixed items using RRULE and expanded into the planning horizon on each run.

## 7. Planner engine

> Summary only. Build from `07-planner-spec.md`, which is exact and wins over this section.

A pure TypeScript package: no database calls and no network. It takes a snapshot and returns a plan. This makes it fast, testable and runnable on the server, the worker and in tests.

### 7.1 Inputs and outputs

**Input:** open items with remaining effort, fixed items, routine blocks and exceptions, the current plan (for stability), the clock, and configuration.

**Output:** plan entries with finish-by times, a list of overflow (work that could not be placed), a per-day load report, deadline-risk flags, and a diff against the previous plan.

### 7.2 Algorithm (V1)

1. **Horizon.** From today to the latest deadline plus a margin, capped at 60 days.
2. **Day capacity.** Computed as in section 6, then scaled by a target load factor so days are realistic but not saturated.
3. **Personal finish date.** Each work item gets a finish date before its real deadline, using a buffer that grows with effort and priority (PLN-1).
4. **Demand.** Remaining effort is split into slices of 20 to 120 minutes. If extraction found natural parts (chapters, sections) each part becomes a slice. Revision slices are reserved for the last third of the window before the personal finish date, sized as a share of total effort (PLN-2).
5. **Allocation.** Items are processed in priority order (7.3). Each slice goes to the day in its window with the lowest load ratio. Ties go to the earlier day, which builds a cushion.
6. **No-drop guarantee.** Before the main pass, every open item gets a minimum slice at a fixed cadence (default every 3 days), so lower-priority work is squeezed but never forgotten (PLN-4).
7. **Overflow.** A slice that fits no day under the load factor tries full capacity. If it still fails, it goes to the overflow list.
8. **Finish-by assignment.** See 7.4.
9. **Explain.** The diff against the previous plan is recorded with machine-readable reasons (for example task\_missed, capacity\_reduced, deadline\_moved) that the LLM later phrases.

### 7.3 Priority

Priority is a **tier first, score second**, so rules like "exams over deadlines" (PLN-7) cannot be outvoted by weights.

| Tier | Contents |
| --- | --- |
| 0 | Fixed items and events (immovable) |
| 1 | High-stakes work (exam-class items, health-ranked categories) |
| 2 | Deadline work |
| 3 | Other flexible tasks |
| 4 | Long-term goals |

Within a tier the score is:

`score = 0.40 * importance + 0.35 * urgency + 0.15 * effort_share + 0.10 * staleness`

Importance comes from the category rank and any override. Urgency is 1 / (1 + slack days). Effort share is remaining effort relative to the day's capacity. Staleness is days since last progress, capped at one week, which feeds the no-drop rule. These weights are tunable defaults, not product decisions.

### 7.4 Finish-by times

Tasks on a day are ordered with the most urgent first. Then, working **backward from the end of the waking day** (minus a wind-down margin), each task's finish-by is the previous task's finish-by minus its effort and a slack share, skipping fixed items. The result is staggered times, such as chemistry before 6 PM and the report before 9 PM, that guarantee all tasks fit if done in order, while leaving the user free to choose when to work (PLN-6).

### 7.5 Overload ladder

The planner returns the facts and options. The conversation layer presents them.

1. **Detect.** Overflow exists or a deadline is at risk. Output: shortfall in minutes per day.
2. **Stretch option.** The planner computes how much extra time each day would need, offered in 30-minute steps up to a configurable maximum (default 90), as waking earlier or staying up later.
3. **If declined.** Re-run with stretch off. Overflow moves to later days, lowest tier and lowest score first.
4. **All deadlines.** If every overflow item is tier 1 or 2 with a hard deadline, the planner flags `all_deadlines` and returns no auto-move. The chat layer asks the user which to protect and which to miss.
5. **Ledger.** Each accepted stretch is stored so a cap on consecutive stretched days can be added later (OVL-3) without a schema change.

### 7.6 Replanning and stability

Replans run after every trigger in the PRD (RPL-1). To avoid the plan jumping around, the planner penalizes moving an entry that already exists. Today's started or completed entries are frozen, and finished work is never rescheduled. Partial progress reduces remaining effort, so only the remainder is replanned (PRG-3).

### 7.7 Configuration defaults (tunable)

| Setting | Default |
| --- | --- |
| Target load factor | 0.85 |
| Revision share for exam-class items | 20% of effort |
| Minimum slice | 20 minutes |
| No-drop cadence | every 3 days per open item |
| Finish-by slack | 15% of task effort |
| Wind-down before sleep | 30 minutes |
| Planning horizon | 60 days |

### 7.8 Performance

Target: a full replan in under 500 ms for up to 300 open items over 60 days. A straightforward greedy algorithm with sorting is enough. A constraint solver is not needed for V1 and can be reconsidered if plans prove poor.

## 8. AI layer

### 8.1 Jobs given to the model

| Job | Model slot (set in config) | Output |
| --- | --- | --- |
| Extract items from text or from text pulled out of a PDF | `main` | List of candidate items with type, date, importance and parts, as validated JSON |
| Extract items from a photo or a scanned page | `vision` | Same schema |
| Classify and date a typed dump | `light` | Same schema |
| Estimate effort from area context | `main` | Minutes plus a short reason |
| Map chat to actions | `main` with tools | Change-set proposal, or a clarifying question |
| Phrase explanations and summaries | none | Plain templates filled from planner facts. No model call, so the free limit is kept for real work. |

### 8.2 Structured output

The model returns structured data through tool definitions with JSON schemas. Every response is validated with Zod. Invalid output is retried once, then surfaced as "I couldn't read that, please check". Nothing unvalidated reaches the database.

### 8.3 Chat tools

The model gets these tools, and every one only builds a proposed change set:

`mark_done`, `set_progress`, `add_item`, `update_item`, `report_disruption`, `answer_from_plan`, `undo_last`, `ask_user`.

`report_disruption` maps phrases like "I'm sick today" or "going out tonight" to a routine exception with a start, an end, a capacity effect and an ease-in length. The medical reason is not stored (section 4).

### 8.4 Context assembly

Each chat call gets a compact context: a routine summary, today and tomorrow's plan, open items due soon, relevant area notes, and the last few messages. The whole call must stay under the free plan's tokens-per-minute limit (Backend section 11.5).

### 8.5 Prompt-injection defense

- Extraction calls have **no mutating tools**. Their only output is candidate items.
- Content from PDFs, images and forwarded messages is passed as clearly marked data, never as instructions.
- Items created from external content always pass through a user confirmation screen (CAP-4).
- Chat calls contain only the user's own typed words and system-generated facts.

### 8.6 Evaluation

A labeled set of at least 100 real-style inputs (dumps, chat messages, timetable PDFs) with expected results. Measured: type classification, date accuracy, intent accuracy. Release gate: zero cases where a destructive or large change is applied without confirmation.

## 9. Ingestion pipeline

1. **Entry points.** Typed dump, file upload, Android share target. \[V1\]
2. **Store.** The raw input goes into inbox\_sources, files into private storage.
3. **Extract.** A background job calls the model with the file or text and returns candidates. The browser pulls the text out of a PDF, and turns scanned pages into images, before upload. No separate OCR service is needed.
4. **Review.** The app shows what it found ("5 exams, 21st to 28th. Confirm?"). The user confirms, edits or discards.
5. **Commit.** Confirmed candidates become a change set. The planner runs and the user sees the new plan.
6. **Vague items.** Candidates with no usable date go to the vague page and are not scheduled (VEW-3).
7. **Timetables.** A timetable upload becomes recurring fixed items. The user sees it laid out as a week to check before saving.

## 10. Chat, change sets and undo

**Flow:** message, then model proposes a change set, then the server validates and runs the planner on a copy, then the policy engine decides, then apply or ask, then summary.

**Policy defaults (tunable):** apply immediately if the operations are only mark\_done or set\_progress, the replan moves at most 2 entries, no day becomes newly over capacity, and no deadline becomes newly at risk. Otherwise show the diff and ask (TRU-1). Archiving or deleting an item always asks.

**Applying:** inside one database transaction the operations are written, the plan version is created, the inverse operations are stored and the notification schedule is rebuilt. Writes use an optimistic lock on the user's current plan version, so a stale tap cannot overwrite a newer plan.

**Undo (TRU-2):** "undo that" restores the previous plan version and applies the inverse operations of the last applied change set. Only the most recent change set can be undone in V1.

**Summary (TRU-3):** a short line built from the diff, for example "Outline moved to tomorrow before 1 PM. Tomorrow is still within your limit."

## 11. Notifications

### 11.1 Scheduling

Notifications are derived from plan entries and rebuilt after every replan. The worker checks for due notifications every minute and sends them.

| Notification | When | Release |
| --- | --- | --- |
| Morning briefing | Wake time plus 30 minutes | V1 |
| Pre-deadline nudge | Before a finish-by, by max(45 minutes, 15% of effort) | V1 |
| Event reminder | The evening before an event, on by default | V1 |
| Evening check-in | About 2 hours before sleep | V1 |
| Falling-behind warning | After day rollover when entries were missed | V1 |
| Weekly review | Weekly | LATER |

### 11.2 Escalation state machine

Level 0 is a nudge. Level 1 is a reminder at the finish-by. Level 2 is a "you're falling behind" message, sent when missed or overflow effort over a rolling 3 days exceeds a threshold. Level 3 is urgent, sent when a deadline's slack falls below a threshold. Each message includes the consequence (FAL-1). The same item and level do not repeat within a minimum gap.

### 11.3 Volume

There is no daily cap (NTF-6). Volume scales naturally because messages come from plan entries, so busy days produce more and light days fewer. A per-user setting `hold_pings_during_sleep` is available. Its default is an open PRD question.

### 11.4 Delivery

Web Push with VAPID. Each push sets a time-to-live so a stale reminder is not delivered hours late. Urgent messages use high urgency. A 404 or 410 response from the push service deletes that subscription. Failures retry with backoff.

### 11.5 Notification actions

Android Chrome supports action buttons on web notifications. V1 offers **Done** (a direct call to the API) and **Need more time** (opens chat with the task pre-filled). Standard web notifications do **not** support typing a reply inline, so CHT-7 ("answer reminders directly from the notification") is met with buttons, not free text. See section 18.

## 12. PWA specifics (Android)

- **Installability.** Web app manifest, service worker, standalone display, icons.
- **Share target.** The manifest declares a share\_target with POST and multipart form data, accepting text, URLs, PDFs and images. A server route receives the share, requires a session, saves to the inbox and redirects to the review screen. If offline, the service worker holds it.
- **Push permission.** Requested after an explicit tap, with an explanation, not on first load.
- **Offline.** The app shell is precached. Today and week views are cached in IndexedDB and readable offline. Chat and changes need a connection in V1. An outbox for offline tick-offs is V1.5.
- **iOS.** Not a V1 target. Push on iPhone requires installing to the home screen.

## 13. API surface (V1)

The full and only list is in `03-backend-architecture.md`, section 7.2. All paths start with `/v1`.

## 14. Security and privacy

- **Isolation.** Row-level security on every table, so a user can only read their own rows even if application code has a bug.
- **Files.** Private bucket, short-lived signed URLs, no public links.
- **Secrets.** API keys and VAPID private keys live in environment secrets, never in the client.
- **Data minimization.** The model receives only what a task needs. Medical reasons are not stored (section 4). Raw uploads can be deleted after extraction at the user's choice.
- **Provider terms.** Personal data may only go to an AI provider that does not train on it or keep it. Google's free Gemini plan is not allowed for personal data (D23).
- **User control.** Full export and full delete of account data.
- **Abuse limits.** Rate limits on chat and upload endpoints and a size cap on files.

## 15. Testing strategy

| Layer | Approach |
| --- | --- |
| Planner | Unit tests plus property tests. Invariants: no entry outside the waking window or on a fixed item, no day over capacity unless flagged as overflow, every open item gets its minimum slice, a replan with no changes returns the same plan. |
| Scenarios | The PRD examples (exam timetable, fishing event, a Tuesday with a missed task, everything-is-a-deadline) become golden tests with expected outputs. |
| Chat and extraction | The labeled evaluation set from 8.6, run on every prompt or model change. |
| Change sets | Apply then undo must restore the exact prior plan. Concurrency tests for the optimistic lock. |
| Notifications | A fake clock drives the worker to test timing, deduplication and escalation. |
| End to end | Playwright on an Android-sized viewport. A manual device checklist for push and share target. |

## 16. Observability, performance and cost

- **Logging.** Structured logs, Sentry for errors, and an LLM call table (prompt version, tokens, latency, validation result) to debug bad extractions.
- **Targets.** Replan under 500 ms. Chat first token under 2 seconds. A typical PDF extraction under 30 seconds with a progress indicator.
- **Cost.** Everything runs on free plans. The limits that matter are listed in `08-free-setup.md`. Ticks, simple questions and notifications never call the model.

## 17. Technical roadmap

### 17.1 Build order for V1

The build order is in `05-phase-plan.md`. The planner comes before the AI because it is the core of the product and its biggest risk.

### 17.2 Technical work for V1.5

- **Google Calendar read-only import.** OAuth with the read-only Calendar scope and incremental sync. If the app stays in Google's testing status, refresh tokens may expire after a few days, and verification may be needed for wider use (**verify**).
- **Effort learning.** A correction factor per area or category, updated from outcomes with shrinkage toward 1.0 while samples are few, fed into the estimate prompt and the planner.
- **Habit learning.** A job that computes real sleep and activity patterns from tick timestamps and detects lasting drift, then asks in chat before updating the baseline (TRU-7).
- **Richer routine.** More day types (class day, exam week) and exceptions.
- **Richer project context.** Structured status per area.
- **Offline outbox** for tick-offs.

### 17.3 Later

- **WhatsApp.** Built in Phase 10 for forwarding only (D49). The official API cannot read personal chats, so the user forwards or copies what matters.
- **Voice input** through the Android speech APIs.
- **Two-way calendar sync** with the write scope.
- **Stretch cap** as a constraint using the ledger already in the schema.
- **Weekly reviews** and sharing.

## 18. Risks and open technical questions

### Risks

- **Planner quality.** A greedy algorithm may produce plans that feel off. Mitigation: build it first, test it on real data, and keep the solver option open.
- **Wrong intent from chat.** Mitigation: tools only propose, the policy engine gates, undo exists, and an evaluation set guards releases.
- **Prompt injection through documents.** Mitigation: section 8.5.
- **Notification reliability on Android.** Battery optimization can delay web push on some phones. Mitigation: test on the real device early (Phase 1) and document the setting to allow.
- **Extraction accuracy on messy PDFs.** Mitigation: always confirm before committing.
- **Free limits.** A free plan can change or run out. Mitigation: everything outside is behind an adapter, `08-free-setup.md` lists a second choice for each service, and the app still works without AI.

### Open questions

1. **PRD CHT-7 mismatch.** Inline text reply from a notification is not possible on the web. Decided: action buttons (Done, Need more time), and the PRD requirement is amended.
2. **Hosting.** Decided: free plans only (D21, D22).
3. **Auth and users.** Decided: a single-user prototype with Google sign-in and an email allow-list.
4. **Sleep-hold default** for pings (PRD open question 1) Decided: on by default for non-urgent pings, never for urgent ones.
5. **Time zone and travel.** Decided: one time zone per user in V1, changeable in settings. Travel support comes later.
6. **Raw file retention.** Decided: delete after extraction, keep what lies in a folder (D30).

## Appendix: PRD traceability

| PRD area | Main technical components |
| --- | --- |
| Capture (CAP) | Inbox service, share target, private storage, extraction job |
| Understanding (UND) | Extraction schema, classification prompt, review screen |
| Fixed schedule (FIX) | Recurring fixed items, timetable parser, V1.5 Calendar import |
| Planner (PLN) | Planner engine, tiers and score, finish-by assignment |
| Effort (EFF) | Estimate prompt, effort\_corrections table, V1.5 learning |
| Progress and replanning (PRG, RPL) | Remaining-effort model, stability bias, plan versions |
| Overload, falling behind, sudden changes, early finish (OVL, FAL, SUD, EAR) | Overload output of the planner, routine exceptions, escalation state machine |
| Routine and memory (RTN, MEM) | routine\_blocks, routine\_exceptions, areas and files |
| Chat (CHT) | Chat service, tools, change sets |
| Notifications (NTF) | Worker, notifications table, Web Push |
| Trust rules (TRU) | Change-set policy engine, inverse operations, summaries |
