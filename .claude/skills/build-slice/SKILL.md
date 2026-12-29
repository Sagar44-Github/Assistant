---
name: build-slice
description: Builds the next small piece of the assistant app, from the phase checklist or from a new wish of the user. Use whenever the user says continue, next, go on, build, add or implement something in this project.
---

# Build one slice

1. **Choose.** The next open checkbox of the current phase, or what the user asked for. A new wish: does it fit this phase? If it belongs to a later one, write it into that phase file, say so, and build it now only if the user insists.
2. **Understand.** Read the PRD lines in brackets and the document sections for this part. If something is unclear, contradicts a decision or can be read in two ways, ask one short question. Otherwise do not ask.
3. **Say it in one sentence:** what will work afterwards that does not work now.
4. **Pick the skills** from the table in `CLAUDE.md`. Take every row that fits. A slice often needs three: for example data, server and screen.
5. **Test first** for logic: write it, see it fail for the right reason. For a screen, write down what must be visible in each state.
6. **Build the smallest thing** that does the whole job. Whole means from the database to the screen if the slice has a screen. No placeholders and no invented data left behind.
7. **Check yourself.**
   - `pnpm check`
   - Run the app and use the new thing as the user would, including a wrong input, an empty state and being offline
   - `code-review` on the changes. For planner, data or screens also the matching helper from `.claude/agents`.
8. **Show it.** What works now, how to try it, one picture if it is a screen. Say plainly what was not checked.
9. **Save it.** Tick the box in the phase file, use `save-progress`, make one commit.

If you are stuck on the same problem after three real attempts, stop. Explain in simple words what you tried and learned, and offer two ways forward.
