# Decisions Baseline: AI Personal Assistant App (working title)

Version 1.2 · updated 29 December 2026

**This file wins over every other document.** D1 to D18 were approved on 10 December 2026. D19 to D24 are the user's answers from 29 December 2026. D25 to D27 follow from them and from testing the planner. D28 to D31 are the user's choices from the design rounds, D32 to D39 come from the complete sketch, which the user asked to have written into all documents. D40 and D41 were found while building. When a decision changes, change it here first, then in the documents it touches, in the same commit.

## 1. The situation

| Fact | Detail |
| --- | --- |
| What it is | A personal app. One user, perhaps a few trusted people later. Not a public service, not a college project. |
| Who builds it | One person, by directing Claude Code |
| Money | None. Free plans only. |
| Time | No deadline, no dates, no weekly planning. Phases are finished one after another. |
| Look | Heavy 3D, heavy animation, own new icons, a completely original design. It may be heavy on the phone. |

## 2. Decisions

| ID | Decision | Detail | Status |
| --- | --- | --- | --- |
| D1 | Hosting | ~~One always-on paid host~~ | **Replaced by D22** |
| D2 | Sign-in | Google sign-in with an allow-list of email addresses | Active |
| D3 | Region | Server and database in the same region, the nearest one both free plans offer | Active, changed |
| D4 | Language and repository | TypeScript everywhere, one pnpm monorepo | Active |
| D5 | Database access | PostgreSQL with Drizzle and Zod | Active |
| D6 | Backend changes the UI needs | Approved, listed in the UI document, section 12.2 | Active, `page_font` dropped |
| D7 | When is the planner good? | All worked examples pass, plus PRD success criteria 1, 2 and 5 in real use | Active |
| D8 | Time zones | One time zone per user in V1, changeable in settings | Active |
| D9 | Notes editor | The V1 block set as written. Tables and embeds later. | Active |
| D10 | Sleep protection | Non-urgent pings wait while the user sleeps. Urgent ones never wait. One switch. | Active |
| D11 | Notification replies | Buttons (Done, Need more time), not typed replies | Active |
| D12 | Uploaded files | Deleted after extraction, with a setting to keep them | Changed by D30: files in a folder are kept |
| D13 | Illustrations | ~~SVG line art~~ Own 3D scenes, made in code. Sources in `docs/design/assets.md`. | Changed by D24, D28 |
| D14 | Companion character | ~~Optional, decided in Phase 0~~ | **Replaced by D36** |
| D15 | App name and icon | Decided in Phase 0. Until then: `assistant`. | Replaced by D54 |
| D16 | Sound and haptics | Both off by default, one switch each | Active, changed |
| D17 | Rules file | `CLAUDE.md` at the root, plus `.claude/rules/` | Active |
| D18 | Libraries | Well-known and maintained only, exact versions pinned, each new one checked first | Active |
| **D19** | **Phases, no dates** | Development is split into phases. A phase is done when its exit gate passes, not when time has passed. Never add weeks, estimates, sprints or schedules to the plan. | Active |
| **D20** | **Personal app** | Design for one user. No public sign-up, no scaling work, no load tests, no billing, no admin panel, no team features. Keep `user_id` and row-level security, because they are cheap now and very hard to add later. | Active |
| **D21** | **Free only** | Nothing may cost money or need a payment card. If something cannot be done for free, say so and offer the best free way. | Active |
| **D22** | **Free hosting** | One Render free web service and one Supabase free project. Supabase Cron calls the app every minute. Details and limits in `08-free-setup.md`. | Active |
| **D23** | **AI provider** | A free provider that neither trains on the data nor keeps it. Start with Groq and switch on Zero Data Retention. Google's free Gemini plan is not allowed for personal data. Claude can be added later through the same gateway. | Active |
| **D24** | **The look** | 3D-first, heavy animation, own icon set, original identity. Not inspired by Notion or any other giant. Defined together with the user in Phase 0. Text stays readable, effects can be reduced, and the app works without 3D. | Active |
| **D25** | **Planner corrections** | C1 to C10 in the Planner Specification, section 3.12. The ten worked examples did not change. | Active, tell the user if one feels wrong in real use |
| **D26** | **Skills** | Claude picks the skills itself. The user never names them. The full list in `SKILLS.md` stays available, and what a task needs is installed. | Active |
| **D27** | **One process, no staging** | The API and the jobs run in one server process, because only one free service can run all month. Testing happens locally, on the phone through a tunnel, then in production with an easy rollback. | Active |
| **D28** | **The world: a building at night** | The user chose "Windows". Every page is another place in or around the same building: same theme, not the same picture. The other worlds are set aside. Plan: `docs/design/building-plan.md`. | Active, plan approved by the user on 29 December 2026 |
| **D29** | **People at work** | In the windows, people do what the task is about, as realistically as possible. When a task is done, the person goes and switches off the light. | Active |
| **D30** | **Folders** | Everything that belongs to one thing is in one folder: syllabus, timetable, study material, notes, tasks. Folders can contain folders. Files put into a folder are kept. | Active, changes D12 |
| **D31** | **"Why today" page** | A page shows why today's tasks were chosen and why the others were not. The reasons come from the planner, never from the AI. | Active, exact rules in D35 |
| **D32** | **Pages and names** | The bar: Today, Week, **Throw in**, Chat, Folders, More. Under More: Inbox, No date yet, Routine, Priorities, Notifications, Search, Settings. Reached from Today or Week: One task, Too full, Why today, Month, Morning briefing, Evening check-in. Folders took the place of the Inbox in the bar, because Throw in leads there and a number on More shows what waits. | Active |
| **D33** | **The sketch is the reference** | `design-lab/05-complete` shows every page and how it behaves. The app is built to look and feel like it. It has made-up data, no AI and no server, so its logic is **not** copied: planner, change sets and texts follow the documents. | Active, the user's final yes and the test on the phone are open |
| **D34** | **3D in plain three.js** | The place classes of the sketch move into `packages/ui/stage`, with three.js 0.188.0. React only makes the HTML. No React Three Fiber, drei, GSAP or Motion library until a slice really needs one. Why: the scenes exist, are approved and measured, and writing them again in another form gains nothing. | Active, replaces the 3D and motion rows in older documents |
| **D35** | **Reasons for "not today"** | The planner returns, next to the plan, one reason for every open work item that has nothing on today: a code, which tasks came first, and its next day. This never changes the plan itself, and no existing fixture changes. Planner Specification, section 3.13. | Active |
| **D36** | **The people are the company** | No mascot and no character that talks to you. The people in the windows do that job. The app speaks as "I" and has no face. | Active, replaces D14 |
| **D37** | **Own switch for effects** | Full, light or off, kept on each device. If the device asks for less movement, the app asks once at the first start and suggests "light", instead of deciding silently. Why: the user's own Windows had animations switched off and hid the design without anybody noticing. | Active, changes the reduced-motion rule |
| **D38** | **What the tower measures** | One window is five minutes, one floor is twelve windows, so one hour. In Week, one window is ten minutes. The next task is the lowest room. Goals get rooms of their own. The brass line is the comfortable limit of the day. | Active |
| **D39** | **Scenes instead of icons for items** | Every item has a scene from a fixed list of 27 names (`docs/design/design-system.md`, section 3). The AI only picks a name, unsure means "desk", one tap changes it. Medical and private things always get "quiet". The icon for each item is dropped. | Active |
| **D40** | **Smaller tools at the start** | Local Postgres comes from npm and lives in `.cache/pg`, no Docker. Plain CSS with the tokens as variables, no Tailwind. Native `<dialog>` instead of Radix, no Zustand, a tiny own router. `user_runtime` started in Phase 2, and the idempotency key is a column of `change_sets`. pg-boss, OpenAPI and `user_settings` start with the first slice that needs them, Sentry when it is needed. Why: the approved sketch needs none of it, and each can be added when a slice needs it. | Active, replaces those rows in 02, 03 and 04 |
| **D41** | **The chat answers in one piece** | The AI only says in fixed fields what was meant and copies the words for days, times and amounts. It gets no tools. Code turns that into proposals and writes every sentence with a day, a number or a claim, so there is nothing to stream. The page shows the words one after the other. Each message has an id from the phone and is stored with its answer, so sending it again or `GET /v1/chat` brings back what was lost on the way. Why: an invented date or a "done" that is not true cannot happen, and one call for each sentence stays far inside the free limit. | Active, replaces the streaming protocol in 03, 7.3, and the tool calls in 03, 11.6 |
| **D42** | **Papers and your page, the small way** | A file goes through our own server into the private storage, streamed, never through a public link. The editor is Tiptap without its drag handle, because that one needs the packages for working together. Up and Down move a block instead. Search looks at every page and paper of the user directly, no index, that is enough for one person. An account is deleted at once and completely, also its log. |
| **D43** | **The code is public, the copies are not** | The user wants the repository public (30 December 2026). Whoever has a GitHub account can download what a public workflow stores, so backup and deploy run in a second, private repository (`infra/private`) and only fetch the code from the public one. Nothing personal goes into the code, the documents or the example data. |
| **D44** | **Several free AIs in a fixed order** | The user wants the best model first, also with fewer requests a day (30 December 2026). Texts and chat: GLM 5.3 at OpenRouter, then `gpt-oss-120b` at Groq, then Cloudflare, the small model last. Pictures: Qwen 3.8 at Groq, then Cloudflare. Each one keeps nothing and does not train. Google's free Gemini stays out (D23), because its terms say not to send personal things. | Active, changes D23 |
| **D45** | **The code reads, the AI only helps** | The user wants the best reading that is free (30 December 2026). A ladder, and every region climbs only as far as it must: data and words in a file (code), printed pictures (OCR on the phone), handwriting and doubtful places (cut-outs to the photo model), and at last one question to the user. **Every word knows its page, its box, who read it and how sure that is.** `packages/reader` holds the pure part (words with places in, structure and things out), `apps/web/src/reading` the browser part in a worker. All readers write the same plain text: `# ` before a heading, a table as `\| cell \| cell \|`, a timetable as `Monday, 09:00 to 09:50: Maths, B204`, so one finder understands them all. The pictures of the pages stay on the phone. OCR is PP-OCRv6 from Hugging Face, a fixed version with a checked hash. | Active, changes 03, section 12, and D12 only for the way of reading |
| **D46** | **A landing page, separate from the app** | The user wants the best landing page possible, with GSAP and three.js (30 December 2026). It lives in `apps/landing`, is only static files, and the camera moves through the real places of the app (`packages/ui/stage/film.js`). GSAP and Lenis are used there and nowhere else, so D34 stays true for the app. It has no sign-up, because D20 stays true too. Where it goes online is open. | Active |
| **D47** | **Missed work comes on top of the next day** | The user wants to learn that missing is not an option (30 December 2026). What was missed goes onto the next day, also when it is full, and the limit of that day grows by it. The app does not ask, it says so. Only real time is a border, then the day after takes the rest. Who is ill does not have to catch up. A switch in Settings gives the gentle way: a day with more room. Exactly: 07, section 3.14. | Active |
| **D48** | **A version without finish-by times** | The user wants to choose when to do what, as long as it is done before the day ends (30 December 2026). A switch in Settings hides every finish-by time and shows only how long things take. Real ends with a time, classes and appointments keep theirs. Reminders: one before a real end, and one in the evening with what is still open. The usual way stays the one with times. Exactly: 07, section 3.15. | Active |
| **D49** | **Forwarding from WhatsApp** | Wish of the user (30 December 2026). The user forwards a message to the free test number of a Meta app, Meta passes it to `POST /internal/whatsapp`, and it becomes a letter in the Inbox like any other text. The app only receives, because that is free and needs no card. It never sends. Who the sender is, is proved once with a sealed sentence from Settings, then only the ID that Meta makes for this app is kept, never the telephone number. Photos and files come through Share. What is forwarded goes through Meta, and Settings says so. Without the three settings everything else works. | Active |
| **D50** | **The Google Calendar is read through its secret address (iCal), not through a Google sign-in** | For the sign-in, Google wants a review of the app, and without it the user has to sign in again every seven days. The address is free, only reads, and can be made worthless in Google. It is kept locked, only `calendar.google.com` is ever opened, and what comes from there is only changed there. |
| **D51** | **Of a task that comes again there is always only one** | When it is ticked, the next one is made and gets its day, counted from the day it was done or from the calendar, as the user chose. So nothing piles up when the user is away (10.11). |
| **D52** | **An exam is learned for in several sessions, never in one sitting** | Wish of the user. At least three when there is an hour of study and enough days, two from 40 minutes on, the last one as a review right before the exam. A session keeps its day when another one is ticked. Details: 07, section 3.17. A plain event still brings no work. |
| **D53** | **The weather comes from Open-Meteo** | Free for private use, without a key, an account or a card. It has to be named where the city is chosen (CC BY 4.0). It gets the name while somebody looks for a city, and a point rounded to about ten kilometres, never who asks. If it ever costs money or stops, the app shows its usual rain (10.19). |
| **D54** | **The app is called Latewindow, its icon is the corner window** | Chosen by the user on 31 December 2026 out of three names and three logos (`design-lab/06-name`). No other app with this name was found in both app stores and on the web. A trademark register was not searched. The repository, the packages, the backup format and the address keep the old word `assistant`: changing them breaks sign-in, installed apps and old copies. |
| **D55** | **The code may be read, not used** | Choice of the user on 31 December 2026: all rights reserved (`LICENSE`), the repository stays public (D43). A free licence can be given later, but not taken back. So the landing page says "See the code". |

## 3. Which document wins

1. This file
2. `07-planner-spec.md` for planner behavior
3. `docs/design/design-system.md` for everything visual (once Phase 0 is done)
4. `03-backend-architecture.md`
5. `04-ui-ux-spec.md`
6. `02-trd.md`
7. `01-prd.md`

For **what the product must do**, the PRD is the starting point. If two documents still disagree, stop and ask the user, then fix both.

## 4. Adding a decision

Add a row with the next number, what was decided and why. Mark the old one as replaced, never delete it. Do not ask the user again about something that is already decided here.

## 5. Words we use

| Term | Meaning |
| --- | --- |
| Item | Anything the user dumps: event, work item, vague item, goal or fixed item |
| Event | One thing on one date. Never creates preparation tasks. |
| Work item | Something that needs effort before a deadline |
| Vague item | An item with no usable date. On the screen its page is called **No date yet**. |
| Area | A part of the user's life or a project. On the screen it is called a **folder**. |
| Throw in | The screen word for a dump: giving the app a text, photo, file or link |
| Scene | What the person in the window does. One of 27 names. |
| Place | A 3D world behind a page, for example the tower or the archive |
| Brass line | The load cap of a day, drawn on the building |
| Fixed item | Cannot move: class, meeting, exam sitting |
| Slice | A piece of effort (20 to 120 minutes) placed on one day |
| Plan entry | A slice or event placed on a date, with a finish-by time |
| Finish-by | The latest time to finish an entry that day. The user chooses when to start. |
| Tier | Priority class: 0 fixed, 1 exam, 2 deadline, 3 task, 4 goal |
| Personal finish date | The planner's own earlier target before the real deadline |
| Load cap, hard cap | The comfortable limit of a day, and the absolute one |
| Overflow | Work that does not fit even at the hard cap |
| Change set | A reviewed bundle of changes. Every edit goes through one. |
| Pinned entry | An entry the user moved by hand. Later plans leave it there. |
| Plan sequence | A counter that rises with every new plan |
| Tick | The call every minute that sends reminders and keeps the app awake |
| Degraded mode | AI is unavailable. Simple commands and manual use still work. |
| Effects level | Full, light or off: how much 3D and animation runs. Each device has its own. |
