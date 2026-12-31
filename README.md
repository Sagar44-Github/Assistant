# Latewindow

A personal assistant that plans my days backwards from the deadlines, tells me the truth when it does not fit, and replans when life changes. The app is one building at night: every page is a place in it, and the people in the windows do my tasks and switch off the light when they are done.

![Today](docs/design/pictures/today.jpg)

Latewindow is the window that is still lit when all others are dark. It is made for one person and runs only on free services.

## What it does

- **Throw anything in:** text, photos, PDFs, shared messages. It finds the tasks, classes and deadlines in it and asks before it keeps them.
- **Plans by itself:** what to do today, why this and not that, and honest choices when there is too much.
- **Talk to it:** one sentence is enough to move, add or finish things. Every change can be taken back.
- **Speaks up:** reminders arrive on the phone with the app closed.
- **Works without AI too,** and without the 3D.

## Where it stands

Version 1 is built and online. Next comes real use. Details: [`docs/progress.md`](docs/progress.md), all phases: [`docs/05-phase-plan.md`](docs/05-phase-plan.md).

## Run it on this computer

You need [Node.js](https://nodejs.org) 24.24 or newer. No account and no Docker.

```
corepack pnpm install
node tools/dev.ts
```

Then open <http://localhost:5173>. `node tools/check.ts` runs lint, types and all tests.

The landing page: `node apps/landing/tools/show.mjs`, then <http://localhost:4700/?film=on>.

## What is where

| Place | What |
|---|---|
| `apps/server`, `apps/web` | The server and the app |
| `packages/planner` | The planning engine: pure functions, with worked examples as tests |
| `packages/` | Database, rules, AI, messages, and the 3D parts |
| `prompts/` | What the AI is told, with the examples that test it |
| `docs/` | What is decided, what it must do, how it looks |
| [`docs/08-free-setup.md`](docs/08-free-setup.md) | Putting it online for free, step by step |
| [`docs/09-when-something-breaks.md`](docs/09-when-something-breaks.md) | Help when something does not work |
| `infra/private` | Backup and deploy. They run in a private repository |
| `.claude/`, `CLAUDE.md`, `SKILLS.md` | How Claude Code works on this project |
| `design-lab/` | The sketches the look comes from |

## Working on it with Claude Code

Open this folder and say what you want in plain words, for example "Continue", "Make the Today page more alive", "The reminder for the report came twice" or "That's it for today". Never add a payment card anywhere, then nothing can ever cost money.

## Licence

You may read the code here, but not use it: all rights reserved, see [`LICENSE`](LICENSE).
