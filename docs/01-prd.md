# PRD: AI Personal Assistant App (working title)

Product Requirements Document · Version 1.1 · updated 29 December 2026 (personal app, free only, own visual identity; see `06-decisions-baseline.md`, D19 to D27)

Release tags used throughout: **\[V1\]** first prototype, **\[V1.5\]** right after the core works, **\[LATER\]** planned but not scheduled.

## 1. Overview

This is a virtual personal assistant for everyday life. The user dumps everything into it (deadlines, exam timetables, messages, PDFs, screenshots, plans, errands) and the app understands it, builds a realistic plan, and manages the user's days. It reminds, replans when life changes, and tells the truth when the plan doesn't fit.

It is general purpose. Exams and project deadlines are only examples. The same logic must work for any area of life: studies, work, health, family, money, errands, hobbies and long-term goals.

The product is conversational. The user can run their whole day by talking to it ("done with chemistry", "I'm sick today", "going out tonight"), and can also open a plan view to see and tick off tasks.

## 2. Problem

The user's days are a mix of deadlines, exams, projects, reports and personal commitments, and keeping track of all of it in their head is hard. Existing planners need the user to enter and organise everything by hand. The AI schedulers that exist (Motion, Reclaim, Morgen and similar) auto-schedule tasks that are already entered, but they do not read messy input such as PDFs and forwarded messages, do not hold deep context about the user's life, and are not built around a conversational PA experience.

The cost of the problem is missed deadlines, last-minute cramming, overloaded days and constant background worry about forgetting something.

## 3. Vision and product principles

**Vision:** the user dumps everything, and the app manages the rest the way a good human PA or manager would.

The app must think like a proper PA. Every feature in this document follows from these principles:

1. **Knows the whole picture.** Decisions use the user's whole context: fixed events, routine, priorities, project status and pace.
2. **Thinks ahead.** It spots problems before they arrive and plans backward from deadlines.
3. **Protects what matters most.** Higher-stakes items win when time is short. Lower-priority items are squeezed, never forgotten.
4. **Tells the truth.** If the plan won't work, it says so early and plainly.
5. **Asks only when it matters.** It does not interrupt with small questions, but checks before big changes.
6. **Owns the plan.** The user describes what happened, and the app fixes the schedule.
7. **Explains itself.** Every change comes with a short reason.
8. **Applies real pressure.** Pressure comes from real consequences. The app does not leave a comfortable empty day before an exam just to be kind.
9. **Never adds work nobody asked for.** It plans effort only where a real deadline or request exists.
10. **The user decides.** The app informs, advises and warns. The final call is the user's.

## 4. Target user and platform

- **Primary user:** the product's creator. This is a personal app: one user, perhaps a few trusted people later. It is not a public service.
- **Platform:** Progressive Web App, primarily for Android. Push notifications through the PWA are acceptable. **\[V1\]**
- **Cost:** the app must run on free plans only (D21).
- **Look:** its own original identity with heavy 3D and animation (D24). It must not look like Notion or any other known product.
- **Language:** natural, informal chat input. The user does not need commands or special syntax. Times use one time zone per user in V1, changeable in settings.

## 5. Release plan at a glance

| Area | V1 | V1.5 | Later |
| --- | --- | --- | --- |
| Capture | Typed dumps, PDF and image upload, share or forward into the app | Smarter extraction from long documents | WhatsApp API integration |
| Chat | Text chat as the main control, with confirm and undo | Richer follow-up questions | Voice input |
| Planner | Backward planning, priority scoring, finish-by times, revision slots | Uses stored corrections to improve estimates | Cap on stretched days, trend-aware planning |
| Calendar | Class timetable upload, fixed events | Google Calendar read-only import | Two-way Google Calendar sync |
| Routine | Setup form, weekday and weekend patterns | Learns from real habits, day-wise variation, special periods |  |
| Context | Simple notes per area or project | Richer project status and context |  |
| Reviews | Morning briefing, evening check-in |  | Weekly reviews and trend reports |
| Other |  |  | Sharing and collaboration |

## 6. Core concepts

### 6.1 Item types

| Type | Meaning | App behavior |
| --- | --- | --- |
| **Event** | A single thing on a date (go fishing on the 12th, a wedding, a dentist visit) | One item on that date, nothing before it. The day counts as taken. A reminder goes out the day before by default. |
| **Work item** | Something needing effort before a deadline (exam, report, project submission) | Planned backward from the deadline, split across days, with revision where it fits. |
| **Vague item** | No clear time yet ("call the bank sometime") | Sits on a separate page. No reminders and no scheduling until it gets a date and time. |
| **Long-term goal** | No deadline (fitness, learning a skill, saving money) | Treated like daily reminders at low priority. It gives way when the day is busy. |
| **Fixed item** | Cannot move (class, exam sitting, meeting, appointment) | Never moves. Flexible tasks are planned around it. |

### 6.2 The date and finish-by model

Every planned item has a **date**, and every flexible task also has a **finish-by time**, such as "Chemistry before 6 PM, report before 9 PM." The app tells the user what to complete today. The user chooses when to start and how to do it. The app does not track minutes. Finish-by times are staggered so tasks don't collide, and they respect the user's waking hours and routine.

### 6.3 Priority

Each item has a priority from its category and context. The app proposes a ranking of the user's life categories (for example studies, health, family, money, errands) and the user adjusts it. When days clash, higher priority wins. Low-priority items still receive small guaranteed slices of time so they are never forgotten.

## 7. Functional requirements

### 7.1 Capture and ingestion

| ID | Requirement | Release |
| --- | --- | --- |
| CAP-1 | The user can type or paste any dump into the app. | V1 |
| CAP-2 | The user can upload PDFs and images (timetables, notices, screenshots). | V1 |
| CAP-3 | The user can share or forward content from other Android apps into the app. | V1 |
| CAP-4 | After extraction, the app shows what it found for confirmation ("I found 5 exams, from the 21st to the 28th. Confirm?"). | V1 |
| CAP-5 | Forward a message in WhatsApp to the number of the app, and it lies in the Inbox (D49). Only words, only receiving. | V1.5 |

### 7.2 Understanding

| ID | Requirement | Release |
| --- | --- | --- |
| UND-1 | The app works out for each input: what it is, its date or deadline, importance, effort, and which area of life it belongs to. | V1 |
| UND-2 | The app classifies each input as an event, work item, vague item, long-term goal or fixed item. | V1 |
| UND-3 | If the type or date is genuinely unclear, the app asks one short question. Otherwise it acts. | V1 |
| UND-4 | The user can correct any classification, and the app records the correction. | V1 |
| UND-5 | The app never creates preparation or extra tasks the user did not ask for. A dump like "go fishing on the 12th" becomes one task on the 12th and nothing before it. | V1 |
| UND-6 | If an event clashes with a fixed item, the app flags the clash and asks, and does not double-book silently. | V1 |

### 7.3 Fixed schedule

| ID | Requirement | Release |
| --- | --- | --- |
| FIX-1 | The user uploads a class timetable once and it repeats weekly. | V1 |
| FIX-2 | Other fixed-time items (exams, meetings, appointments) are stored as fixed. | V1 |
| FIX-3 | Flexible tasks are always planned around fixed items. | V1 |
| FIX-4 | Read-only import of Google Calendar events as fixed items, through the secret address of the calendar. | V1.5 |
| FIX-5 | Two-way Google Calendar sync. | LATER |

### 7.4 Planner

The planning engine is deterministic code. The AI model reads input and explains decisions, but it does not do the scheduling arithmetic.

| ID | Requirement | Release |
| --- | --- | --- |
| PLN-1 | **Backward planning.** From each deadline, the app sets a personal finish date earlier than the real deadline, with a buffer, and spreads the work across the available days so no single day is overloaded. | V1 |
| PLN-2 | **Revision.** The app decides when revision is needed and adds revision slots without being asked. | V1 |
| PLN-3 | **Priority scoring.** Importance, closeness of the deadline, effort remaining and slack combine into a score that decides who wins when days clash. | V1 |
| PLN-4 | **No dropping.** Every open item keeps a minimum guaranteed slice of progress, so lower-priority deadlines are squeezed but never forgotten or ignored. | V1 |
| PLN-5 | **Real load.** Days are filled to a realistic level. The app does not leave a free day before an exam as a favor. | V1 |
| PLN-6 | **Finish-by times.** Each day's tasks get staggered finish-by times, spaced so they don't collide and respecting the user's waking hours. | V1 |
| PLN-7 | **Exams over deadlines.** When too much lands before an exam, the exam takes priority, but deadlines still keep their guaranteed slices. | V1 |
| PLN-8 | Long-term goals are scheduled as low-priority daily reminders. | V1 |
| PLN-9 | The plan uses stored estimate corrections to be more accurate over time. | V1.5 |
| PLN-10 | The plan keeps an order the user gave: first this, then that. | V1.5 |
| PLN-11 | Hard work goes into the hours when the head is fresh, as much as fits. The user says when that is. | V1.5 |
| PLN-12 | Study for an exam is spread over several sessions with days between them, and the last one is right before the exam. | V1.5 |
| RPT-1 | A task can come again: every so many days, weeks, months or years. When one is done, the next plans itself. | V1.5 |

### 7.5 Effort estimation

| ID | Requirement | Release |
| --- | --- | --- |
| EFF-1 | The app estimates effort from the uploaded context of what the user needs to learn or do (syllabus, brief, notes). | V1 |
| EFF-2 | The app shows its estimate and the user accepts or changes it. | V1 |
| EFF-3 | Every correction is stored. | V1 |
| EFF-4 | The app learns the user's pace from stored corrections and from actual completion. | V1.5 |

### 7.6 Progress tracking

| ID | Requirement | Release |
| --- | --- | --- |
| PRG-1 | The user can mark a task done. | V1 |
| PRG-2 | The user can mark partial completion ("Chemistry, 40% done"). | V1 |
| PRG-3 | After partial completion, only the remainder is replanned. The finished part never counts as failed. | V1 |
| FOC-1 | **Focus room.** One task fills the screen, the time runs, and the light goes out at the end. | V1.5 |
| FOC-2 | The user says how much time there is right now, and the app shows what fits into it. | V1.5 |
| WAI-1 | A task can wait for somebody else. It leaves the day, and the app asks again on a day the user chose. | V1.5 |

### 7.7 Replanning

The app replans after every relevant event: a tick, a miss, a partial update, a sudden change, an early finish, a new item, or a changed date.

| ID | Requirement | Release |
| --- | --- | --- |
| RPL-1 | Any trigger above causes a fresh plan so the plan always reflects reality. | V1 |
| RPL-2 | Every replan is explained in plain words ("I moved chemistry to Thursday because yesterday's tasks slipped"). | V1 |
| RPL-3 | Missed tasks come on top of the next day, also when it is full, and the app says so without asking. A switch lets them go to a day with more room instead (D47). | V1 |

### 7.8 Overload handling

When the work does not fit in the available time, the app follows this ladder:

1. **Tell the user** it doesn't fit, with the shortfall in hours.
2. **Offer to stretch the day:** wake earlier or stay up later.
3. **If the user declines,** fit what fits and move the lowest-priority items to later days.
4. **If everything is a deadline,** the app does not choose. It asks the user to pick what to do today and which deadlines to miss.

| ID | Requirement | Release |
| --- | --- | --- |
| OVL-1 | The app implements the full ladder above. | V1 |
| OVL-2 | Nothing is ever dropped silently. | V1 |
| OVL-3 | A cap on how many stretched days the app may ask for in a row, to protect the user from being worn down. | LATER |

### 7.9 Falling behind and escalation

| ID | Requirement | Release |
| --- | --- | --- |
| FAL-1 | When the user is behind, the app says so directly: "You're falling behind," with the consequence ("at this pace Friday's report won't fit"). | V1 |
| FAL-2 | Warnings escalate in steps, from a gentle reminder to a firm warning to an urgent alert, as the risk to a deadline grows. | V1 |
| FAL-3 | The app never goes quiet when the user ignores it. It replans on the assumption that ignored tasks are missed. | V1 |

### 7.10 Sudden changes

| ID | Requirement | Release |
| --- | --- | --- |
| SUD-1 | The user can say what happened in a line ("I'm sick today", "no laptop for two days", "going to a party tonight"). | V1 |
| SUD-2 | The app judges the impact and its duration, asking one short question only if unclear. | V1 |
| SUD-3 | It drops or shrinks the affected time, flags anything urgent that cannot wait, and redistributes the rest using the normal rules. | V1 |
| SUD-4 | After an illness or similar disruption, it eases the user back in with lighter days before returning to normal load. | V1 |
| REC-1 | **What did I miss?** After two whole days or more without the app, Today says so once and leads to a page: what was planned and not ticked, what is over, what waits, how it goes on. What was done after all can be ticked there. It blames nobody. | V1.5 |
| TRY-1 | **Try it first.** The user sees what would move or not fit before anything changes. | V1.5 |

### 7.11 Finishing early

| ID | Requirement | Release |
| --- | --- | --- |
| EAR-1 | When the user finishes early, the app offers to pull in some of the next day's work. | V1 |
| EAR-2 | The user can decline, and the free time stays free. The app never takes it without asking. | V1 |

### 7.12 Routine and life profile

| ID | Requirement | Release |
| --- | --- | --- |
| RTN-1 | A setup form captures sleep and wake time, meals, gym and any repeating commitments. | V1 |
| RTN-2 | Separate patterns for weekdays and weekends. | V1 |
| RTN-3 | The planner respects the routine (for example, it won't schedule work only up to 10 PM for someone who sleeps at 3 AM). | V1 |
| RTN-4 | The app learns the user's real pattern from ticks and timing, and asks before updating the baseline. | V1.5 |
| RTN-5 | Day-wise variation beyond weekday and weekend, such as class days and exam weeks. | V1.5 |
| RTN-6 | Temporary periods (illness, holidays, exam weeks) are exceptions and do not overwrite the baseline. Illness and other sudden changes work in V1, because SUD-1 to SUD-4 need them. Planned periods such as exam weeks come in V1.5. | V1 / V1.5 |

### 7.13 Memory and context

The app keeps three layers of memory.

- **About the user:** routine, pace, priorities, past corrections.
- **About each area or project:** what it is, how the user is doing it, and current status. The user is responsible for supplying updates.
- **About the calendar:** fixed events and the timetable.

| ID | Requirement | Release |
| --- | --- | --- |
| MEM-1 | Every area or project is a folder with its notes and files. Details: section 7.17. | V1 |
| MEM-2 | The planner and chat can read this context when planning and answering. | V1 |
| MEM-3 | Richer project status tracking and context use. | V1.5 |
| MEM-4 | What is finished stays visible: a finished project is a plant, a month is a frame of lit windows. | V1.5 |

### 7.14 Conversational interface

Chat is the main way to control the app. The plan view stays available as a visual layer.

| ID | Requirement | Release |
| --- | --- | --- |
| CHT-1 | The user can tick off tasks by chat ("done with chemistry"). | V1 |
| CHT-2 | The user can report partial progress by chat. | V1 |
| CHT-3 | The user can report life changes by chat ("I'm sick", "going out tonight") and the plan is rebuilt. | V1 |
| CHT-4 | The user can add items, change dates and ask questions by chat ("what's my day tomorrow?", "why did you move physics?"). | V1 |
| CHT-5 | Input is understood loosely, using context. "Finished it" works if the app knows which task is meant. | V1 |
| CHT-6 | If a message is truly ambiguous, the app asks one short question. | V1 |
| CHT-7 | Reminders can be answered from the notification using action buttons (Done, Need more time). | V1 |
| CHT-8 | Voice input. | LATER |

### 7.15 Notifications and daily loop

| ID | Requirement | Release |
| --- | --- | --- |
| NTF-1 | Android PWA push notifications. | V1 |
| NTF-2 | Morning briefing: fixed items, tasks with finish-by times, and one thing to watch. | V1 |
| NTF-3 | A reminder shortly before each finish-by time. | V1 |
| NTF-4 | Event reminders, such as "Fishing tomorrow," are on by default. | V1 |
| NTF-5 | Evening check-in: a short review of what was done and missed, which feeds tomorrow's plan. | V1 |
| NTF-6 | There is no fixed cap on notifications. Volume scales with the day: more on busy days, fewer on light days. | V1 |
| NTF-7 | Weekly review and trend report. | LATER |

### 7.16 Views

| ID | Requirement | Release |
| --- | --- | --- |
| VEW-1 | **Today:** fixed items and tasks with finish-by times, tick-off and partial progress. | V1 |
| VEW-2 | **Week:** the coming days at a glance. | V1 |
| VEW-3 | **No date yet** (the vague page): all items without a date and time, where the user can give them one. | V1 |
| VEW-4 | **Chat:** the main control surface. | V1 |
| VEW-5 | **One task:** the person at work close up, deadline, effort, progress, folder, notes, and why it is there. | V1 |
| VEW-6 | **Month:** which days have something fixed or a deadline, with the way to any day. | V1 |
| VEW-7 | **Search** over items, notes, papers and places in the app. | V1 |
| VEW-8 | Every item has a scene that fits it, chosen from a fixed list. The user can change it. Medical and private things always get the neutral one. | V1 |
| WEA-1 | The real weather of the city the user names is outside the window. It never changes the plan. | V1.5 |

Which place in the building each page is: `docs/design/building-plan.md`.

### 7.17 Folders

Everything that belongs to one thing is in one folder: syllabus, timetable, study material, notes, dates and tasks.

| ID | Requirement | Release |
| --- | --- | --- |
| FLD-1 | Folders can lie inside folders, up to four levels. The user can create, rename, move, sort and archive them. | V1 |
| FLD-2 | A folder shows its papers, its open and finished tasks, its dates, its own page for notes, and the folders in it. | V1 |
| FLD-3 | Papers are PDFs, photos and links. Each has a kind: syllabus, timetable, material, notes or other. | V1 |
| FLD-4 | Papers in a folder are kept until the user takes them out. | V1 |
| FLD-5 | When something is thrown in, the app proposes the folder it belongs to. The user confirms. | V1 |
| FLD-6 | A paper says what the app used it for ("I read this: 6 chapters, so I planned 9 hours"), and the user can correct it. | V1 |
| FLD-7 | Every task leads to its folder and every folder to its tasks. | V1 |
| FLD-8 | The app shows how much of the free space is used and says so before it is full. | V1 |
| FLD-9 | Deleting a folder first says what is in it. Tasks move up one folder. They are never deleted along with it. | V1 |

### 7.18 Why today

| ID | Requirement | Release |
| --- | --- | --- |
| WHY-1 | One page shows every task chosen for today with the reason in one or two sentences. | V1 |
| WHY-2 | The same page shows every open task that is **not** on today, with the reason and its next day. | V1 |
| WHY-3 | "Today was full" always names the tasks that came first. | V1 |
| WHY-4 | A task shows what decided it: how important, how close, how much work, how long it has waited. | V1 |
| WHY-5 | The user can bring a task into today. The app shows first what that moves. | V1 |
| WHY-6 | Reasons and numbers come from the planner, never from the AI. | V1 |

## 8. Trust and safety rules

These rules are required. The app changes the user's plan, so a wrong change erodes trust quickly.

| ID | Rule | Release |
| --- | --- | --- |
| TRU-1 | **Confirm before big changes.** Small actions (a tick) happen immediately. Larger replans show what will change first: "This moves 3 tasks and makes Thursday 1h over. Apply?" | V1 |
| TRU-2 | **Undo.** The user can say "undo that" and the previous plan is restored. | V1 |
| TRU-3 | **Summarise every action** in one line so the user always knows what changed. | V1 |
| TRU-4 | **No silent drops.** Nothing leaves the plan without the user knowing. | V1 |
| TRU-5 | **No invented work.** The app never adds preparation or extra tasks unprompted. | V1 |
| TRU-6 | **Honest, not preachy.** If a choice has a cost, the app states the cost once and then respects the decision. | V1 |
| TRU-7 | **Ask before updating the routine** from observed behavior. | V1.5 |

## 9. Non-functional requirements

- **Reliability of planning:** the scheduler is deterministic code with tests. The AI model is used for understanding input, estimating effort and writing explanations. This keeps plans consistent and checkable.
- **Privacy:** the user's schedule, files and messages are personal. Data is stored securely, access is limited to the user, and the app only reads what the user explicitly shares with it. Uploaded files are deleted after extraction, except those the user puts into a folder. One setting keeps all of them. Links are stored as text, the app never opens them by itself.
- **Responsiveness:** chat actions and replans should feel immediate. Extraction from PDFs and images may take longer and should show progress.
- **Offline tolerance:** the plan view should remain readable without a connection. Changes made by chat require a connection.
- **Android PWA constraints:** the app must be installable to the home screen so push notifications and the share target work reliably.
- **Transparency:** the user can see why any task was placed where it is.

## 10. Example scenarios

### 10.1 Exam timetable

The user uploads an exam timetable. The app finds five exams between the 21st and the 28th, marks them high priority, links each to the user's notes, and shows the list for confirmation. It then sets a personal finish date, splits each subject's chapters across the available days, and adds revision slots. The user never has to ask for any of it.

### 10.2 A simple event

The user types "go fishing on the 12th." The app creates one event on the 12th and plans nothing before it. It sends a "Fishing tomorrow" reminder on the 11th. If the user has a report due on the 13th, the app mentions once that the 12th is blocked, so the report needs to be finished by the 11th.

### 10.3 A day in the life

Tuesday, classes from 9 to 3, exam in five days.

- **8:00 AM:** "Today: Chemistry Ch. 4 before 6 PM (est. 2.5h), maths problem set before 8:30 PM, report outline before 10 PM."
- **5:15 PM:** reminder, "Chemistry due in 45 minutes."
- **5:50 PM:** the user marks Chemistry 70% done.
- **9:30 PM:** the outline is missed. The app replans: "Outline moved to tomorrow, along with the remaining 30% of Chemistry. Tomorrow is now 1.5h over. Stay up an extra hour, or move the report to Thursday?"

### 10.4 Conversation

> **User:** Done with the maths set. **App:** Ticked off. You're ahead of schedule. Want to pull 40 minutes of tomorrow's chemistry into tonight? **User:** Nah. Actually I'm going out with friends from 8. **App:** Got it, evening blocked from 8. The report outline moved to tomorrow before 1 PM, and tomorrow is still within your limit. **User:** Feeling off tomorrow, might be sick. **App:** Okay. Should I plan tomorrow lighter now, or wait and see how you feel in the morning?

### 10.5 Everything is a deadline

Three deadlines land on the same two days and nothing is lower priority. The app does not pick. It shows the shortfall and asks which deadlines the user wants to protect today and which to miss.

## 11. V1 success criteria

The app is used for real daily life, with nothing else planning the days, until the user is satisfied. It passes if:

1. The user never has to rebuild the plan by hand.
2. A missed day produces a sensible replan without the user asking.
3. Chat, confirm and undo work well enough that the user trusts the app with changes.
4. The user's worry about forgetting things clearly drops.
5. The overload ladder gives honest, usable answers on a genuinely overloaded day.

## 12. Roadmap

**V1: the core loop.** Dump, plan, chat, replan. Everything tagged V1 above.

**V1.5: knowing the user better.** Google Calendar read-only import, learning from real habits, using stored corrections to improve estimates, richer project context and day-wise routine variation.

**Later.** WhatsApp API integration, voice input, weekly reviews and trend reports, a cap on stretched days, two-way Google Calendar sync, and sharing or collaboration.

## 13. Risks and open questions

### Risks

- **Misunderstanding the user's message.** A wrong replan costs trust. Mitigation: confirm before big changes, undo, and a summary after every action.
- **Overly aggressive pressure.** The app could push too hard on sleep or rest. Mitigation: stretching a day is always an offer, never a default.
- **Bad effort estimates early on.** Estimates start rough. Mitigation: the user confirms every estimate, and corrections are stored from day one.
- **Extraction errors from messy PDFs and images.** Mitigation: always show what was found and ask for confirmation.
- **Too many notifications.** With no fixed cap, the app could become noisy. Mitigation: volume scales with load, and the user can mute reminder types.
- **iOS limits.** The PWA targets Android. Push on iPhone requires installing to the home screen and is not a V1 goal.

### Open questions

1. **Notifications during sleep.** Decided: non-urgent pings are held while the user sleeps by default, urgent pings are never held, and one setting turns this off.
2. **Stretched-day cap.** The cap is currently Later. Should a simple version go into V1 to protect the user from being worn down?
3. **App name and identity.** The working title is a placeholder. To be decided in Phase 0 (D15).
4. **Data storage and accounts.** Decided: a single-user prototype with Google sign-in and an email allow-list, built so that more users can be added safely.

## 14. Out of scope

- Team or multi-user planning in V1
- Financial advice or management beyond reminders
- Medical advice. The app adjusts the schedule when the user is unwell but gives no medical guidance.
- Automatically sending messages or taking actions on the user's behalf in other apps

## Appendix: decision log

| Topic | Decision |
| --- | --- |
| Scope of use | General purpose, not only academics or projects |
| Ingestion (prototype) | Forward or share into the app, plus PDF and image upload. WhatsApp API later if needed. |
| Platform | Android PWA with push notifications |
| Daily use | Push reminders and an in-app view to tick off tasks |
| Vague items | Separate page until given a date and time |
| Task timing | A date plus a staggered finish-by time, with the user choosing when to do it |
| Fixed items | Class timetable uploaded once. Fixed items stay fixed and flexible tasks go around them. |
| Effort | The app estimates, the user accepts or edits, and the app learns |
| Partial progress | Supported, and only the remainder is replanned |
| Overload | Tell the user, offer to stretch the day, else move the lowest priority, or ask the user to choose if all are deadlines |
| Falling behind | Replan after every change, say "you're falling behind," and escalate warnings |
| Finishing early | Offer to pull next day's work, and the user can decline |
| Priorities | The app proposes a ranking and the user adjusts it |
| Sudden changes | Handled by chat with an immediate replan |
| Routine | Setup plus learning, including day-wise patterns |
| Chat | A conversational interface with confirm-before-big-changes and undo as required rules |
| Events | A single item on its date, with no prep tasks created before it. Day-before reminders on by default. |
| Long-term goals | Daily reminders at low priority |
| Notifications | No fixed cap, with volume scaling with the day |
| V1 scope | Approved, with Google Calendar and habit learning in V1.5 |
| Look | One building at night. Every page is a place in it, people do the tasks (D28, D29). |
| Folders | Everything about one thing in one place, folders in folders, papers are kept (D30) |
| Why today | A page with reasons for what is on today and what is not (D31, D35) |
| Company | No mascot. The people in the windows are the company (D36). |
