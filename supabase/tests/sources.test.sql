\set ON_ERROR_STOP 1
-- Datakällor: eget skrivskydd, ingen chiffertext till andra, hushållsvis kort, bakgrundsjobb kräver nyckel, backoff, admin utan nycklar.
insert into public.households (id, name, source) values ('sa', 'SA', 'homey'), ('sb', 'SB', 'hue') on conflict do nothing;
insert into public.app_users (email, household_id) values ('a@example.com', 'sa'), ('b@example.com', 'sa'), ('c@example.com', 'sb');
update public.app_users set is_admin = true where email = 'a@example.com';

set role authenticated;
set request.jwt.claims = '{"email":"A@example.com"}';
do $$ begin
  if not public.save_my_source('garmin', 'v1:KRYPTERAD-A', true, '{steps,sleep}') then raise exception 'save A'; end if;
  if public.save_my_source('garmin bad', 'x') then raise exception 'ogiltigt namn'; end if;
  if public.save_my_source('garmin', null, null, '{"BAD metric"}') then raise exception 'ogiltigt mätvärde'; end if;
  if (select has_key from public.my_sources()) is not true then raise exception 'has_key'; end if;
  if (select count(*) from public.my_sources()) <> 1 then raise exception 'my_sources A'; end if;
  begin perform count(*) from public.data_sources; raise exception 'A kan läsa data_sources'; exception when insufficient_privilege then null; end;
end $$;
set request.jwt.claims = '{"email":"b@example.com"}';
do $$ begin
  if (select count(*) from public.my_sources()) <> 0 then raise exception 'B ser A:s koppling'; end if;
  if exists (select 1 from public.my_source_secret('garmin')) then raise exception 'B får A:s chiffertext'; end if;
  if (select count(*) from public.sources_admin()) <> 0 then raise exception 'icke-admin ser admin'; end if;
  perform public.save_my_source('garmin', 'v1:KRYPTERAD-B', true, '{steps}', ' Bea ');
end $$;
set request.jwt.claims = '{"email":"x@example.com"}';
do $$ begin
  if public.save_my_source('garmin', 'v1:z') then raise exception 'ej godkänd sparar'; end if;
end $$;
reset role;

-- Bakgrundsjobb (anon + nyckel): fel nyckel ger inget; rätt nyckel ger förfallna.
set role anon;
do $$
declare n int;
begin
  if exists (select 1 from public.sources_due('fel', 'garmin')) then raise exception 'sources_due fel nyckel'; end if;
  if (select count(*) from public.sources_due('cron-test', 'garmin')) <> 2 then raise exception 'sources_due antal'; end if;
  if public.put_source_result('fel', 'a@example.com', 'garmin', 't', now(), 'ok', null, '{}') then raise exception 'put_source_result fel nyckel'; end if;
  if not public.put_source_result('cron-test', 'a@example.com', 'garmin', 'v1:TOKEN', now() + interval '23 hours', 'ok', null, '{"steps":1234}') then raise exception 'put ok'; end if;
  -- Fel: backoff (nästa försök längre fram), inte med i förfallna tills dess; Retry-After respekteras.
  perform public.put_source_result('cron-test', 'b@example.com', 'garmin', null, null, 'error', 'HTTP 500', null);
  select count(*) into n from public.sources_due('cron-test', 'garmin');
  if n <> 0 then raise exception 'förfallna efter fel/ok: %', n; end if;
  if (select count(*) from public.source_cache) <> 0 then raise exception 'anon ser cache'; end if;
end $$;
reset role;
do $$ begin
  if (select fail_count from public.data_sources where email = 'b@example.com') <> 1 then raise exception 'fail_count'; end if;
  if (select next_retry from public.data_sources where email = 'b@example.com') < now() + interval '9 minutes' then raise exception 'backoff'; end if;
  perform public.put_source_result('cron-test', 'b@example.com', 'garmin', null, null, 'error', 'HTTP 429', null, 1800);
  if (select next_retry from public.data_sources where email = 'b@example.com') < now() + interval '29 minutes' then raise exception 'retry-after'; end if;
  perform public.put_source_result('cron-test', 'b@example.com', 'garmin', null, null, 'invalid', 'Nyckeln avvisades', null);
  if (select next_retry from public.data_sources where email = 'b@example.com') is not null then raise exception 'invalid har retry'; end if;
  if (select count(*) from public.source_cache) <> 1 then raise exception 'cache antal'; end if;
end $$;

-- Kort: hushållskamrat ser, annat hushåll ser inte. Ingen token i klartext till någon via cache.
set role authenticated;
set request.jwt.claims = '{"email":"b@example.com"}';
do $$ begin if (select count(*) from public.source_cache) <> 1 then raise exception 'hushållskamrat ser inte kortet'; end if; end $$;
set request.jwt.claims = '{"email":"c@example.com"}';
do $$ begin if (select count(*) from public.source_cache) <> 0 then raise exception 'annat hushåll ser kortet'; end if; end $$;
-- Egen test: put_my_source_result.
set request.jwt.claims = '{"email":"b@example.com"}';
do $$ begin
  perform public.save_my_source('garmin', 'v1:NY');
  if (select status from public.my_sources()) <> 'new' then raise exception 'ny nyckel nollställer inte'; end if;
  if not public.put_my_source_result('garmin', 'v1:T2', now() + interval '1 hour', 'ok', null, '{"steps":5}') then raise exception 'put_my'; end if;
  if (select status from public.my_sources()) <> 'ok' then raise exception 'status ok'; end if;
  if (select label from public.source_cache where email = 'b@example.com') is distinct from 'Bea' then raise exception 'label i cache'; end if;
end $$;
-- Admin ser alla utan nycklar.
set request.jwt.claims = '{"email":"a@example.com"}';
do $$ begin
  if (select count(*) from public.sources_admin()) <> 2 then raise exception 'admin antal'; end if;
  if not public.delete_my_source('garmin') then raise exception 'delete'; end if;
  if exists (select 1 from public.my_sources()) then raise exception 'kvar efter delete'; end if;
end $$;
reset role;
do $$ begin if exists (select 1 from public.source_cache where email = 'a@example.com') then raise exception 'cache kvar efter delete'; end if; end $$;
\echo Datakällor OK
