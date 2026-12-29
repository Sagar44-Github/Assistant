# Your assistant app: how to use this kit

This folder contains everything Claude Code needs to build your app: what it must do, how it is built, the phases, the rules, the tests for the planner, and the skills. You only talk in plain words.

## Start

1. Install [Node.js](https://nodejs.org) (22.20 or newer) and [Git](https://git-scm.com/download/win). For Phase 1 you also need [Docker Desktop](https://www.docker.com/products/docker-desktop/).
2. Open this folder (`D:\Major Project`) in Claude Code. Always this folder, not one inside it.
3. Say: **Start.**

Claude then installs the skills for the first phase and begins the design session with you.

## What you say later

| You want | Say, for example |
|---|---|
| Go on where you stopped | "Continue" |
| Something new | "I want to see tomorrow's weather in Today" |
| Something better | "Make the Today screen more alive" |
| A bug fixed | "The reminder for the report came twice" |
| A plan that felt wrong | "Yesterday it put maths before chemistry, that was stupid" |
| A new look for something | "I don't like the icons, let's find better ones" |
| To check a phase | "Are we done with this phase?" |
| To stop | "That's it for today" |

You never have to name a skill, a file or a tool. At the end of its answer Claude writes which skills it used.

## What only you can do

- Create the free accounts and type passwords and keys. Claude tells you exactly when and where (`docs/08-free-setup.md`).
- **Never add a payment card.** Then nothing can ever cost money.
- Look at things on your phone and say what you feel.
- Say yes before something is pushed, deployed or deleted.

## What is in here

| Place | What |
|---|---|
| `CLAUDE.md` | The main instructions. Claude reads them in every session. |
| `docs/progress.md` | Where we are, what comes next |
| `docs/phases/` | The phases with their checklists |
| The numbered files in `docs/` | Everything about the app |
| `docs/design/` | The brief for our design session, later the design system |
| `SKILLS.md` | All skills, when they are used, where they come from |
| `packages/planner/test/fixtures/` | Worked-out planning cases the code must pass |
| `.claude/` | Rules, own skills, helpers and automatic checks |
| `tools/` | The skill installer |
| `archive/original-kits.zip` | Your original files, unchanged |

## If something is odd

- **Claude does not follow the kit:** check that `D:\Major Project` itself is open, then start a new session.
- **Skills are missing:** say "install the skills for this phase".
- **Claude forgot something important:** say "remember this for the project". It writes it into the right file.
