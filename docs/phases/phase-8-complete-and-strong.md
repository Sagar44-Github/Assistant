# Phase 8: Complete and strong

**Goal.** Nothing is missing from version 1, and it is safe, fast and beautiful.

**Read first.** `docs/04-ui-ux-spec.md`, sections 6.2, 7.10, 7.16, 7.17, 9, 11.5. `docs/03-backend-architecture.md`, sections 15 to 19.

**Skills that matter most.** `security-review`, `security-audit`, `owasp-security`, `performance-optimization`, `threejs-performance`, `improve-animations`, `accessibility`, `break-ui`, `better-writing`, `code-review`, `simplify`.

**You do.** Start fresh with a second account and go through the first-run guide as if you had never seen the app.

## Slices

- [x] 8.1 Folders: the archive and the desk, folders in folders, papers with kinds, links, used space, your page with the block editor (FLD-1 to FLD-9, MEM-1) *From 6.12: a thrown-in file can be put into a folder and is then kept, the "Letters I kept" move there.*
- [x] 8.2 Planner estimates and chat use the notes (MEM-2)
- [x] 8.3 Search (VEW-7)
- [x] 8.4 First-run guide: routine, priorities, timetable, first dump, reminders, install *Whoever is new lands in it once. A step counts as done when the plan shows it.*
- [ ] 8.5 All special scenes in 3D, and the app icon if the name is known *All 27 scenes and the special ones (all done, nothing planned, sick day, offline, empty table and shelf) are there. Only the icon is open, it waits for the name.*
- [ ] 8.6 Motion and 3D pass over every screen: remove what annoys, strengthen what matters *Every page looked at in phone size with made-up data. What annoys, only you can say after some real days.*
- [ ] 8.7 Speed, memory and battery pass on the phone *Measured on the computer. At most five places besides the building stay in memory. The phone itself is open.*
- [ ] 8.8 Accessibility pass with TalkBack *Every page is checked by the browser test (WCAG 2.2 AA). TalkBack needs the phone.*
- [x] 8.9 Export of all data, and deleting the account
- [x] 8.10 Security review of everything: sign-in, sessions, policies, uploads, prompts, tick secret, dependencies *30 December 2026: nothing of high or medium severity, no known hole in a package we ship. Look again after the first deploy (`req.ip`, `alter role` in the log).*
- [x] 8.11 Automatic cleaning of old snapshots, logs and timer history, and the database size on the health page
- [x] 8.12 Restore rehearsed again, and short how-to notes for the usual problems (03, section 17) *`docs/09-when-something-breaks.md`*
- [x] 8.13 Code tidy-up: dead code, duplicates, unclear names

## Exit gate

- [ ] A new account reaches a useful plan without help
- [x] No open security finding of high or medium severity
- [ ] The numbers in 04, section 11.5 are met on your phone after 10 minutes of use, and it does not get hot
- [x] A backup was restored again and compared *103 rows in 17 tables, the same on both sides*
- [ ] Every V1 requirement in the PRD is ticked in its phase file, or you agreed to drop it
