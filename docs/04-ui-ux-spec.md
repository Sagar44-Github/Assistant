# UI/UX Design System and Frontend Specification: AI Personal Assistant App (working title)

Version 1.2 · updated 29 December 2026 · Companion to the PRD, the TRD and the Master Backend Architecture

**What changed in 1.2.** The world is decided (D28 to D39): one building at night, every page is a place in it. This document says **what each screen does**. **How it looks and moves** is in `docs/design/design-system.md`, which wins over this document for everything visual. **Every screen can be tried** in `design-lab/05-complete` (`node design-lab/serve.mjs`, then `http://localhost:4600/05-complete/`). Open it before you build a screen.

**Names.** Some screens have other names than the code. The code names stay in the database and the API.

| On the screen | In code and API |
| --- | --- |
| Folder | area |
| No date yet | vague item |
| What comes first?, Priorities | categories |
| Throw in | dump, inbox entry |
| Finish by | finish-by of a plan entry |
| Your limit | load cap |

Release tags match the earlier documents: **\[V1\]**, **\[V1.5\]**, **\[LATER\]**. Endpoint and module names refer to the Master Backend Architecture. Where a fact depends on a library's or platform's current behavior it is marked **verify**.

## 0. Design stance and scope

**Stance (the user's words).** "Insane 3D app", heavy animations, newly designed icons, a complete new design that is not inspired by giants like Notion, and it may be heavy on the phone.

**What that means here**

| Rule | Detail |
| --- | --- |
| Original identity | Own palette, type, shapes, icon set, 3D world and motion language. If a screen could be mistaken for Notion, Todoist, Google Calendar, Linear or an Apple app, redo it. |
| 3D is part of the product | 3D carries meaning (time, load, progress, pressure). It is not a background video behind ordinary cards. |
| Words stay readable | Task names, times and warnings are real HTML text, never pixels inside the 3D scene. They must be readable at once, in sunlight, at a glance. |
| Spectacle never blocks | A tick, a reminder or an undo works immediately, even while something is animating or the 3D is still loading. |
| Always a way down | One setting, **effects level**: full, light or off. If the phone asks for less movement, the app asks once and suggests light (D37). If 3D cannot start, the app falls back by itself and still works fully. |

**Scope.** An installable Android-first PWA that scales up to tablet and desktop, plus the frontend architecture that builds it. The backend is specified in the Master Backend Architecture and is the only data source.

## 1. UX principles

1. **Rich, but the message comes first.** The look can be spectacular. A deadline at risk must still be the strongest thing on the screen, so never spend warning colors or the loudest motion on decoration.
2. **One obvious next action.** Today always makes the next task clear.
3. **Chat and clicks are equivalent.** Anything you can say, you can also tap, and the other way round.
4. **Show the why.** Every moved task has a one-tap explanation.
5. **Never surprise.** Big changes are previewed, small changes can be undone from a toast.
6. **Thumb first.** Primary actions sit in the lower half of the phone screen.
7. **Edit in place.** Titles, dates, efforts and notes are edited where they appear.
8. **Honest pressure, no shame.** Risk is shown plainly with consequences, never with guilt.
9. **Delight never blocks.** Big moments are welcome, but any touch skips them.
10. **Fast.** Ticks and edits respond instantly (optimistic) and reconcile with the server afterwards.

## 2. Information architecture and navigation

### 2.1 Sitemap

```
App
 |- Today                    the tower (home)
 |    |- One task            at its window
 |    |- Too full            the front door
 |    |- Why today           the key board
 |    |- Morning briefing    the tower from further away
 |    '- Evening check-in    the last lights
 |- Week                     the street
 |    '- Month               the brick wall
 |- Throw in                 a sheet over any page
 |- Chat                     your flat
 |- Folders                  the archive
 |    '- One folder          a desk (papers, to do, dates, your page, folders in it)
 '- More
      |- Inbox               the mail room
      |    '- One letter     check what was found
      |- No date yet         left luggage
      |- Routine             your window
      |- Priorities          the letter board
      |- Notifications       the call board
      |- Search              a plain page
      |- Settings            the fuse box
      '- Getting started     the empty tower, until it is finished
```

### 2.2 Navigation by screen size

| Size | Pattern |
| --- | --- |
| Under 600 px | Bar at the bottom: Today, Week, **Throw in** (center), Chat, Folders, More. More opens a sheet with the other pages. A number on More counts what waits in the Inbox. |
| From 600 px | The words stand in a column on the left, the picture fills the rest. The same bar sits at the foot of the column. There is no sidebar and no icon rail. |

Pages below another page have one way back at the top ("Back to today"). The phone's back button does the same.

### 2.3 Routes

| Path | Screen | Release |
| --- | --- | --- |
| /today | Today | V1 |
| /today/full | Too full | V1 |
| /why | Why today | V1 |
| /briefing, /check-in | Morning briefing, evening check-in | V1 |
| /items/:id | One task | V1 |
| /week, /month | Week and month | V1 |
| /chat | Chat | V1 |
| /folders, /folders/:id | Folders and one folder | V1 |
| /inbox, /inbox/:id | Inbox and one letter | V1 |
| /later | No date yet | V1 |
| /routine | Routine | V1 |
| /priorities | What comes first? | V1 |
| /notifications | Notifications | V1 |
| /search | Search | V1 |
| /settings | Settings | V1 |
| /start | First start and Getting started | V1 |
| /share | Where shared content from other apps arrives | V1 |

Push notifications deep link into these paths, for example `/today` or `/items/:id`.

## 3. Visual foundations

Color, type, spacing, shape, materials and light, the places, motion, sound and haptics are in `docs/design/design-system.md`, exact values in `docs/design/tokens.json`, icons in `docs/design/icons.md`.

These rules always apply:

- **Tokens only.** Every color, size, duration and easing comes from one source, `packages/ui`, for the HTML side and the 3D side alike. Nothing is hard-coded in a component or a shader.
- **Pressure levels.** Four levels (0 normal, 1 needs attention, 2 falling behind, 3 deadline at risk) must be told apart at a glance. Each has its own sign in the building and its own words, never color alone.
- **Contrast.** Text meets WCAG AA against whatever is behind it, including a moving 3D scene. Put a surface behind text where needed. Checked automatically.
- **Numbers** use tabular figures so times line up.
- **Own icons.** One newly drawn set in one style, as SVG components. No emoji and no stock icon library. Icons are for pages and actions. Items have a **scene** instead (D39), folders have only their name.
- **Licenses.** Every font, model, texture and sound is self-made or free to use, with its source noted in `docs/design/assets.md`.

## 4. Layout system

| Rule | Value |
| --- | --- |
| Parts of a page | Words at the top, the picture in the middle, what you can do at the bottom, the bar. The list lies in the dark part of the picture. |
| Pages with things that hang beside words (Why today, No date yet, Notifications, Settings) | One list that scrolls together with its 3D things |
| Side margin | 20 px, 28 px from 1000 px |
| Words column from 600 px | 300 px, 372 px from 1000 px |
| Reading width | 720 px at most for long text |
| Bottom bar | 68 px plus the device's safe-area inset |
| Touch targets | At least 48 by 48 px |
| Before a "yes" | The whole proposal is visible, also on 360 x 640. A long list scrolls above a fixed button row. |
| Safe areas | All fixed bars respect the device insets |

## 5. Component library

> This table says **what each part does**. Its look and motion are in `docs/design/design-system.md`, section 7.

The design system is built on accessible primitives (menus, dialogs, popovers) with our own styling. Every component ships with all its states (default, hover, pressed, focus, disabled, loading, error) and a dark variant.

| Component | Behavior | Release |
| --- | --- | --- |
| Bar | Six places, Throw in at the center, a count on More | V1 |
| Page head | One sentence that says the most important thing, a second line, the way back | V1 |
| Light switch | The tick. Reacts at once. Taking it back turns the light on again. | V1 |
| Task row | Light switch, name, second line with what is left, finish-by and folder. Tap opens the task. Swipe right is done, swipe left is tomorrow, long press opens the steps of 10 %. | V1 |
| Progress steps | Start, 25, 50, 75 %, Done, and steps of 10 % in a sheet | V1 |
| Fact | A small label and its value. Tap to change: deadline, planned day, effort, folder, category, scene, notes. | V1 |
| Load | A sentence ("2 h 25 min of work left") plus the lit building. A tap on the limit shows what fills the day. | V1 |
| Banner | One line below the head, at most one at a time: too full, behind, at risk, offline, AI not available | V1 |
| Sheet | Every question and every small form. Drag, Esc, a tap outside or back closes it and nothing happens. | V1 |
| Proposal | What changes, one row each with the new day and its price, then a yes button that says what happens, and "Leave it" | V1 |
| Toast | One line and Undo, 6 seconds, never over what is needed next | V1 |
| Push inside the app | At the top, with Done and Need more time | V1 |
| Calendar | Today, tomorrow, Saturday, next Monday, then a month. The light under a day shows how full it is, a mark shows days where it would not fit. With an optional time. | V1 |
| Choice list | Name and one line of explanation for each choice | V1 |
| Reason | A sentence, and "What decided it?" with four parts | V1 |
| Candidate row | One thing that was found, with the place in the original, editable, "please check" if unsure | V1 |
| Timetable grid | A week to check before saving | V1 |
| Day strip | 24 hours with blocks for sleep, meals, sport and own things. Drag, or use Earlier and Later. | V1 |
| Paper | A PDF, photo or link in a folder, with its kind and what it was used for | V1 |
| Page editor | Your page in a folder. `/` opens the kinds of blocks. | V1 |
| Chat line | User and app, text arrives while it is written, proposals and short questions inside | V1 |
| Search | Items, folders, notes, papers and places in the app, recent ones first | V1 |
| Scene list | The 27 scenes by name, the suggested one on top | V1 |
| Stage | The one shared 3D canvas behind the HTML. Loads after the words, stops when hidden, gives up by itself if 3D does not work. | V1 |
| Empty, loading, error | One sentence and one action. The words are never replaced by gray bars longer than 300 ms. | V1 |

## 6. Signature touches

### 6.1 Moments that need a reaction

The design session decides **how** each moment looks, sounds and feels. This list is what must be communicated.

| Moment | What the user must understand | Limit |
| --- | --- | --- |
| Tick a task | It is done, at once | The result shows immediately, the effect may play on |
| Partial progress | How much is done and what is left | Quick steps at 25, 50, 75 |
| Day cleared | Everything for today is finished | Once a day, skippable |
| Plan changed | What moved, from where to where, and why | The reason stays readable for at least 2 seconds |
| Load changed | How full the day is now, and whether it is over | |
| Undo available | It can be undone, and for how long | 6 seconds |
| Pressure rises | Which deadline is at risk, and how badly | Never confused with decoration |
| AI suggestion | The app guessed this, the user has not confirmed it | |
| Something arrives while the app is open | What it is, without covering the current task | |
| Loading and thinking | Something is happening, and what | No fake progress |

### 6.2 Empty and special scenes

| State | What you see |
| --- | --- |
| Everything done | The last light is off, the front door stands open, "Everything is done. The rest of the day is yours." |
| Nothing planned | The dark building, one line and "Throw something in" |
| Sick day | The blinds are down, only what cannot wait stays lit |
| Offline | The city is dark, your building is not |
| Inbox empty, No date yet empty | The empty table, the empty shelf, one sentence |
| Something broke | One sentence that says nothing was changed, and "Try again" |

### 6.3 Company

There is no mascot (D36). The people in the windows are the company. The app speaks as "I" and has no face.

### 6.4 Haptics and sound

Short vibration on the light switch, on a yes and on steps, where Android supports it (**verify** per device). Every sound belongs to something in the building. Both are off by default, with one switch each (D16).

### 6.5 Voice and tone

Short, direct and warm. The app is a PA, so it is honest about consequences and never scolds.

| Situation | Example text |
| --- | --- |
| Morning | "Good morning. Two fixed things today, three tasks. First finish-by is 1 PM." |
| Task done | "Done. Nice, that was the big one." |
| Ahead of schedule | "You're ahead. Want to pull 40 minutes of tomorrow's chemistry in?" |
| Falling behind | "You're falling behind. At this pace Friday's report won't fit." |
| Overload | "This doesn't fit: you're 2 hours over on Thursday. Stretch the day or move something?" |
| Everything is a deadline | "They're all deadlines, so I can't pick. Which ones do you want to protect today?" |
| Vague item saved | "Saved for later. Give it a time whenever you're ready." |
| Sick day | "Take care. I've cleared today and rebalanced the week." |
| Evening out | "Evening blocked from 8. I moved the outline to tomorrow before 1 PM." |
| Undo | "Undone. Your plan is back to how it was." |
| Error | "That didn't work. Nothing was changed. Try again?" |
| AI unavailable | "I can't read files right now. I saved it and will try again soon." |

### 6.6 Time-aware touches

The greeting and the sky follow the clock. In the morning Today offers the briefing, in the evening the check-in. After the wind-down time Today only shows what is still due today.

## 7. Screens and flows

Every screen exists in the sketch with all its states. This section says what must work, not how it looks. Every screen has loading, empty, error and offline states.

### 7.1 Today \[V1\]

Answers one question: what do I need to finish today, and by when?

- **Head.** Date and greeting, "2 h 25 min of work left", and what is still free. In the morning, "Read the briefing" stands here, in the evening "How was today?".
- **Banner.** At most one, in this order: too full, falling behind, deadline at risk, offline, AI not available.
- **The building.** Every task is a room with a person at work, 1 window is 5 minutes. The brass line is the limit. A tap on a room opens the task, a tap on the line shows what fills the day.
- **The list,** in the order of the finish-by times: tasks, goals that fit, then fixed things of today with their time, what is already over, and the first thing of tomorrow. Finished tasks are folded together with a count.
- **Tick.** Name, time and light change at once. The person finishes and switches off the light. Undo for 6 seconds.
- **Finished early.** Offers a piece of tomorrow, once, and a no is respected.
- **Something changed?** opens the quick answers: I'm unwell today, going out, less time today, no laptop, tell me something else. All become proposals.
- **Why these?** leads to Why today.
- **Data.** `GET /v1/plan?from&to` for entries, load, overflow and risks.

### 7.2 One task \[V1\]

- **Head.** Name, what is left, finish-by.
- **Progress** in five steps, 10 % steps in a sheet. The scene shows it: the pile gets smaller, the board fills up.
- **"Done, light off"** is the one main button. "Why is it here?" opens the reason and what decided it.
- **Facts,** each one editable: deadline, planned day, effort ("my guess" until the user says it is right), folder, category and importance, scene, notes. If a task has several parts, the list of parts with their days.
- A changed effort writes an `effort_corrections` record. A change that moves other tasks shows a proposal first.
- **Events** show only date, time, place and notes. No effort, no progress, because events never create work.
- **Rename, delete.** Deleting asks once and can be undone.
- **Calendar-managed items \[V1.5\]** are locked and link to the source.

### 7.3 Week and month \[V1\]

- **Week.** Seven buildings, 1 window is 20 minutes, 1 floor is an hour. The brass line shows the limit of each day, so a day that is too full is visible from far away. Sideways or "Next week" changes the week.
- A tap on a day shows its list: fixed things first, then tasks with "Move".
- **Move** by dragging a room to another building or with the calendar. Before anything happens, the proposal says what it costs ("Then Thursday has 6 h of 5 h"). A day after the deadline is possible, with a clear warning.
- **Month.** One window for each day. Light means something is on that day, a tap shows what. The same way to move things.

### 7.4 Too full \[V1\]

Follows the PRD ladder, and is reached from the banner on Today or Week.

1. "This does not fit. One hour too much." The people without a room stand at the front door.
2. **Stretch the day:** stay up later or get up earlier in steps of 30 minutes, with the new bedtime.
3. **Fit what fits:** says which tasks go where.
4. **All of them are deadlines:** the user picks what to protect today, with the consequence for each other one.
5. The choice becomes a change set with a preview. Nothing changes before the yes.

### 7.5 Why today \[V1\]

- **Chosen:** every task of today with its reason in one or two sentences. "What decided it?" shows four parts in words: how important, how close, how much work, how long it waits.
- **Not today:** every other open task with its next day and the reason (codes in the Planner Specification, section 3.13). "Today was full" always names who came first.
- **Bring into today** shows its price first. **Give it a time** for things without a date.
- **Data.** `GET /v1/plan/explain?date=`. All sentences come from templates in code, filled with the planner's numbers.

**This was wrong** (9.1). Under "What decided it?" for one thing, at the end of the page for the whole day, and in the chat under the newest answer (after an undo: the one before). One tap, one reason, no typing. The notes wait in Settings, "What was wrong", to be copied for Claude, without the user's sentences unless they want that.

### 7.6 Morning briefing and evening check-in \[V1\]

- **Briefing:** the day as one list by time, what was carried over from yesterday, what waits in the Inbox, one thing to watch. "Looks good" or "Something changed?".
- **Check-in:** first the open tasks with progress steps, then what happens with the rest ("Report moves to tomorrow. Tomorrow then has 5 h of 5 h."), then tomorrow in one line. "Good night" applies it, "Not yet" changes nothing.
- Both are opened by their push message and can be skipped. Then the rollover does its work as always.

### 7.7 Chat \[V1\]

- Your flat, your own tower across the street. While a proposal is open, its rooms breathe there.
- **Text arrives while it is written.** Proposals appear in the conversation: summary, rows with day and reason, the yes button, "Leave it". Small changes happen at once with an Undo.
- **Quick sentences** above the field: "I'm unwell today", "Going out tonight at 8", "Done with …", "What's tomorrow?". They fill the field, the user sends them.
- **`/` menu:** `/done`, `/progress`, `/add`, `/undo`, `/why`, `/day`.
- **Short questions** come with buttons for the answers. One question at a time.
- **Not sent:** the message stays with "Try again". **Lost connection:** the answer comes back from `GET /v1/chat`.
- **AI not available:** a line says that simple commands still work. Done, progress, undo and "what is my day" do.

### 7.8 Throw in \[V1\]

A sheet over any page, opened with the center of the bar or `N`: one large text field, take a photo, choose a photo, PDF or file, paste. Everything becomes a letter in the Inbox, also a short text: the table opens, and the letter opens by itself when it is read. The user can go on, then one line says what was found. "Fill it in by hand" opens the form, without any AI.

### 7.9 Inbox \[V1\]

- **The table** with one letter for each thing thrown in: where it came from, how much was found, what needs an answer. While it is being read, the letter says so.
- **One letter:** the original, the found things one after the other, and the place in the original marked where each was found. For a photo or a PDF the piece of the page lies beside it, as long as this phone still has the page. Words that are hard to read are underlined, a tap on one opens the form. Every value can be changed. Unsure ones say "please check".
- **One short question** if something is unclear, with buttons.
- **A timetable** is shown as a weekly grid to check.
- **A clash** with something fixed is said before saving, never double-booked silently.
- **The folder** it probably belongs to is proposed. "Keep all" only works when every open question has an answer.
- **Android share target:** shared text, PDFs and images land on `/share`, are saved and open as a letter.
- **AI not available:** the letter is kept and read later. **Errors** use the plain messages from the backend document.

### 7.10 Folders \[V1\]

- **The archive:** all folders with what is in them and what is due soon. How much of 1 GB is used. "Put something in", "New folder".
- **One folder, a desk from above.** Four parts: **Papers** (syllabus, timetable, material, notes, links), **To do** (open and done, with dates), **Your page** (notes) and the folders in it. Papers can be pushed around on the desk, the list below has the same things.
- **A paper** opens, says what it was used for ("I read this: 6 chapters, so I planned 9 hours"), can get another kind or folder, or be taken out.
- **New folder in here, change the name, put it into another folder, sort, archive, delete.** Deleting says first what is in it. Tasks move up one folder.
- **Your page (V1 blocks).** Paragraph, headings 1 to 3, lists, checklist, toggle, callout, quote, divider, link, code. A `/` menu adds blocks, a handle drags them, `@` mentions an item. One line says: "I read this page when I guess how long something takes."

### 7.11 No date yet \[V1\]

Everything without a usable date, the oldest first, with how long it has waited. "Give it a time" opens the calendar and shows on which day it fits. More: rename, make it a goal, throw it away. Empty: "Nothing waits here. Everything has a date."

### 7.12 Routine \[V1\]

A strip of 24 hours, weekday and weekend: getting up, meals, way to class, sport, bedtime and own blocks. Drag, pull the cord at the window, or use Earlier and Later. Overlaps are refused with a reason. The head says how long the user is awake and sleeps. Saving shows first what it changes in the plan. **\[V1.5\]** adds more kinds of days and suggestions, always with a question first (TRU-7).

### 7.13 Priorities \[V1\]

"What comes first?" The categories in their order. Drag a line or use Up and Down, add, rename or remove one. One sentence explains it: "Higher ones win when time runs short." The plan stays as it is until the next change.

### 7.14 Notifications \[V1\]

- **On the phone.** Short title, one line, the buttons Done and Need more time. A newer message for the same task replaces the older one.
- **In the app.** The same message at the top of the page.
- **The call board.** All messages with their time, new ones marked, still answerable. Times, kinds and tone are in Settings, one tap away.

### 7.15 Settings \[V1\]

| Group | What |
| --- | --- |
| The building | Effects (full, light, off), sound, vibration, more on one screen |
| When I may call you | Messages on this phone, briefing time, check-in time, how long before something fixed, tone (always gentle, normal, firm), which kinds, quiet while I sleep |
| Your days | Limit for a day (load cap and hard cap), time zone |
| Is everything all right? | Last tick, last backup, AI use today, failed jobs, space for files. A tap explains each one. |
| Your things | Keep all files after reading, what the app reads and keeps, export |
| You | Getting started, keys on the computer, sign out, delete everything |

The tone changes how messages are worded and how often a warning is repeated. It never hides a deadline at risk.

### 7.16 Search \[V1\]

`Ctrl+K` or More. Finds items, folders, notes, papers and places in the app (`POST /v1/search`). Recent ones appear before typing. Arrow keys and Enter work.

### 7.17 First start \[V1\]

The building is dark. Every finished step lights a floor. Six steps, each can be skipped and finished later under Getting started.

| Step | What happens |
| --- | --- |
| 1. Sign in | Google sign-in. A wrong account gets a clear sentence. |
| 2. Your day | Getting up, meals, sport, bedtime |
| 3. What comes first | Check the proposed order |
| 4. Your timetable | Upload it and check the grid, or skip |
| 5. What is on your mind | Throw in something real and see it become a plan |
| 6. Calls and home screen | What messages are good for, then the permission, then installing |

If the phone asks for less movement, the app asks here once which effects level the user wants (D37).

## 8. Interaction patterns

### 8.1 Gestures (mobile)

| Gesture | Result |
| --- | --- |
| Tap a row or a room | Open the task |
| Long-press a row | Progress in steps of 10 % |
| Swipe right on a row | Mark done |
| Swipe left on a row | Propose moving to tomorrow |
| Drag a room in Week | Move to another day |
| Pull down | Sync from the server |
| Swipe sideways on the days | Change week |
| Drag papers on the desk | Push them around |
| Pull the cord in Routine | Change bedtime |

Everything a gesture does also exists as a button or in a menu.

### 8.2 Keyboard (desktop)

| Shortcut | Action |
| --- | --- |
| `Cmd/Ctrl+K` | Search |
| `N` | Throw something in |
| `G` then `T`, `W`, `M`, `C`, `F`, `I`, `Y`, `S`, `N` | Go to Today, Week, Month, Chat, Folders, Inbox, Why today, Settings, Notifications |
| `Space` | Toggle done on the focused row |
| `Enter` | Open the focused row |
| `/` | Go to Chat. In a text field: the menu. |
| `Cmd/Ctrl+Enter` | Send chat message |
| `Cmd/Ctrl+Z` | Undo the last applied change set |
| `?` | Show shortcut help |
| `Esc` | Close the top overlay |

### 8.3 Optimistic updates

| Action | Optimistic? | On failure |
| --- | --- | --- |
| Tick, untick, partial progress | Yes | Roll back and show a toast |
| Edit a title, note or property | Yes | Roll back with a toast |
| Anything that moves other tasks (move, create, disruption, stretch) | No. The server computes the plan. | Show skeletons on affected rows, then the result or an error |
| Chat send | Message shown immediately | Mark as failed with a retry button |

Every write sends an `Idempotency-Key`, so retries are safe.

### 8.4 Confirmation and undo

- **Small and safe** (ticks, progress): apply and show a toast with Undo for 6 seconds.
- **Larger** (the policy engine says so): show the proposal first, complete, with its price.
- **Undo** always calls `POST /v1/undo`, and is hidden if a newer change set exists, which matches the backend rule that only the latest change can be undone.
- Deleting a task or a folder asks once and can be undone. Deleting the account asks twice and cannot.

### 8.5 Errors

| Backend code | UI behavior |
| --- | --- |
| PLAN\_STALE | Silently refetch and re-propose |
| VERSION\_CONFLICT | "This changed elsewhere" with a Refresh button |
| RATE\_LIMITED | Toast with the wait time |
| LLM\_UNAVAILABLE | Degraded banner, deterministic commands stay enabled |
| Network offline | Offline banner, read-only mode |
| Anything else | Friendly message, trace id in a "Details" toggle for support |

## 9. Accessibility and inclusivity

- **Standard.** WCAG 2.2 AA is the baseline.
- **Contrast.** Automated checks on every token pair in every theme, plus a check against the brightest and darkest 3D background.
- **Targets.** At least 48 by 48 dp touch targets.
- **Screen readers.** Labels on every control, headings in order, and the plan changes are announced through polite live regions (for example "Report outline moved to Wednesday"). Tested with TalkBack.
- **Not color alone.** Pressure levels always carry an icon and a text label.
- **Motion.** Effects "light" means: no camera movement, no moving people, no large moving areas, only short fades. If the phone asks for less movement, the app asks once and suggests light (D37). Until that question is answered it uses light. No flashing above 3 times a second at any level.
- **3D is never the only way.** Everything shown or done in the 3D scene also exists as HTML text or a normal control, so TalkBack and the "off" level lose nothing.
- **Text size.** Layouts hold up at 200% font scale without clipping.
- **Keyboard parity.** Everything doable by pointer is doable by keyboard on desktop, with visible focus rings and focus trapping in sheets and dialogs.
- **Cognitive load.** Short copy, one action per card, undo for mistakes, no timed interactions beyond the undo toast, which can be reopened from the history.
- **Language.** English first, with all text in resource files so translation is possible later.

## 10. PWA behavior (Android first)

| Area | Behavior |
| --- | --- |
| Manifest | Name, short name, maskable icons (192 and 512), theme and background colors, standalone display, start URL `/today`, shortcuts (Paste what I copied, Today, Chat) |
| Share target | Registered for text, URLs, PDFs and images, posting to the API's share receiver |
| Install prompt | Not on the first visit. After the first successful dump or the second visit, a friendly card offers install and uses the browser's install prompt where available. |
| Push permission | Asked only after a tap on a pre-prompt that explains the value (reminders when something is due). If denied, settings show how to re-enable it, and the app falls back to in-app alerts. |
| Offline | The app shell and the last Today and Week data are cached. A banner says "Offline, showing your saved plan". Writes and chat are disabled with a clear message. **\[V1.5\]** an outbox for offline ticks. |
| Updates | A toast says "New version ready" with a Refresh button. Updates never interrupt typing. |
| Splash and status bar | Branded splash, theme-color matches the page background |
| 3D files | The people files, compressed, cached by the service worker when a scene first needs them, so later starts are fast and work offline |
| Notification click | Opens the deep link in the existing window if one is open |

## 11. Frontend architecture

### 11.1 Stack

| Layer | Choice | Why |
| --- | --- | --- |
| Framework | React with TypeScript on Vite, as a single-page PWA | The whole app is behind sign-in, so server rendering adds nothing. This replaces the TRD's Next.js frontend choice now that the API is standalone. |
| Styling | Plain CSS, the design tokens as variables (D40) | Like the approved sketch |
| Primitives | Native `<dialog>` and buttons. Radix only when a part needs it (D40). | Accessible by default, nothing to load |
| Block editor | Tiptap on ProseMirror | Slash menus, drag handles and custom blocks are supported (**verify** current extensions) |
| Command palette | cmdk | Small and accessible |
| Drag and drop | dnd-kit | Touch and keyboard support |
| Server state | TanStack Query with persistence to IndexedDB | Caching, retries, offline reads |
| UI state | React state. Zustand only when a slice needs it (D40). | Small and simple |
| 3D | Plain three.js 0.188.0 with its own glow and picture steps. The places are classes in `packages/ui/stage`, taken from the approved sketch. No React Three Fiber, no drei. | They exist, are measured and approved (D34) |
| Motion | CSS for the interface, the one drawing loop for the scenes. No Motion library, no GSAP until a slice needs one. | The sketch needed neither (D34) |
| Dates | A date library with time zone support | Everything runs in the user's zone |
| PWA | A Workbox-based plugin, custom service worker for push and share | Precache, runtime cache, push, notification actions |
| Types and schemas | Shared `domain` package (Zod) with the backend | One source of truth for API shapes |
| Quality | Vitest, Testing Library, Playwright, Storybook, axe | Unit, integration, end to end, component catalog, accessibility |

### 11.2 Structure

```
apps/web/
  src/
    app/            routes, layouts, providers
    features/       today, item, why, week, chat, throw-in, inbox, folders,
                    later, routine, priorities, notifications, settings,
                    search, start
    components/     feature-level compositions
    lib/            api client, sse client, idempotency, time, offline
    sw/             service worker (push, share, cache)
packages/ui/        tokens, primitives, icons
  stage/            the canvas and its loop, kit (materials, shapes, light)
    places/         tower, street, wall, keys, archive, flat, mail, cases,
                    blinds, board, bells, fuse
    rooms/          rooms, 27 scenes, people
```

**How a page and its place work together.** The page is React and owns the words, the data and the touches. The place is a plain class and owns the picture. They meet in one small contract, as in the sketch:

| The page gives | The place gives back |
| --- | --- |
| The data it shows (tasks, minutes, progress, limit), already calculated | Where things are on the screen, so words can hang beside them |
| The free area for the picture | What was touched (a room, a day, a paper) |
| Events: done, taken back, moved, proposed | Nothing. A place never changes data. |

### 11.3 Data flow

- **Reads.** Query hooks per resource with the backend's `planSeq` as a freshness key. A change in `planSeq` refetches the plan.
- **Writes.** Mutations carry an idempotency key. Optimistic updates follow section 8.3.
- **Chat.** Each sentence is sent with an id from the phone and answered in one piece (D41). The words appear one after the other. What did not arrive stays on the phone with "Try again".
- **Change-set UI state machine.** `idle`, then `proposed` (card shown), then `applying`, then `applied`, then `undoable` (6 seconds), then `settled`. A stale plan error moves it back to `proposed` with a fresh diff.
- **Time.** All display times use the user's time zone. The "day" used by Today follows the backend's waking-day rule, so a user awake at 1 AM still sees the same Today.

### 11.4 Theming and the design system package

The `ui` package exports the tokens (as CSS variables and as values for shaders), the primitives, the icons and the 3D stage. There is one dark theme. Storybook documents every component in every state and effects level.

### 11.5 Performance budgets

The app may be heavy (D24). It may not feel slow. These numbers keep the two apart.

| Metric | Target on the user's own phone |
| --- | --- |
| Today's text readable | Under 3 s on first load, under 1.5 s after that. It never waits for 3D. |
| 3D appears | When it is ready, fading in. No limit on its size, but show progress if it takes over 5 s. |
| Frame rate | 60 aimed for, never under 40 for more than a second at level "full" |
| Tick response | Under 100 ms, even during an animation |
| Interaction to next paint | Under 200 ms |
| Layout shift | Under 0.1 |
| Idle | The canvas draws only when something moves, and stops when the app is hidden. The phone must not get hot while Today is just open. |
| JavaScript without 3D | About 300 KB gzipped. 3D, block editor and pdf.js load only when needed. |

**From the sketch, on the computer:** 9 to 29 ms for a picture, first words at once, first picture after 1 to 2 s, about 12 MB on the first visit. The phone is not measured yet.

**3D rules.** One canvas for the whole app, because browsers allow only a few. Limit the pixel ratio to 2. Free geometry, materials and textures when a scene leaves. Drop quality by itself when the frame rate falls (fewer particles, no postprocessing, lower pixel ratio). Handle a lost WebGL context without a reload.

### 11.6 Testing, analytics and errors

- **Tests.** Component tests for states and accessibility (axe), flow tests for tick, chat proposal, overload decision and undo, and Playwright runs on an Android-sized viewport. A manual real-device checklist covers push, share and install.
- **Analytics.** Minimal and privacy-first: a small set of anonymous product events (change applied, undo used) sent to our own backend. No third-party trackers.
- **Error reporting.** Sentry with message and personal data scrubbing.

## 12. Frontend to backend contract

### 12.1 Screens and endpoints

| Screen | Main endpoints |
| --- | --- |
| Today, Too full, Briefing, Check-in, Week, Month | `GET /v1/plan`, `POST /v1/items/:id/progress`, `POST /v1/changesets` |
| Why today | `GET /v1/plan/explain?date=`, `POST /v1/changesets` |
| One task | `GET and PATCH /v1/items/:id`, `POST /v1/items/:id/estimate/confirm` |
| Chat | `POST /v1/chat`, `GET /v1/messages`, change set apply and reject, `POST /v1/undo` |
| Inbox | `GET` and `POST /v1/inbox`, `POST /v1/inbox/share`, `GET /v1/inbox/:id`, `POST /v1/inbox/:id/read`, `POST /v1/changesets` |
| No date yet | `GET /v1/vague`, `PATCH /v1/items/:id` |
| Folders | `GET, POST, PATCH /v1/areas`, `POST /v1/areas/:id/files`, `POST /v1/areas/:id/links`, `PATCH, DELETE /v1/files/:id`, `GET /v1/storage` |
| Search | `POST /v1/search` |
| Routine and priorities | `GET, PUT /v1/routine`, `GET, PATCH /v1/categories` |
| Notifications | `POST /v1/devices`, `POST /v1/notifications/:id/action`, `GET, PATCH /v1/settings` |

### 12.2 Backend changes this UI requires

The design needs the following changes. They are approved and recorded in the Master Backend Architecture.

| # | Change | Reason |
| --- | --- | --- |
| 1 | `icon` and `cover` on `items` and `areas`: **dropped** (D39). `items.scene` instead, see 13. | |
| 2 | `page_font` on `areas` and `items`: **dropped**, it belonged to the Notion look | |
| 3 | `user_settings`: `theme`, `density`, `sound`, `haptics`, `wind_down_minutes`. `mascot_enabled` and `theme` are **dropped** (D36, one theme). The effects level is kept on each device, not in the database. | Personalization settings |
| 4 | A `scene` suggestion in the extraction `Candidate` schema | The AI picks one of 27 names. Unknown names become `desk`. |
| 5 | `POST /v1/search` over pages, papers and what is done. The rest is found on the phone. | Command palette |
| 6 | `POST /v1/changesets` so the UI can propose operations itself (drag to another day, quick disruption buttons, overload choices, routine edits) | Today the catalog only builds change sets internally |
| 7 | `areas.sort_key` (fractional index, within the parent folder) | Sort folders by hand |
| 8 | `read_at` on `notifications` and `GET /v1/notifications` | Notification center |
| 9 | Accept extended markdown with callout and toggle directives in `notes_md`, with server-side sanitization and a size limit | Block editor, stored as markdown in V1 |
| 10 | `favorites` (pinned flag on areas and items): **dropped**, there is no sidebar | |
| 11 | `views` table (scope, name, kind, filter, sort, group\_by) | Saved views. **\[V1.5\]**, V1 uses fixed default views. |
| 12 | Expose `wind_down_minutes` in `/v1/settings` (currently only in planner config) | Wind-down setting |
| 13 | `items.scene`, checked against the fixed list, `quiet` for medical and private things | D39 |
| 14 | `areas.parent_id`, no loops, at most four levels | Folders in folders (D30) |
| 15 | `files`: `kind`, `kept`, `label`, `used_note`; links as rows with a `url` | Papers in folders |
| 16 | `GET /v1/plan/explain?date=` for a whole day, with the reasons for "not today" | Why today (D31, D35) |
| 17 | `user_settings`: `tone`, `notify_kinds`, `fixed_lead_minutes`, `briefing_time`, `checkin_time`, `keep_all_files` | Settings page |
| 18 | `GET /v1/storage`: used and allowed bytes | Folders and Settings |

**Notes storage.** In V1 notes are stored as markdown with a small set of directives for callouts and toggles. If block-level features outgrow that (comments on blocks, synced blocks), a JSON block format is a **\[LATER\]** migration.

## 13. Release mapping

| Area | V1 | V1.5 | Later |
| --- | --- | --- | --- |
| Navigation | Bar, More, search, back | | |
| Screens | All pages of section 7 | Routine suggestions, project status on the folder | Weekly review page |
| Editor | Core block set, slash menu, mentions | Tables and embeds in notes | Block comments, synced blocks |
| Personality | The building, people, 27 scenes, own icons, sound | More scenes, weather and seasons outside |  |
| Offline | Read-only cached plan | Outbox for ticks | Fuller offline editing |
| Input | Typed, upload, camera, share |  | Voice input |
| Platforms | Android PWA, works on a computer | | iOS-tuned experience |

## 14. Frontend build sequence

The build order is in `05-phase-plan.md`. In short: the design system comes first (Phase 0), the tokens and the 3D stage are built with the foundations (Phase 1), and every screen is built in its final look from Phase 4 on, instead of being decorated at the end.

## 15. Decisions and open questions

### Decisions

| ID | Decision | Reason |
| --- | --- | --- |
| U1 | Own, 3D-first identity. Replaces the Notion-inspired one. | The user's decision (D24) |
| U2 | One bar with Throw in at the center, on every screen size. No sidebar. | D32. Throwing in is what happens most, Chat sits right beside it. |
| U3 | One dark theme with the values in `tokens.json` | The building is always at dusk or night (D28) |
| U4 | Own icons for pages and actions, scenes for items | D39 |
| U5 | Optimistic ticks, server-computed plan changes | Instant feel without risking a wrong local plan |
| U6 | Vite single-page PWA | No server rendering needed behind sign-in |
| U7 | Notes stored as extended markdown in V1 | Matches the backend as designed, smallest change |
| U8 | Tiptap block editor | Slash menu and custom blocks supported |
| U9 | Undo through a toast and the keyboard | Required by the PRD's trust rules |

### Open questions

1. **App name and icon.** The user decides. Until then the app is called `assistant`.
2. **The phone.** Speed, real fingers, sunlight and TalkBack are not tested yet.
