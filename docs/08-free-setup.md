# Free Setup

Version 1.0 · checked on 29 December 2026 on the providers' own pages

The app must cost nothing (D21). This file says which free services it uses, their limits, how to set them up, and what to use if one stops being free. Free plans change, so **recheck the linked page before creating each account**.

## 1. What we use

| Job | Service | Free limits that matter | Page |
| --- | --- | --- | --- |
| Runs the app (server and web page) | Render, free web service | 512 MB memory. Sleeps after 15 minutes without a request, about 1 minute to wake. 750 hours a month, enough for **one** service all month. **5 GB outgoing traffic a month.** Its disk is wiped at every restart. | [limits](https://render.com/docs/free), [traffic](https://render.com/docs/outbound-bandwidth) |
| Database | Supabase free Postgres | 500 MB. 2 projects. Paused after 1 week without use. **No backups.** | [plans](https://supabase.com/pricing) |
| Private files | Supabase Storage | 1 GB, about 200 PDFs of 5 MB. The folder page shows how much is used. | [storage](https://supabase.com/docs/guides/storage/pricing) |
| The every-minute timer | Supabase Cron (`pg_cron` and `pg_net`) | Runs inside the database | [cron](https://supabase.com/docs/guides/cron) |
| AI | Groq, free plan | For each model: 10 requests a minute, 100 requests a day, 8,000 tokens a minute, 200,000 tokens a day | [limits](https://console.groq.com/docs/rate-limits), [data](https://console.groq.com/docs/your-data) |
| Sign-in | Google Cloud OAuth client | Free for this use | |
| Reminders on the phone | Web Push | Free, built into Android Chrome | |
| Code, checks, daily backup | GitHub: the code is public in `Sagar44-Github/Assistant`, backup and deploy are in the private `assistant-private` (D43). GitHub Actions | Checks in the public one cost nothing. The private one has 2,000 minutes a month (**verify**) | |
| Error reports | Sentry, developer plan | Enough for one user (**verify**) | |

**Never add a payment card** to Render or Supabase. Without a card, a used-up limit pauses the app. With a card, it creates a bill.

## 2. Rules that keep it free

1. **Traffic on Render (5 GB a month).** Going over switches the app off until the next month.
   - 3D models, textures, fonts and sounds get a content hash in their file name, are cached by the service worker, and are downloaded again only if they changed.
   - Keep the full download of the app under 40 MB. The app may be heavy, but it is downloaded once. The people of the building are 21 MB of that (compressed), so they are loaded only when a scene needs them, and the big close-up versions only on the page of one task.
   - Talking to the database counts as traffic too. **pg-boss must not poll every 2 seconds** (its default). Set polling to 60 seconds for every queue and start a job directly after adding it, which is easy because it runs in the same process.
   - No log or debug tool may send large amounts of data out.
2. **One Render service only.** Two would use up the 750 hours in about 16 days.
3. **AI requests (100 a day per model).** Code answers simple commands without AI. Templates write the summaries. The gateway counts and stops in time. Tests use recorded answers, never live calls.
4. **Database (500 MB).** Old plan snapshots, AI logs and the timer's own run history are deleted regularly.
5. **Backups are our job.** One encrypted dump every day through GitHub Actions, kept 14 days, plus one before every migration.

## 3. Setting it up

Claude Code cannot create accounts or type passwords. **You** do the steps marked "You". Claude does the rest and tells you where each value goes. Keys go only into Render's environment settings, GitHub's secrets and the local `.env`, never into the chat or the code.

Do them in this order. Everything Claude has to prepare is ready.

| # | Who | Step |
| --- | --- | --- |
| 1 | You | GitHub: an empty repository for the code (done, `Sagar44-Github/Assistant`, public) and a second, empty and **private** one called `assistant-private`. Claude pushes, after your yes. |
| 2 | You | Supabase: new project, free plan, region **Southeast Asia (Singapore)**. In the Data API settings turn **Enable Data API off**. In Database settings download the **certificate** and save it as `infra/database-ca.crt` in this folder. |
| 3 | You | Run `node tools/secrets.ts` in your own terminal. It shows four random values for step 4 and 6. Think of a backup password (12 characters or more) and keep it in a safe place outside the project. Without it the backups are useless. |
| 4 | You | GitHub, in **`assistant-private`**: Settings, Secrets and variables, Actions, add: `MAINTENANCE_DATABASE_URL` (Supabase, Connect, session pooler, user `postgres.PROJECT`), `DATABASE_URL` (the same address with user `app.PROJECT` and a new password you invent, letters and numbers only), `BACKUP_PASSWORD`. Then Actions, Deploy, Run workflow, tick **The very first time**. |
| 5 | You | Google Cloud: OAuth client, type Web application, at first without a redirect address. The secret is shown only once. After step 6 add the redirect address: the Render address + `/v1/auth/google/callback`. |
| 6 | You | Render: New, Blueprint, choose the repository. It reads `render.yaml` and asks for the values (explained in `.env.example`). No card. Copy the **Deploy Hook** into `assistant-private` as the secret `RENDER_DEPLOY_HOOK`. |
| 7 | You | Supabase, SQL editor: run `infra/supabase-timer.sql` with your two values. |
| 8 | You | Phone: open the address in Chrome, sign in, add it to the home screen, switch messages on, send a test, close the app, screen off. |
| 9 | You, in Phase 6 | Groq account at <https://console.groq.com>, no card. First **Settings, Data Controls**: switch **Zero Data Retention** on. Then **API Keys**, make a key and type it yourself as one line `AI_KEY=...` into the file `.env.local` in the project folder. Git never sees that file. Render asks for the same key in step 6. It may stay empty at first. |
| 10 | You, **before step 6** | Supabase, Storage: make a bucket called `papers`, **private**. Then Project Settings, API Keys: copy the secret key. Render asks for them in step 6: `FILES_URL` is the project address, like `https://PROJECT.supabase.co`, and `FILES_KEY` is that key. Without them the app does not start, because files on Render's own disk are wiped at every start. |

**Without `assistant-private` (skipped for now):** put `MAINTENANCE_DATABASE_URL` and `DATABASE_URL` from step 4 into `.env.production` in this folder (git never sees it) and run `node --env-file=.env.production packages/db/src/cli.ts migrate`, before every deploy that changes the database. New versions are started by hand in Render (Manual Deploy). There are no backups until step 4 is done.

### The timer

Run once in the Supabase SQL editor. The secret is stored in Supabase Vault, not in the job text (**verify** the current syntax first).

```sql
select cron.schedule('tick', '* * * * *', $$
  select net.http_post(
    url     := 'https://YOUR-APP.onrender.com/internal/tick',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-tick-secret',
               (select decrypted_secret from vault.decrypted_secrets where name = 'tick_secret')),
    body    := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
$$);

-- The run history is never cleaned up by itself
select cron.schedule('tick-cleanup', '17 3 * * *',
  $$ delete from cron.job_run_details where end_time < now() - interval '3 days' $$);
```

`/internal/tick` answers at once and does its work afterwards. Handling the same minute twice must be harmless.

## 4. AI models to start with

Model names live in configuration only. **Check the [model list](https://console.groq.com/docs/models) first**, because models come and go.

| Slot | Start with | Used for |
| --- | --- | --- |
| `main` | `openai/gpt-oss-120b` | Chat with tools, reading long text, effort estimates |
| `light` | `openai/gpt-oss-20b` | Short dumps, and the backup when `main` is used up |
| `vision` | `qwen/qwen3.8-27b` | Photos and scanned pages, at most 3 images in one request |
| `speech` (later) | `whisper-large-v3-turbo` | Voice input |

**Privacy.** Groq says it does not keep requests by default, except up to 30 days for reliability and abuse checks. Zero Data Retention switches that off too. **Google's free Gemini plan is not allowed** for your real data: its terms say the content is used to improve Google's products, that people may read it, and that you should not send personal information ([terms](https://ai.google.dev/gemini-api/terms)). It is fine for made-up test data.

## 5. If something stops being free

| Service | Second choice | What changes |
| --- | --- | --- |
| Render | Oracle Cloud Always Free server. It never sleeps, but signing up needs a card and idle servers may be taken back. | Deploy setup only |
| Supabase Postgres | Neon. Its free hours run out in about 16 days if the app talks to it all the time, so the timer and job queue would need a redesign. | Connection string, timer |
| Supabase Cron | Another free pinger such as cron-job.org | Who calls `/internal/tick` |
| Supabase Storage | Keep no files, only what was read from them. Folders then hold notes and links. | One adapter |
| Groq | Another provider that does not train on your data, a small model on your own computer, or the Claude API if paying is acceptable one day | One adapter and the evaluation run |

The app never depends on AI to work. Without it you can still add, tick, plan and get reminders by hand.

## 6. Not proven yet

Phase 1 must prove these on the real accounts. If one fails, tell the user and use section 5.

- [ ] Supabase Cron with `pg_net` works on the free plan and calls the app every minute
- [ ] The calls keep the Render service awake, and one month stays under 750 hours
- [ ] A custom database role with RLS works through the shared pooler
- [ ] One day of normal running stays under 100 MB of Render traffic
- [ ] Web Push arrives on the user's phone with the app closed and battery saver on
