-- Läkemedel och tillskott: doser från Apple Hälsa (Health Auto Export, datatypen Läkemedel). Samma skydd som övrig hälsodata:
-- bara läsbart för det egna hushållet, skrivs endast via put_meds med ingest-nyckeln.
create table public.medication_doses (
  id uuid primary key default gen_random_uuid(),
  household_id text not null default public.my_household() references public.households (id) on delete cascade,
  external_id text not null,
  name text not null,
  dose real,
  scheduled_dose real,
  unit text not null default '',
  status text not null default '',
  scheduled_at timestamptz,
  taken_at timestamptz,
  archived boolean not null default false,
  unique (household_id, external_id)
);
create index medication_doses_household_when on public.medication_doses (household_id, coalesce(scheduled_at, taken_at) desc);
alter table public.medication_doses enable row level security;
create policy medication_doses_read on public.medication_doses for select to authenticated using (household_id = (select public.my_household()));
grant select on public.medication_doses to authenticated;

create or replace function public.put_meds(p_token text, p_meds jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  hh text;
  n integer := 0;
begin
  select t.household_id into hh from public.health_tokens t
   where t.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'utf8')), 'hex');
  if hh is null then return null; end if;
  if jsonb_typeof(coalesce(p_meds, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_meds, '[]'::jsonb)) > 5000 then
    raise exception 'ogiltig lista';
  end if;
  insert into public.medication_doses (household_id, external_id, name, dose, scheduled_dose, unit, status, scheduled_at, taken_at, archived)
  select hh, r->>'external_id', r->>'name', (r->>'dose')::real, (r->>'scheduled_dose')::real, coalesce(r->>'unit', ''), coalesce(r->>'status', ''),
         (r->>'scheduled_at')::timestamptz, (r->>'taken_at')::timestamptz, coalesce((r->>'archived')::boolean, false)
    from jsonb_array_elements(coalesce(p_meds, '[]'::jsonb)) r
   where (r->>'external_id') is not null and (r->>'name') is not null
  on conflict (household_id, external_id) do update
    set name = excluded.name, dose = excluded.dose, scheduled_dose = excluded.scheduled_dose, unit = excluded.unit, status = excluded.status,
        scheduled_at = excluded.scheduled_at, taken_at = excluded.taken_at, archived = excluded.archived;
  get diagnostics n = row_count;
  return jsonb_build_object('meds', n);
end;
$$;
grant execute on function public.put_meds(text, jsonb) to anon, authenticated;
