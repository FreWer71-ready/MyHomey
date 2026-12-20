-- Rensa ljudnivåer äldre än 90 dagar, varje natt.
select cron.schedule('sound-levels-purge', '23 3 * * *', $$delete from public.sound_levels where at < now() - interval '90 days'$$);
