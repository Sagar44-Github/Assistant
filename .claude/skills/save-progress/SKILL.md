---
name: save-progress
description: Writes down where the work on the assistant app stands, so a new session can go on without asking. Use after every finished slice, before a long session ends, or when the user says stop, that's it for today, or save.
---

# Save progress

Update `docs/progress.md`. Newest entry on top, short, facts only.

1. **Next step:** one sentence that is exact enough to start right away. "Write the test for undo of a moved entry in `packages/core/...`", not "continue with undo".
2. **Open questions for the user:** only real ones. Remove answered ones.
3. **Log entry** for this slice: what works now, how it was proved, what was not checked, and surprises that will matter again.
4. A decision was made? Put it into `docs/06-decisions-baseline.md`, not here.
5. Something was learned that will always be true for one part of the code? Add one line to the matching file in `.claude/rules/`. Remove a line there that turned out to be wrong.
6. Keep the file under 100 lines. Shorten finished phases to one line each.

If work is half done, say exactly which files are unfinished and whether the tests are red on purpose.
