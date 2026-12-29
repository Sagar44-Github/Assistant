---
name: finish-phase
description: Checks a phase of the assistant app against its exit gate with real proof and closes it. Use when all slices of a phase are ticked, or when the user asks whether a phase is done or wants to move on.
---

# Finish a phase

1. Run the `phase-inspector` helper. For phases 1 to 8 also run `data-guard`, for phase 3 `planner-checker`, and for phases 0, 4 and 8 `look-and-feel-critic`.
2. Fix what they found, slice by slice, with tests. Run the inspector again if anything important changed.
3. Prove every point of the exit gate yourself: command and result, picture, or measurement. Not "should work".
4. Give the user the points only they can check, as a short list with exact steps on the phone ("open…, tap…, you should see…"). Wait for the answers.
5. Compare the documents with the code. Correct whichever is wrong.
6. Tell the user in simple words: what they can do now, what is proven, what is not perfect. **They** decide whether the phase is closed.
7. After their yes: tick the gate, shorten the log of this phase in `docs/progress.md` to one line, set the next phase, commit, and offer to start it.

A phase with an unproven point stays open, unless the user says it is fine. Then write that down under "Open" in `docs/progress.md`.
