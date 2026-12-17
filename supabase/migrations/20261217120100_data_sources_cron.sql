-- Hämta Garmin (och framtida källor) en gång i timmen. En dashboard räcker: jobbet går igenom alla användare i databasen.
-- Kräver SOURCES_ENC_KEY (samma värde) i båda Vercel-projekten.
select cron.schedule('sources-garmin-1h', '7 * * * *', $$
  select net.http_post(
    url := 'https://trand.se/mydashboard/api/refresh?what=garmin',
    headers := jsonb_build_object('content-type','application/json','x-refresh-secret',(select decrypted_secret from vault.decrypted_secrets where name='cron_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 55000)
$$);
