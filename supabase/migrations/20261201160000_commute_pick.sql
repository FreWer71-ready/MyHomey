-- Vald avgång på Hem (pendlingskortet "Bekräfta"/"Välj") per hushåll, så att valet följer med mellan enheterna.
-- En rad per hushåll; raden tas bort när valet släpps. Gäller bara tills tåget gått (högst 6 h, kontrolleras i appen).
create table public.commute_pick (
  household_id text primary key default public.my_household() references public.households (id),
  ident text not null check (ident ~ '^[0-9A-Za-z]{1,10}$'),
  dep timestamptz not null,
  updated_at timestamptz not null default now()
);
alter table public.commute_pick enable row level security;
create policy commute_pick_read on public.commute_pick for select to authenticated using (household_id = (select public.my_household()));
create policy commute_pick_insert on public.commute_pick for insert to authenticated with check (household_id = (select public.my_household()));
create policy commute_pick_update on public.commute_pick for update to authenticated using (household_id = (select public.my_household())) with check (household_id = (select public.my_household()));
create policy commute_pick_delete on public.commute_pick for delete to authenticated using (household_id = (select public.my_household()));
grant select, insert, update, delete on public.commute_pick to authenticated;
