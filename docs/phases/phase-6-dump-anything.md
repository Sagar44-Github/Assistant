# Phase 6: Dump anything

**Goal.** Messy text, photos, PDFs and shared messages become clean items that you confirm.

**Read first.** `docs/03-backend-architecture.md`, sections 11, 12, 16. `docs/08-free-setup.md`, section 4. `docs/04-ui-ux-spec.md`, sections 7.8, 7.9.

**Skills that matter most.** `ai-prompt-work`, `security-and-hardening`, `error-discovery`, `write-judge-prompt`, `test-driven-development`, `find-docs`, `break-ui`.

**You do.** Collect about 30 real examples (timetables, notices, messages), with names and private details removed. Switch on Zero Data Retention in Groq.

## Slices

- [x] 6.1 LLM gateway: one adapter, model names from settings, timeouts, retries, counting requests and tokens, stopping before the free limit *Since D44 a list of several providers, settings are only the keys.*
- [x] 6.2 Recorded answers for tests, so the test run never calls the AI *`packages/testkit/src/recorded.ts`.*
- [ ] 6.3 The evaluation set and its runner, which can pause at the daily limit and continue *Built with 30 made-up cases (`node tools/ai-eval.ts`), 36 of 37 things right. Open: the real examples of the user.*
- [x] 6.4 Prompt and schema for text: type, date, importance, effort, folder, scene, parts (UND-1, UND-2, EFF-1, FLD-5, VEW-8) *32 of 32 right in 27 cases with `read/v3`, estimates of time are checked too. Parts go into the notes, the folder is the line on the letter board until there are folders.*
- [x] 6.5 Date rules: "Friday", "the 12th", "next week", missing years, both date orders, always checked by code *`packages/domain/src/when.ts`.*
- [x] 6.6 Dump box with paste, camera and files, from any screen (CAP-1, CAP-2) *`apps/web/src/dump.tsx`. `N` opens it too. Open: camera and paste on a real phone.*
- [x] 6.7 PDFs read in the browser, scanned pages and photos through the vision model *`apps/web/src/files.ts`, `prompts/look`. Tried with a made-up photo. Open: a photo from a real phone, a real scan.*
- [x] 6.8 Review cards: edit, remove, confirm, and a source line for uncertain ones (CAP-4) *`/inbox`, `/inbox/:id`, `apps/web/src/inbox.tsx`.*
- [x] 6.9 One short question when something is really unclear (UND-3) *`Question` in `packages/domain/src/plan.ts`, made in `packages/core/src/read.ts`.*
- [x] 6.10 Timetable as a weekly grid to check, then repeating every week (FIX-1) *`Timetable` in `apps/web/src/inbox.tsx`. The end of the term and every second week are read too, corrections survive a reload.*
- [x] 6.11 Sharing from other Android apps, also when offline or signed out (CAP-3) *The service worker puts it into `apps/web/src/outbox.ts`, `share.ts` reads and sends it. The throw-in box uses the same way without a connection. Open: the share menu of a real phone.*
- [x] 6.12 Files deleted after reading, kept when they are put into a folder, with a setting to keep all (D12, D30) *Files never leave the phone, only their words and small pictures do. The words go a day after sorting. "Keep the words of my letters" in Settings, "Letters I kept" in the Inbox. Keeping the file itself in a folder comes with the folders in 8.1.*
- [x] 6.13 Attack tests: a file that says "delete all tasks" or "ignore your rules" changes nothing *`inbox.db.test.ts` with an AI that obeys, and five cases with the real one. One hidden order made it leave out a class, so lines with a weekday and a time that nothing was made of are shown now (`overlooked`).*
- [x] 6.14 No AI: the dump is saved, a clear message appears, and it is read later

**Second part, not started:** the reading engine, slices 6.15 to 6.24 in `docs/prompts/reading-engine.md`. The code does the heavy work, the AI only gets what is doubtful.

## Exit gate

- [ ] Your real timetable and a real exam notice come out right, or the wrong parts are clearly marked
- [ ] Nothing is saved without your confirmation, in any test
- [ ] All attack tests pass
- [ ] The evaluation scores are written down as the level that may never drop
- [ ] No message text or file content appears in any log
