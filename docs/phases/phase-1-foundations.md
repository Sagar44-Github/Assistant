# Phase 1: Foundations

**Goal.** Everything needed to build safely exists, runs for free, and a reminder reaches the real phone.

**Read first.** `docs/08-free-setup.md`. `docs/03-backend-architecture.md`, sections 3, 4, 6, 7, 15, 16, 19. `docs/04-ui-ux-spec.md`, sections 10, 11. `docs/design/design-system.md`.

**Skills that matter most.** `writing-plans`, `fastify-best-practices`, `supabase-postgres-best-practices`, `security-and-hardening`, `modern-web-guidance`, `github-actions-templates`, `render-deploy`, `test-driven-development`.

**You do.** Create the accounts marked "You" in the free setup guide. Install the app on your phone. Tell Claude when the test reminder arrives.

## Slices

- [x] 1.1 Git repository, the monorepo layout, strict TypeScript, linting, Vitest, and `pnpm check` and `pnpm dev` working on Windows
- [x] 1.2 Typed settings that stop the start with a clear message when a value is missing, and `.env.example`
- [x] 1.3 GitHub Actions: checks, secret scan and dependency audit on every push
- [x] 1.4 Local Postgres inside the project (no Docker, D40), Drizzle migrations, the `app` role, and `packages/db` with one helper that sets `app.user_id` inside the transaction
- [x] 1.5 Security test: every table with a `user_id` has row-level security, reading another user's row returns nothing, and a new table without a policy makes the test fail
- [x] 1.6 `apps/server` serves the web app and `/v1` from one address, with health pages and one error format
- [x] 1.7 Google sign-in with allow-list, server-side sessions, CSRF protection and sign-out *(proved with a stand-in for Google)*
- [x] 1.8 `packages/ui`: tokens, first components, icons, the tower as the first place in the 3D stage, effects levels and fallback, Storybook. The other places and dragging a sheet closed come with their screens in Phase 4.
- [x] 1.9 Installable PWA that opens without a connection, and an "update ready" message
- [x] 1.10 Accounts created and the first deploy to Render and Supabase
- [x] 1.11 `/internal/tick` with its secret, the Supabase timer, and the heartbeat row *(the timer gets 202 since 30 December 2026)*
- [ ] 1.12 Web Push: ask permission after a tap, store the device, send a test reminder (NTF-1) *(arrived on the real phone, app closed and screen off, 30 December 2026)*. Still open on the phone: open the app, measure speed and heat, read it in sunlight (0.8)
- [x] 1.13 Daily encrypted backup, and one restore done into the local database *(copy and restore proved here. The first copy of the online data was made on 30 December 2026 in `assistant-private`, from now on every night)*
- [ ] 1.14 The five open proofs in `docs/08-free-setup.md`, section 6

## Exit gate

- [ ] You are signed in on your phone with the installed app. Another Google account is refused.
- [ ] A test reminder arrives with the app closed, the screen off and battery saver on *(arrived, only battery saver is not tried yet)*
- [ ] The app answered at once after an hour in which nobody used it
- [ ] The security test fails when a policy is removed, and passes when it is back
- [ ] A backup was restored and the data was there *(proved with local data, a copy of the online data is not opened yet)*
- [ ] No payment card is stored anywhere
