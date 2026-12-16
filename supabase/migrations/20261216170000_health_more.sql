-- Hälsa: fler dygnsmått från Health Auto Export (sömnfaser, syremättnad, andning, VO2 max, rörelse m.m.) och benmassa från Withings.

alter table public.health_daily drop constraint if exists health_daily_metric_check;
alter table public.health_daily add constraint health_daily_metric_check check (metric in (
  'steps', 'sleep_h', 'resting_hr', 'hrv', 'active_kcal', 'waist_cm',
  'sleep_deep_h', 'sleep_rem_h', 'sleep_core_h', 'sleep_awake_h', 'spo2', 'resp_rate', 'vo2max', 'walking_hr', 'hr_avg', 'hr_max',
  'exercise_min', 'stand_h', 'flights', 'distance_km', 'basal_kcal', 'bmi', 'bp_sys', 'bp_dia', 'body_temp', 'wrist_temp'));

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
     'exercise_min', 'stand_h', 'flights', 'distance_km', 'basal_kcal', 'bmi', 'bp_sys', 'bp_dia', 'body_temp', 'wrist_temp')
     and (r->>'value') is not null
  on conflict (household_id, day, metric) do update set value = excluded.value, source = excluded.source, updated_at = now();
  get diagnostics nd = row_count;

  insert into public.workouts (household_id, source, external_id, sport, name, started_at, duration_s, distance_m, elevation_m, avg_hr, max_hr, calories)
  select hh, r->>'source', r->>'external_id', coalesce(r->>'sport', ''), r->>'name', (r->>'started_at')::timestamptz,
         coalesce((r->>'duration_s')::integer, 0), (r->>'distance_m')::real, (r->>'elevation_m')::real,
         (r->>'avg_hr')::real, (r->>'max_hr')::real, (r->>'calories')::real
    from jsonb_array_elements(coalesce(p_workouts, '[]'::jsonb)) r
   where r->>'source' in ('apple', 'motra') and (r->>'external_id') is not null and (r->>'started_at') is not null
  on conflict (household_id, source, external_id) do update
    set sport = excluded.sport, name = excluded.name, started_at = excluded.started_at, duration_s = excluded.duration_s,
        distance_m = excluded.distance_m, elevation_m = excluded.elevation_m, avg_hr = excluded.avg_hr, max_hr = excluded.max_hr,
        calories = excluded.calories;
  get diagnostics nw = row_count;

  return jsonb_build_object('daily', nd, 'workouts', nw);
end;
$$;

-- Benmassa (Withings, kg) loggas också. Första punkten seedas för enheten "Våg …".
create or replace function public.is_logged_capability(cap text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select cap like 'measure\_%' or cap like 'meter\_%' or cap like 'alarm\_%'
      or cap in ('onoff', 'dim', 'target_temperature', 'presence',
                 'nh_measure_weight', 'nh_measure_fat_ratio', 'nh_measure_muscle_mass', 'nh_measure_fat_mass_weight', 'nh_measure_fat_free_mass',
                 'nh_measure_hydration', 'nh_measure_bone_mass')
$$;

insert into public.readings (device_id, capability_id, ts, value, household_id)
select c.device_id, c.capability_id, c.last_updated, c.value_num, c.household_id
from public.capability_state c
join public.devices d on d.id = c.device_id
where c.capability_id = 'nh_measure_bone_mass' and c.value_num is not null and d.name ~* '^våg'
on conflict do nothing;
