# Phase 5: Reminders and the daily rhythm

**Goal.** The app speaks at the right moment, never too late, never twice, never about something already done.

**Read first.** `docs/03-backend-architecture.md`, sections 13, 14. `docs/04-ui-ux-spec.md`, sections 6.5, 7.6, 7.14, 7.15, 10. `docs/08-free-setup.md`, section 2.

**Skills that matter most.** `push-reminders`, `test-driven-development`, `modern-web-guidance`, `better-writing`, `systematic-debugging`, `observability-and-instrumentation`.

**You do.** Carry the phone through normal days and note late, missing or annoying reminders.

## Slices

- [ ] 5.1 Reminders are rebuilt after every plan change, and old ones are cancelled
- [ ] 5.2 Sending checks again whether the reminder is still true, and claims it so it can never go out twice
- [ ] 5.3 Morning briefing, as message and as page: fixed items, tasks with times, one thing to watch (NTF-2)
- [ ] 5.4 Reminder before each finish-by time (NTF-3) and the day before events (NTF-4)
- [ ] 5.5 Evening check-in, as message and as page, that feeds the next day's plan (NTF-5)
- [ ] 5.6 Buttons Done and Need more time (CHT-7)
- [ ] 5.7 Falling behind: gentle, firm, urgent, with the consequence, and never silent when ignored (FAL-1, FAL-2, FAL-3)
- [ ] 5.8 Non-urgent reminders wait while you sleep, urgent ones do not (D10)
- [ ] 5.9 The number of reminders follows the day, each kind can be switched off, and the tone can be chosen (NTF-6)
- [ ] 5.10 Finished early: offer tomorrow's work, and accept a no (EAR-1, EAR-2)
- [ ] 5.11 Notifications on the call board and the health lamps, plus one message to you when reminders were late
- [ ] 5.12 Several simulated days with a fake clock: normal, server asleep, phone offline, changed time, two devices

## Exit gate

- [ ] In several days of real use nothing was missing, double or about a finished task
- [ ] At least 99 of 100 reminders left the server within 90 seconds of their time (health page)
- [ ] After the server was stopped for 20 minutes, everything still relevant arrived once and nothing outdated did
- [ ] The texts sound like a good assistant, not like an alarm clock
