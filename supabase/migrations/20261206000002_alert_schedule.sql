-- Runs the `check-alerts` Edge Function every minute.
-- The function itself skips work outside US market hours.
--
-- Before this does anything, store two secrets in Vault (SQL editor, once):
--   select vault.create_secret('https://YOUR-PROJECT.supabase.co', 'project_url');
--   select vault.create_secret('SAME-VALUE-AS-CRON_SECRET', 'cron_secret');
-- Until then the job runs but its request fails harmlessly.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'check-price-alerts',
  '* * * * *',
  $$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
               || '/functions/v1/check-alerts',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    body    := '{}'::jsonb,
    timeout_milliseconds := 50000
  );
  $$
);
