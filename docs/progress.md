# Progress

**Current phase: 1**

Claude: read this at the start of a session and update it after every finished slice. Newest entry on top. Keep entries short. Move anything older than the current phase into one summary line for its phase.

## Next step

Phase 1 is built and tested on this computer. What is left needs the user: the accounts and the phone, steps 1 to 8 in `docs/08-free-setup.md`, section 3. Then slices 1.10 to 1.14 and the exit gate.

## Open questions for the user

- Name of the app, and which phone it is tested on

## Log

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
