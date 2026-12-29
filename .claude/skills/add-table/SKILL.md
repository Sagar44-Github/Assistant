---
name: add-table
description: Adds or changes a database table, column, index or policy in the assistant app safely (Drizzle, Postgres, row-level security, Supabase free plan). Use for every schema change or migration.
---

# Change the database

1. Is it needed? Look at section 6 of `docs/03-backend-architecture.md`. The table may already be planned there. Keep that document and the schema the same.
2. **Every table with user data has:** `id`, `user_id` with a foreign key and delete rule, `created_at`, a policy on `user_id = current_setting('app.user_id')::uuid` for reading and writing, `ENABLE` and `FORCE ROW LEVEL SECURITY`, rights only for the `app` role, and an index that begins with `user_id`.
3. Use database rules where they protect the data: not null, checks, unique, foreign keys.
4. Generate the migration with Drizzle, then **read the SQL**. Add by hand what it cannot know: policies, forced security, rights.
5. **Data already exists?** Do it in safe steps: add as optional, fill, switch the code, make required, remove the old one in a later deploy. Never rename or drop in the same step as the code change.
6. Test as the `app` role: own rows visible, another user's rows invisible and unchangeable, no `app.user_id` set gives nothing.
7. Run the migration on an empty database and on a copy with data.
8. Think about 500 MB: how fast does this table grow, and what deletes old rows?
9. Live database: backup first, then ask the user, then run it.
