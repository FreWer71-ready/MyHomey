\set ON_ERROR_STOP 1
-- Hälsoflödet: nyckel krävs, bara eget hushåll, upprepning ger inga dubbletter, tabellerna med nycklar är stängda.
insert into public.households (id, name, source) values ('ha', 'HA', 'homey'), ('hb', 'HB', 'hue') on conflict do nothing;
insert into public.health_tokens (token_hash, household_id) values (encode(sha256(convert_to('halsa-a', 'utf8')), 'hex'), 'ha');

set role anon;
do $$
declare r jsonb;
begin
  r := public.put_health('halsa-a',
    '[{"day":"2026-12-15","metric":"steps","value":8123},{"day":"2026-12-15","metric":"sleep_h","value":7.4},{"day":"2026-12-15","metric":"okänt","value":1}]',
    '[{"source":"apple","external_id":"w1","sport":"Running","started_at":"2026-12-15T06:00:00Z","duration_s":3000,"distance_m":10000},{"source":"strava","external_id":"s1","started_at":"2026-12-15T06:00:00Z"}]');
  if r is null or (r->>'daily')::int <> 2 or (r->>'workouts')::int <> 1 then raise exception 'första anropet: %', r; end if;
  -- Samma data igen och ett ändrat värde: uppdateras, ingen dubblett.
  r := public.put_health('halsa-a', '[{"day":"2026-12-15","metric":"steps","value":9000}]', '[]');
  if (r->>'daily')::int <> 1 then raise exception 'andra anropet: %', r; end if;
  r := public.put_meds('halsa-a', '[{"external_id":"m1","name":"Testmedel","dose":1,"unit":"tablett","status":"taken","scheduled_at":"2026-12-15T08:00:00Z"},{"name":"saknar id"}]');
  if (r->>'meds')::int <> 1 then raise exception 'put_meds: %', r; end if;
  r := public.put_meds('halsa-a', '[{"external_id":"m1","name":"Testmedel","status":"skipped"}]');
  if (r->>'meds')::int <> 1 then raise exception 'put_meds upprepning: %', r; end if;
  if public.put_meds('fel', '[]') is not null then raise exception 'put_meds fel nyckel'; end if;
  if (select count(*) from public.medication_doses) <> 0 then raise exception 'anon ser läkemedel'; end if;
  if public.put_health('fel', '[]', '[]') is not null then raise exception 'fel nyckel släpps in'; end if;
  if public.put_health(null, '[]', '[]') is not null then raise exception 'null-nyckel släpps in'; end if;
  begin
    perform count(*) from public.health_tokens;
    raise exception 'anon kan läsa health_tokens';
  exception when insufficient_privilege then null;
  end;
  begin
    perform count(*) from public.strava_auth;
    raise exception 'anon kan läsa strava_auth';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.workouts (household_id, source, external_id, started_at) values ('ha', 'strava', 'x', now());
    raise exception 'anon kan skriva pass';
  exception when insufficient_privilege then null;
  end;
  -- RLS: anon ser inga pass eller dygnsvärden (noll rader, inget fel).
  if (select count(*) from public.workouts) <> 0 or (select count(*) from public.health_daily) <> 0 then raise exception 'anon ser hälsodata'; end if;
end $$;
reset role;
do $$
begin
  if (select count(*) from public.health_daily where household_id = 'ha') <> 2 then raise exception 'dygnsrader'; end if;
  if (select count(*) from public.medication_doses where household_id = 'ha') <> 1 or (select status from public.medication_doses where household_id = 'ha') <> 'skipped' then raise exception 'läkemedelsrader'; end if;
  if (select value from public.health_daily where household_id = 'ha' and metric = 'steps') <> 9000 then raise exception 'uppdatering'; end if;
  if (select count(*) from public.workouts where household_id = 'ha') <> 1 then raise exception 'pass'; end if;
  if exists (select 1 from public.workouts where source = 'strava') then raise exception 'strava får inte skrivas via nyckeln'; end if;
end $$;
\echo Hälso-test OK
