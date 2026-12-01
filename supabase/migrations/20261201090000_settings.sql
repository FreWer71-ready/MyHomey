-- Inställningar per hushåll (sidan Inställningar): en rad per hushåll med valen som JSON.
-- Läses och sparas av inloggade i hushållet (RLS); saknas raden gäller Vercel-variablerna som förut.
create table public.settings (
  household_id text primary key default public.my_household() references public.households (id),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.settings enable row level security;
create policy settings_read on public.settings for select to authenticated using (household_id = (select public.my_household()));
create policy settings_insert on public.settings for insert to authenticated with check (household_id = (select public.my_household()));
create policy settings_update on public.settings for update to authenticated using (household_id = (select public.my_household())) with check (household_id = (select public.my_household()));
grant select, insert, update on public.settings to authenticated;
