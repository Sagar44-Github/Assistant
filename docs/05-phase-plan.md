# Phase Plan: AI Personal Assistant App (working title)

Version 1.1 · updated 29 December 2026 · replaces the old Project Development Cycle

There are **no dates, weeks or estimates here** (D19). A phase is finished when its exit gate passes. When all phases from 0 to 9 are finished, the app is ready.

## 1. The phases

| Phase | Name | What you can do at the end | File |
| --- | --- | --- | --- |
| 0 | Design system | See and feel the look on your phone, and have it written down | [phase-0](phases/phase-0-design-system.md) |
| 1 | Foundations | Install the app on your phone, sign in, get a test reminder, for free | [phase-1](phases/phase-1-foundations.md) |
| 2 | First working loop | Add something, see it in Today, tick it, get one real reminder | [phase-2](phases/phase-2-first-loop.md) |
| 3 | The planner and undo | The full planning brain works and every change can be undone | [phase-3](phases/phase-3-planner-and-undo.md) |
| 4 | The app by hand | Run your real days in the app, in its final look, without AI | [phase-4](phases/phase-4-app-by-hand.md) |
| 5 | Reminders and the daily rhythm | The app speaks up at the right moments | [phase-5](phases/phase-5-reminders.md) |
| 6 | Dump anything | Paste, photograph or share something and get clean items | [phase-6](phases/phase-6-dump-anything.md) |
| 7 | Chat | Run your day by talking to it | [phase-7](phases/phase-7-chat.md) |
| 8 | Complete and strong | Notes, search, first-run guide, final 3D polish, safety and speed | [phase-8](phases/phase-8-complete-and-strong.md) |
| 9 | Real use and finish | It plans your real life and you trust it | [phase-9](phases/phase-9-real-use.md) |
| 10 | Smarter (optional) | It learns your pace and habits, reads your calendar | [phase-10](phases/phase-10-smarter.md) |

## 2. Why this order

1. **Design first**, because the look is a main goal and every screen should be built once, in its final form.
2. **The phone reminder is tested early**, because it is the biggest technical risk.
3. **The planner before the AI.** If the plans feel wrong, nothing built on top can fix that. The AI plugs into an engine that already works.
4. **Useful without AI** from Phase 4 on. If the free AI is slow, used up or gone, the app still works.
5. **Trust rules come with the first change**, not at the end: confirm big changes, undo, one-line summaries, nothing dropped silently.

## 3. How a phase runs

1. **Start.** Use the `start-phase` skill. Claude reads the phase file and the documents it names, checks what already exists, and tells you in a few lines what will be built and what it needs from you.
2. **Build in slices.** Each checkbox in a phase file is one slice: small, working, tested, committed. Use the `build-slice` skill.
3. **Show.** After each slice that changes a screen, you see it on the phone.
4. **Finish.** Use the `finish-phase` skill. Claude runs every check of the exit gate and shows the proof. You decide whether the phase is done.
5. **Move on.** Claude updates `docs/progress.md` and the "Current phase" line there.

**Phases are done in order.** An idea that belongs to a later phase is written into that phase's file and not built early. A new wish that fits no phase is added to the right file after you agree.

## 4. When a slice is done

- It does what its line says, and the proof was seen, not assumed.
- Tests exist and pass. Planner changes have worked examples and property tests. Prompt changes pass the evaluation set.
- `pnpm check` is green.
- Screens work on the real phone, with a screen reader label on every control, touch targets of 48 dp, and all three effects levels.
- Database changes are safe for data that already exists.
- The documents still describe what the code does.
- Nothing unfinished is reachable by the user.

## 5. Main risks

| Risk | What we do about it |
| --- | --- |
| Plans feel wrong | Worked examples as tests, planner before AI, and every wrong plan from real use becomes a new test |
| The AI changes the wrong thing | It can only propose. The policy decides what needs a yes. Undo always works. |
| Reminders come late or not at all | Phone test in Phase 1, a timer outside the server, a health page, and an alert when it was late |
| A free plan changes or runs out | Limits are watched, every service has a second choice (`08-free-setup.md`) |
| The 3D makes the app slow or the phone hot | Text never waits for 3D, quality drops by itself, three effects levels, measured in every UI phase |
| Too much is wanted at once | Later ideas go into later phases |
| Losing data | Daily encrypted backup, a rehearsed restore, careful migrations |
| Documents and code drift apart | The document is updated in the same commit as the code |

## 6. Which phase delivers what

| Requirements (PRD) | Phase |
| --- | --- |
| CAP, UND, EFF-1, FIX-1 | 6 (UND-4 to UND-6 start in 3 and 4) |
| FIX-2, FIX-3 | 2, 3 |
| PLN, EFF-3, PRG, RPL | 3 |
| WHY | 3 (reasons), 4 (page) |
| EFF-2, RTN-1, RTN-2, VEW-1 to VEW-3, VEW-5, VEW-6, VEW-8 | 4 |
| OVL, FAL, SUD, EAR | 3 (engine), 4 (screens), 5 (messages), 7 (conversation) |
| NTF, CHT-7 | 5 |
| CHT, VEW-4 | 7 |
| MEM, FLD, VEW-7 | 8 (FLD-4 and FLD-5 start in 6) |
| TRU | 2 onward |
| Everything marked V1.5 | 10 |
