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
| AI | OpenRouter, Groq and Cloudflare, free plans (section 4) | Groq, for each model: 10 requests a minute, 100 requests a day, 8,000 tokens a minute, 200,000 tokens a day | [limits](https://console.groq.com/docs/rate-limits), [data](https://console.groq.com/docs/your-data) |
| Sign-in | Google Cloud OAuth client | Free for this use | |
| Reminders on the phone | Web Push | Free, built into Android Chrome | |
| Code, checks, daily backup | GitHub: the code is public in `Sagar44-Github/Assistant`, backup and deploy are in the private `assistant-private` (D43). GitHub Actions | Checks in the public one cost nothing. The private one has 2,000 minutes a month (**verify**) | |
| Landing page | GitHub Pages, from the public `Assistant` | Free for public code. Limits: 1 GB for the page, about 100 GB of visits a month (one visit is up to 15 MB) | [limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) |
| Forwarding from WhatsApp | Meta's WhatsApp Cloud API, test number | Receiving is free, no card. We send nothing. | [prices](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing) |
| Weather outside the window | Open-Meteo | Free for private use without ads or subscriptions, under 10,000 calls a day, no key, no account. We ask once an hour at most. It has to be named in the app. | [terms](https://open-meteo.com/en/terms) |
| Error reports | Sentry, developer plan | Enough for one user (**verify**) | |

**Never add a payment card** to Render or Supabase. Without a card, a used-up limit pauses the app. With a card, it creates a bill.

## 2. Rules that keep it free

1. **Traffic on Render (5 GB a month).** Going over switches the app off until the next month.
   - 3D models, textures, fonts and sounds get a content hash in their file name, are cached by the service worker, and are downloaded again only if they changed.
   - Keep the full download of the app under 40 MB. The app may be heavy, but it is downloaded once. The people of the building are 21 MB of that (compressed), so they are loaded only when a scene needs them, and the big close-up versions only on the page of one task.
   - **One exception (D45): the readers for photos.** Two small models, 23 MB, come straight from Hugging Face, so they cost no traffic of ours, and what runs them (about 4 MB, compressed) comes from our server. Only after a yes, once per device, and only if somebody has a photo. A phone keeps under 80 MB for it. If they cannot be loaded, everything works as before.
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
| 1 | You | GitHub: an empty repository for the code (`Sagar44-Github/Assistant`, public) and a second, empty and **private** one called `assistant-private`. Claude pushes, after your yes. **Done.** |
| 2 | You | Supabase: new project, free plan, region **Southeast Asia (Singapore)**. In the Data API settings turn **Enable Data API off**. In Database settings download the **certificate** and save it as `infra/database-ca.crt` in this folder. |
| 3 | You | Run `node tools/secrets.ts` in your own terminal. It shows four random values for step 4 and 6. Think of a backup password (12 characters or more) and keep it in a safe place outside the project. Without it the backups are useless. |
| 4 | You | GitHub, in **`assistant-private`**: Settings, Secrets and variables, Actions, add: `MAINTENANCE_DATABASE_URL` (Supabase, Connect, session pooler, user `postgres.PROJECT`), `DATABASE_URL` (the same address with user `app.PROJECT` and a new password you invent, letters and numbers only), `BACKUP_PASSWORD`. Then Actions, Deploy, Run workflow, tick **The very first time**. |
| 5 | You | Google Cloud: OAuth client, type Web application, at first without a redirect address. The secret is shown only once. After step 6 add the redirect address: the Render address + `/v1/auth/google/callback`. |
| 6 | You | Render: New, Blueprint, choose the repository. It reads `render.yaml` and asks for the values (explained in `.env.example`). No card. Copy the **Deploy Hook** into `assistant-private` as the secret `RENDER_DEPLOY_HOOK`. |
| 7 | You | Supabase, SQL editor: run `infra/supabase-timer.sql` with your two values. |
| 8 | You | Phone: open the address in Chrome, sign in, add it to the home screen, switch messages on, send a test, close the app, screen off. |
| 9 | You, in Phase 6 | Groq account at <https://console.groq.com>, no card. First **Settings, Data Controls**: switch **Zero Data Retention** on. Then **API Keys**, make a key and type it yourself as one line `AI_KEY=...` into the file `.env.local` in the project folder. Git never sees that file. Render asks for the same key in step 6. It may stay empty at first. |
| 10 | You, **before step 6** | Supabase, Storage: make a bucket called `papers`, **private**. Then Project Settings, API Keys: copy the secret key. Render asks for them in step 6: `FILES_URL` is the project address, like `https://PROJECT.supabase.co`, and `FILES_KEY` is that key. Without them the app does not start, because files on Render's own disk are wiped at every start. |

**Where we are (30 December 2026):** all steps are done and the first backup is made. Open: is the Groq key in Render (step 9), and one run of Deploy.

**From this computer, without `assistant-private`:** put `MAINTENANCE_DATABASE_URL` and `DATABASE_URL` from step 4 into `.env.production` in this folder (git never sees it) and run `node --env-file=.env.production packages/db/src/cli.ts migrate`, before every deploy that changes the database. New versions are then started by hand in Render (Manual Deploy). There are no backups until step 4 is done.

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

## 4. The AI models

The order is in one place, `freeModels` in `packages/llm/src/index.ts`. The next one steps in at once when one is used up, overloaded, does not answer or talks nonsense, and the one that failed is left alone for five minutes. A provider without a key is left out. All of them neither keep nor train on what they get (D23, D44).

| For | 1st | 2nd | 3rd | Last |
| --- | --- | --- | --- | --- |
| Texts, PDFs with real text, chat | `z-ai/glm-5.3:free` at OpenRouter, 50 a day | `openai/gpt-oss-120b` at Groq, 100 a day | the same one at Cloudflare, about 30 a day | `openai/gpt-oss-20b` at Groq, 100 a day |
| Photos and scanned pages | `qwen/qwen3.8-27b` at Groq, 100 a day | the same one at Cloudflare, about 12 a day | | |

**Keys** (typed by you, in Render and for tests in `.env.local`): `AI_KEY` (Groq), `AI_KEY_OPENROUTER`, `AI_KEY_CLOUDFLARE` with `AI_ACCOUNT_CLOUDFLARE`.

**Why a 27B model for pictures?** Copying words from a page is not the same as thinking. In OmniDocBench 1.5, a test for reading documents, its maker reports 91.1 for it and 86.6 for the far bigger Claude Opus 4.6 ([table](https://huggingface.co/Qwen/Qwen3.8-27B)). Special readers with only about 1B reach 94 to 95 there. A normal PDF never goes to it: our code takes the words out of the file, and the big text model reads them.

**Test a model** before it moves up: `node tools/ai-eval.ts --with=glm` (reading), `node tools/chat-eval.ts --with=glm` (chat), `node tools/look-eval.ts` (three bad pictures and cut-out handwritten lines). *30 December 2026: `qwen3.8-27b` read all 49 fields of the pictures right, at Groq in 2 to 3 seconds, at Cloudflare in 5 to 15, and at Groq also all 6 doubtful lines. GLM could not be measured: the free access was overloaded in every one of 8 tries within half an hour. It stays first, as the user wants, and costs less than a second when it is overloaded. Test it when it answers.*

**What was looked at on 30 December 2026.** Offers and terms change, look again before you rely on them.

| Offer | Free | Fits? |
| --- | --- | --- |
| OpenRouter, GLM 5.3 (Chinese, run by Decart) | 50 requests a day over all free models, 20 a minute, no card. On its list of offers that keep nothing, and we ask for that with every request (`zdr`) | **First for texts.** 60 against 24 for `gpt-oss-120b` in a [public index](https://artificialanalysis.ai/models/comparisons/glm-5-3-vs-gpt-oss-120b). No pictures. It can end any day, then the next one steps in |
| GLM 5.2 | Nowhere without paying | GLM 5.3 is the newer one |
| Groq | 100 a day for each model, 8,000 tokens a minute | **First for pictures, second for texts.** Zero Data Retention can be switched on |
| Cloudflare Workers AI | 10,000 neurons a day for everything together, no card. Keeps nothing, does not train ([page](https://developers.cloudflare.com/workers-ai/platform/data-usage/)) | **Reserve.** The big Chinese models there need a card |
| Other free models at OpenRouter with pictures (Nemotron 3.5 Super VL, Gemma 4, Particle 1) | the same 50 | No. They may keep what they get |
| Z.ai, `glm-4.6v-flash` (reads pictures) | Free, no clear limit | Not now. No training, but it may keep things for a while |
| Google Gemini, free | Up to some hundred a day | **No.** Google uses it for its products, people may read it, and it says itself not to send personal things ([terms](https://ai.google.dev/gemini-api/terms)). Fine for made-up test data |
| Hugging Face, Ollama Cloud, SambaNova, Cerebras | Nothing that lasts without paying | No |
| Cohere, NVIDIA | For trying out only | No |
| GitHub Models | Closed since 30 July 2026 | No |

Voice, later: `whisper-large-v3-turbo` at Groq.

## 5. If something stops being free

| Service | Second choice | What changes |
| --- | --- | --- |
| Render | Oracle Cloud Always Free server. It never sleeps, but signing up needs a card and idle servers may be taken back. | Deploy setup only |
| Supabase Postgres | Neon. Its free hours run out in about 16 days if the app talks to it all the time, so the timer and job queue would need a redesign. | Connection string, timer |
| Supabase Cron | Another free pinger such as cron-job.org | Who calls `/internal/tick` |
| Supabase Storage | Keep no files, only what was read from them. Folders then hold notes and links. | One adapter |
| One of the AI offers | The next one in section 4 steps in by itself | One line in `freeModels`, and the evaluation run |

The app never depends on AI to work. Without it you can still add, tick, plan and get reminders by hand.

## 6. Not proven yet

Phase 1 must prove these on the real accounts. If one fails, tell the user and use section 5.

- [x] Supabase Cron with `pg_net` works on the free plan and calls the app every minute
- [ ] The calls keep the Render service awake, and one month stays under 750 hours
- [x] A custom database role with RLS works through the shared pooler
- [ ] One day of normal running stays under 100 MB of Render traffic
- [ ] Web Push arrives on the user's phone with the app closed and battery saver on *(arrived with the app closed, battery saver is not tried yet)*
- [ ] A forwarded WhatsApp message arrives through the free test number of Meta (section 7)

## 7. Forwarding from WhatsApp (D49)

Checked on 30 and 31 December 2026 on Meta's pages: a test number is free, needs no card, and messages that come in cost nothing. We never send. The names of the buttons at Meta can change a little.

| # | Who | Step |
| --- | --- | --- |
| 1 | You | `Assistant` on GitHub: Actions, "Landing page", Run workflow. It also puts the privacy page online that Meta asks for: <https://sagar44-github.github.io/Assistant/privacy.html> |
| 2 | You | <https://developers.facebook.com>: sign in with **your own** Facebook account, register as a developer, then My Apps, Create App. Choose the use case **Connect with customers through WhatsApp**, and a new business portfolio if it asks. No "WhatsApp" or "Meta" in the name of the app. Do not add a payment method. |
| 3 | You | In the app: **Start using the API**, which opens API Setup (later: Use cases, Customize, API Setup). Create a WhatsApp Business account if it asks. Under "From" there is a **test number**. Copy it. No access token is needed, we never send. |
| 4 | You | In the app: App settings, Basic. Copy the **App secret**. Put the privacy page from step 1 into "Privacy policy URL" and also into the address for data deletion. App icon: `apps/web/public/icon-512.png`. Save. |
| 5 | You | Render, your service, Environment: `WHATSAPP_NUMBER` is the test number with the country, `WHATSAPP_SECRET` is the app secret, `WHATSAPP_WORD` is any text you invent (12 characters or more). Save. Render starts the app again. |
| 6 | You | Back at Meta: Use cases, Customize, Configuration (or WhatsApp, Configuration). Callback URL is the address of your app + `/internal/whatsapp`, verify token is your `WHATSAPP_WORD`. Press Verify and save, then subscribe to the field **messages**. |
| 7 | You | Menu **Publish**, then Review, then the button Publish, so the app is **Live**. Before that Meta may only pass on its own test messages. |
| 8 | You, on the phone | In the app: Settings, "Forward from WhatsApp", Open WhatsApp, send the sentence, come back. It says "Connected". Save the number in your contacts, for example as "Assistant", so you find it when you forward. |

**Nothing arrives?** Step 6 says "refused": the word is not the same in both places. Step 8 stays "Not connected": look at step 7 first, then at the field **messages** in step 6. Render's log shows one line with `whatsapp` for every call from Meta, with numbers only. No line at all, though the app is Live: in API Setup add your own number under "To" once. Developers also report that the WhatsApp Business account sometimes is not subscribed to the app (`subscribed_apps`); Meta's pages do not explain that, so look at it together with Claude.

**If Meta takes the test number away or wants money:** leave the three settings empty. Copying with "Paste what I copied" goes on working.
