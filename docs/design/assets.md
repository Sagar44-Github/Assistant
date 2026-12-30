# Assets: where everything comes from

Rule: self-made or free to use, and written down here before it goes into the app.

| What | Where in the sketch | Source | License |
|---|---|---|---|
| People: bodies, clothes, hair, hands (56 files, 39 MB, 21 MB compressed) | `people/*.bin` | Self-made, calculated by `tools/bake-people.mjs` | Ours |
| Movements of the people | `people.js`, `scenes.js` | Self-made, written as code | Ours |
| Rooms, furniture, building, street, all objects | `rooms.js`, `scenes.js`, `front.js`, `kit.js` and one file for each place | Self-made, written as code | Ours |
| Surfaces: wood, stone, brick, felt, paper, leather | `kit.js`, `stage.js` | Self-made, calculated in the browser | Ours |
| Words on papers and boards inside the scenes | drawn on a canvas | Made-up example data | Ours |
| Icons | `icons.js` | Self-made | Ours |
| Sounds | `ui.js` | Self-made, calculated in the browser. No files. | Ours |
| Font **Barlow** 300, 400, 500 by Jeremy Tribby | Google Fonts in the sketch | <https://github.com/jpt/barlow> | SIL Open Font License 1.1. Own copy allowed, license text goes with it. |
| **three.js** 0.188.0 with its addons for glow and picture steps | jsDelivr in the sketch | <https://github.com/mrdoob/three.js> | MIT |
| GSAP 3.15.1 and Lenis 1.3.32, only on the landing page | `apps/landing` | npm | GSAP: free standard license. Lenis: MIT |
| Still pictures of the landing page | `apps/landing/src/pictures` | Taken out of our own scenes by `apps/landing/tools/pictures.mjs` | Ours |

No bought, downloaded or AI-generated models, pictures, movements or sounds.

## What changes for the app

- **Own copies** of the font and three.js are in the app (from npm, pinned). Only the sketch still loads both from the internet.
- The people files get a hash in their name, are compressed, and are loaded when a scene needs them. All of them together must fit into the 40 MB of the whole app (`docs/08-free-setup.md`, section 2). Compressed they do: 21 MB, plus less than 1 MB of code.
- When a body changes, bake only that part again: `node tools/bake-people.mjs NAME`. Every changed file is downloaded again by the phone.
