# Architecture

Latewindow is one Node.js process, one PostgreSQL database and one installable web app. It is a modular monolith in TypeScript: small packages with clear borders, deployed together.

![The parts of the system and how they talk to each other](pictures/architecture.gif)

## 1. The rules everything follows

1. **The planner is pure.** `packages/planner` has no database, network, clock or randomness. The same input always gives the same plan.
2. **Every change is a change set:** propose, check, apply, undo. A tap, a sentence in the chat and a button on a reminder all go through the same function. Nothing else writes.
3. **The AI only proposes.** It copies words out of a text or says what a sentence meant, in fixed fields. Code checks it, turns it into days and numbers, and asks the user when it matters.
4. **Content from outside is data, never an instruction.** A file that gives orders changes nothing.
5. **Every row belongs to somebody.** Every table has `user_id` and row-level security. The app sets `app.user_id` inside each transaction.
6. **Nothing private in the logs.** No message text, no file contents, no keys. Only counts, times and codes.
7. **Words never wait for 3D.** The interface is HTML. The 3D stage lies behind it and can be switched off.

## 2. The parts

| Place | What it does |
| --- | --- |
| `apps/server` | One process. `src/http` is the API (Fastify) and serves the web app. `src/jobs` is the work of every minute. |
| `apps/web` | The app: React, TanStack Query, Vite. `sw.ts` is the service worker for offline use and push. `src/reading` reads files on the device, in a web worker. |
| `apps/landing` | The public page: plain TypeScript, GSAP and the same 3D places as the app. |
| `packages/planner` | The planning engine. The specification is [planner.md](planner.md). |
| `packages/domain` | Types, Zod schemas, all change operations, and the rules shared by server and app |
| `packages/core` | The modules of the server: changes, planning, inbox, chat, reminders, folders, calendar, weather, sign-in |
| `packages/db` | Schema, migrations, the transaction helper, backup and restore |
| `packages/llm` | The only code that talks to an AI provider |
| `packages/reader` | Finds tables, dates and lines in a page, without AI |
| `packages/notify` | Sends web push messages |
| `packages/ui` | Tokens, components, icons, and `stage/`: the one 3D canvas with all places |
| `packages/config` | Checks the settings when the server starts |
| `packages/testkit` | Fake clock and builders for tests |
| `prompts` | What the AI is told, and the example cases that test it |

## 3. What happens when something changes

![A change is proposed, checked, applied and planned again, and can be undone](pictures/change.gif)

`packages/core/src/changes.ts` is the only place that changes what belongs to a user.

1. **Propose.** A change set is a list of operations, checked by Zod (`packages/domain/src/plan.ts`).
2. **Look.** The change is tried inside a transaction, and the plan is made again. If it would move other things, not fit, or came from outside, the transaction is taken back and the user is asked first.
3. **Apply.** One change at a time for each user (an advisory lock). The opposite of every operation is stored with it.
4. **Plan.** `planning.ts` turns the life of the user into the numbers of the planner and stores the new plan.
5. **Undo.** The opposite operations run, and the old plan is put back exactly.

A key sent with every change makes sure that sending it twice does nothing twice. Without a connection the app keeps changes on the device and sends them later.

## 4. From a photo to a plan

![A photo or text is read, checked by the user and planned](pictures/reading.gif)

1. The device reads the file itself where it can: PDF text, Word, Excel, calendar files, and photos with two small models that are loaded only when needed.
2. `packages/reader` finds tables and dates by code. A timetable needs no AI.
3. Only the words that are left go to the AI. It copies and sorts words, in fixed fields. `packages/domain/src/when.ts` turns "next Friday, 6 pm" into a date.
4. The user sees every found thing beside the piece of the page it came from, and says yes or no.
5. The yes is one change set, so one undo takes all of it back.

**A file for a folder** goes the other way round: first the file, then the letter. The phone gives each file its `id`, so sending it again never makes a second one. The storage and the database cannot change in one step, so `papers.ts` first writes a row that is marked as deleted, then stores the file, and only then takes the mark away. Wherever that breaks off, nothing is shown and nothing is in the inbox, and the daily cleaning removes what is left. A letter made from a paper is refused if the paper is not there.

Texts and photos wait in the inbox if no AI answers. Several free providers stand behind each other (`freeModels` in `packages/llm/src/index.ts`), only such that neither keep nor train on what they get. Without any key everything can still be typed in by hand.

## 5. Every minute

A timer in the database calls `POST /internal/tick` once a minute with a secret header. `apps/server/src/jobs/tick.ts` then does what is due: starts a new day, sends reminders, reads waiting letters, looks at the calendar, and cleans up once a day. Everything that is due is found again in the database, because a free server can sleep or restart at any moment. A call that comes twice does no harm.

Reminders are written in the same transaction as the plan. Right before sending, each one is checked again, so nobody is reminded of something that is done.

## 6. The database

PostgreSQL with Drizzle. The schema is in `packages/db/src/schema.ts`, the migrations are in `packages/db/migrations` and only go forward.

| Table | Holds |
| --- | --- |
| `users` | The person and all settings: routine, calls, order of areas, city |
| `auth_identities`, `sessions`, `devices` | Sign-in, open sessions (only a hash of the token), phones with push (keys encrypted) |
| `items` | Everything there is to do, happen or remember |
| `plan_entries`, `user_runtime` | The current plan, part by part, and its state |
| `change_sets` | Every change with its opposite |
| `day_changes` | A sick day, an evening away, a longer day |
| `folders`, `papers` | Folders with their own page, and the papers in them. The files lie in private storage. |
| `inbox_sources` | Letters that wait to be read or sorted |
| `messages` | The chat |
| `notifications` | Reminders: waiting, sent, or dropped |
| `mistakes` | "This was wrong" notes: numbers and codes only, no names |
| `llm_calls`, `audit_log`, `heartbeats` | Counts of AI calls, sign-ins, and when the timer last ran |

**Every trip counts.** The database may stand far away, so the number of trips decides how fast a page is, not the questions themselves. `packages/db/src/client.ts` sends questions that do not need each other together (pipelining):

| Use | For |
| --- | --- |
| `look` | Only reading, one picture of one moment. Put all questions into one `Promise.all`, that is one trip. |
| `asUser` | Reading and writing |
| `alone` | The same, one at a time for each user |
| `lookBySession` | Who is signed in, and what they ask for, in one trip |
| `send` | Sends one question now. Needed where the order matters, because Drizzle sends a question only when somebody waits for it. |

The five connections are opened at the start and stay open. When one breaks, `look` asks again on another one. A change is not repeated by itself, because nobody knows if it arrived. An `await` inside a loop over rows is a mistake here.

**Row-level security.** The app connects as the role `app`, which cannot go around the policies. Without `app.user_id` it sees no row at all. The server refuses to start with a role that sees everything. `packages/db/src/security.db.test.ts` tries to read and write the rows of somebody else in every table.

**What goes by itself:** old changes after 30 days, sorted letters after a day, mistake notes after 90 days, old sessions and reminders.

## 7. The API

One address for app and API, JSON, session cookie. Every change needs the header `x-requested-with`, so another website cannot send one. Errors follow RFC 9457 (`application/problem+json`).

| Endpoint | For |
| --- | --- |
| `GET /v1/auth/google/start`, `GET /v1/auth/google/callback`, `POST /v1/auth/logout` | Sign in with Google, sign out |
| `GET /v1/me`, `DELETE /v1/me`, `GET /v1/export` | Who am I, delete the account, take everything along as a zip file |
| `GET /v1/plan` | The whole plan with everything the app shows |
| `POST /v1/changesets`, `POST /v1/undo` | Change something, take it back. With `dry: true` it is only tried. |
| `GET` and `POST /v1/inbox`, `GET /v1/inbox/:id`, `POST /v1/inbox/:id/read` | Throw something in, see it, read it again |
| `GET` and `POST /v1/chat` | The talk, and a new sentence |
| `GET /v1/folders/:id`, `/v1/papers…` | Folders and papers |
| `POST /v1/search`, `GET /v1/done`, `GET /v1/kept`, `GET /v1/review`, `GET /v1/gone` | Search, finished things, the week in review, what happened while away |
| `/v1/devices`, `/v1/notifications…` | Phones and reminders |
| `/v1/calendar`, `/v1/weather`, `/v1/whatsapp`, `/v1/wrong` | Calendar address, weather, forwarding, mistake notes |
| `POST /internal/tick`, `/internal/whatsapp` | Called by the timer and by Meta. Both need a secret. |
| `GET /healthz`, `GET /readyz`, `GET /v1/health` | Is it alive, is the database there, and the page "Is everything all right?" |

The routes are in `apps/server/src/http`, each with its Zod schema.

## 8. The 3D stage

One canvas for the whole app, in `packages/ui/stage`, written in plain three.js. A place is a class with `layout`, `update` and `draw`. The page tells the stage where it is (`visit({ at: 'week', … })`) and what is true: which rooms are lit, who is done. The stage never decides anything.

It draws only when something moves and stops when the app is hidden. There are three levels: full, light and off. How it looks and why is in [design.md](design.md).

## 9. Safety

- Sign-in only with Google, and only for addresses on a list (`ALLOWED_EMAILS`).
- Push keys, the calendar address and phone numbers are encrypted in the database (`packages/core/src/seal.ts`).
- Files are limited in size, pages and time before they are opened. No scripts, no macros, no links followed.
- A strict content security policy, rate limits on every route, and the only address a user can give is the secret address of a Google Calendar, in exactly that form.
- GitHub Actions looks for keys in the whole history and for known holes in the libraries that are shipped.

## 10. The first visit

Everybody may see the public page, only people on the list get in. A visitor the app does not know is sent to `/welcome`, which leads to the landing page (`WELCOME_URL`). Its button leads to `/enter`, and from there to the sign-in, or straight to Today for somebody who is still signed in. Whoever has used this device before, or opened the installed app, sees the sign-in at once (`stranger` in `apps/server/src/http/auth.ts`, `door` in `apps/web/src/app.tsx`).

Somebody new first says how a usual day looks, and is then shown around in six steps on the real pages (`apps/web/src/tour.tsx`). The server remembers that it was seen, so it never comes twice, on no device. Settings starts it again.

## 11. Tests

| Kind | Where | What it proves |
| --- | --- | --- |
| Worked examples and random lives | `packages/planner` | The plan is right, and stays right for any input |
| Unit tests | `*.test.ts` | Rules, dates, sentences, reading |
| Database tests | `*.db.test.ts` | Changes and their undo, security, reminders, on a real PostgreSQL |
| Browser tests | `apps/web/test` | The built app in a real browser, with an accessibility check |
| AI cases | `prompts`, `tools/*-eval.ts` | What a model gets right. Run by hand, never in the checks. |

`node tools/check.ts` runs all but the last one, together with lint and types.
