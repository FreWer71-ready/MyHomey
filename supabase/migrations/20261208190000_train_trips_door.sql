-- Dörr till dörr för pendlingsresor: när man lämnade hemmet/jobbet och var framme (bara klockslag, inga positioner).
-- door_checked: resan är prövad (historiken var komplett), så den prövas inte igen.
alter table public.train_trips
  add column if not exists door_from timestamptz,
  add column if not exists door_to timestamptz,
  add column if not exists door_checked boolean not null default false;
