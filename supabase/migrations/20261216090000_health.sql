-- Hälsosidan (/halsa): träningspass och dygnsvärden från Strava och Apple Hälsa (vikten kommer ur Homey/Withings).
-- Läsning: inloggade i hushållet (RLS). Skrivning: bara via put_health (nyckel, security definer) och edge-funktionen
-- strava (service role). Inget av detta når webbläsaren utom raderna i de två första tabellerna.

create table public.workouts (
  id uuid primary key default gen_random_uuid(),
  household_id text not null default public.my_household() references public.households (id) on delete cascade,
  source text not null check (source in ('strava', 'apple', 'motra')),
  external_id text not null,
  sport text not null default '',
  name text,
  started_at timestamptz not null,
  duration_s integer not null default 0,
  distance_m real,
  elevation_m real,
  avg_hr real,
  max_hr real,
  calories real,
  unique (household_id, source, external_id)
);
create index workouts_household_started on public.workouts (household_id, started_at desc);

create table public.health_daily (
  household_id text not null default public.my_household() references public.households (id) on delete cascade,
  day date not null,
  metric text not null check (metric in ('steps', 'sleep_h', 'resting_hr', 'hrv', 'active_kcal')),
  value double precision not null,
  source text not null default 'apple',
  updated_at timestamptz not null default now(),
  primary key (household_id, day, metric)
);

alter table public.workouts enable row level security;
alter table public.health_daily enable row level security;
create policy workouts_read on public.workouts for select to authenticated using (household_id = (select public.my_household()));
create policy health_daily_read on public.health_daily for select to authenticated using (household_id = (select public.my_household()));
grant select on public.workouts, public.health_daily to authenticated;
-- Strava-pass sparas av appen med den inloggades egen session (edge-funktionen strava ger bara rådata): bara source 'strava', bara eget hushåll.
create policy workouts_strava_insert on public.workouts for insert to authenticated
  with check (household_id = (select public.my_household()) and source = 'strava');
create policy workouts_strava_update on public.workouts for update to authenticated
  using (household_id = (select public.my_household()) and source = 'strava')
  with check (household_id = (select public.my_household()) and source = 'strava');
grant insert, update on public.workouts to authenticated;

-- Nyckel för Apple Hälsa-flödet (sha256 i hex, som briefing_tokens). Ingen direktåtkomst.
create table public.health_tokens (
  token_hash text primary key,
  household_id text not null references public.households (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.health_tokens enable row level security;
revoke all on public.health_tokens from anon, authenticated;

-- Strava-inloggning per hushåll (som spotify_auth): bara edge-funktionen läser den.
create table public.strava_auth (
  household_id text primary key references public.households (id) on delete cascade,
  athlete_id bigint,
  access_token text not null,
  refresh_token text not null,
  expires_at timestamptz not null,
  last_sync timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.strava_auth enable row level security;
revoke all on public.strava_auth from anon, authenticated;

-- Tar emot dygnsvärden och pass från Apple Hälsa-flödet. p_daily: [{day, metric, value, source?}], p_workouts:
-- [{source, external_id, sport, name, started_at, duration_s, distance_m, elevation_m, avg_hr, max_hr, calories}].
-- Null om nyckeln inte finns; annars antal skrivna rader. Högst 5 000 rader per anrop och lista.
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
   where r->>'metric' in ('steps', 'sleep_h', 'resting_hr', 'hrv', 'active_kcal') and (r->>'value') is not null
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
revoke all on function public.put_health(text, jsonb, jsonb) from public;
grant execute on function public.put_health(text, jsonb, jsonb) to anon, authenticated;
