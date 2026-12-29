# 05-complete: the reference for the look

Every page and every feature of the app as a working sketch. Made-up data, no AI, no server. Finished on 29 December 2026 and accepted by the user. The app is built to look and feel like this (D33). **Do not change it to fit the app.** Change the design system first, then both.

Start: `node design-lab/serve.mjs`, then <http://localhost:4600/05-complete/>. For the phone on the same Wi-Fi: `node design-lab/serve.mjs --phone`. "Try things" at the top right shows the special days.

## What is where

| File | What |
|---|---|
| `main.js` | Pages, moving between them, the bar, keys, "Try things" |
| `page-*.js` | The words of each page |
| `tower.js`, `week.js`, `month.js`, `wall.js`, `keys.js`, `archive.js`, `flat.js`, `mail.js`, `cases.js`, `blinds.js`, `board.js`, `bells.js`, `fuse.js` | The places. Each is a class with `layout`, `update`, `draw`, `point` and a `look`. |
| `stage.js`, `kit.js` | The one canvas, picture steps, materials and shapes |
| `front.js`, `rooms.js`, `scenes.js`, `people.js`, `people/` | The house, rooms, 27 activities, people. `node tools/bake-people.mjs NAME` sculpts a part again. |
| `plan.js`, `store.js` | Which window belongs to which task, the made-up day. Tests: `node tools/test-plan.mjs`, `node tools/test-store.mjs`. The logic of `store.js` is **not** for the app. |
| `ui.js`, `icons.js`, `style.css` | Sheets, calendar, gestures, sounds, icons, styles |
| `tools/phones.html?t=N&s=390x844,360x640` | Several sizes side by side, with helpers for testing |

`window.lab` in the console: `lab.open('week')`, `lab.run(seconds)`, `lab.cost(pictures)`.

## Checked and not checked

- Checked on the computer: 390 x 844, 360 x 640, 646 x 674, 1300 x 860, 1400 x 900, effects full, light and off, very long names, all special days. 9 to 29 ms for a picture at 390 x 844.
- **Not checked:** a real phone, real fingers, sound by ear, a screen reader, 200 % text size.

## Learned

- A page must not define `make` for something else. Numbers in shader text need `.toFixed(2)`.
- Wait 2 to 3 seconds before taking a picture of a page.
- `navigator.vibrate` complains in the console until the page was touched. Harmless.
