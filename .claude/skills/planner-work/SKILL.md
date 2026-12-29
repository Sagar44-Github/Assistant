---
name: planner-work
description: How to work on the planning engine of the assistant app (packages/planner), such as slicing, stages A to G, finish-by times, overload, stretch, stability, reasons and risks. Use for every change, bug or question about how plans are made, and when a plan feels wrong.
---

# Work on the planner

The planner decides whether this app is good. A wrong plan looks right, so only worked-out numbers count.

## Build something from the specification

1. Read the section in `docs/07-planner-spec.md` completely, and the corrections in 3.12. Follow the build order in 7.2.
2. Choose the fixtures that must turn green. Work one out **by hand on paper** first, in your answer, so you understand it.
3. Write the smallest pure function. Name things as in the specification (`loadCap`, `finishDay`, `usable`).
4. Run that fixture, then all of them, then the property tests.
5. A fixture fails? Print the plan stage by stage and find the first stage that differs from the hand calculation. Do not guess, and do not touch the fixture.

## A plan from real life feels wrong

1. Get the snapshot that was the input. Make it as small as possible while it still looks wrong.
2. Work out by hand what the specification says. There are two cases:
   - **The code does something else.** New fixture, fix the code.
   - **The code follows the rule, but the rule is bad.** Explain it to the user with the small example, before and after. Change the specification only after their yes, give the correction the next number (C11 and up) and record it in the decisions file.
3. A changed number in section 8 (parameters): change one at a time and compare the plans of all saved snapshots before and after.

## Property tests

Use the twelve rules in section 6 exactly as they are worded there. They were tested, and older wording promised too much. Use fixed seeds, 1 to 6 items of all kinds, days with 0 to 600 free minutes, and at least 5,000 cases for one rule. Shrink every failure to its smallest form and keep it as a fixture. Property 10 is counted, not strict.

## Before saying it is done

All fixtures green and unchanged, properties green, 300 items over 60 days under 500 ms, input object not modified, and `mutation-testing` run on the changed function.
