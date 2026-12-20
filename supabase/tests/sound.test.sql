\set ON_ERROR_STOP 1
-- Ljudnivåer: hushållsvis, bara inloggade skriver, orimliga värden nekas.
insert into public.households (id, name, source) values ('sd1', 'SD1', 'homey'), ('sd2', 'SD2', 'hue') on conflict do nothing;
insert into public.app_users (email, household_id) values ('s1@example.com', 'sd1'), ('s2@example.com', 'sd2') on conflict do nothing;

set role authenticated;
set request.jwt.claims = '{"email":"s1@example.com"}';
do $$ begin
  insert into public.sound_levels (avg_db, max_db) values (42, 61);
  begin insert into public.sound_levels (avg_db, max_db) values (200, 61); raise exception 'orimligt värde'; exception when check_violation then null; end;
  begin insert into public.sound_levels (household_id, avg_db, max_db) values ('sd2', 40, 50); raise exception 'skrev i annat hushåll'; exception when insufficient_privilege then null; end;
  if (select count(*) from public.sound_levels) <> 1 then raise exception 'egen rad'; end if;
end $$;
set request.jwt.claims = '{"email":"s2@example.com"}';
do $$ begin
  if (select count(*) from public.sound_levels) <> 0 then raise exception 'ser andras ljudnivåer'; end if;
end $$;
reset role;
set role anon;
do $$ begin
  begin perform count(*) from public.sound_levels; raise exception 'anon kan läsa'; exception when insufficient_privilege then null; end;
end $$;
reset role;
