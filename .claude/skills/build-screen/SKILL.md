---
name: build-screen
description: Builds or improves any screen, component, 3D scene, animation or visual detail of the assistant app in its own 3D-first look. Use whenever the user wants something in the interface built, changed, made better, more beautiful, more alive, faster or easier to use.
---

# Build a screen

The look is the heart of this app: heavy 3D, strong motion, own icons, nothing borrowed. And it is used in 10 seconds on a bad day.

1. **Read** `docs/design/design-system.md`, the screen in `docs/04-ui-ux-spec.md`, section 7, and look at the approved prototype in `design-lab/`. No design system yet? Stop and use `design-session`.
2. **What is this screen for?** Write one sentence: what the user wants to know or do in the first two seconds. That thing gets the strongest place, size and light.
3. **What does the 3D say here?** Name the true thing it shows (time, load, pressure, order, progress). If there is none, use the shared world quietly in the background and spend the effort on material, light and movement of the real parts.
4. **Build in this order**, so it always works:
   1. The HTML with real data: text, order, labels, all states. It must already be good with effects off.
   2. Layout and type from the tokens, phone first, thumb first.
   3. The 3D scene in the shared stage, with full and light versions.
   4. Motion: what starts it, what it tells, how long, how it is interrupted. One leading movement, others follow.
   5. Touch, sound and vibration where the design system wants them.
5. **Reach higher once.** Look at the result and ask: what is ordinary here? Replace that part with something only this app would have. Then remove one thing that does not help.
6. **Look at it yourself** with `playwright-cli`: phone size, effects full and off, normal, empty and extreme data. Fix what you see before anyone else sees it.
7. **Measure** on the phone or with slowed-down CPU: numbers in 04, section 11.5. Nothing draws while idle. Nothing stays in memory after leaving.
8. Run `look-and-feel-critic`. Fix the first three points at least.
9. **Show the user** a picture or short clip, and say how to try it.

A new kind of part (component, icon, material, movement) goes into `packages/ui`, Storybook and the design system, not into one screen.
