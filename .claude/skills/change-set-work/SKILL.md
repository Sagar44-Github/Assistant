---
name: change-set-work
description: How changes to user data work in the assistant app - propose, policy, apply, undo, locking, sending twice. Use when adding or changing anything that creates, edits, moves, completes or deletes user data, from a screen, chat, a job or a notification.
---

# Work on a change

Read `docs/03-backend-architecture.md`, sections 8 and 9, first.

1. **Name the operation.** Is it already in the list of operations? Then use it. If not, add it with its Zod schema in `packages/domain`: what goes in, what it does, **what its exact opposite is**.
2. **Write the undo test first.** Take a full picture of the user's data, apply, undo, take another picture. Both must be the same, including order, pinned entries, progress and the plan.
3. **Policy.** Decide by looking at what the plan does afterwards: small and safe applies at once with an undo. Moving other tasks, overflow, deleting, or anything that came from outside needs a yes. The AI's opinion never counts here.
4. **Apply** in one transaction: lock for the user, check the plan version, write, plan again, store the opposite, record the reasons, rebuild the reminders.
5. **Twice and at once.** Test the same key twice, two different changes at the same moment, and a proposal that has become outdated (it must be made again, not forced through).
6. **One sentence for the user,** from a template with facts from the data: "Report moved to Thursday, before 6 PM."
7. **All doors use it:** screen, chat, notification button and job call the same function.

Finished when a search finds no other place that writes these tables, and `data-guard` has nothing serious.
