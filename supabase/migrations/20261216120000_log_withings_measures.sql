-- Hälsosidan: logga Withings-värden (vikt, fett, muskler, fettmassa, fettfri massa) så att trender kan ritas.
-- Homey sparar annars bara det senaste värdet. Historik finns från och med att loggningen slogs på.
create or replace function public.is_logged_capability(cap text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select cap like 'measure\_%' or cap like 'meter\_%' or cap like 'alarm\_%'
      or cap in ('onoff', 'dim', 'target_temperature', 'presence',
                 'nh_measure_weight', 'nh_measure_fat_ratio', 'nh_measure_muscle_mass', 'nh_measure_fat_mass_weight', 'nh_measure_fat_free_mass')
$$;

-- Första punkten: senaste kända värde, med vägningens egen tidpunkt. Bara enheten "Våg …"; andra personers profiler seedas inte.
insert into public.readings (device_id, capability_id, ts, value, household_id)
select c.device_id, c.capability_id, c.last_updated, c.value_num, c.household_id
from public.capability_state c
join public.devices d on d.id = c.device_id
where c.capability_id in ('nh_measure_weight', 'nh_measure_fat_ratio', 'nh_measure_muscle_mass', 'nh_measure_fat_mass_weight', 'nh_measure_fat_free_mass')
  and c.value_num is not null and d.name ~* '^våg'
on conflict do nothing;
