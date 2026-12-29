# Phase 0: Design system

**Closed by the user on 29 December 2026** ("as phase 0 is done"). Two points stay open and were moved: the phone test to Phase 1, the name whenever the user has one.

**Goal.** Decide together how the app looks, moves and feels, and prove it on the real phone.

**Read first.** `docs/design/brief.md`. `docs/04-ui-ux-spec.md`, sections 0, 1, 3, 6, 7, 9, 11.5.

**Skills that matter most.** `brainstorming`, `frontend-design`, `ui-ux-pro-max`, `better-colors`, `better-typography`, `motion-design`, `better-motion`, `threejs-aaa-graphics-builder`, `threejs-impl-react-three-fiber`, `threejs-shaders`, `gsap-timeline`, `canvas-design`, `threejs-accessibility`.

**You do.** Answer the questions in the brief, look at the prototypes on your phone, choose. Pick the app's name.

## Slices

- [x] 0.1 Talk through the questions in the brief, a few at a time
- [x] 0.2 `design-lab/` starts with one command and opens on the phone
- [x] 0.3 Three clearly different directions of the same Today screen, live in 3D, with the same example data
- [x] 0.4 You choose one or mix parts, and the reasons are written down: "Windows", see `docs/design/building-plan.md`
- [x] 0.5 The winner refined: Today, load meter, tick, replan, deadline at risk, all clear
- [x] 0.6 Icon rules and the first 12 icons
- [x] 0.7 Effects levels full, light and off, plus reduced motion, shown working
- [ ] 0.8 Speed and heat measured on the phone (04, section 11.5). **Moved to 1.12**, the first time the real app is on the phone
- [x] 0.9 The files listed at the end of the brief are written
- [ ] 0.10 Name, logo and app icon. **Open.** Until then `assistant` and the tower icon.
- [x] 0.11 3D and motion libraries confirmed, checked and recorded in `docs/06-decisions-baseline.md`

## Exit gate

- [x] You saw the final prototype and said yes (on the computer, not on the phone)
- [ ] **Not measured, moved to 1.12:** it keeps 40 frames per second or more at level "full" on that phone
- [ ] All text is readable with the 3D switched off (seen). In sunlight: **not checked, moved to 1.12**
- [x] Someone who knows Notion would not think of it
- [x] `design-system.md`, `tokens.json`, `icons.md` and `assets.md` are complete enough to build a new screen without asking
