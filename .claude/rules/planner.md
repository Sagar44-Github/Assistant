---
paths:
  - "packages/planner/**"
  - "packages/core/planning/**"
  - "packages/core/src/planning/**"
---

# Planner

- `docs/07-planner-spec.md` is the law, word for word. Read the section you are changing before you change it.
- Pure functions only. Time, days, config and data come in as arguments. The same input gives exactly the same output.
- Whole minutes. No floats except in the score and in ratio comparisons, compared the way section 3.11 says.
- Sort by stable keys, with the item id as the last one. Never rely on object or database order.
- Fixtures are fixed. If one fails, the code is wrong. Think the case through by hand before touching anything.
- A planner bug gets a new fixture first, small enough to check by hand.
- The planner returns reason codes, never sentences.
- Clock times, time zones, the waking day and "minute 0 is now" belong to the caller (`docs/03-backend-architecture.md`, section 9.2).
- After a change: all fixtures, all property tests, and the speed test with 300 items.
