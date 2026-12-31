# Setup

How to run Latewindow on your computer, how to put it online without paying anything, and what to do when something breaks. The [license](../LICENSE) says who may do that.

## 1. On your computer

You need [Node.js](https://nodejs.org) 24.24 or newer. No account, no Docker, no database to install.

```
corepack pnpm install
node tools/dev.ts
```

Open <http://localhost:5173>. The first start makes a PostgreSQL database inside `.cache`, its own random keys, and a stand-in for Google, so signing in is one click.

| Command | Does |
| --- | --- |
| `node tools/dev.ts` | The whole app with live reload |
| `node tools/dev.ts --built` | The built app on <http://localhost:3000>, for offline use and push |
| `node tools/dev.ts --demo` | The built app with an empty house of its own on <http://localhost:3100>. Your own data stays untouched. |
| `node tools/check.ts` | Lint, types and all tests. The browser tests need the built app: `corepack pnpm build` |
| `corepack pnpm storybook` | All parts of the interface |
| `corepack pnpm db:generate` | A new migration after a change to the schema |
| `node apps/landing/tools/show.mjs` | The landing page on <http://localhost:4700/?film=on> |
| `node tools/film/shots.ts`, `diagrams.ts` | The pictures and the moving diagrams of the README again. The pictures need `--demo` running. |
| `node tools/film/record.ts`, `voice.mjs`, `film.ts`, `sound.ts` | The film again, in this order. What each one needs is in its first lines. |

**AI is optional.** Without a key everything can be typed in by hand. To try it, put one line such as `AI_KEY=…` into the file `.env.local`. Git ignores that file.

## 2. Settings

On your computer none are needed. On a server they are environment settings. `.env.example` explains each one, and `node tools/secrets.ts` prints fresh values for the random ones. The server does not start when a needed one is missing.

| Setting | For | Needed |
| --- | --- | --- |
| `PUBLIC_URL` | The address of the app | yes |
| `DATABASE_URL` | PostgreSQL, with the role `app` and never its owner | yes |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Sign-in | yes |
| `ALLOWED_EMAILS` | Who may sign in, separated by commas | yes |
| `TICK_SECRET` | The timer that calls every minute | yes |
| `DATA_KEY` | Encrypts push keys and addresses in the database | yes |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Push messages | yes |
| `FILES_URL`, `FILES_KEY` | Private storage for [photos and files](#photos-and-files) | for files |
| `WELCOME_URL` | The landing page, where visitors without an account go first | no |
| `AI_KEY`, `AI_KEY_OPENROUTER`, `AI_KEY_CLOUDFLARE`, `AI_ACCOUNT_CLOUDFLARE` | AI providers, the best one first | no |
| `WHATSAPP_NUMBER`, `WHATSAPP_SECRET`, `WHATSAPP_WORD` | Forwarding from WhatsApp, all three or none | no |
| `MAINTENANCE_DATABASE_URL` | Only for migrations and backups, never on the server | there |

## 3. What it runs on

Everything fits into free plans. Never add a payment card, then nothing can ever cost money. Free plans change, so look at the page of the provider first.

| Job | Service | The limit that matters |
| --- | --- | --- |
| Server and web app | Render, free web service | 512 MB memory and **5 GB of traffic a month**. One new device loads up to 29 MB, once. |
| Database, private files, timer | Supabase, free plan | 500 MB database, 1 GB files, no backups of its own |
| AI | OpenRouter, Groq, Cloudflare | About 50 to 100 requests a day each |
| Checks, backup, deploy, landing page | GitHub Actions and Pages | Free for public code |
| Weather | Open-Meteo | Free for private use, has to be named |

## 4. Putting it online

1. **Supabase:** make a project **in the same region as the server** (`region` in `render.yaml`). It cannot be moved later, and from another continent every page is slow. Turn the Data API off. Make a **private** storage bucket called `papers`. Download the database certificate to `infra/database-ca.crt`.
2. **Keys:** run `node tools/secrets.ts` in your own terminal.
3. **A private repository** for backup and deploy, because everybody can download what a public workflow stores. Copy `infra/private` into it and add the secrets `MAINTENANCE_DATABASE_URL`, `DATABASE_URL`, `BACKUP_PASSWORD` and later `RENDER_DEPLOY_HOOK`. Run *Deploy* once with "The very first time": it makes the tables and the role `app`.
4. **Google Cloud:** an OAuth client of type *Web application* with the redirect address `PUBLIC_URL` + `/v1/auth/google/callback`.
5. **Render:** New, Blueprint, choose the repository. It reads `render.yaml` and asks for the settings above.
6. **The timer:** put your two values into `infra/supabase-timer.sql` and run it in the SQL editor of Supabase.
7. **The phone:** open the address in Chrome, sign in, add it to the home screen, and switch on the messages in Settings.

After that, *Deploy* in the private repository does everything in the right order: it checks that the tests are green, makes a backup, runs the migrations and starts the new version. *Backup* makes an encrypted copy every night and keeps it for 14 days. The workflow *Landing page* in this repository puts the public page online.

**WhatsApp (optional):** a free test number of a Meta app can receive forwarded messages. The callback address is `PUBLIC_URL` + `/internal/whatsapp`, the verify token is your `WHATSAPP_WORD`, the field is `messages`. The WhatsApp Business account must also be subscribed to your app once (`POST /{account id}/subscribed_apps` at the Graph API), otherwise the dashboard shows messages that never arrive here. We never send anything. Without it, copying a message and "Paste what I copied" work just as well.

### Photos and files

Without this the app runs, but it cannot keep photos and PDFs, and Settings says so.

1. Supabase, Storage: a **private** bucket with exactly the name `papers`.
2. `FILES_URL` is the address of the project, like `https://abc.supabase.co`.
3. `FILES_KEY` is the **secret** key of the same project (Project Settings, API Keys). Never the publishable one.
4. Put both into the settings of the server and start it again. Then open Settings in the app, *Place for photos and files*, and press "Look again". The app really asks the storage, so a green lamp means that it works.

## 5. When something breaks

Start with **Settings, "Is everything all right?"** in the app. A red lamp says where to look.

| What you see | What to do |
| --- | --- |
| No messages on the phone | Settings: are messages on? Press "Send me a test" and close the app. Then switch them off and on again. Then look at the battery and notification settings of Chrome in Android. |
| "Clock of the building" is red | The timer does not run. Is the Supabase project paused? `select * from cron.job_run_details order by start_time desc limit 5;` shows the last runs. |
| "Place for photos and files" is red | Tap it, it names the setting. "Does not answer right now" is no mistake of yours, wait some minutes. |
| The app opens slowly or not at all | The free server was asleep, wait a minute. Slow all the time: does the database stand in the same region as the server? Longer: look at its logs, and whether the free hours or the traffic are used up. |
| "Last copy" is red | Open the red run of *Backup* in the private repository. |
| The AI does not read or answer | The text is safe and waits in the inbox. Mostly the free day is used up, and it goes on tomorrow. |
| A new version is broken | Render, Events, the last good one, Rollback |
| Somebody else may be in an account | Change `DATA_KEY`, `TICK_SECRET`, the `VAPID` pair and the password of the database role, and delete all rows in `sessions` |

### See what lies in the database

`node --env-file=.env.production packages/db/src/cli.ts look` counts what is in every table and for whom. It opens the database for reading only, and it shows numbers, never words.

### Bring back a copy

1. Download `assistant-copy` from the last green *Backup* run.
2. **Only look at it:** `node packages/db/src/cli.ts restore assistant.copy`. It asks for the backup password, makes a new database on your computer and counts what is in it.
3. **Really go back to it:** make a new, empty Supabase project, set `MAINTENANCE_DATABASE_URL` and `DATABASE_URL` to it, and add the word `cloud` at the end of the command. It refuses a database that is not empty, and it is all or nothing.

A copy holds the database, not the files of the papers. They lie in the storage of Supabase.
