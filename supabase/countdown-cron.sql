-- Enable Cron and pg_net, then create countdown_url and countdown_secret in Vault first.
select cron.schedule('countdown-push', '* * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'countdown_url'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret',
      (select decrypted_secret from vault.decrypted_secrets where name = 'countdown_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
$$);
