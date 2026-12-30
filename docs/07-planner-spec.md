# Planner Specification: AI Personal Assistant App (working title)

Version 1.1 · updated 29 December 2026 · Companion to the other documents in this folder

**What changed in 1.1.** The rules were tested with a throwaway planner. All ten worked examples came out exactly as written, so **no example changed**. Random schedules showed ten gaps or contradictions, listed as C1 to C10 in section 3.12 and already built into the sections below (decision D25).

This document defines **exactly** what the planner does, precisely enough to write the code and the tests from it. Section 4 holds ten worked examples with expected outputs. They are your first automated tests (decision D7). Where this document is more precise than the Backend document (section 9), this one wins.

## 0. How to use this document

1. The fixture files for the worked examples already exist (section 7). Write the test runner for them **before** writing the planner.
2. Implement one stage at a time (section 7.2), turning one more example green each time.
3. Never change a number in an example to make a test pass. If an example looks wrong, change the specification and the example together, and record why.
4. All numbers in the examples use the **example configuration** (section 2). The shipped defaults differ in one value (load factor), so the examples stay easy to check by hand.

## 1. Model

### 1.1 Conventions

- All times are **integer minutes**. Within a day, time is counted from the start of the user's waking day (minute 0 is wake time). Clock times in examples assume waking from 07:00.
- For **today (D0), minute 0 is now** and `wakeLen` is the time left. The caller shifts today's fixed intervals and deadline minutes (Backend section 9.2). (C7)
- **Days** are indexed from today: D0 is today, D1 tomorrow, and so on. The planner never reads a clock or a calendar. The caller supplies day data.
- `floor5(x)` rounds down to a multiple of 5. `round5(x)` rounds to the nearest multiple of 5, halves up. `ceil30(x)` rounds up to a multiple of 30.
- The planner is a pure function. The same input always returns the same output.

### 1.2 Item kinds and tiers

| Kind | Tier | Meaning |
| --- | --- | --- |
| fixed, event | 0 | Immovable. Not allocated. Events reduce the capacity of their day. |
| exam | 1 | Hard deadline, revision slices added |
| deadline | 2 | Hard deadline (report, submission) |
| task | 3 | Soft target day. May slip past it when the plan is overloaded. |
| goal | 4 | Low-priority daily reminder, never causes overflow |

Vague items have no date and are never passed to the planner.

### 1.3 Input and output

```ts
type DayInput = {
  day: number;               // 0 = today
  wakeLen: number;           // waking minutes (remaining minutes for today)
  blocks: number;            // routine minutes (meals, gym, commute)
  fixed: { start: number; end: number }[];   // fixed intervals, minutes from wake
  events: { id: string; penalty?: number }[];  // events on this day
  exceptionFactor: number;   // 1 normal, 0 to 1 reduced capacity
  stretch: number;           // accepted extra minutes
};
type ItemInput = {
  id: string; kind: 'exam' | 'deadline' | 'task' | 'goal';
  remaining: number;         // minutes of effort left
  deadlineDay: number;       // day index; deadlineMin = minute of day (optional)
  deadlineMin?: number;
  categoryRank: number; categoriesTotal: number;
  daysSinceProgress: number;
  parts?: number[];          // optional natural slices
  missedMin7d?: number;
  notBefore?: number;        // first day index it may use. 1 = its part of today is done, more is offered, never forced (EAR-1)
};
type PlanInput = {
  days: DayInput[]; items: ItemInput[]; config: Config;
  previous?: Entry[]; frozen?: Entry[];   // frozen = started, done or pinned by the user
};
type Entry = {
  itemId: string; day: number; kind: 'work' | 'revision' | 'goal' | 'event';
  ordinal: number; minutes: number; finishBy: number | null;
  stage: 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G'; reason: string;   // E = copied event
  unreachable?: boolean;     // section 3.8
};
type PlanResult = {
  entries: Entry[]; overflow: { itemId: string; minutes: number }[];
  risks: Record<string, 0 | 1 | 2 | 3>;
  overload: null | {
    shortfallMin: number; stretchPlan: { day: number; extra: number }[];
    stretchSufficient: boolean; allDeadlines: boolean; deferred: Entry[];
  };
  loads: { day: number; used: number; loadCap: number; hardCap: number }[];
  notToday?: { itemId: string; code: NotTodayCode; nextDay: number | null; blockedBy: string[] }[]; // section 3.13
};
```

## 2. Configuration

| Parameter | Shipped default | Example configuration |
| --- | --- | --- |
| loadFactor | 0.85 | **0.80** |
| maxSlice, minSlice | 120, 20 | 120, 20 |
| guaranteeCadence (days) | 3 | 3 |
| bufferShare, maxBuffer | 0.15, 3 | 0.15, 3 |
| minBuffer by tier | exam 1, deadline 1, task 0 | same |
| revisionShare (exams) | 0.20 | 0.20 |
| finishBySlack | 0.15 | 0.15 |
| windDown (minutes before end of waking day) | 30 | **60** |
| goalMin, goalHorizonDays | 20, 7 | 20, 7 |
| stretchMax per day, stretchStep | 90, 30 | 90, 30 |
| maxSlipDays (tasks) | 7 | 7 |
| defaultEventPenalty, allDayEventPenalty | 180, 360 | same |

Example day shape: waking window 07:00 to 23:00, so `wakeLen` is 960 and `dayEnd` is 900 (22:00) after the wind-down. Examples give a day's **free minutes** directly, to avoid repeating routine arithmetic.

## 3. Algorithm

### 3.1 Day grid

For each day:

```
baseFree = max(0, wakeLen - blocks - sum(fixed lengths) - eventPenalties)
free     = floor(baseFree * exceptionFactor)
loadCap  = floor5(free * loadFactor) + stretch
hardCap  = floor5(free) + stretch
```

A limit the user has set for that day of the week (`DayInput.limit`) can only make a day smaller, never bigger than what really fits.

An event's penalty is its `penalty`, or `defaultEventPenalty` if none is given. Stretch adds fully to both caps. `used(day)` is the sum of minutes already placed.

### 3.2 Windows and personal finish day

```
windowDays = deadlineDay + 1
B          = clamp(ceil(bufferShare * windowDays), minBuffer(tier), maxBuffer)
finishDay  = max(0, deadlineDay - B)         // 0 if deadlineDay <= 0
usable     = days 0 .. finishDay
```

Overdue items (`deadlineDay < 0`) use `finishDay = 0` and are flagged risk 3.

### 3.3 Slicing, revision and guarantee

- **Slicing a total T:** if T is below minSlice, one slice of T. Otherwise `n = ceil(T / maxSlice)`, `base = floor5(T / n)`, `extra = T - base*n` (a multiple of 5), and the first `extra/5` slices get 5 extra minutes. If the item has `parts`, each part is one slice.
- **Revision (exams only):** `R = round5(revisionShare * remaining)`, skipped if R is below minSlice **or if there is only one usable day** (C1). Work total = remaining - R. `revStart = finishDay - ceil(usableDays / 3) + 1`. Revision slices are placed on days `revStart..finishDay`. Work slices prefer days before `revStart`.
- **Guarantee (no dropping):** `guaranteeDays` is the count of usable days before `revStart` (all usable days if there is no revision). `g = min(ceil(guaranteeDays / cadence), number of work slices)`. Guarantee slices are the first g work slices, aimed at offsets 0, cadence, 2\*cadence and so on. A day has room if the slice fits under its loadCap, or failing that under its hardCap. If the aimed day has no room, use the first later day (up to the end of the item's work days) with room.

### 3.4 Priority order

Items are sorted by **tier ascending, score descending, deadlineDay ascending, id ascending**.

```
importance  = (N - rank) / (N - 1)         // 1 when N = 1
urgency     = 1 / (1 + finishDay)
effortShare = min(1, remaining / sum(loadCap over usable days))
staleness   = min(1, daysSinceProgress / 7)
score       = round(1000 * (0.40*importance + 0.35*urgency + 0.15*effortShare + 0.10*staleness))
```

### 3.5 Placement stages

Stages run in order. In every stage "best day" means the day with the **lowest ratio** `(used + slice) / cap` among days where `used + slice <= cap`. Ties go to the **earlier day**.

| Stage | What | Cap used |
| --- | --- | --- |
| A | Guarantee slices, items in priority order. Placed on their aimed day. | loadCap, then hardCap if it does not fit |
| B | Revision slices (exams), within the revision days | loadCap |
| C | Remaining work slices, items in priority order. Work days only (before revStart for exams). | loadCap |
| D | Slices still unplaced, in priority order, over **all** usable days. If a slice fits nowhere and one of those days has accepted stretch, it may be split (section 3.10). | hardCap |
| F | Relief for what is still unplaced (section 3.6) |  |
| G | Goals (section 3.6) | loadCap |

Anything unplaced after stage F is **overflow**.

### 3.6 Relief and goals

**Stage F, for each overflow slice S in priority order:**

0. Look again at S's usable days under hardCap. An earlier move may have freed room, and then S is simply placed (C2).
1. If S belongs to a **task** (tier 3): move S to the first day after the task's finishDay, within maxSlipDays, where loadCap has room. Reason code OVERFLOW\_DEFERRED.
2. Otherwise (tier 1 or 2), first try a **harmless swap** (C3): take a placed slice of **another tier 1 or 2 item** on one of S's usable days whose removal alone frees enough room, and move it to the best day (stage D rule) that is usable for that item but not for S. Nothing becomes late. Try the lowest priority first (tier descending, score ascending, id descending, ordinal descending). Reason code NEW\_HIGHER\_PRIORITY for the moved slice.
3. If no swap works, look for relief candidates, which are placed slices of **tier 3 tasks** on days within S's usable days whose removal alone frees enough room under hardCap. Take the lowest priority first (tier descending, score ascending). Move that slice to the first day after its own finishDay (within maxSlipDays) where loadCap has room, then place S in the freed room. Reason code OVERFLOW\_DEFERRED for the moved slice. If the candidate has nowhere to go, try the next one.
4. If no move is possible, S stays overflow. After the last slice, go through the slices that are still overflow again with steps 0 to 3, until a full pass places nothing.

**Stage G (goals):** for each day in `0..goalHorizonDays-1`, if `loadCap - used >= goalMin`, place one goal entry of goalMin. Otherwise skip. Skipped goals never cause overflow or risk.

### 3.7 Frozen entries and stability

- **Frozen entries** (already started or done today) are placed first, unchanged, and count toward `used`. Their minutes are part of the item's `remaining`, so subtract them before slicing. An entry the user moved by hand (pinned) is passed in as frozen. (C8)
- **Stability pass**, after stage F and before goals (C4): for each entry whose day differs from the same stable key in the previous plan (`itemId, kind, ordinal`), move it back if its previous day still has room under loadCap and moving does not make that day's ratio exceed the current day's ratio by more than 0.05. Examples without a previous plan skip this pass.

### 3.8 Finish-by times

For each day, take its work and revision entries and order them by **urgency**: absolute deadline ascending (deadlineDay, then deadlineMin), then tier, then item id, then ordinal. Then walk **backward** from `dayEnd`:

```
t = dayEnd
for entry from LAST to FIRST in that order:
    finishBy = t
    if entry's item deadline falls on this day: finishBy = min(finishBy, deadlineMin)
    walk back from finishBy over non-fixed time for ceil(minutes * (1 + slack)) minutes
    t = floor5(the point reached), but never below 0
    if t falls inside a fixed interval: t = start of that interval
```

Events and goals have `finishBy = null`. The most urgent entry gets the earliest finish-by. Under loadCap, total work times (1 + slack) stays below the free time, so the chain fits. On a day filled up to hardCap, or with a deadline early in the day, the chain can run out of time. If the walk back would pass minute 0, stop at 0 and mark that entry **unreachable**. The app then shows "as soon as you can" instead of a time. (C5)

### 3.9 Risk levels

`slackDays = deadlineDay - (last day with an entry for the item)`.

| Level | Condition |
| --- | --- |
| 3 | Item has overflow, is overdue, or has an unreachable entry (section 3.8) |
| 2 | slackDays is 0 or less, or `missedMin7d > 0` |
| 1 | slackDays is 1 |
| 0 | Otherwise |

### 3.10 Overload report

Created only if overflow exists.

- `shortfallMin` is the total overflow minutes.
- **Stretch plan.** Candidate days are the usable days of items that have overflow. Order them by `used / hardCap` ascending, then by day. For each, `extra = min(stretchMax, ceil30(remaining shortfall))`, until the shortfall is covered. `stretchSufficient` must be **proved, not added up** (C9): run the planner once more on the same input plus this stretch plan. No overflow means true. Otherwise add the new shortfall on top by the same rule (never above stretchMax per day) and try again, at most 3 trial runs in total. Stop early if no day can take more. If a trial works, return that plan with `stretchSufficient` true. If none works, return the first plan with false. If the first plan does not even cover the sum, it is false without a trial. A trial run never starts trials of its own. When stretch is accepted and the planner re-runs, a slice that fits nowhere in stage D or F may be split: go through its usable days by most free room under hardCap (ties to the earlier day), give each day as much as fits, and never create a piece below minSlice. If the whole slice cannot be placed this way, place none of it. Pieces keep the slice's ordinal with a suffix and get the reason STRETCH\_ACCEPTED.
- **Not too many in a row (OVL-3).** `stretchRow` in the configuration says how many longer days may follow each other. The app uses 3, without the setting there is no limit. A candidate day is left out when, together with the longer days beside it (accepted ones, proposed ones, and `stretched`, the number of longer days right before today), the row would be longer. `resting` is true when a day was left out for this reason. What the user makes longer by hand is not touched.
- `deferred` lists the slices moved by relief.
- `allDeadlines` is true if overflow remains after stage F and every remaining overflow item is tier 1 or 2. The chat layer then asks the user which deadlines to protect.

### 3.11 Reason codes and determinism

A new entry gets GUARANTEE\_SLICE (stage A), OVERFLOW\_DEFERRED (relief), STRETCH\_ACCEPTED (placed using stretch minutes) or, if the item has a recent miss and now has more slices than before, TASK\_MISSED. A moved entry gets TASK\_MISSED, CAPACITY\_REDUCED, DEADLINE\_CHANGED, PULLED\_FORWARD or otherwise BALANCING. All arithmetic is on integers. Floats appear only in the score and ratio comparisons, and ratios are compared as exact fractions (cross-multiplied) to avoid rounding noise. Sorting uses the stable keys given above, never insertion order.

### 3.12 Corrections in version 1.1

| # | Problem found | Correction |
| --- | --- | --- |
| C1 | An exam due tomorrow has one usable day. All of it counted as revision time, so its study slices were placed last, after lower-priority work. | No revision slices when there is only one usable day |
| C2 | After relief freed space, later overflow slices were not checked against it and stayed "does not fit" | Stage F step 0, plus one final look |
| C3 | Something due next week could take time today that an exam today needed, and relief only moved tier 3 tasks | The harmless swap in stage F |
| C4 | The stability pass ran before relief. An unchanged plan could then change on the next run, which breaks property 9. The Backend document had the right order. | Stability pass after stage F |
| C5 | Finish-by times could fall before the day began | Stop at minute 0, mark as unreachable, risk 3 |
| C6 | Properties 5, 6, 8, 10 and 11 promised more than the algorithm can give, so correct code would have failed them | Reworded in section 6 |
| C7 | "Today partly gone" (EC6) shortened the day but did not say where minute 0 is | For today, minute 0 is now |
| C8 | Nothing said what happens to a task the user dragged to another day on the next replan | It is pinned, and passed as frozen |
| C9 | `stretchSufficient` only compared sums. In 1 of 7 cases the app would have said "stay up longer and it all fits", and it did not. | A trial run proves it before the app says it |
| C10 | Example E6 expects one entry for the event, but the input did not say which event it was | Events carry an `id`. The planner copies each one to the plan as a single entry of kind event with 0 minutes, no finish-by and stage E. |

In 20,000 heavy random schedules, the corrections reduced the cases with overflow by 18% and the overflow minutes by 20%. Properties 1 to 9, 11 and the pinned rule held in all 24,000 cases of the final check.

**One idea for later, not applied.** In example E10 the task moves past its target day although the day before still has room. A harmless swap for tier 3 tasks would avoid that, but it would change an approved example. Ask the user before changing it, once real use shows whether it matters.

### 3.13 Why something is not on today (added in version 1.2)

After stage G and the finish-by times, the planner writes one row for **every open work item without an entry on day 0**. It only reads the finished plan. Entries, order, risks and loads never change because of it, so every existing example and fixture stays as it is.

`nextDay` is the day of its first entry, or null. `blockedBy` lists the items that hold the most minutes on day 0, at most three, in finish-by order. The **first** rule that fits decides:

| # | Code | When | `blockedBy` |
| --- | --- | --- | --- |
| 1 | `NO_ROOM` | It has overflow and no entry at all | the items of day 0 |
| 2 | `PINNED` | Its first entry is pinned by the user | empty |
| 3 | `MADE_ROOM` | Relief or the harmless swap moved it away from day 0 | the item that got the space |
| 4 | `STAYED` | The stability pass kept it on the day it had before | empty |
| 5 | `REVISION` | Its first entry is a revision slice | empty |
| 6 | `FULL` | Its shortest open slice did not fit under the load cap of day 0 | the items of day 0 |
| 7 | `EMPTIER_DAY` | Otherwise: another day had less load | empty |

An item that already has an entry on day 0 is not listed. If one part is today and another part later, the page says so from the entries themselves.

**Tests.** New ones, next to the old: every open work item is either on day 0 or in `notToday` exactly once, and the plan with and without this step is identical.

### 3.14 What was missed (added in version 1.3, decision D47)

There are two ways, and the user has one switch for them (`users.missed_on_top`).

**On top (the usual way).** The caller passes every missed part as a frozen entry with the reason `CARRIED`, for day 0. Before anything else is placed, in the order of deadline, tier and id, each one takes the first day from its own day on with enough **real** time: the `hardCap` without the user's limit. A day may not be after the deadline, only a task may slip `maxSlipDays`. `loadCap` and `hardCap` of that day grow by the part, never above the real time. So everything else has the same room as before, and nothing is pushed away while there is real time. If no day has room, the part is planned like all other work.

- After stage F and 3.7, `loadCap` goes back to what was needed: `max(usual loadCap, min(grown loadCap, used))`.
- The stability pass leaves these parts alone. Relief may move them, because something more urgent wins.
- Example: limit 360, day full with 360, 60 missed. The day holds 420 and its limit is 420. With real time for only 400 it stays at 360, and the 60 go to the next day in the same way.

**The caller decides what is `CARRIED`:** parts that were still open when the day changed, and parts that already carry the reason. On the same day also all open parts of today, once the finish-by time of one of them has passed or the user called it a day. What does not fit today any more then comes on top of tomorrow. Goals and pinned parts never. On a day with less time (`exceptionFactor` below 1) nothing is carried: whoever is ill does not have to catch up.

**A day with room (switch off).** The item has `spread: true`. After stage F, its parts leave a day whose `used` is above `loadCap` and go to the emptiest usable day with room under `loadCap`. If there is none, they stay.

Without `CARRIED` and `spread` nothing changes, so every example and fixture stays as it is.

### 3.15 Without finish-by times (added in version 1.4, decision D48)

The user can switch the finish-by times off (`users.finish_times`). The planner still calculates them, because the order of the day comes from them. The server only does not show them: `by` is then empty, except on the day of a real end with a time ("hand in by 5 PM").

**Today stays today.** With times, a new plan in the evening moves away what no longer fits before the night. Without times the user chooses when, so the clock may not do that. The caller passes every open part of today with the reason `HELD`, and `least` for day 0: the minutes that stay there whatever the clock says, at most what the whole day could hold. A held part keeps its day and its old reason. The limit does not grow by it, only up to what is used, so nothing new is put on top late in the evening. Relief may still move it when something more urgent needs the place. That a held part could not be finished before the night is no risk, unless it is due that day.

`HELD` is also used with times: for the rest of today once a part is late (3.14). What today cannot hold any more then goes on top of tomorrow as `CARRIED`.

Nothing is held after the user called it a day, or on a day with less time.

### 3.16 First this, then that (added in version 1.5, PLN-10)

`after` names the items that have to be finished before this one. Who is not in the list any more is done and counts for nothing. A circle is followed only once.

1. **Ends.** What comes first has to be done as early as what follows it: the earlier day, and on the same day the earlier clock time. If what follows is a deadline or an exam, a task before it counts as a deadline.
2. **Share of the days.** What comes first gets its part of the days, by its minutes (with everything before it) against the minutes of what follows. This is only an aim for its personal finish day. If something finds no room that way, the plan is made again without the aim, and the better one is taken.
3. **Order of the days.** The plan is solved. Whoever has a part before the last day of what comes first may not begin before that day, and it is solved again, until nothing changes. A begin only moves later, so this ends. Both may lie on the same day.
4. **Order inside a day.** Finish-by times follow the order, everything else stays as in 3.8.
5. What the user put on a day, and what is carried or held, stays there. The order never moves it.
6. The reason why it is not on today is `AFTER`, with the items that come first.
7. If what comes first waits for somebody (WAI-1), what follows it is on no day either. The `planning` module leaves both out and says so with the same reason. A circle is refused when the order is set.

### 3.17 Sessions for an exam (added in version 1.6, PLN-12)

Only with `config.examParts` (the app uses 3), so the worked examples stay as they are. It counts for an exam with at least two usable days and at least two times `minSlice` of study in all.

1. **How many.** `total` is all the study time, also what is done. The review is `max(minSlice, revisionShare * total)` and does not shrink when something is done. The rest is cut into at least `examParts - 1` sessions, as long as none is shorter than `minSlice` and there are enough days.
2. **When.** The sessions lie evenly over the days before the review. A session that had a day in the plan before keeps it. Without that rule the next session would come to the next morning each time something is done.
3. **The review** lies on the last days it may use, not on the first ones of the last third. While the exam comes nearer, the buffer gets smaller, so the review ends up on the day before the exam.
4. A day without room: the next one with room before the review, then an earlier one, then the stages C to F as always.
5. The reason why it is not on today is `SPREAD`.

### 3.18 Hours with a fresh head (added in version 1.7, PLN-11)

Only on a day with `fresh`, a time from `start` to `end`, and only for items with `heavy`. It changes the finish-by times and the order inside a day, never the day itself. So the worked examples stay as they are.

1. The heavy parts of the day are taken by urgency, as many as fit into the free time from `start` to `end`, each with its slack. They may finish at `end` at the latest. If `end` lies inside a fixed thing, its start counts.
2. What is least urgent of all the others comes after `end`, as long as the evening has room for it. The rest comes before the heavy parts. A real end on the clock always wins, and so does the order of 3.16.
3. If a part would become unreachable that way, or a heavy part would end before `start`, one heavy part less is tried. With none left, the day is as in 3.8.
4. When `end` is over and a heavy part is still open, the `planning` module makes the plan once more. The part stays on today and gets a usual time.
5. The app guesses `heavy` from the kind (an exam) and the scene (maths, code, writing and so on), until the user says it.

## 4. Worked examples

Every example uses the example configuration. "Free" is minutes of free time per day before the load factor. With free = 500: loadCap 400, hardCap 500.

### E1. One task, spread evenly

**Input.** Task A, effort 600, deadline D6, rank 1 of 1. Free 500 on D0 to D6. No fixed items.

**Derivation.** windowDays 7, B = clamp(ceil(1.05) = 2, 0, 3) = 2, finishDay D4, usable D0..D4. Slices: n = 5, 120 each. guaranteeDays 5, g = 2, aimed at D0 and D3. Stage C places the other three by lowest ratio: D1, D2, D4 (all 0.30, earliest first).

**Expected.** One work entry of 120 on each of D0, D1, D2, D3, D4. Finish-by on each day is minute 900 (22:00). Overflow none. Risk 0 (slack 2). Overload null.

### E2. An exam with revision

**Input.** Exam X, effort 900, exam on D8 at 10:00 (minute 180), rank 1 of 1. Free 500 on D0 to D8.

**Derivation.** windowDays 9, B = clamp(ceil(1.35) = 2, 1, 3) = 2, finishDay D6, usable D0..D6 (7 days). R = round5(180) = 180, work 720. Work slices: 6 of 120. Revision: n = 2, 90 each. revStart = 6 - 3 + 1 = D4. guaranteeDays 4, g = 2, aimed at D0, D3. Stage B puts revision on D4 then D5. Stage C places the remaining four work slices on D0..D3 (loads start at D0 120, D3 120): D1, D2, D0, D1.

**Expected entries.**

| Day | Entries |
| --- | --- |
| D0 | work 120, work 120 |
| D1 | work 120, work 120 |
| D2 | work 120 |
| D3 | work 120 |
| D4 | revision 90 |
| D5 | revision 90 |
| D6 | none |

Finish-by on D0: the later of the two is minute 900 (22:00), the earlier is floor5(900 - 138) = 760 (19:40). Risk 0 (last entry D5, slack 3).

### E3. An exam and a deadline collide (overflow)

**Input.** Exam E: effort 600, exam D3 at 10:00. Report R: kind deadline, effort 960, due D3 at 17:00 (minute 600). Free 500 on D0 to D3.

**Derivation.** Both: windowDays 4, B = clamp(ceil(0.6) = 1, 1, 3) = 1, finishDay D2, usable D0..D2. Exam: R = 120, work 480 (4 x 120), revision 1 x 120 on D2 (revStart = 2). Report: 8 x 120. Order: exam, then report (tier). Stage A: exam slice to D0, report slice to D0. Stage B: revision to D2. Stage C: exam work goes to D1, D1, D0 (loads reach D0 360, D1 240). Report: D2, D1, D2 (stops when no day has room under loadCap 400: all three days are at 360). Stage D (hardCap 500), report: D0, D1, D2, then the next slice fits nowhere.

**Expected.** Each of D0, D1, D2 holds 4 slices (480 minutes).

| Day | Entries |
| --- | --- |
| D0 | exam work x2, report x2 |
| D1 | exam work x2, report x2 |
| D2 | exam revision, report x3 |

- **Overflow:** report, 120 minutes.
- **Relief:** no tier 3 tasks, so nothing can move.
- **Overload:** shortfallMin 120. Stretch plan: D0 +90, D1 +30, `stretchSufficient` true. `allDeadlines` true.
- **Risks:** exam 1 (last entry D2, deadline D3), report 3 (overflow).
- **Finish-by on D0** (order by deadline: exam, exam, report, report): 15:00 (minute 480), 17:20 (620), 19:40 (760), 22:00 (900).

### E4. Finish-by times around fixed classes

**Input.** One day D0 with a fixed interval at minutes 120 to 480 (09:00 to 15:00). Three entries already placed on D0: Chemistry 150 (due today 18:00, minute 660), Maths 90 (due today 20:30, minute 810), Outline 60 (due D1).

**Derivation.** Urgency order: Chemistry, Maths, Outline. t = 900. Outline: finishBy 900 (22:00), t = floor5(900 - 69) = 830. Maths: min(830, 810) = 810 (20:30), t = floor5(810 - 103.5) = 705. Chemistry: min(705, 660) = 660 (18:00), t = floor5(660 - 172.5) = 485, which is after the fixed interval ends at 480, so no adjustment.

**Expected finish-by.** Chemistry 18:00, Maths 20:30, Outline 22:00.

### E5. A missed slice and partial progress

**Input.** Report REP: kind deadline, effort 480, 25% done (120 done), so remaining 360. Today is the old D2, now index D0, with deadline at index D2. Previous plan: four slices of 120 (done, missed, planned, planned). One entry is missed. `missedMin7d = 120`. Free 500.

**Derivation.** windowDays 3, B = clamp(ceil(0.45) = 1, 1, 3) = 1, finishDay D1, usable D0, D1. Slices: 3 x 120. g = 1, aimed at D0. Stage C: D1, then a tie at 0.6 goes to D0.

**Expected.** D0: two work entries (240). D1: one work entry (120). The extra entry on D0 carries reason TASK\_MISSED. Risk 2 (missedMin7d is above 0). Only the remaining 360 minutes were planned. The finished 120 never returns.

### E6. An event creates no preparation work

**Input.** Task B: effort 360, deadline D5. Event Fishing on D3 with penalty 180. Free 500 except D3: free = 500 - 180 = 320 (loadCap 255, hardCap 320).

**Derivation.** windowDays 6, B = clamp(ceil(0.9) = 1, 0, 3) = 1, finishDay D4, usable D0..D4. 3 x 120. g = 2, aimed at D0 and D3. D3 has loadCap 255 and can hold 120. The third slice goes to D1 (ratio 0.30, earliest).

**Expected.** Task B: work 120 on D0, D1 and D3. Fishing: **one** entry of kind event on D3 with 0 minutes and no finish-by. **No entries of any kind for Fishing on any other day.**

### E7. Everything is a deadline

**Input.** Deadlines A, B, C, each effort 240, due D1, ranks 1, 2, 3 of 3. Free 500 on D0 and D1.

**Derivation.** windowDays 2, B = clamp(1, 1, 3) = 1, finishDay D0, usable D0 only. Scores differ only by importance (1, 0.5, 0): order A, B, C. Stage A: one slice each on D0 (360). Stage C: nothing fits under loadCap 400. Stage D (hardCap 500): A's second slice (480). B and C second slices do not fit.

**Expected.** D0: A x2, B x1, C x1. Overflow: B 120, C 120. No relief candidates. Overload: shortfallMin 240, stretch plan D0 +90 only, `stretchSufficient` false, `allDeadlines` true. Risks: A 1, B 3, C 3.

### E8. A sick day

**Input.** The task from E1 (effort 600, deadline D6). Exceptions: D0 factor 0, D1 factor 0.5. Free 500 elsewhere.

**Derivation.** D0: free 0, caps 0. D1: free 250, loadCap 200, hardCap 250. B = 2, finishDay D4. Guarantee aimed at D0 and D3. D0 has no capacity, so the first guarantee slice moves to D1. Stage C: D1 cannot take another (240 is above 200). D2 (0.30), D4 (0.30), then a tie at 0.60 goes to D2.

**Expected.** D0: nothing. D1: 120. D2: 240. D3: 120. D4: 120. Total 600. Risk 0.

### E9. Goals fill spare time only

**Input.** Goal G (daily reminder). Entries already placed by earlier stages: D0 used 360, D1 used 400, D2 used 0. loadCap 400.

**Expected.** D0: room 40, so one goal entry of 20. D1: room 0, skipped. D2: goal entry of 20. And so on through D6. No overflow, no risk, even where skipped.

### E10. A task slips to make room for a deadline

**Input.** Deadline X: effort 480, due D1. Task T: effort 240, target D2. Free 500 on D0 to D9.

**Derivation.** X: windowDays 2, B = 1, finishDay D0 (usable D0). 4 x 120. T: windowDays 3, B = clamp(1, 0, 3) = 1, finishDay D1. 2 x 120. Stage A: X1 on D0, T1 on D0 (240). Stage C: X2 on D0 (360), X3 and X4 do not fit under 400; T2 goes to D1. Stage D: X3 on D0 (480), X4 does not fit. Stage F: X4 is overflow. The relief candidate is T1 (a tier 3 slice on D0). T1 moves to the first day after T's finishDay with room: D2. X4 now fits on D0 (360 + 120 = 480).

**Expected.** D0: X1, X2, X3, X4 (480). D1: T2 (120). D2: T1 (120, reason OVERFLOW\_DEFERRED). Overflow none. `deferred` contains T1. `allDeadlines` false. Risks: X 1, T 2 (its last entry is on its deadline day).

## 5. Edge cases

Each edge case becomes a fixture.

| ID | Case | Required behavior |
| --- | --- | --- |
| EC1 | Deadline today (deadlineDay 0) | finishDay 0, B = 0, only today is usable |
| EC2 | Deadline in the past | finishDay 0, placed today if possible, risk 3 |
| EC3 | remaining is 0 or less | No entries |
| EC4 | remaining below minSlice | One slice of that size |
| EC5 | A day with zero capacity | Never receives entries. Guarantees move to the next day with room. |
| EC6 | Today partly gone | Minute 0 is now, `wakeLen` is the remaining minutes. Capacity shrinks. |
| EC7 | Equal scores | Order by deadlineDay, then id |
| EC8 | A single part larger than the hard cap | Overflow with a PART\_TOO\_LARGE note |
| EC9 | Two events on one day | Penalties add and cannot push free time below 0 |
| EC10 | All-day event | Use a larger penalty supplied by the caller. The default is not assumed for all-day events. |
| EC11 | Daylight saving day | Capacity uses `wakeLen` in minutes. Clock time is never used. |
| EC12 | Frozen entry | Never moved and counts toward `used` |
| EC13 | Stretch accepted | Both caps rise by the stretch minutes |
| EC14 | Goal with no room anywhere | No entries, no error |
| EC15 | Item whose usable window is entirely zero capacity | All slices overflow, `allDeadlines` follows the tier rule |
| EC16 | Exam due tomorrow next to a lower-priority task (C1) | No revision slices. The exam's work is placed before the task's. |
| EC17 | Exam today, another exam next week (C3) | Next week's slice moves to a later day of its own, and today's exam fits |
| EC18 | The same input again, after a plan that needed relief (C4) | Exactly the same plan |
| EC19 | More work today than time before the deadline (C5) | finishBy is never below 0, risk 3 |
| EC20 | Pinned entry (C8) | Stays on its day in every later plan |
| EC21 | The stretch adds up, but the pieces would not fit (C9) | The planner asks for enough, or says it is not sufficient |

## 6. Property tests

Run each against randomly generated inputs (a property-testing library such as fast-check works well).

1. **Determinism.** The same input returns the same output.
2. **Conservation.** For every item, placed minutes + overflow minutes = remaining. Nothing is created or lost.
3. **Capacity.** On every day, used is at most hardCap. Used exceeds loadCap only through stage A (guarantee), D or F.
4. **No fixed overlap.** Finish-by chains never place an entry inside a fixed interval.
5. **No-drop.** Every open non-goal item with remaining above 0 has at least one entry or some overflow. Unless it overflowed or needed stage D or F, it has at least `g` entries (section 3.3) on its work days.
6. **Tier order.** If a tier 1 or 2 item has overflow, there is no single tier 3 slice on its usable days whose removal alone would make room for the overflow slice and which has a free day within maxSlipDays. Between tiers 1 and 2 the user decides (`allDeadlines`).
7. **Events never create work.** No entry exists for an event item except its single event entry.
8. **Deadline respect.** No entry of a tier 1 or 2 item is placed after its deadline day. A tier 3 task may slip, but at most maxSlipDays past its finishDay and only with reason OVERFLOW\_DEFERRED. On the deadline day finishBy is at most deadlineMin.
9. **Idempotence.** Feeding the output plan back as `previous` with unchanged inputs returns the same plan.
10. **Less work is not worse.** Not a strict test. With a planner that places slices one by one, reducing one item can sometimes push a slice of another one out (seen in about 1% of random schedules, 4% of the overloaded ones). Count it over 5,000 random cases and fail only if it happens in more than 3% of all.
12. **The order holds (3.16).** No part lies before a part of something that has to come first, as long as the user pinned nothing.
11. **Stretch keeps its promise.** If `stretchSufficient` is true, accepting the plan and re-running gives zero overflow. Always.
12. **Frozen stays.** Frozen entries appear unchanged in every output.

## 7. Fixtures and build order

### 7.1 Fixture format

The files for E1 to E10 and the new edge cases **already exist** in `packages/planner/test/fixtures` and were checked by running them. Read the `README.md` there. The format looks like this:

```json
{
  "id": "ec20-pinned",
  "about": "C8: the user dragged one slice to day 3. It stays there and only the rest is planned.",
  "config": "example",
  "days": {
    "count": 7,
    "default": {
      "free": 500,
      "wakeLen": 960
    }
  },
  "items": [
    {
      "id": "A",
      "kind": "task",
      "remaining": 360,
      "deadlineDay": 6,
      "categoryRank": 1,
      "categoriesTotal": 1,
      "daysSinceProgress": 0
    }
  ],
  "frozen": [
    ["A", 3, "work", 120]
  ],
  "expect": {
    "entries": [
      ["A", 0, "work", 120],
      ["A", 3, "work", 120],
      ["A", 3, "work", 120]
    ],
    "finishBy": {
      "0": [
        900
      ],
      "3": [
        760,
        900
      ]
    },
    "overflow": [],
    "risks": {
      "A": 0
    },
    "overload": null
  }
}
```

### 7.2 Build order (test first)

| Step | Code | Tests that go green |
| --- | --- | --- |
| 1 | Day grid, windows, slicing, priority sort | Unit tests for sections 3.1 to 3.4 |
| 2 | Stages A and C | E1, E8 |
| 3 | Revision (stage B) | E2 |
| 4 | Stage D and the overload report | E3, E7 |
| 5 | Events and fixed intervals | E6 |
| 6 | Finish-by assignment | E4, the finish-by checks in E1 to E3 |
| 7 | Risk levels and reasons | E5 |
| 8 | Relief (stage F) | E10 |
| 9 | Goals (stage G) | E9 |
| 10 | Stability and frozen entries | Properties 9 and 12, EC12 |
| 11 | All edge cases and property tests | EC1 to EC21, properties 1 to 12 |
| 12 | Reasons for "not today" (3.13) | Its own tests, and all fixtures unchanged |

When asking your AI assistant for each step, give it this document's section, the fixtures to satisfy, and the instruction not to change any fixture. Read the allocation and finish-by code yourself line by line, because those two parts decide whether plans feel right.

## 8. Parameters to tune after real use

These are starting values, not decisions. Change one at a time, and add a fixture for the case that motivated the change.

- **loadFactor** (0.85): lower it if plans feel crammed, raise it if days feel too empty.
- **bufferShare and minBuffer:** how early the planner aims to finish before a deadline.
- **revisionShare** (0.20) and the revision window length for exams.
- **guaranteeCadence** (3): how often a lower-priority item gets a touch.
- **finishBySlack** (0.15) and windDown.
- **Score weights** in section 3.4.
- **Tie-break direction** (earlier day): a later-day tie-break would back-load work instead of building a cushion.
- **maxSlipDays** for tasks.
