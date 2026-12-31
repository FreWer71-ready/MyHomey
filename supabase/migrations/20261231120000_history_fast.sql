-- Snabbare history(): värdet före perioden hämtas med ett indexuppslag per enhet (readings_pkey) i stället för att all historik för
-- måttet läses igenom. Mätt i drift 2026-12-31: 574 ms -> 4 ms (temperatur, 1 h), samma svar. Signatur, rättigheter och RLS oförändrade
-- (security invoker: devices och readings begränsas till det egna hushållet).
create or replace function public.history(cap text, since timestamptz, bucket interval)
returns table (device_id text, t timestamptz, v double precision, vmin double precision, vmax double precision)
language sql
stable
set search_path to ''
as $$
  with points as (
    select r.device_id, r.ts, r.value
    from public.readings r
    where r.capability_id = cap and r.ts >= since
    union all
    select d.id, since, p.value
    from public.devices d
    cross join lateral (
      select r.value
      from public.readings r
      where r.device_id = d.id and r.capability_id = cap and r.ts < since
      order by r.ts desc
      limit 1
    ) p
  )
  select device_id, date_bin(bucket, ts, timestamptz '2000-01-01') as t, avg(value), min(value), max(value)
  from points
  group by 1, 2
  order by 2
$$;
