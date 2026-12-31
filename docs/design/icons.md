# Icons

Own set, drawn for this app. Source: `design-lab/05-complete/icons.js`. In the app they become SVG components in `packages/ui`.

## Rules

- **Grid 26 x 26**, line 1.5, square ends and corners, no fill. The color comes from the text (`currentColor`).
- **Exactly one part of every icon is lit** (class `lit`): a window, a lamp, a letter, a label. It is the part you would look at in that place. At rest it is a faint outline, on the active page it is filled with `lamp`.
- Every icon shows **a real thing in the building**, seen straight from the front, never a symbol for an abstract idea.
- Things stand on a ground line or fill the grid from 2 to 24. No perspective, no shadow, no rounded corners except on things that are round.
- They must be readable at 20 px and in one color. If not, take a line away.
- An icon never stands alone. It has a word beside it, or a label for screen readers.

## The set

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

## Icons of tasks

Tasks have no icon. Their **scene** says what they are (27 names, see the design system, section 3). In a list without pictures the name of the scene is shown as a word. This replaces the icon for each item from the older documents (D39).

## The app icon

**The corner window** (D54): the tower seen from the street. One floor still has light, around the corner of the house, and somebody works in it. All other floors are dark.

- Source: `apps/web/public/icon.svg`, the same file is in `apps/landing/public`. In one color, for the notification: `apps/web/scripts/badge.svg`, the lit floor is solid, the others are faint. After a change: `node apps/web/scripts/icons.ts`.
- The lit floor lies inside the circle that Android never cuts off. The house may run out of the frame at the bottom.
- Never without the light, never with two lit floors, never on a light ground without its own dark field.
- With the name beside it: "Latewindow" in Barlow 300, one word, only the L is a capital.
- The two other drafts and all sizes: `design-lab/06-name`. Drawn by code, nothing was taken from outside.
