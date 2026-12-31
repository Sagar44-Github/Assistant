# Design

How Latewindow looks, moves and speaks. The values are in [`packages/ui/tokens.json`](../packages/ui/tokens.json): change them there, then run `node packages/ui/scripts/tokens.ts`. All parts can be seen in Storybook (`corepack pnpm storybook`).

## 1. The idea

**The app is one building at night. Light means work. Every page is another place in or around it.** Every task is a room with a person who does it. When the task is done, that person switches off the light and goes home. At the end of a good day the building is dark.

You never open "a screen". You go somewhere: across the street, up to a window, down to the archive.

### Five rules that make it ours

1. **The picture tells the truth.** Height is time, light is open work, a person is a task. Nothing is there only to look nice.
2. **Real materials, low light.** Stone, glass, dark wood, brass, paper, worn leather, felt. If it looks bright, it looks cheap.
3. **The scene fills the screen.** Small objects on an empty stage look like toys.
4. **Words are quiet and always there.** One light sentence at the top, a list in the dark below. The picture never carries words that exist nowhere else.
5. **Slow and heavy.** Like a film camera. Nothing bounces.

## 2. The places

| Page | Place | Main material | Light |
|---|---|---|---|
| Today | The tower, seen from across the street | Stone, glass, brass | Warm rooms, blue dusk, street lamp |
| One task | Right at its window | What the task is made of | One work lamp |
| Too full | The front door, people without a room wait outside | Wet pavement | Street lamp |
| Morning, evening | The tower, wider | | Dawn or last lights |
| Week | Seven buildings along the street | Wet asphalt | Street lamps and reflections |
| Month | One brick wall, a window for each day | Brick, blinds | Lit days |
| Why today | The key board in the lobby | Dark wood, brass | One picture lamp |
| Chat | Your flat, rain on the glass, your tower outside | Curtain, window, a mug | Almost dark |
| Folders | The archive | Steel shelves, boxes | Lamps along the corridor |
| One folder | A desk seen from above | Paper on wood | Desk lamp |
| Inbox | The sorting table in the mail room | Envelopes, green cloth | A tube light |
| No date yet | Left luggage | Leather, canvas, dust | Dim |
| Routine | Your own window from outside | Blinds, brick | A whole day passes |
| Priorities | The letter board | Black felt, white letters, wood frame | Lobby lamp |
| Notifications | The call board with bells | Painted metal, brass bells, small flags | Lobby lamp |
| Settings | The fuse box | Porcelain switches, concrete, cable | Cold |
| Search | A plain dark page | None | None |
| First start | The empty tower. Each step lights a floor. | | The first light goes on |

**A new page** gets a new place in the same building: one main material, one lamp, one thing you would touch there. It must differ from its neighbors in at least three of these: distance, direction you look, material, light.

### What the tower says

- **One window is five minutes. One floor is twelve windows, so one hour.** A task of 95 minutes takes a whole floor and seven windows of the next. The rules are in `packages/ui/stage/plan.js`.
- **The next task is the lowest and brightest room.** The others follow upwards in the order of the list.
- **The brass line** is the comfortable limit of the day. It has a step when the limit is no full hour.
- **The ground floor** is for things with a fixed time. Nobody moves them.
- **Goals** have a room of their own and only appear where time is left.
- **Dark windows below the line** are free time.
- **Progress:** the smaller parts of a task go dark first, the room with the person last.

| What happens | What you see |
|---|---|
| Needs you | The clock in the room is lit |
| Falling behind | The person stands and looks at the clock, the light gets colder |
| At risk | A steady red lamp over the door, never blinking, and words in the list |
| Done | The person finishes the movement, goes to the switch, the lamps go off, the door closes |
| Moved to another day | The person packs a box and carries it out |
| Would change, waiting for your yes | The rooms breathe slowly between dim and lit |
| All done | The last light goes off, the front door opens |
| Sick day | The blinds are down |
| Offline | The city is dark, your building is not, because the plan is saved |

## 3. People

- Grown-ups with real proportions, 1.70 to 1.85 m. Natural skin, ordinary clothes in dull colors. No big heads, no outlines, no cartoon faces.
- Seen from the side, from behind, or half in shadow. The face is never the point.
- They really do the task, with pauses: they stop, think, shift their weight, look at the result. No endless loops of waving.
- The hands touch what they use. A tool is held, a chair is sat on, a foot stands on the floor.
- **27 activities:** Laboratory, Microscope, Blackboard, Formulas, Circuits, Programming, Pages on the wall, Writing, At a desk, Reading, Flash cards, Languages, Working together, Giving a talk, A phone call, Papers and forms, Shopping, Cooking, Laundry, Sport, Music, Drawing, Repairing, Packing, Sorting, With people, A quiet room.
- The AI only picks **a name** from this list. If it is not sure, it takes "At a desk". One tap changes it.
- **Medical and private things always get "A quiet room".** The picture never tells more than the title.
- An event is only shown on its own day.

## 4. Color

| Name | Value | For |
|---|---|---|
| night | `#07090d` | The ground under everything |
| panel | `#13161b` | Sheets and messages |
| ink | `#f0e9dc` | Text |
| soft | `#b9b2a5` | Second line |
| quiet | `#96907f` | Done, placeholder, resting icons |
| lamp | `#ffcb8a` | What you can press, progress, what is lit |
| brass | `#d0a768` | Only the limit of a day |
| alarm | `#f08562` | Only real trouble |

- **There is one theme, and it is dark.** The sky follows the real clock, but never becomes bright noon.
- `alarm` appears for a deadline at risk, a day that is too full, and deleting for good. Nowhere else, also not as decoration in a scene.
- All text colors pass WCAG AA on `night` and `panel` (measured, see tokens). Behind a headline and under a list the picture is darkened by the last drawing step (`stage.js`, `head`, `foot`, `side`), so the contrast does not depend on the scene.
- Never color alone: trouble always has words too.

## 5. Type

**Barlow**, weights 300, 400, 500. It comes from road signs and number plates, so it fits a building and has clear figures. One family for everything.

- One sentence at the top of each page, 29 px light. It says the most important thing, not the name of the page: "2 h 25 min of work left", not "Today".
- Rows 17.5 px, second line 14.5 px in `soft`. Eight sizes in all, in the tokens.
- Figures have equal width. "1 PM" never breaks into two lines.
- No capitals for whole words, no labels above headlines, no dots or arrows between words, no word in another color inside a headline.

## 6. Layout

**Phone (under 600 px).** Words above, the picture in the middle, what you can do below, the bar at the bottom. The list is in the dark lower part of the picture, without a card around it.

**From 600 px.** Words in a column on the left (300 px, 372 px from 1000 px), the picture fills the rest. The bar sits at the foot of that column. There is no sidebar and no second navigation.

- Side margin 20 px, 28 px from 1000 px. Touch area at least 48 px.
- Space separates groups. A thin line separates rows of one list. Nothing has a card or a shadow, except sheets and messages, which really lie on top.
- Corners are 3 px on controls and 6 px on sheets. Only round things are round.
- **Before a "yes" button, the whole proposal is visible,** also on 360 x 640. If the list is long, the button row stays at the bottom and the list scrolls.
- Space for buttons that appear later is kept free from the start. Nothing jumps while a finger drags.
- Lists that hang beside things (keys, suitcases, bells, fuses) scroll together with them.

## 7. Parts

| Part | How it looks and behaves |
|---|---|
| **Light switch** | The tick. A small real switch, 26 x 36 px in a 48 px area. Up is lit, down is done. Reacts at once, the person in the room follows. |
| **Row** | Name, second line, nothing else. Tap opens the task. Swipe right is done, swipe left is tomorrow, long press shows the progress steps. |
| **Progress** | Five steps: Start, 25 %, 50 %, 75 %, Done. Long press on a row gives steps of 10 %. |
| **Main button** | `lamp` with dark text. One for each view. It says what happens: "Done, light off", "Yes, put it there". |
| **Other buttons** | `lamp` text without a border. More than three go behind "More" or into a sheet. |
| **Choice** | Thin border, `lamp` border when chosen |
| **Facts** | Label small, value below, two columns. Tap a value to change it. |
| **Sheet** | For every question. Esc, a tap outside or "back" always means: nothing happens. |
| **Fact** | A small name, the value under it, and maybe a note ("my guess" in lamp light). Two in a row. A tap asks for exactly this one thing in a sheet. |
| **Calendar** | A month. The light under a day shows how full it is, red when it holds too much. Under it one line says it in words. Choosing a day changes nothing until the yes. |
| **Proposal** | What changes, one row each: name, new day, and the price if there is one. Then "Change it" and "Leave it". |
| **Message after a change** | One line and "Undo", 6 seconds. It never covers what is needed next. |
| **Push inside the app** | At the top, 9 seconds, with "Done" and "Need more time" |
| **The bar** | Today, Week, **Throw in**, Chat, Folders, More. The middle one is the mail slot, for throwing anything in. A small number on More counts what waits in the Inbox. |
| **Things on the wall** | Key, suitcase, bell, fuse: a real object on the left, its words on the right. The object shows the state, the words say it. |

**States every page has:** loading (the words are there, the picture fades in), empty (what to do now, in one line), offline, AI not available, something went wrong, very long names.

## 8. Words

- The app speaks as "I", short, plain, warm, and never scolds. It says what something costs once, then respects the decision.
- A button says what will happen, and the message after it uses the same words.
- "Today was full. Chemistry notes and the report came first." Real names and real numbers, always from the code.
- Tasks are "things" or "tasks", an area is a "folder", vague items are "No date yet", the categories page is "What comes first?".
- Times as "1 PM", lengths as "1 h 35 min", days as "Thursday" within a week and with the date after that.

## 9. Movement

| Moment | What happens | Time | Light effects |
|---|---|---|---|
| Press | The control gets darker | at once | same |
| Tick | Switch turns, the row fades, the numbers change | 150 ms | same |
| Light goes off | Hand on the switch, lamps one after the other, door closes | about 3 s, any touch skips it | the room fades |
| Go to another page | The camera moves towards the place, dark, then comes to rest in the new one | 300 ms and 620 ms, a touch skips it | a fade of 380 ms |
| Today to one task | The camera flies across the street to the window | about 1 s | a cut |
| Proposal | The rooms that would change breathe slowly | until yes or no | steady half light |
| Row dragged | Follows the finger 1 to 1, springs back or leaves | 220 ms | same |
| A letter is confirmed | Its line flies into the day | under 1 s | a fade |

- **The words of the new page are there at once.** They never wait for the camera.
- Leaving is faster than arriving. Everything else follows with the one curve `out` or, inside a scene, with the `follow` formula, so it can change direction at any time.
- One thing leads, everything else stays still.
- **The app remembers its own setting.** If the phone asks for less movement, the app asks once at the first start and suggests "Light". Many people switched the animations of their computer off for speed and forgot it.

## 10. Effects levels

| Level | What you get |
|---|---|
| **Full** | Everything. If a picture takes longer than 26 ms on average, the resolution drops by itself, down to 60 %. |
| **Light** | The scenes stand still, no rain, no camera, changes fade, 80 % resolution |
| **Off** | No canvas. All pages are lists with nothing missing. The letter is shown as text, the week as bars. |

## 11. Sound and vibration

Both are off until the user switches them on. Every sound is something that is really in the building: switch, lever, key, paper, suitcase, bell, letter, and rain at the window. They are calculated in the browser, there are no sound files. Vibration is one short tick of 6 to 20 ms.

## 12. How a scene is built

- **One canvas, one drawing loop** for the whole app. A place is a class with `layout`, `update`, `draw`, `point`, and a `look` (brightness, glow, wet street, blur, tint). The page says where on the screen the picture may be, the place puts its camera there.
- Plain three.js. No React inside the scenes.
- Many rooms in one picture go through `stage.several([[scene, camera], …])`. It smooths the edges once at the end instead of after each room. That alone took a picture from 49 to 19 ms.
- Things that do not move are merged into one mesh for each material (`Batch`). Many different meshes are what makes a scene slow.
- Few lamps with shadows: one for each room, and only near rooms draw theirs again when something moves.
- People have two versions, near and far. Files of people are loaded when a scene needs them.
- No new objects in the loop. Fades count time, not pictures. Stop when the tab is hidden.
- Dark, dull surfaces are cheap and look right. Glass, wet stone and brass get the reflections.


## 13. Do and don't

| Do | Don't |
|---|---|
| Fill the screen with one place | Put an object in the middle of an empty page |
| Keep it dark and light one thing | Light everything evenly |
| Dull, real colors with one warm lamp | Bright poster colors, purple, neon |
| Let a person hesitate | Loop a gesture |
| Say it in words and show it in light | Rely on the picture or the color alone |
| Lay words on the dark part | Put them in rounded glass cards |
| Show the price before the yes | Ask "Are you sure?" |
| Use what a building has: keys, bells, fuses, blinds | Use charts, badges, stars, streaks, confetti |

## 14. Build something new, in this order

1. One sentence: what does the user want to know or do in the first two seconds?
2. The words as HTML, with real data, long names and empty data. Good with effects off.
3. The place: which one in the building, which material, which lamp, what do you touch?
4. What does the picture say that is true? If nothing, use an existing place quietly.
5. Phone 390 x 844 and 360 x 640, then 646 and 1400 wide. Then effects light and off.
6. Measure it. Over 30 ms on the computer is too slow for the phone.

## 15. Icons

Our own set, drawn for this app, in `packages/ui/src/icon.tsx`.

### Rules

- **Grid 26 x 26**, line 1.5, square ends and corners, no fill. The color comes from the text (`currentColor`).
- **Exactly one part of every icon is lit** (class `lit`): a window, a lamp, a letter, a label. It is the part you would look at in that place. At rest it is a faint outline, on the active page it is filled with `lamp`.
- Every icon shows **a real thing in the building**, seen straight from the front, never a symbol for an abstract idea.
- Things stand on a ground line or fill the grid from 2 to 24. No perspective, no shadow, no rounded corners except on things that are round.
- They must be readable at 20 px and in one color. If not, take a line away.
- An icon never stands alone. It has a word beside it, or a label for screen readers.

### The set

| Name | Shows | Lit part | Used for |
|---|---|---|---|
| `today` | The tower | One wide window | Today |
| `week` | Five buildings in a row | One building | Week |
| `month` | A wall with windows | One window | Month |
| `slot` | A mail slot with a letter | The letter | Throw something in |
| `chat` | A window, lamps across the street | A lit window | Chat |
| `folders` | A shelf with files | A box | Folders |
| `more` | A door standing open | The light behind it | More |
| `inbox` | An envelope | The letter in it | Inbox |
| `later` | A suitcase | Its label | No date yet |
| `routine` | Blinds with a cord | The gap below them | Routine |
| `prio` | A letter board | One line on it | Priorities |
| `log` | A call board | One call | Notifications |
| `set` | A switch box | The switch | Settings |
| `search` | A torch | Its beam | Search |
| `why` | A key | The hole in its head | Why today |
| `speak` | The intercom at the front door | Its button | Speak instead of typing |
| `start` | A front door | The door | Getting started |
| `send` | An arrow | None, the only exception | Send a message |

### Icons of tasks

Tasks have no icon. Their **scene** says what they are (27 names, section 3). In a list without pictures the name of the scene is shown as a word.

### The app icon

**The corner window**: the tower seen from the street. One floor still has light, around the corner of the house, and somebody works in it. All other floors are dark.

- Source: `apps/web/public/icon.svg`, the same file is in `apps/landing/public`. In one color, for the notification: `apps/web/scripts/badge.svg`, the lit floor is solid, the others are faint. After a change: `node apps/web/scripts/icons.ts`.
- The lit floor lies inside the circle that Android never cuts off. The house may run out of the frame at the bottom.
- Never without the light, never with two lit floors, never on a light ground without its own dark field.
- With the name beside it: "Latewindow" in Barlow 300, one word, only the L is a capital.

## 16. Where everything comes from

Everything is self-made or free to use. A new thing is written down here before it goes into the app.

| What | Where | Source and license |
|---|---|---|
| People: bodies, clothes, hair, hands (39 MB, 21 MB compressed) | `packages/ui/stage/people` | Calculated by `packages/ui/scripts/bake-people.mjs` |
| Movements, rooms, furniture, street, all objects and surfaces | `packages/ui/stage` | Written as code |
| Icons and the app icon | `packages/ui/src/icon.tsx`, `apps/web/public/icon.svg` | Drawn for this app |
| Sounds | `apps/web/src/sound.ts` | Calculated in the browser, there are no sound files |
| Font **Barlow** 300, 400, 500 by Jeremy Tribby | npm `@fontsource/barlow` | [SIL Open Font License 1.1](https://github.com/jpt/barlow) |
| **three.js** | npm `three` | [MIT](https://github.com/mrdoob/three.js) |
| **GSAP** and **Lenis**, only on the landing page | npm `gsap`, `lenis` | GSAP: free standard license. Lenis: MIT |
| Voice of the film | `tools/film/voice.mjs` | [Kokoro 82M](https://huggingface.co/hexgrad/Kokoro-82M), Apache 2.0, runs on the own computer |
| Piano of the film: Chopin, Nocturne op. 15 no. 2 | `tools/film/sound.ts` | [Recording of Musopen](https://commons.wikimedia.org/wiki/File:Chopin_-_Nocturne_Op._15_no._2_in_F_sharp_major.ogg), CC0 |
| Pictures of the landing page | `apps/landing/src/pictures` | Taken out of our own scenes by `apps/landing/tools/pictures.mjs` |

No bought or AI-generated models, pictures or movements. After a change to a body, make only that part again: `node packages/ui/scripts/bake-people.mjs NAME`.
