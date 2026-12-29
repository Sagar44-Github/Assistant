-- The clock of the building. Run it once in the SQL editor of Supabase, after the first deploy.
-- Replace the two words in CAPITALS here in the editor. Do not save the secret in this file.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('PASTE-TICK-SECRET', 'tick_secret', 'The same text as TICK_SECRET on Render');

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

-- Is it running? Every minute there should be one line with 202:
--   select created, status_code, timed_out, error_msg from net._http_response order by created desc limit 10;
-- Stop it:  select cron.unschedule('tick');
