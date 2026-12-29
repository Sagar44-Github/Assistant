# Design Brief for Phase 0

> **Answered on 29 December 2026.** The result is in [design-system.md](design-system.md) and `design-lab/05-complete`. This file stays because it says what the user wants and what to avoid.

This is the **input** for the design session, not the design. The user and Claude decide the look together. **Do not pick a final style alone.**

## What the user said

> Insane 3d app, Heavy animations, newly desinged icons and etc
> Complete new design not inspired by gaints like notion.
> I dont care about it being heavy on phone

## What the app is, for the designer

A personal assistant that takes everything you throw at it, plans your days backwards from the deadlines, and tells you the truth when it does not fit. The feeling to aim for: **"Someone capable has this under control."** It is opened many times a day, often for 10 seconds, often on a bad day.

## Ideas in the product that could become 3D

These are real things in the app that have a shape, weight or movement. They are starting points for the conversation, not decisions.

- **The day fills up.** Load against capacity, comfortable, then too much.
- **Time runs out.** Finish-by times come closer.
- **Pressure rises** in four steps, from normal to deadline at risk.
- **Things move.** A replan takes work from one day and puts it on another.
- **A mess becomes order.** A dump goes in, clear items come out.
- **Backward planning.** Everything is pulled towards a deadline.
- **Nothing is lost.** Vague items wait somewhere until they get a time.
- **Undo.** Going back to exactly how it was.
- **Day, evening, night, sick days** change the state of the world.

## Fixed limits

From `docs/04-ui-ux-spec.md`, sections 0, 3, 9 and 11.5: text is real HTML and always readable, a tick reacts in under 100 ms, three effects levels, reduced motion respected, works without 3D, one canvas, everything self-made or free to use, full download under 40 MB.

## Things to avoid

- Anything that looks like Notion, Todoist, Google Calendar, Linear or an Apple app
- The usual AI look: purple gradients, glass cards over blurred blobs, glowing orbs, floating shapes without meaning, particle backgrounds on every screen, the same rounded card repeated
- 3D that hides information or makes the user wait
- **Anything childish.** The user rejected the first round (`design-lab/01-worlds`) with "all of this is very very childish". What made it so: small objects on a stage, balls and gears, bright poster colors, rounded or chunky letters, thick outlines, number stickers, bouncing. The app is for a grown-up with a hard week.

## Questions for the session

Ask these a few at a time, with pictures or small live examples where possible.

1. Which **world** is it: a place, a machine, a material, space, something living, something abstract?
2. Which three apps, games, films or objects do you love the look of? What exactly do you like about them?
3. Dark, light, both, or changing with the time of day?
4. What should finishing a task **feel** like? Heavy, crisp, explosive, satisfying, quiet?
5. How should the app behave when you are behind? Tense, serious, supportive?
6. Icons: solid 3D objects, sharp flat shapes, glowing lines, something else?
7. A companion character, or no character?
8. Name of the app?
9. Which phone do you use? The design is tested on that one.

## How the session runs

1. Talk through the questions.
2. Claude builds **three clearly different directions** as small live 3D prototypes of the same Today screen with the same data, in `design-lab/`.
3. The user opens them **on the phone** and picks one, or mixes parts.
4. Claude refines the winner: Today, the load meter, a tick, a replan, a deadline at risk, and an empty state.
5. Measure speed and heat on the phone. Adjust.
6. Write the result down.

## What must exist at the end

| File | Contents |
| --- | --- |
| `docs/design/design-system.md` | The idea in one paragraph, color, type, spacing, shape, material and light, the 3D world and its rules, components, motion language with exact timings, sound, the three effects levels, do and don't with pictures |
| `docs/design/tokens.json` | Every value, the only source for the code |
| `docs/design/icons.md` | The rules for drawing an icon, the list of names, the source files |
| `docs/design/assets.md` | Every font, model, texture and sound with its source and license |
| `design-lab/` | The approved prototypes, kept as the reference to build against |
