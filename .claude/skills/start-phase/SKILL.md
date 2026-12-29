---
name: start-phase
description: Starts a development phase of the assistant app. Use when the user says start, begin, let's go, next phase, or continue and no phase is in progress yet, or when docs/progress.md names a phase that has no finished slice.
---

# Start a phase

1. Read `docs/progress.md`, `docs/phases/phase-N-*.md` and the document sections named under "Read first". Check that the phase before it is really finished. If its exit gate has open points, say which and ask whether to finish them first.
2. Install what is missing: `node tools/skills.mjs install --phase N`. Check anything new with `skill-scanner`. If something could not be installed, say so and go on.
3. Look at what already exists in the code, so nothing is built twice.
4. Check the outside world for this phase: do the libraries and services it needs still work and still cost nothing? Look at the official page, not at memory. If something changed, show the second choice from `docs/08-free-setup.md`, section 5.
5. Go through the slices. Is one too big for one sitting? Split it in the phase file. Is something missing? Add it.
6. Write down how each point of the exit gate will be proved.
7. Tell the user, in at most ten short lines:
   - what they will be able to do at the end of this phase
   - what you need from them now (accounts, choices, files), as exact steps
   - at most three questions, only if the answers change what gets built
8. Update the line `**Current phase: N**` in `docs/progress.md`.
9. When the questions are answered, go on with `build-slice`. Do not wait for another "go".
