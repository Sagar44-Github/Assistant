# Progress

**Current phase: 6**

Claude: read this at the start of a session and update it after every finished slice. Newest entry on top. Keep entries short. Move anything older than the current phase into one summary line for its phase.

## Next step

Phase 6 is built, not closed. 6.3 stays open until the user gives about 30 real examples, and the exit gate needs their real timetable and a real exam notice. Next is Phase 7 (chat), use `start-phase`. Phases 4 and 5 are built, their exit gates need several real days with a real phone.

**Build slices in the order of their numbers** (the user complained about jumping around). **Few tests, no repeated rounds** (the user complained about that several times). **Do not ask after every step**, decide and go on. Folders are slice 8.1.

Still open and needs the user: the accounts and the phone, steps 1 to 8 in `docs/08-free-setup.md`, section 3. Then slices 1.10 to 1.14 and the exit gates of Phases 1 and 2. Phase 3 closes when the user has typed in their real days, classes and a real week and says that the plan is sensible.

## Open questions for the user

- Name of the app, and which phone it is tested on

## Log

### Phase 6, the rest: 6.11 to 6.14 (30 December 2026)

- Share from another app: the service worker takes it (`/share`), keeps it on the phone (`outbox.ts`, IndexedDB) and the page reads and sends it as soon as somebody is signed in and there is a connection. The throw-in box does the same when offline.
- Weekly things have `items.until` and `items.every` (2 is every second week, counted from the week of the first day). `comesOn` in `packages/domain` is the only place that decides on which days. Classes in opposite weeks are no clash.
- Letters can be kept: `users.keep_letters`, `inbox_sources.keep`, changes `letters.keep` and `letter.keep`. Migration 0011, with a new `system.cleanup`.
- When the provider refuses an answer because of one wrong word, our own check decides now. Before, a picture name that is not on the list lost the whole timetable.
- With the real AI: 36 of 37. The one miss: an order hidden in a timetable made it leave out a class. Such lines are shown to the user (`overlooked`), a table with its days only in the top row is not checked.
- Fixed: "Change this one" in a timetable put the start back to today.
- Not proved: the share menu and the installed app on a real phone, a real timetable.

### Phase 6, the timetable: 6.10 (30 December 2026)

- Two or more weekly things in one letter are shown as a week. One yes keeps all of them in one change set, so one undo takes all of them back. Two classes at the same time are said, a wrong one is changed or thrown away right there. Corrections wait on the phone (`fixes` in `device.ts`) until the yes.
- "Classes begin on 11 January" is found by code (`startOf` in `when.ts`), the user can change the day. A class never gets a question about its day.
- A PDF page with three or more weekdays is read as a picture, because its text loses the columns and with them the days.
- Not proved: a real timetable.

### Phase 6, one short question: 6.9 (30 December 2026)

- The code asks, never the AI (`ask` on a found thing). Four cases: two days are possible (3/4), the day was only guessed, something needs a day and has none, or there is only a name and a day. At most one question, the day first. Every answer is the finished thing, so one tap keeps it.
- `When.or` is the other possible day. "Please check" stays for what is only a small doubt, such as a guessed end.
- Prompt `read/v3`: v2 hardly ever estimated how long work takes, so nearly everything got the standard hour. The cases check estimates and questions now. `node tools/ai-eval.ts NAME` tries single cases.

### Phase 6, throwing in and looking through: 6.6 to 6.8 (30 December 2026)

- "Throw in" opens one box for text, photos, PDFs and text files (`dump.tsx`), on every page. "Fill it in by hand" is the old form. What is in the box together is one letter.
- Files become pages on the device (`files.ts`): PDF words as text, scans and photos as pictures of at most 1,600 px. At most 50 pages and 10 pictures.
- `packages/core/src/inbox.ts` reads letters one after the other, in the background and again from the tick. A picture is replaced by its words at once. A sorted letter is deleted a day later. Table `inbox_sources`, migration 0010.
- `/inbox` is the sorting table, `/inbox/:id` one letter with the marker on the words (`packages/ui/stage/mail.js`). Keeping is one change set, `item.create` with `letter.sort`, so one undo takes back both. "Keep all" stops at the first uncertain one.
- With the real AI: 30 of 30 things right in 25 made-up cases (prompt `read/v2`, scores in `prompts/read/scores.json`), nothing invented, and the texts that give orders changed nothing. A made-up photo was read right in 3 seconds. Kept answers are replayed in a second, only a changed prompt asks again (10 minutes, a quarter of the free day).
- Not proved: real scans, camera and paste on a real phone, the user's own kind of texts.

### Phase 6, the reading part: 6.1 to 6.5 (30 December 2026)

- `packages/llm` is the only way to the AI: it counts (`llm_calls`, migration 0009), waits, stops before the free limit, takes the small model when the big one is used up, and never throws.
- `packages/core/src/read.ts` reads a text. The AI only copies words, `when.ts` turns them into days and times. What is not certain says why (`Candidate.check`). Nothing is saved.
- Cases are in `prompts/read/cases.json`. Answers are kept in `prompts/read/recorded`, so a run can stop at the limit and go on later.
- Seen with the real AI since the key is there, see above.

### Rest of Phase 4: 4.5, 4.7, 4.9 to 4.13, 4.15, built, not closed (30 December 2026)

- New pages: `/priorities` (letter board), `/later` (left luggage), `/month` (one window for each day). Settings is the fuse box now, with sound, vibration and a limit for each day of the week.
- Areas of life are lines on the board (`users.areas`, `items.area`). A thing without a date is an item of the type `later`, "Give it a time" turns it into work. Limits are `users.limits`. Migration 0008.
- The letters on the board are the words of the page, drawn by the scene. The page hides its own words only while that scene is really seen (`data-at` on the picture).
- Week and Month share `apps/web/src/days.tsx`. Sound is made in `sound.ts`, without files.
- Not proved: feel and speed on a real phone, sound and vibration by ear and hand, TalkBack.

### Phase 5, reminders and the daily rhythm, built, not closed (30 December 2026)

- The app calls by itself: morning, before each finish-by time, the evening before an appointment and shortly before it, evening, falling behind, urgent. Everything is written in the same transaction as the plan and checked again before it is sent.
- New pages: `/morning`, `/evening` (nothing changes before "Good night") and `/calls`, the call board with the bells (`packages/ui/stage/wall.js`, `bells.js`). The words beside real things are measured in `apps/web/src/board.ts`, also for Why today.
- Buttons in the message: Done with undo, Need more time, and the offer when something was finished early.
- Settings has "When I may call you": times, kinds, quiet at night, tone. It is one column, `users.calls` (migration 0007).
- Not proved: real push with the app closed, the buttons on a real phone, real days.

### Slice 4.14, Why today (30 December 2026)

- `/why`, reached by "Why these?" on Today. The key board from the sketch (`packages/ui/stage/keys.js`): an empty hook is a room with light today, a tag says the day of the others. The words scroll and the keys go with them (`Page look="board"`).
- All reasons come with the plan: `whyToday`, `whyNotToday` and `decided` in `packages/domain`. New in the plan: `waited`, the days since something of it was done.
- "Bring into today" tries it out first and says what it moves. "Today is full" is only said when it is true, otherwise how much is left and how long the next part is.

### Slice 4.8, Too full (30 December 2026)

- `/today/full`, reached by "See options" on Today and Week. The camera stands at the front door, where the tasks without a room wait. Three ways: longer days (with the new bedtime), a later end, or the user turns on what must stay in time. An exam never waits.
- Each way is tried out by the real planner first (`dry: true`) and says what it does and what would still not fit. One yes is enough (`agree` in `changes.ts`).
- New change `ends.later` (`laterEnds` in `planning.ts`). `replan` reads the life of the user through `think` now, so a trial uses exactly the same numbers.

### Slice 4.6, Week (30 December 2026)

- `/week` in the bar: seven buildings, the brass line is the limit of each day, this week and next week. A tap on a building shows its list. A task moves with "Move" and a tap, or by pulling "Move" onto a building. The page says what it costs before anything changes.
- A day after a firm end is possible now, but only after a question (`PINNED_LATE`). Before, it was refused. The calendar of one task allows it too.
- `plan.caps` always covers at least 14 days. A plan from before is made once more by itself.
- The stage has one way for all other places now: `visit({ at: 'routine' | 'week', … })`. A new place is one line in `MAKE` and `SHOW` in `packages/ui/stage/index.js`.
- Not proved: dragging on a real phone.

### Slice 4.3, One task (30 December 2026)

- Every fact is changed right on the page of the thing: due, planned day, how long, how firm, window, notes, name, day and time of an appointment. "It is" opens everything at once, also what kind of thing it is. "Why is it here?" lists the reasons and the parts with their days.
- The calendar shows with a light how full each day is (`caps` in the plan). "I do not know yet" in Throw in makes a guess, which is shown as a guess until the user says it is right.
- New columns `items.notes` and `items.guessed` (migration 0006). All of it goes through the correction that was already there, so it can be undone.

### Slices 4.1 and 4.2, the way between places and Today (29 December 2026)

- The bar has Today, Throw in and More. The camera pushes towards a place and comes to rest there, a touch skips it. One thing has its own page `/items/:id`, and the camera stands at its window. Back is the same as the back button of the phone.
- Today says the one thing to know first (too full, behind, at risk), then what is left and what is free. Push a row right: light off. Left: tomorrow. Hold it: how much is done. The brass line says the limit and opens how the day adds up.
- Not proved: how swiping and the camera feel on a real phone.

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
- Skills: 124 from the list plus our own 11 are in `.claude/skills`. **Keep everything inside this folder.** No global installs. `impeccable` only with `IMPECCABLE_HOME` set to a folder in this project. `ctx7` through `npx`, never with `-g`.
- `design-taste-frontend` was removed because the user said so. Do not install it again.
