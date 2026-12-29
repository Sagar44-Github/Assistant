# Progress

**Current phase: 3**

Claude: read this at the start of a session and update it after every finished slice. Newest entry on top. Keep entries short. Move anything older than the current phase into one summary line for its phase.

## Next step

The engine of Phase 3 is built and tested on this computer, and the Routine page (4.4) was built before the rest of Phase 4. To close Phase 3: the user types in their real days, classes and a real week and says if the plan is sensible, then the two open rules of slice 3.10 and mutation testing. After that comes Phase 4, slice 4.1.

Still open and needs the user: the accounts and the phone, steps 1 to 8 in `docs/08-free-setup.md`, section 3. Then slices 1.10 to 1.14 and the exit gates of Phases 1 and 2.

## Open questions for the user

- Name of the app, and which phone it is tested on

## Log

### Slice 4.4, Routine, built ahead of Phase 4 (29 December 2026)

- `/routine`, reached from Settings and once from Today: weekdays and weekend, sleep, meals, own blocks. Drag on the day, Earlier and Later, or pull the cord at the window. Saving says first what moves.
- Weekly things: "Every week" in Throw in, or the list on the Routine page. One entry can be on several days.
- The day changes in the middle of the real sleep. "Out of the house" is time in which nothing has to be finished. A class over lunch is counted once.
- Found and fixed on the way: putting back a copy of another version was refused, but then waited forever.
- Decided on the way: the routine is one column on `users`, and weekly things are items with `weekdays`. No own tables and no RRULE, nothing needs them yet.

### Phase 3, slices 3.1 to 3.21 done, 3.10 partly (29 December 2026)

- The planner is complete: exams with revision, tasks that may wait, goals, making room, longer days that are proved to be enough, parts that stay where the user put them, and a reason for everything. All 15 worked examples pass, none was changed.
- New changes, each with its exact opposite: correct a thing, how much is done, move a part, less time, away, a longer day. Big ones ask first and say what moves. A random test makes a change, undoes it and compares everything.
- To try it: "Something changed?" on Today, and the fields when a task is opened. Simple forms for now. The real pages come in Phase 4.
- Found and fixed on the way: a reminder kept its old time when its part moved.
- Not done: rules 6 and 10 of the property tests, mutation testing, the check by `planner-checker`. The user wants fast work with few tests, so ask before running long checks.

### Phase 2, slices 2.1 to 2.11 done (29 December 2026)

- The loop runs: "Throw in" by hand (something to do, a day, a fixed time), Today with real times and the people in the windows, the light switch, one line with Undo after everything, delete, one reminder before each finish-by time, the new day at 3 AM.
- Everything goes through `packages/core/src/changes.ts`. An undo puts back exactly the plan from before, tested for each kind of change.
- Decided on the way: when today's part of a big task is done, no more of it is put into today. The day changes in the middle of the sleep. The time zone follows the phone.
- Not proved: the loop and the reminder on a real phone. The independent checks by `data-guard` and `planner-checker` were stopped before they answered: run them before the phase is closed.

### Phase 1, slices 1.1 to 1.9 done, 1.10 to 1.13 prepared (29 December 2026)

- The app runs: `node tools/dev.ts`, <http://localhost:5173>. Sign-in with a stand-in for Google, Today (empty), Getting started, Settings, the building behind it. `node tools/check.ts` passes, with a test of the finished app in a real browser.
- Backup, restore, timer, deploy and checks are written. Copy and restore were done for real with the local database.
- Not proved: anything on GitHub, Render, Supabase, real Google, and push on a real phone.
- `data-guard` found eight problems (wrong message after switching reminders on, lost reminders with two devices, open door for traffic, and others). All fixed, five of them with a test. Check once after the first deploy: `req.ip` behind Render's proxies, and if Supabase logs the `alter role` line.
- New decision D40 (smaller tools). Nothing is pushed.

### Phase 0 closed (29 December 2026)

- The user accepted the complete sketch and closed the phase. It is in `design-lab/05-complete` (`node design-lab/serve.mjs`, <http://localhost:4600/05-complete/>). What is where: its `NOTES.md`.
- Written: `docs/design/design-system.md`, `tokens.json`, `icons.md`, `assets.md`. New decisions D32 to D39. PRD, backend, screens, planner spec (3.13), phases and rules follow them.
- **Open and moved:** the phone test (speed, heat, sunlight) to slice 1.12, the name whenever the user has one.
- For the app: the user's Windows has animation effects switched off, browsers then report "reduced motion". The app asks once and has its own setting (D37).

### How Phase 0 went, in short

- Round one was "very childish" (objects on a stage). Round two and three were grown-up (scenes that fill the screen). The user chose the night building, then wanted every page. Rounds stay in `design-lab/01` to `04`.
- Skills: 124 from the list plus our own 11 are in `.claude/skills`. **Keep everything inside this folder.** No global installs. `impeccable` only with `IMPECCABLE_HOME` set to a folder in this project. `ctx7` through `npx`, never with `-g`.
- `design-taste-frontend` was removed because the user said so. Do not install it again.
