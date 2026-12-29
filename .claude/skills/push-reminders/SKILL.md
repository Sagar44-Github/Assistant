---
name: push-reminders
description: How reminders, the every-minute timer, web push and the day rollover work in the assistant app on free hosting. Use for every change to notifications, jobs, the service worker's push part or the tick, and when a reminder was late, missing, double or wrong.
---

# Work on reminders

Read `docs/03-backend-architecture.md`, sections 13 and 14, and `docs/08-free-setup.md`, sections 1 to 3.

**The path of a reminder:** plan changes → rows are rebuilt → the loop or `/internal/tick` claims what is due → checks that it is still true → push service → service worker → screen → button → change set.

## Change something

1. Write the test with the fake clock first. Cover: on time, server asleep for 20 minutes, task done just before, task moved, asleep user, two devices, sent twice.
2. Change the code. Everything needed to send must be in the database, because the server can vanish at any second.
3. Read the text aloud. Would a good human assistant say it like that? Short title, one line, the real consequence, no blame.
4. Try it on the real phone: app closed, screen off, battery saver on. Then with the buttons, and offline.

## A reminder was late or missing

Go along the path and find the first step that did not happen. Look at the data, do not guess.

1. Was there a row, with the right time and time zone?
2. Did the tick run in that minute? (health page, then the cron history in Supabase)
3. Was it claimed, and was it dropped by a rule on purpose? (reason in the row)
4. What did the push service answer? 404 and 410 mean the device is gone. Ask the user to switch reminders on again.
5. Did the phone hold it back? Battery settings for Chrome, no notification permission, do not disturb.

Then a test for exactly this case, then the fix.
