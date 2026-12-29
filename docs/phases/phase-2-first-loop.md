# Phase 2: First working loop

**Goal.** The thinnest version of the whole app works from end to end. Everything later makes it wider.

**Read first.** `docs/01-prd.md`, section 6. `docs/03-backend-architecture.md`, sections 5, 6, 7, 8. `docs/07-planner-spec.md`, sections 1, 2, 3.1 to 3.4, 3.8. `docs/04-ui-ux-spec.md`, section 7.1.

**Skills that matter most.** `writing-plans`, `test-driven-development`, `supabase-postgres-best-practices`, `api-and-interface-design`, `vercel-react-best-practices`, `playwright-cli`.

**You do.** Add a few real things and tick them on your phone.

## Slices

- [x] 2.1 Shared types and Zod schemas in `packages/domain`: items, plan entries, change sets. The reason codes come with their first user, slice 3.16.
- [x] 2.2 Tables for items, entries, change sets and the running state of each user, each with its policy. Categories come with 4.5, the routine with 4.4, plan versions with 3.16: before that nothing would read them.
- [x] 2.3 The change-set path in its smallest form: propose, apply, store the opposite. **From here on nothing writes user data any other way.**
- [x] 2.4 Planner step 1 and 2 (07, section 7.2): grid, windows, slicing, sorting, stages A and C. Fixtures E1 and E8 pass.
- [x] 2.5 Finish-by times, already with fixed intervals, because a fixed time can be thrown in by hand
- [x] 2.6 The caller prepares the snapshot: waking day, minute 0 is now, default routine (03, section 9.2)
- [x] 2.7 Add an item by hand: event, work, fixed (FIX-2)
- [x] 2.8 Today with real data in the final look: tasks, finish-by times, load meter (the building and its line, in words below the list), tick (PRG-1, VEW-1)
- [x] 2.9 A one-line summary after every action (TRU-3)
- [x] 2.10 One reminder before a finish-by time, sent by the tick, cancelled when the task is ticked first (NTF-3)
- [x] 2.11 A browser test of the whole loop

## Exit gate

- [ ] You add a task by hand on the phone, see it in Today with a time, get the reminder, tick it, and it is done
- [ ] "Fishing on the 12th" makes one item on the 12th and nothing before it (UND-5, TRU-5)
- [ ] At 1 AM the app still shows the day you are in, not the next one
- [ ] A search through the code finds no write to user data outside the change-set path
