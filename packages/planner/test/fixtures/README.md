# Planner fixtures

Each file is one planning case with its expected result. **Never edit an expected result to make a test pass.** If a fixture and the code disagree, the code is wrong until `docs/07-planner-spec.md` says otherwise. If you believe the fixture itself is wrong, stop and show the user why.

`e01` to `e10` hold the expected results written in the specification. `ec16`, `ec17`, `ec19`, `ec20` and `ec21` cover the corrections of version 1.1. All were checked by running a separate throwaway planner. Still to write in Phase 3: the other edge cases (EC1 to EC15, EC18) and the property tests.

## How to read a file

| Field | Meaning |
| --- | --- |
| `config` | `example` means the "Example configuration" column in section 2 of the specification |
| `days.count`, `days.default`, `days.overrides` | How many days, what each looks like, and which day indexes differ |
| `free` | Free minutes **before** events, fixed intervals and exceptions. The loader turns it into `blocks = wakeLen - free`. |
| `items` | `ItemInput` objects |
| `frozen` | `[itemId, day, kind, minutes]`, already placed. Ordinals count up in file order. |
| `previous` | Entries of the plan before, for the reasons and the stability pass |
| `unit: "finishBy"` | Test only the finish-by function. `placed` holds the entries, `expect.finishByItem` the results. |

## What to compare

| Field in `expect` | Check |
| --- | --- |
| `entries` | `[itemId, day, kind, minutes]`. Same list, any order. |
| `finishBy` | Per day, the finish-by minutes sorted upwards. Only the listed days are checked. |
| `overflow` | `[itemId, minutes]`, in priority order |
| `risks`, `overload` | Exact match. `overload.deferred` lists item ids only. |
| `deferredItems`, `reasonsInclude` | These items were deferred. At least one entry of that item on that day (`item@day`) has the reason. |
