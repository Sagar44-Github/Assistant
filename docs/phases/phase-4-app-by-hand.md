# Phase 4: The app by hand

**Goal.** You can run your real days in the app, in its final 3D look, without any AI.

**Read first.** `docs/design/design-system.md`. `docs/04-ui-ux-spec.md`, sections 2, 5, 7.1 to 7.5, 7.11 to 7.13, 7.15, 8, 9.

**Skills that matter most.** `build-screen`, `frontend-design`, `impeccable`, `better-layout`, `emil-design-eng`, `gestures`, `mobile-native`, `threejs-performance`, `break-ui`, `accessibility`, `playwright-cli`.

**You do.** Use the app for your real days from slice 4.4 on. Say what feels wrong.

## Slices

Before each screen: open it in `design-lab/05-complete`. That is how it must look and feel.

- [x] 4.1 The bar, More, the way back, and the camera move between places. *A place gets its sign in the bar or in More when it is built, so no sign leads nowhere.*
- [x] 4.2 Today with the tower: people at work, light goes off, banner, goals, fixed things, done group, all clear, swipe and long press (VEW-1). *The briefing and the check-in with their phase. Other days are folded together at the end of the list.*
- [x] 4.3 One task: edit in place, calendar, estimate to accept or change (EFF-2), type correction (UND-4), scene, parts, notes (VEW-5, VEW-8). *The folder comes with the folders, category and importance with 4.5. "I do not know yet" guesses 1 h for everything until the AI reads what it is about.*
- [x] 4.4 Routine with the blinds: sleep, meals, gym, own blocks, weekday and weekend, sleep after midnight (RTN-1, RTN-2, RTN-3). *Built first, because the plan needs it. Classes and other weekly things can be typed in too (FIX-1 by hand). Later: skipping one single class, and a last day of the term.*
- [x] 4.5 Priorities on the letter board *Drag, arrow keys or a sheet for each line. New order counts from the next plan on.*
- [x] 4.6 Week, with moving a task as a proposal. The moved task stays where you put it (VEW-2, C8). *One window is 20 minutes and one floor an hour, so a long day still fits on the screen. Later: changing the week by a push sideways.*
- [x] 4.7 Proposal and undo message for every change made by hand *It was there already. New: the message waits while a finger, the mouse or the focus is on it.*
- [x] 4.8 Too full: stretch, move, or choose what to protect (OVL-1). *At the front door: longer days, a later end, or you choose what stays in time. Reached from Today and Week.*
- [x] 4.9 No date yet, with "Give it a time" (VEW-3). *Its things also belong on the key board of 4.14.*
- [x] 4.10 "Something changed?": sick, going out, less time today *Quick choices first, the exact form behind "Another day, or several".*
- [x] 4.11 Settings on the fuse box: effects, sound, vibration, day times, limit, sign out *"More on one screen" from the sketch is left out.*
- [x] 4.12 Offline: the last Today and Week stay readable *Month, No date yet and Settings too.*
- [x] 4.13 Error, loading and empty states for every screen *A page that breaks no longer takes the whole app with it.*
- [x] 4.14 Why today with the key board, "Bring into today" with its price (WHY-1 to WHY-6). *The reasons come with the plan, so there is no own `GET /v1/plan/explain`. "How important" is the kind of thing until 4.5 adds the areas of life.*
- [x] 4.15 Month (VEW-6) *Up to six months ahead. How full a day is, is known for two months.*

## Exit gate

- [ ] You used only this app to plan several real days, and wrote down what annoyed you
- [ ] The annoying things are fixed or moved to a later phase with your OK
- [ ] Every screen works with effects full, light and off, with TalkBack, and at 200% text size
- [ ] A tick reacts at once, even while something big is animating
- [ ] The speed numbers in 04, section 11.5 are met on your phone
