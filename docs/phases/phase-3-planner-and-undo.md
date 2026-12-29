# Phase 3: The planner and undo

**Goal.** The planning brain is complete and can be trusted, and any change can be taken back exactly.

This is the most important phase. Read the code of the allocation and finish-by parts together with the user, in plain words.

**Read first.** `docs/07-planner-spec.md`, all of it. `packages/planner/test/fixtures/README.md`. `docs/03-backend-architecture.md`, sections 8, 9, 10.

**Skills that matter most.** `planner-work`, `change-set-work`, `test-driven-development`, `property-based-testing`, `mutation-testing`, `systematic-debugging`, `find-bugs`.

**You do.** Look at a few plans made from your own real tasks and say whether they feel right.

## Slices

The planner, following the build order in 07, section 7.2. No fixture may be changed.

- [x] 3.1 Revision, stage B (PLN-2). E2 passes.
- [x] 3.2 Stage D and the overload report (OVL-1). E3 and E7 pass.
- [x] 3.3 Events and fixed intervals (FIX-3, UND-5). E6 passes.
- [x] 3.4 Full finish-by assignment (PLN-6). E4 passes, and all finish-by checks in the other fixtures.
- [x] 3.5 Risk levels and reasons (FAL-1). E5 passes.
- [x] 3.6 Stage F: look again, harmless swap, relief, repeat (PLN-3, PLN-7). E10, `ec16`, `ec17` pass.
- [x] 3.7 Goals (PLN-8). E9 passes.
- [x] 3.8 Stretch with the trial run. `ec19`, `ec21` pass.
- [x] 3.9 Stability and pinned entries. `ec20` passes, and EC18.
- [ ] 3.10 Fixtures for EC1 to EC15 and EC18, and all twelve property tests (PLN-1, PLN-4, PLN-5). *Built: 1500 random schedules check rules 1 to 5, 7 to 9, 11 and 12, and the edge cases are short tests in `index.test.ts`. Open: rule 6 (tier order) and rule 10 (less work is not worse).*
- [x] 3.21 Reasons for what is not on today (07, section 3.13), with its own tests and unchanged fixtures (WHY-2, WHY-3, WHY-6)

The engine around it.

- [x] 3.11 Every change-set operation with its exact opposite. *For everything that has a table now. Routine, priorities, folders and files get theirs with their pages.*
- [x] 3.12 The policy: what applies at once, what needs a yes (TRU-1)
- [x] 3.13 Apply with version check, idempotency key and one lock per user
- [x] 3.14 Undo of the latest change restores the exact earlier plan (TRU-2)
- [x] 3.15 Partial progress plans only the rest (PRG-2, PRG-3), and corrections of estimates are stored (EFF-3)
- [x] 3.16 Every trigger replans, with reasons in plain words (RPL-1, RPL-2, RPL-3)
- [x] 3.17 Day rollover with catch-up after days without the app: open entries become missed and are planned again
- [x] 3.18 Sudden changes as exceptions with a start and an end, part of a day, and easing back in (SUD-3, SUD-4, RTN-6)
- [x] 3.19 The engine offers tomorrow's work when a day is finished early (EAR-1)
- [x] 3.20 Clash check for events and fixed items (UND-6). Overflow is always reported (OVL-2, TRU-4).

## Exit gate

- [ ] All fixtures and property tests pass, and `git diff` shows that no fixture was changed
- [ ] Mutation testing on the planner finds no surviving change in the allocation and finish-by code that cannot be explained
- [x] Any change followed by undo gives back exactly the same plan, tested on random sequences of changes
- [x] The same request sent twice changes things once. Two changes at the same moment never mix.
- [x] 300 items over 60 days are planned in under 500 ms
- [ ] Your own week, typed in by hand, gives a plan you call sensible
