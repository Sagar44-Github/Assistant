---
paths:
  - "packages/db/**"
  - "packages/core/**"
  - "packages/domain/**"
  - "apps/server/**"
---

# Data, change sets, server

- User data changes only through a change set: build operations, policy, apply with version check, store the exact opposite. Reads are free.
- Every operation has an inverse. The test is always: apply, undo, compare everything.
- One lock per user around planning and applying. Send twice with the same `Idempotency-Key` must change things once.
- Use the transaction helper in `packages/db`. It sets `app.user_id`. Never query without it, and never use the maintenance role in app code.
- A new table needs `user_id`, a policy, `FORCE ROW LEVEL SECURITY`, an index that starts with `user_id`, and a line in the security test.
- Migrations only go forward, in small safe steps: add, fill, switch, remove later. Make a backup before running one on live data.
- Validate with Zod at the edge. Return the one error format (03, section 7). Never show internal errors.
- `src/http` and `src/jobs` never import each other.
- Traffic counts (5 GB a month): no `select *` on big tables, no polling under 15 seconds, pg-boss polling at 60 seconds.
- Memory is 512 MB. Stream files, never load them whole.
- Logs hold ids, codes and durations. Never text the user wrote.
