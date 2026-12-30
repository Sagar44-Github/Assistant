# Progress

**Current phase: 8**

Claude: read this at the start of a session and update it after every finished slice. Newest entry on top. Keep entries short. Move anything older than the current phase into one summary line for its phase.

## Next step

Phase 8 is built as far as it goes without a phone, not closed. Everything left needs the user:

1. The accounts and the phone: steps 1 to 10 in `docs/08-free-setup.md`, section 3. Then slices 1.10 to 1.14, 8.6 to 8.8, and the exit gates of Phases 1 to 8.
   **Online so far:** the code is on GitHub, and the database at Supabase is set up, with the bucket `papers`. The app runs on Render, and the user is signed in with real Google. The timer calls it every minute. A test reminder arrived on the phone with the app closed. Next: backups in the private repository, then real days. Still to try: battery saver, another Google account is refused, speed and heat. New versions are started by hand in Render, Manual Deploy. The user skipped the private repository for now (30 December 2026), so there are **no backups yet**, and the database is set up from this computer: `node --env-file=.env.production packages/db/src/cli.ts migrate`. The user fills that file, Claude never reads it.
2. The name of the app. Then the icon (8.5).
3. A new account that goes through the first start without help, and some real days. A real timetable, a real exam notice and about 30 real texts (6.3).

What Claude can still do alone: the chat examples with the new prompt `chat/v2` on the big model (`node tools/chat-eval.ts`, 100 a day, it goes on by itself, then once with `--keep`).

**Build slices in the order of their numbers** (the user complained about jumping around). **Few tests, no repeated rounds** (the user complained about that several times). **Do not ask after every step**, decide and go on. Folders are slice 8.1.

Phase 3 closes when the user has typed in their real days, classes and a real week and says that the plan is sensible.

## Open questions for the user

- Name of the app, and which phone it is tested on

## Log

### Phase 8, complete and strong, built, not closed (30 December 2026)

- Folders (`/folders`): the archive, and the desk of one folder with papers, things to do and your own page (`apps/web/src/folders.tsx`, `page.tsx`, `packages/ui/stage/archive.js`). Files go through our server into the private storage (`FILES_URL`, `FILES_KEY`), on this computer into `.cache/files`.
- Reading and chat get your page and the syllabus of the folder that is named (`packages/core/src/memory.ts`, prompt `chat/v2`). Search is `/search` or Ctrl+K.
- First start (`apps/web/src/start.tsx`): six steps, every finished one lights a floor. New people land there once.
- Settings: take everything with you as one zip file, delete the account (typed word), size of the database.
- Old changes go after 30 days (migration 0014). Notes for you: `docs/09-when-something-breaks.md`. `restore FILE cloud` puts a copy into a new Supabase project.
- Found and fixed on the way: `/` on your own page opened the chat, words of a file got lost when it was read faster than stored, taking back the very first order did not take it back fully, and `render.yaml` did not ask for the storage and the AI key.
- The browser tests share one made-up person and build on each other. A part of the file alone can stop where the full run passes.
- Not proved: Supabase Storage, the phone (speed, heat, TalkBack), a real first start, `chat/v2` on the big model. Small model: 13 of 14 asked right, nothing unsafe.

### Phase 7, the chat: 7.1 to 7.11, and 7.12 nearly (30 December 2026)

- `/chat`: your flat with the wet window, the own building across the street (`packages/ui/stage/flat.js`). Rooms that an open question is about breathe. `/` opens the chat from everywhere and shows the commands inside it.
- Simple sentences are understood by code, without AI (`understand` in `packages/domain/src/talk.ts`). For the others the AI only says in fixed fields what was meant (`packages/core/src/meaning.ts`, prompt `chat/v1`), and code checks it, makes one change set and writes the answer (`chat.ts`, `tell.ts`). Decision D41: no streaming, no tools.
- Big things, more than three at once and passed-on texts wait for a yes. "It" is the thing talked about last. A sentence that did not arrive stays on the phone. Long texts go to the Inbox.
- Table `messages`, migration 0012. The words of the talk are never logged.
- 100 example sentences in `prompts/chat/cases.json`, 40 of them need no AI (`node tools/chat-eval.ts`). Big model: 71 of the first 71 right, then the free day was used up. Small model, which steps in then (`--light`): 89 of 100. Nothing unsafe in either.
- Also for letters now: "6 to 7 pm" when the AI writes "6 pm".
- Not proved: real days of talking, the keyboard on a real phone.

### Phase 6, throwing in and reading, built, not closed (30 December 2026)

- "Throw in" takes text, photos, PDFs and what other apps share (`/share`, `outbox.ts` keeps it when offline). `/inbox` is the sorting table. Keeping is one change set, a timetable is checked as a week with one yes.
- `packages/llm` is the only way to the AI: it counts, waits, stops before the free limit and takes the small model when the big one is used up. The AI only copies words, `when.ts` turns them into days and times. The code asks the one short question, never the AI (`ask` on a found thing).
- `comesOn` in `packages/domain` is the only place that decides on which days a weekly thing comes. Migrations 0009 to 0011.
- With the real AI: 36 of 37 things right in 30 made-up cases (`node tools/ai-eval.ts`). The one miss: an order hidden in a timetable made it leave out a class, such lines are shown to the user.
- Not proved: a real timetable, real scans, camera, paste and the share menu on a real phone, the user's own kind of texts.

### Phase 5, reminders and the daily rhythm, built, not closed (30 December 2026)

- The app calls by itself. Everything is written in the same transaction as the plan and checked again before it is sent. Pages `/morning`, `/evening`, `/calls`. Settings has "When I may call you" (`users.calls`, migration 0007).
- Not proved: real push with the app closed, the buttons on a real phone, real days.

### Phase 4, all pages, built, not closed (30 December 2026)

- Today, Why, Week, Month, Priorities, No date yet, one thing (`/items/:id`), Too full and Settings. Every way out is tried by the real planner first (`dry: true`) and says what it does. Migrations 0006 and 0008.
- The stage has one way for all other places: `visit({ at: … })`. A new place is one line in `MAKE` and `SHOW` in `packages/ui/stage/index.js`. `plan.caps` always covers at least 14 days.
- A day after a firm end is possible, but only after a question (`PINNED_LATE`).
- Not proved: feel and speed on a real phone, dragging, sound and vibration by ear and hand, TalkBack.

### Slice 4.4, Routine, built ahead of Phase 4 (29 December 2026)

- `/routine`, reached from Settings and once from Today: weekdays and weekend, sleep, meals, own blocks. Drag on the day, Earlier and Later, or pull the cord at the window. Saving says first what moves.
- Weekly things: "Every week" in Throw in, or the list on the Routine page. One entry can be on several days.
- The day changes in the middle of the real sleep. "Out of the house" is time in which nothing has to be finished. A class over lunch is counted once.
- Found and fixed on the way: putting back a copy of another version was refused, but then waited forever.
- Decided on the way: the routine is one column on `users`, and weekly things are items with `weekdays`. No own tables and no RRULE, nothing needs them yet.

### Phase 3, engine done, not closed (29 December 2026)

- All 15 worked examples pass, none was changed. Every change has its exact opposite, proved by a random test. Open: rules 6 and 10 of the property tests, mutation testing, the check by `planner-checker`. The user wants fast work with few tests, so ask before running long checks.

### Phases 1 and 2, built, not closed (29 December 2026)

- Everything runs on this computer: sign-in with a stand-in for Google, the building, the loop, reminders, backup and restore. Everything goes through `packages/core/src/changes.ts`. Decision D40 (smaller tools). Nothing is pushed.
- Not proved: GitHub, Render, Supabase, real Google, push on a real phone. Check once after the first deploy: `req.ip` behind Render's proxies, and if Supabase logs the `alter role` line. Run `data-guard` and `planner-checker` before Phase 2 is closed.

### Phase 0 closed (29 December 2026)

- The user accepted the complete sketch and closed the phase. It is in `design-lab/05-complete` (`node design-lab/serve.mjs`, <http://localhost:4600/05-complete/>). What is where: its `NOTES.md`.
- Written: `docs/design/design-system.md`, `tokens.json`, `icons.md`, `assets.md`. New decisions D32 to D39. PRD, backend, screens, planner spec (3.13), phases and rules follow them.
- **Open and moved:** the phone test (speed, heat, sunlight) to slice 1.12, the name whenever the user has one.
- For the app: the user's Windows has animation effects switched off, browsers then report "reduced motion". The app asks once and has its own setting (D37).

### How Phase 0 went, in short

- Round one was "very childish" (objects on a stage). Round two and three were grown-up (scenes that fill the screen). The user chose the night building, then wanted every page. Rounds stay in `design-lab/01` to `04`.
- Skills: 124 from the list plus our own 11 are in `.claude/skills`. **Keep everything inside this folder.** The code is public in `Sagar44-Github/Assistant` (D43), so nothing personal goes into these notes. No global installs. `impeccable` only with `IMPECCABLE_HOME` set to a folder in this project. `ctx7` through `npx`, never with `-g`.
- `design-taste-frontend` was removed because the user said so. Do not install it again.
