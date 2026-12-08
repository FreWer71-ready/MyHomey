-- Flyghistorik: flyg ur kalendern och ur positionen (bara flygplatskoder och klockslag sparas, inga positioner).
create table if not exists public.flights (
  id uuid primary key default gen_random_uuid(),
  household_id text not null default public.my_household(),
  flight_no text,
  dep timestamptz not null,
  arr timestamptz not null,
  from_code text,
  to_code text,
  km int not null default 0,
  source text not null check (source in ('calendar', 'position', 'user')),
  delay_min int,
  canceled boolean not null default false,
  settled boolean not null default false,
  hidden boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists flights_dep on public.flights (household_id, dep desc);
alter table public.flights enable row level security;
create policy flights_read on public.flights for select to authenticated using (household_id = (select public.my_household()));
create policy flights_insert on public.flights for insert to authenticated with check (household_id = (select public.my_household()));
create policy flights_update on public.flights for update to authenticated
  using (household_id = (select public.my_household())) with check (household_id = (select public.my_household()));

-- Hur långt positionshistoriken är genomsökt efter flyg, per hushåll.
create table if not exists public.flight_scan (
  household_id text primary key default public.my_household(),
  until timestamptz not null
);
alter table public.flight_scan enable row level security;
create policy flight_scan_read on public.flight_scan for select to authenticated using (household_id = (select public.my_household()));
create policy flight_scan_insert on public.flight_scan for insert to authenticated with check (household_id = (select public.my_household()));
create policy flight_scan_update on public.flight_scan for update to authenticated
  using (household_id = (select public.my_household())) with check (household_id = (select public.my_household()));
