-- Android: Health Connect via appen HC Webhook postar till /api/health/ingest (källan 'android').
-- 1) Pass får källan android. 2) put_health tar emot Android-pass (dygnsvärdenas källa är fri text sedan tidigare).
-- 3) create_health_token(): den inloggade skapar en nyckel för sitt eget hushåll (Inställningar → Hälsodata från telefonen).
--    Nyckeln slumpas här, bara sha256 sparas (som förut) och själva nyckeln returneras en gång. Fler nycklar per hushåll går bra.

alter table public.workouts drop constraint if exists workouts_source_check;
alter table public.workouts add constraint workouts_source_check check (source in ('strava', 'apple', 'motra', 'android'));

create or replace function public.put_health(p_token text, p_daily jsonb, p_workouts jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  hh text;
  nd integer := 0;
  nw integer := 0;
begin
  select t.household_id into hh from public.health_tokens t
   where t.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'utf8')), 'hex');
  if hh is null then return null; end if;
  if jsonb_typeof(coalesce(p_daily, '[]'::jsonb)) <> 'array' or jsonb_typeof(coalesce(p_workouts, '[]'::jsonb)) <> 'array'
     or jsonb_array_length(coalesce(p_daily, '[]'::jsonb)) > 5000 or jsonb_array_length(coalesce(p_workouts, '[]'::jsonb)) > 5000 then
    raise exception 'ogiltig lista';
  end if;

  insert into public.health_daily (household_id, day, metric, value, source)
  select hh, (r->>'day')::date, r->>'metric', (r->>'value')::double precision, coalesce(nullif(r->>'source', ''), 'apple')
    from jsonb_array_elements(coalesce(p_daily, '[]'::jsonb)) r
   where r->>'metric' in (
     'steps', 'sleep_h', 'resting_hr', 'hrv', 'active_kcal', 'waist_cm',
     'sleep_deep_h', 'sleep_rem_h', 'sleep_core_h', 'sleep_awake_h', 'spo2', 'resp_rate', 'vo2max', 'walking_hr', 'hr_avg', 'hr_max',
     'exercise_min', 'stand_h', 'flights', 'distance_km', 'basal_kcal', 'bmi', 'bp_sys', 'bp_dia', 'body_temp', 'wrist_temp',
     'weight_kg', 'body_fat', 'lean_kg', 'walk_speed', 'step_len_cm', 'walk_asym', 'double_support', 'daylight_min', 'breath_dist', 'headphone_db',
  'cardio_recovery', 'run_speed', 'run_power', 'run_stride_cm', 'run_gct_ms', 'run_vert_cm')
     and (r->>'value') is not null
  on conflict (household_id, day, metric) do update set value = excluded.value, source = excluded.source, updated_at = now();
  get diagnostics nd = row_count;

  insert into public.workouts (household_id, source, external_id, sport, name, started_at, duration_s, distance_m, elevation_m, avg_hr, max_hr, calories)
  select hh, r->>'source', r->>'external_id', coalesce(r->>'sport', ''), r->>'name', (r->>'started_at')::timestamptz,
         coalesce((r->>'duration_s')::integer, 0), (r->>'distance_m')::real, (r->>'elevation_m')::real,
         (r->>'avg_hr')::real, (r->>'max_hr')::real, (r->>'calories')::real
    from jsonb_array_elements(coalesce(p_workouts, '[]'::jsonb)) r
   where r->>'source' in ('apple', 'motra', 'android') and (r->>'external_id') is not null and (r->>'started_at') is not null
  on conflict (household_id, source, external_id) do update
    set sport = excluded.sport, name = excluded.name, started_at = excluded.started_at, duration_s = excluded.duration_s,
        distance_m = excluded.distance_m, elevation_m = excluded.elevation_m, avg_hr = excluded.avg_hr, max_hr = excluded.max_hr,
        calories = excluded.calories;
  get diagnostics nw = row_count;

  return jsonb_build_object('daily', nd, 'workouts', nw);
end;
$$;

create or replace function public.create_health_token()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  hh text := public.my_household();
  tok text;
begin
  if hh is null then raise exception 'inte inloggad'; end if;
  -- 64 hextecken ur två slumpade UUID (gen_random_uuid är kryptografiskt slumpad, inbyggd sedan PG 13).
  tok := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.health_tokens (token_hash, household_id) values (encode(sha256(convert_to(tok, 'utf8')), 'hex'), hh);
  return tok;
end;
$$;
revoke all on function public.create_health_token() from public, anon;
grant execute on function public.create_health_token() to authenticated;
