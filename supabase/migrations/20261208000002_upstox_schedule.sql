-- Every weekday at 08:45 IST (03:15 UTC), ask Upstox for today's token.
-- You get a notification in the Upstox app; tap Approve and the token is delivered to the
-- upstox-notifier function. Uses the same Vault secrets as the alert schedule.

select cron.schedule(
  'upstox-token-request',
  '15 3 * * 1-5',
  $$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
               || '/functions/v1/upstox-token-request',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    body    := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
  $$
);
