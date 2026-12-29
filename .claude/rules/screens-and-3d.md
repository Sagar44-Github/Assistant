---
paths:
  - "apps/web/**"
  - "packages/ui/**"
  - "design-lab/**"
---

# Screens, 3D and motion

- `docs/design/design-system.md` decides the look, and `design-lab/05-complete` shows every page (`node design-lab/serve.mjs`). Open the page there before you build it. A rule is missing? `design-session` with the user. Never invent a look on the side.
- Its logic is made up and is never copied (D33). Its places, people and materials are (D34): plain three.js classes in `packages/ui/stage`, React only for HTML.
- Never like Notion, Todoist, Google Calendar, Linear or Apple. Never the usual AI look: purple gradients, blurred blobs, glass cards, glowing orbs, the same rounded card everywhere.
- Values come from tokens, in CSS and in shaders. No fixed colors, sizes or times in components.
- Icons only from our own set. No emoji and no stock icons in the finished app.
- Words are HTML, readable at once, with enough contrast against the moving scene behind them. They never wait for 3D.
- One canvas for the whole app, in `packages/ui/stage`. Scenes come and go inside it.
- Every effect works at full, light and off. If the phone asks for less movement, ask once and suggest light (D37). No WebGL means off. Nothing is only possible in 3D.
- In the render loop: no new objects, no React state. Change refs. Draw only when something moves, stop when hidden.
- Free geometry, materials and textures when a scene leaves. Pixel ratio at most 2.
- 3D files are compressed, have a hash in their name and are cached. The whole app downloads less than 40 MB.
- A tick reacts in under 100 ms, whatever is animating. Every big moment can be skipped by touching.
- CSS for the interface, the one drawing loop for scenes. No motion library without a reason that is written down (D34).
- Warning colors and the loudest motion are only for real trouble.
- Every screen has loading, empty, error and offline states, labels for TalkBack, 48 dp touch targets, and survives 200% text size.
- Look at it before saying it is done: phone size, both effects extremes, long names, empty data.
