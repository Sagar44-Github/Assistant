<div align="center">

<img src="apps/web/public/icon.svg" width="88" alt="The logo: a dark house with one lit corner window">

# Latewindow

**A personal planner that is one building at night.**<br>
Throw in what you have to do. It plans your days backwards from the deadlines,<br>
says so when it does not fit, and plans again when life changes.

[![Checks](https://github.com/Sagar44-Github/Assistant/actions/workflows/check.yml/badge.svg)](https://github.com/Sagar44-Github/Assistant/actions/workflows/check.yml)
![Node.js 24.24 or newer](https://img.shields.io/badge/Node.js-%E2%89%A5_24.24-13161b?labelColor=07090d&color=d0a768)
![TypeScript, strict](https://img.shields.io/badge/TypeScript-strict-13161b?labelColor=07090d&color=d0a768)
![Installable web app](https://img.shields.io/badge/PWA-works_offline-13161b?labelColor=07090d&color=d0a768)
[![All rights reserved](https://img.shields.io/badge/licence-look,_do_not_use-13161b?labelColor=07090d&color=f08562)](LICENSE)

[**Watch the film**](https://sagar44-github.github.io/Assistant/film/) &nbsp;&nbsp; [**Walk through the building**](https://sagar44-github.github.io/Assistant/) &nbsp;&nbsp; [**Run it yourself**](#run-it-on-your-computer) &nbsp;&nbsp; [**How it is built**](docs/architecture.md)

<a href="https://sagar44-github.github.io/Assistant/film/"><img src="docs/pictures/film.gif" width="100%" alt="A preview of the film. A click opens it with sound."></a>

<sub>A preview without sound. A click opens the whole film: the real app, a made-up week, and a voice that explains it.</sub>

</div>

## What it is

Most planners are lists that grow. Latewindow is a house. Everything you have to do today is a room with the light on, and somebody in it who works on it. When you tick it, they switch off the light and go home. When the building is dark, you are done.

Behind the windows is a real planning engine. It knows your sleep, your meals, your classes and your deadlines, counts what fits, and spreads the work so that nothing is left for the last night. When it is too much, it says how much, and offers ways out that it has already tried.

![Today on a wide screen: five things left, each with its own lit room in the building](docs/pictures/today-wide.webp)

## A look inside

Every picture is the running app with a made-up week. Nothing is painted over. `node tools/film/shots.ts` takes them again.

<table>
  <tr>
    <td width="25%"><img src="docs/pictures/found.webp" alt="An exam plan on the sorting table. The line about Statistics is marked, and below it stands what was found."><br><b>Throw it in</b><br>A photo, a PDF, a message. The app reads it, shows where each thing came from, and asks before it keeps it.</td>
    <td width="25%"><img src="docs/pictures/chat.webp" alt="The chat in a flat with a wet window. The own building stands across the street."><br><b>Say it</b><br>“I am away tomorrow from 6 pm” is enough. It says first what that would move. Undo takes it back exactly.</td>
    <td width="25%"><img src="docs/pictures/full.webp" alt="One hour too much. Somebody waits under the street lamp in front of the house."><br><b>It tells the truth</b><br>What finds no room waits at the door. Every way out has been tried by the planner before you see it.</td>
    <td width="25%"><img src="docs/pictures/why.webp" alt="A key board. Each task has a key and the reason it is there today."><br><b>And it says why</b><br>Each thing has a reason for being here today, in one sentence, from the planner itself.</td>
  </tr>
  <tr>
    <td><img src="docs/pictures/today.webp" alt="Today on the phone"><br><b>Today</b><br>Light switches, not check boxes. The brass line is the limit of your day.</td>
    <td><img src="docs/pictures/one.webp" alt="One task, seen from inside its room"><br><b>One thing</b><br>You are in the room. Mark how far you got, begin a timer, or switch the light off.</td>
    <td><img src="docs/pictures/folders.webp" alt="An archive with shelves, one for each folder"><br><b>Folders</b><br>An archive with your papers, what is to do, and a page for your own notes.</td>
    <td><img src="docs/pictures/evening.webp" alt="The evening round: how far did you get?"><br><b>The evening round</b><br>Two minutes before bed: what is done, what stays, and how tomorrow looks.</td>
  </tr>
</table>

![The week as a street of seven houses. The height of the light shows how full each day is.](docs/pictures/week-wide.webp)

## What it can do

**Take things in**
- Text, photos, PDF, Word, Excel, calendar files, and whatever another app shares with it. Timetables and tables with dates are read on the phone, without AI.
- Speaking instead of typing, messages copied from WhatsApp, and the secret address of a Google Calendar.

**Plan**
- Work is cut into parts and spread over the days before the deadline, exams in several sessions with a last look the day before.
- What was missed comes on top of the next day. Hard work goes into your fresh hours. Something can wait until something else is done.
- It learns from you how long things really take, for each area of your life.

**Help when it matters**
- Reminders with buttons, also when the app is closed, and a morning and evening round.
- “I have 20 minutes”: what fits right now. “What if”: both plans side by side, before anything changes.
- A sick day, an evening away, a longer day: it plans around it and says what moves.

**Stay yours**
- Every change can be undone. Everything can be taken along as one zip file, and the account can be deleted for good.
- It works offline and catches up later. It works without AI, and with all effects switched off.

## How it works

### The parts

One Node.js process, one PostgreSQL database, one web app. The phone does what it can by itself.

![The app on the phone, the server and the database, and how they talk to each other when something is ticked, read or due](docs/pictures/architecture.gif)

### A change

There is one way to change something, for a tap, a sentence, a reminder and the AI. A small change is done at once. One that would move other things is tried, taken back, and shown to you first.

![A small change is kept at once and undone again. A big one waits for a yes.](docs/pictures/change.gif)

### From a photo to a plan

The AI never writes anything and never works out a date. It copies words into fixed fields. Code does the rest, and you decide.

![A table is read on the phone without AI. A message goes to an AI that copies words, code makes a date of it, and you say yes.](docs/pictures/reading.gif)

<sub>Standing still: <a href="docs/pictures/architecture.png">the parts</a>, <a href="docs/pictures/change.png">a change</a>, <a href="docs/pictures/reading.png">from a photo to a plan</a>. In words: <a href="docs/architecture.md">docs/architecture.md</a>.</sub>

## Built with

| Part | With |
| --- | --- |
| App | React 19, TanStack Query, Vite, a service worker for offline use and push |
| The building | Plain three.js on one canvas, own geometry, own people, own icons. Three levels: full, light, off. |
| Server | Node.js running TypeScript directly, Fastify, Zod for everything that comes in |
| Data | PostgreSQL with Drizzle, row-level security on every table |
| Planner | Pure TypeScript functions, no clock and no network, with worked examples as tests |
| Reading | PDF.js and two small PaddleOCR models on the device, own code for tables and dates, free AI models only for the rest |
| Tests | Vitest and Playwright, against a real PostgreSQL and a real browser |

## Run it on your computer

You need [Node.js](https://nodejs.org) 24.24 or newer. No account, no Docker, no database to install. Please read the [licence](#licence-and-credits) first.

```sh
corepack pnpm install
node tools/dev.ts
```

Open <http://localhost:5173>. The first start makes its own database inside the folder and a stand-in for Google, so signing in is one click.

| Command | Does |
| --- | --- |
| `node tools/dev.ts` | The whole app with live reload |
| `node tools/dev.ts --demo` | The built app with an empty house of its own on port 3100, for pictures and trying things |
| `node tools/check.ts` | Lint, types and all tests |
| `corepack pnpm build` | The web app for the real world, in `apps/web/dist` |
| `corepack pnpm storybook` | All parts of the interface |

**Settings:** none on your computer. On a server the app needs its own address, a database, the Google sign-in, a list of who may come in, and a few random keys. All of them are in [docs/setup.md](docs/setup.md#2-settings) and explained in [`.env.example`](.env.example). The server does not start when one is missing, and tells which.

**Online for free:** the app fits into the free plans of Render, Supabase and GitHub. [docs/setup.md](docs/setup.md) goes through it step by step, and through what to do when something breaks.

## What is where

```
apps/server        the API, and the work of every minute
apps/web           the app
apps/landing       the public page
packages/planner   the planning engine
packages/core      changes, inbox, chat, reminders, folders, calendar, sign-in
packages/domain    the rules and types that server and app share
packages/db        tables, migrations, backup
packages/reader    finds tables and dates in a page
packages/llm       the only code that talks to an AI
packages/ui        colours, parts, icons and the 3D stage
prompts            what the AI is told, and the examples that test it
tools              development, checks, and how the pictures and the film are made
```

**The database** has eighteen tables. The important ones are `items` (everything there is to do, happen or remember), `plan_entries` (the plan, part by part), `change_sets` (every change with its opposite) and `inbox_sources` (what waits to be read). Every row belongs to one person, and PostgreSQL itself refuses everybody else.

**The API** is JSON on the same address as the app. Three calls do most of the work: `GET /v1/plan` brings the whole plan, `POST /v1/changesets` changes something, `POST /v1/undo` takes it back. The others are in [docs/architecture.md](docs/architecture.md#7-the-api).

| Read more | |
| --- | --- |
| [docs/architecture.md](docs/architecture.md) | How it is built, the tables, the API, safety |
| [docs/planner.md](docs/planner.md) | How a plan is made, exactly, with worked examples |
| [docs/design.md](docs/design.md) | How it looks and moves, and why |
| [docs/setup.md](docs/setup.md) | Running it, putting it online, help |

## What comes next

- Measuring how well real handwriting is read, and reading it better.
- The chat understands “first this, then that” in free words too, not only in simple sentences.
- Projects with a deadline are spread over the days the way exams already are.

## Taking part

Latewindow is made for one person and a few invited people, so the online app does not take sign-ups. A mistake or an idea is welcome as an [issue](https://github.com/Sagar44-Github/Assistant/issues). Please ask there before you write code, because the licence does not allow changed copies. For changes that were agreed on:

- `node tools/check.ts` is green.
- Whatever changes data goes through a change set, with its opposite and a test for the undo.
- The expected results in `packages/planner/test/fixtures` are worked out by hand. They are never edited to make a test pass.

## Licence and credits

You may read everything here. You may not use, copy or change it without permission: all rights reserved, see [LICENSE](LICENSE).

Made with the work of others, under their own licences: the font Barlow by Jeremy Tribby, three.js, React, Fastify, Drizzle, GSAP, PDF.js, PaddleOCR and everything else that the built app lists in its `licences.md`. Weather by [Open-Meteo](https://open-meteo.com). The film: the voice is made by the computer with [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M), the piano is a real recording, [Chopin, Nocturne op. 15 no. 2, by Musopen](https://commons.wikimedia.org/wiki/File:Chopin_-_Nocturne_Op._15_no._2_in_F_sharp_major.ogg), free for everybody (CC0).
