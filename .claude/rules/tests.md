---
paths:
  - "**/*.test.ts"
  - "**/*.test.tsx"
  - "**/*.spec.ts"
  - "**/e2e/**"
---

# Tests

- Write the test first for logic, and see it fail for the right reason.
- Test what the user would notice, not how the code is built.
- No real clock, network, AI or randomness. Use `packages/testkit` (fake clock, builders, fixed seeds).
- Database tests use a real Postgres, as the `app` role, never as superuser. A superuser skips row-level security, so the test would prove nothing.
- Never weaken, skip or delete a failing test to get green. If the test is wrong, say why first.
- A bug gets a test that fails without the fix.
- Names say the rule: "a missed task moves to the next free day".
