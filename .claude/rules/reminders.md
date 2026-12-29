---
paths:
  - "packages/notify/**"
  - "apps/server/**/jobs/**"
  - "apps/web/**/sw/**"
  - "apps/web/**/sw.ts"
---

# Reminders and the timer

- The server may sleep or restart at any moment. Everything that is due must be found again from the database.
- `/internal/tick` runs every minute from outside. Running twice, late, or at the same time as the loop must be harmless.
- Claim rows with `FOR UPDATE SKIP LOCKED` before sending. Check once more that the reminder is still true. Then send, then store the result.
- Drop a reminder that is too old to help. Never send ten at once after a break. Send one summary.
- Urgent goes out always. Everything else waits while the user sleeps.
- Push payloads are encrypted, but keep them short: title, one line, an id, a link.
- A device that answers 404 or 410 is removed.
- Always test with the fake clock: normal, server asleep, already done, moved, two devices, time change.
- Finished means it arrived on the real phone with the app closed and battery saver on.
