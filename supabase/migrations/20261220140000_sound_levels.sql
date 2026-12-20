-- Ljudnivå (dB) från enhetens mikrofon på startsidan: bara siffror (medel och högsta över ca 5 min), aldrig ljud.
-- Skrivs och läses av inloggade i hushållet (RLS).
create table public.sound_levels (
  household_id text not null default public.my_household() references public.households (id),
  at timestamptz not null default now(),
  avg_db smallint not null check (avg_db between 0 and 140),
  max_db smallint not null check (max_db between 0 and 140),
  primary key (household_id, at)
);
alter table public.sound_levels enable row level security;
create policy sound_levels_read on public.sound_levels for select to authenticated using (household_id = (select public.my_household()));
create policy sound_levels_insert on public.sound_levels for insert to authenticated with check (household_id = (select public.my_household()));
revoke all on public.sound_levels from anon;
grant select, insert on public.sound_levels to authenticated;
