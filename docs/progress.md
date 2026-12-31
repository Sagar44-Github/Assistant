# Progress

**Current phase: 10**

Claude: read this at the start of a session and update it after every finished slice. Newest entry on top. Keep entries short. Move anything older than the current phase into one summary line for its phase.

## Next step

**All of version 1 (Phases 0 to 8) is built and online.** The phases are not closed, because what is left needs the user:

1. **Backups:** done, the first copy is made and it runs every night (slice 1.13). Still to do once: run Deploy, and open a copy of the online data on this computer (`docs/09-when-something-breaks.md`).
2. **The phone:** battery saver, speed, heat, sunlight, another Google account is refused, TalkBack (1.12, 1.14, 8.6 to 8.8).
3. **AI (D44):** all three keys work on this computer (30 December 2026), the user still puts them into Render. **Open:** GLM was overloaded in 8 of 8 tries, so run `ai-eval --with=glm` when it answers. `chat/v2` on the big Groq model: 71 of 77 right, nothing unsafe, then the free day was over. The six misses are fixed in code (`meaning.ts`), so 77 of 77 with the same answers. Run the other 26 sentences, then `--keep` (tick 7.12).
4. **Real texts:** the real timetable came out all correct on the phone (30 December 2026). Still open: an exam notice, handwriting, about 30 messages (6.3). Real days and weeks (exit gates of Phases 3 to 8).
5. **Name, icon and licence:** done, Latewindow (D54, D55).

6. **The reading engine** (slices 6.15 to 6.24) is built. It needs: a try on the real phone, 5 to 10 photos of real handwriting in `.cache/samples` (never in git), and valid AI keys. Then Claude measures handwriting with the photo model (`prompts/lines/v1`) and marks the finds inside the text for the AI (a new prompt version).

**Phase 10 has begun** (30 December 2026, wish of the user). 10.0 WhatsApp is built and needs the user's Meta account: `docs/08-free-setup.md`, section 7. 10.1 is built. 10.2 to 10.21 are all built. On 31 December 2026 everything was tested once (lint, types, 256 unit, 197 database and 22 browser tests on the production build, all green), pushed, and put online by the user. **Next step:** the user tries the new things on the phone (paste from WhatsApp, speaking, weather, calendar address, speed). The phase is not closed before that.

**Phase 9, real use, goes on** beside it. 9.1 is built. For 9.2 and 9.3 the user copies the notes from Settings, "What was wrong", into the chat. A plan note holds the whole planner input, so `plan(data.input)` makes the same day again: that becomes the fixture. A chat note becomes a sentence in `prompts/chat/cases.json`, with made-up names.

**How things go online:** push `main` to `Sagar44-Github/Assistant`, GitHub runs the checks. Then `assistant-private`, Actions, Deploy. If that fails: Render, Manual Deploy, and if the database changed, first `node --env-file=.env.production packages/db/src/cli.ts migrate` by the user. Claude never reads that file. Changes to backup or deploy are made in `infra/private` and then copied to `assistant-private`.


**Build slices in the order of their numbers** (the user complained about jumping around). **Few tests, no repeated rounds** (the user complained about that several times). **Do not ask after every step**, decide and go on. Folders are slice 8.1.

Phase 3 closes when the user has typed in their real days, classes and a real week and says that the plan is sensible.

## Open questions for the user

- Should projects with a deadline be spread over days like exams (10.21)?
- The skills of other authors in `.claude/skills` are public in the repository, most without their licence text. Take them out of the public repository?

## Log

### Name, logo and licence (31 December 2026)

- The user chose **Latewindow**, the **corner window**, and "only look" (all rights reserved). D54, D55, `docs/design/icons.md`. The drafts are in `design-lab/06-name`.
- Machines keep the word `assistant`: packages, repository, address, backup format, the request header.
- The build writes the licences of all packages into `licences.md`, and the licence of the font lies beside it.
- Not proved: that the installed app on the phone changes its name and icon by itself. Otherwise remove it from the phone and install it again.

### Slice 10.20, what did I miss? (31 December 2026)

- After two whole days or more without the app: "Welcome back" on Today, once, and the page `/missed` with the street of the last seven days. How it is noticed: 03, section 15.6 (`users.away`, migration 0027). In the chat: "what did I miss?".
- An exam whose day has passed is called over, not late. Only the newest absence is kept.
- Looked at on this computer at phone size, with made-up days. Not proved: a real absence on the phone.
- Seen on the way, not changed: on "Your week" the name and the day of finished things may run together (`className="line"` in `review.tsx`). The new page uses `Row` instead.

### Slices 10.15 to 10.19 (31 December 2026)

- **10.15** `fits` in `packages/domain/src/gap.ts`: what fits into the time there is right now. **10.16** page `/try`: the real change is made and taken back in one transaction (`dry`), the page compares both plans.
- **10.17** Planner rule 3.18: hard work is finished inside the fresh hours. It changes only the time inside a day, never the day. The app guesses what is hard until the user says it.
- **10.18** `remember` in `packages/domain/src/review.ts`: a folder with everything done, or one thing of three hours or more, is a plant (page `/finished`, and in front of the house on Today).
- **10.19** Weather: 03, section 15.5, D53. Needs the city in Settings, "Weather outside". Without it everything looks as before.
- Fixed on the way: between midnight and 4 AM the building had morning light already. When you change the light of the building, write into `goal`, never make a new one, the weather is in there too.
- Looked at on this computer at phone size, with made-up plants and weather. Not proved: the real phone (speed with 2,400 snowflakes), a real rainy evening.

### Slice 10.14, first this, then that (31 December 2026)

- Op `item.after`, column `after_ids` (migration 0024), planner 07, section 3.16. Set on the page of a task ("First comes"), or in the chat: "first write the report, then print it" with both names. Only the simple sentences, the AI does not know it yet (a new `chat` prompt version when the limits are back).
- What the user puts on a day by hand stays there, also against the order. For things that come again the order counts once.
- Not proved: on the phone.

### Exams in several sessions, slice 10.21 (31 December 2026)

- Wish of the user, D52 and 07, section 3.17. Found on the way: after every tick the next session came to the next morning, and the review got lost. Projects with a deadline still do the first of these, the user decides if they should be spread too.

### Slices 10.2 to 10.13, built (31 December 2026)

- What each one is: the phase file and its commit. Not looked at yet: the new pages at phone size, speaking in a real browser, a real calendar address.

### Slice 10.1, the app learns your pace (31 December 2026)

- Every guess keeps its first value (`items.first_guess`, migration 0018). Corrections, "your guess is right", and "How long did it really take?" on a done thing (`item.took`) make one factor for each area (`packages/domain/src/pace.ts`, 03, section 15.2). Settings shows it under "How long things take you".
- Only new guesses follow it. Never a number the user said, and the planner does not know it.
- Not proved: if the numbers feel right after some weeks. Guesses made before this slice count only when they are corrected from now on.

### Slice 10.0, forwarding from WhatsApp (30 December 2026)

- Wish of the user, D49. Two ways: **copy** in WhatsApp, hold the icon of the app, "Paste what I copied" (works at once, no account), and **Forward** to the free test number of a Meta app (`packages/core/src/whatsapp.ts`, 03, section 15.4).
- In copied messages "tomorrow" counts from the day of each message (`packages/domain/src/copied.ts`).
- No migration: the sender is a line in `auth_identities`. New settings `WHATSAPP_NUMBER`, `WHATSAPP_SECRET`, `WHATSAPP_WORD`, all three or none.
- Not proved: a real message from Meta, the shortcut and copied messages on the real phone.

### Without finish-by times (30 December 2026)

- Wish of the user, D48 and 07, section 3.15. The switch is in Settings, "Times to finish by" (`times.set`, migration 0017). It is on until the user turns it off.
- `view` in `planning.ts` is the only place that hides the times. What is on today stays on today until the night (`HELD`).
- Found on the way: things without a time were sorted before things with a real end. Now `endOfPart` in `packages/domain` decides that everywhere.
- Online since 30 December 2026, together with missed work on top. Not proved: a real day with both on the phone.

### Missed work comes on top of the next day (30 December 2026)

- Wish of the user, D47 and 07, section 3.14. The switch is in Settings, "Missed work goes on top" (`missed.set`, migration 0016). The parts carry the reason `CARRIED`.
- Closing the day early, or a change late in the evening, is no way around it. Who has less time or is ill does not have to catch up.

### Slice 9.1, the button "This was wrong" (30 December 2026)

- Table `mistakes` (migration 0015), `packages/core/src/wrong.ts`, `apps/web/src/wrong.tsx`, rules in `packages/domain/src/wrong.ts`. Only listed fields get into a note (`bare`), things are called T1, T2.
- Every answer in the chat now keeps who understood it (`by`) and what was done, without words (`did`). Older answers do not have that.
- Online since 30 December 2026, together with the chat fixes. **Next:** the user lives with the app for some days. The first note they paste is 9.2 (plan) or 9.3 (chat).
- Not proved: on the phone, and with a real mistake.

### Landing page, built (30 December 2026)

- **Online** since 30 December 2026. The user says it is done. It goes online with GitHub Pages: `Assistant`, Actions, "Landing page", Run workflow (`.github/workflows/landing.yml`). Before the first time the user sets Settings, Pages, Source to "GitHub Actions". Address: <https://sagar44-github.github.io/Assistant/>. A push alone changes nothing there.
- Tried under that sub-folder on this computer: one visit loads 50 files, 15 MB, none missing. The whole folder is 41 MB.
- `apps/landing` (D46): one evening told by scrolling, in nine parts, with the real 3D places of the app. `node apps/landing/tools/show.mjs`, <http://localhost:4700/?film=on>. Without `?film=on` this computer shows the still version, because Windows asks for less movement (D37).
- What happens when is in `src/story.ts` (camera, lights, letter, week). `src/main.ts` turns the scroll bar into story time. Every picture depends only on that time, so scrolling back plays it backwards.
- After a change of the look: `tools/pictures.mjs` and again with `phone`, then look with `tools/look.mjs`.
- Found on the way: the first picture stood still for seconds, because every room brings its own programs for the graphics chip. The film prepares them all at once (`ready` and `rehearse` in `film.js`). The app could do the same.
- Not proved: a real phone (speed, heat), Safari and Firefox. Open: an "Open the app" button, if the user wants one.

### The reading engine, slices 6.15 to 6.24, built, not closed (30 December 2026)

- The code reads, the AI only helps (D45). Pure code is in `packages/reader`, the adapters are in `apps/web/src/reading`, in a web worker. Measure with `node tools/read-eval.ts`, the numbers of every slice are in `tools/read-scores.json`.
- Timetables, calendars, Excel and tables with dates need no AI at all (`packages/core/src/finds.ts`). Long texts: only the promising parts are asked, three at most (`packages/domain/src/long.ts`).
- Every word keeps its page, box, reader and how sure it is. The Inbox shows the piece of the page beside each found thing. Pages stay on the phone (`apps/web/src/views.ts`).
- The phone has a real graphics chip and enough room, so a bigger model for handwriting may be tried if it reads better.
- Not proved: the real phone, real handwriting, real scans, reading a whole letter from phone to AI. The photo model alone read all made-up pictures and lines right. The measuring set is made up, also its handwriting.

### Several free AIs, best one first (30 December 2026)

- The list is `freeModels` in `packages/llm/src/index.ts`, settings are only keys (`AI_KEY`, `AI_KEY_OPENROUTER`, `AI_KEY_CLOUDFLARE`, `AI_ACCOUNT_CLOUDFLARE`). The next one steps in at once, and the one that failed is left alone for five minutes.
- Gemini stays out (D23). All offers that were looked at: `docs/08-free-setup.md`, section 4.
- New: `tools/look-eval.ts` makes three bad pictures and counts what the photo model reads. Run since then, see `docs/08-free-setup.md`, section 4.
- Open from before: the chat examples with `chat/v2` on the big model, then once with `--keep`.

### Online (30 December 2026)

- Code public on GitHub (D43), database and files at Supabase (Singapore), app on Render, sign-in with real Google, the timer calls every minute, and a test reminder arrived on the phone with the app closed. No card anywhere.
- Backup and deploy are in the private `assistant-private`.
- Found and fixed on the way: one type that the service worker must not load, a test that only failed on Linux, and a message that named the wrong setting (`FILES_KEY` for an empty `FILES_URL`).
- Not looked at yet: `req.ip` behind Render's proxies, and if Supabase logs the `alter role` line.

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

- Everything runs on this computer: sign-in with a stand-in for Google, the building, the loop, reminders, backup and restore. Everything goes through `packages/core/src/changes.ts`. Decision D40 (smaller tools). Online since 30 December 2026.
- Run `data-guard` and `planner-checker` before Phase 2 is closed.

### Phase 0 closed (29 December 2026)

- The user accepted the complete sketch and closed the phase. It is in `design-lab/05-complete` (`node design-lab/serve.mjs`, <http://localhost:4600/05-complete/>). What is where: its `NOTES.md`.
- Written: `docs/design/design-system.md`, `tokens.json`, `icons.md`, `assets.md`. New decisions D32 to D39. PRD, backend, screens, planner spec (3.13), phases and rules follow them.
- **Open and moved:** the phone test (speed, heat, sunlight) to slice 1.12, the name whenever the user has one.
- For the app: the user's Windows has animation effects switched off, browsers then report "reduced motion". The app asks once and has its own setting (D37).

### How Phase 0 went, in short

- Round one was "very childish" (objects on a stage). Round two and three were grown-up (scenes that fill the screen). The user chose the night building, then wanted every page. Rounds stay in `design-lab/01` to `04`.
- Skills: 124 from the list plus our own 11 are in `.claude/skills`. **Keep everything inside this folder.** The code is public in `Sagar44-Github/Assistant` (D43), so nothing personal goes into these notes. No global installs. `impeccable` only with `IMPECCABLE_HOME` set to a folder in this project. `ctx7` through `npx`, never with `-g`.
- `design-taste-frontend` was removed because the user said so. Do not install it again.
