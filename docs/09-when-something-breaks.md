# When something breaks

Short steps for you. Start with **Settings, "Is everything all right?"** in the app. A red lamp says where to look. If you are stuck, tell Claude which lamp is red.

| What you see | What to do |
| --- | --- |
| **No calls on the phone** | Settings: is "Messages on this phone" on? Press "Send me a test", close the app, screen off. Nothing comes: switch messages off and on again. Still nothing: Android settings, Apps, Chrome, Battery, "Not restricted", and Notifications on. |
| **"Clock of the building" is red** | The timer in Supabase does not run. Open the Supabase project. "Paused"? Press Restore. Then SQL editor: `select * from cron.job_run_details order by start_time desc limit 5;` shows the last runs. No runs: do step 7 in `08-free-setup.md` again. |
| **The app opens very slowly or not at all** | Render was asleep, wait one minute. Longer: Render, your service, Logs and "Usage". If the free hours or the 5 GB are used up, it comes back on the first of the month. Your plan is still on the phone. |
| **"Last copy" is red** | GitHub, Actions, Backup, open the red run. Then "Run workflow". GitHub switches the timer off when nothing happened for 60 days: press "Enable workflow". |
| **"Room in the building" is red** | The database is over 400 MB. Settings, "Take everything with you" first. Then tell Claude. Nothing is deleted by itself except what is old. |
| **The AI does not read or answer** | Your text is safe, it waits in the Inbox. Mostly the free day is used up, it goes on by itself tomorrow. For days: look at <https://groqstatus.com>, and if the key in Render still exists at Groq. |
| **The plan looks wrong** | Tap "Undo". Then open the thing and "Why today". Is the time or the day wrong, change it there. If the plan is still silly, tell Claude what you see and what you expected. |
| **Something is gone** | Tap "Undo" first. A deleted folder or paper can be taken back until you change something else. Otherwise bring back a copy, see below. |
| **Somebody else may have your account** | Google: change the password. In Render change `DATA_KEY`, `TICK_SECRET` and the two `VAPID` keys (`node tools/secrets.ts` makes new ones), in Supabase the password of `app`. Then ask Claude to end all sessions. |
| **A new version is broken** | Render, Events, the last good one, "Rollback". Then tell Claude. |

## Bring back a copy

1. GitHub, Actions, Backup, the last green run, download `assistant-copy`. Unpack it into this folder.
2. **Only look at it:** in your own terminal `node packages/db/src/cli.ts restore assistant.copy`. It asks for your backup password, makes a new database on this computer and counts what is in it.
3. **Really go back to it:** make a new, empty Supabase project (steps 2, 4 and 7 in `08-free-setup.md`). In your terminal set `MAINTENANCE_DATABASE_URL` and `DATABASE_URL` to the new project, then `node packages/db/src/cli.ts restore assistant.copy cloud`. It refuses a database that is not empty, and it is all or nothing. Then put the new address into Render.

A copy holds the database, not the files of your papers. They lie in Supabase Storage.
