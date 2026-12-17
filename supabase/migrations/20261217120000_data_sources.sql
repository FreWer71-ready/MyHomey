-- Datakällor per användare (Garmin nu, Android/Tasker sedan). Nycklar och tokens lagras krypterade av webben
-- (AES-256-GCM, nyckeln SOURCES_ENC_KEY ligger bara i Vercel): databasen ser bara chiffertext och lämnar aldrig ut den
-- till andra än ägaren. Tabellen data_sources är stängd för webbläsaren; allt går via funktionerna nedan.

-- Admin: ser vilka användare som kopplat en källa (aldrig nycklar). Sätts manuellt, t.ex.
--   update public.app_users set is_admin = true where email = '<din e-post>';
alter table public.app_users add column if not exists is_admin boolean not null default false;

create table public.data_sources (
  email text not null check (email = lower(email)),
  provider text not null check (provider ~ '^[a-z0-9_-]{1,20}$'),
  enabled boolean not null default true,
  label text check (char_length(label) <= 30),
  metrics text[] not null default '{}',
  key_enc text,
  token_enc text,
  token_expires_at timestamptz,
  status text not null default 'new' check (status in ('new', 'ok', 'error', 'invalid')),
  error text check (char_length(error) <= 200),
  last_sync timestamptz,
  last_attempt timestamptz,
  fail_count int not null default 0,
  next_retry timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (email, provider)
);
alter table public.data_sources enable row level security;
revoke all on public.data_sources from anon, authenticated;

-- Senast hämtade data per användare (färdig JSON). Hushållets inloggade ser sina hushållskamraters kort.
create table public.source_cache (
  email text not null,
  provider text not null,
  household_id text not null references public.households (id),
  label text,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (email, provider)
);
alter table public.source_cache enable row level security;
create policy source_cache_read on public.source_cache for select to authenticated using (household_id = (select public.my_household()));

-- Gemensam skrivning av resultat (intern; anropas bara av funktionerna nedan).
create or replace function public._apply_source_result(p_email text, p_provider text, p_token_enc text, p_token_exp timestamptz,
  p_status text, p_error text, p_data jsonb, p_retry_after_s int)
returns void language plpgsql security definer set search_path = '' as $$
declare fails int;
begin
  if p_status not in ('ok', 'error', 'invalid') then return; end if;
  select fail_count into fails from public.data_sources where email = p_email and provider = p_provider;
  if not found then return; end if;
  if p_status = 'ok' then
    update public.data_sources set status = 'ok', error = null, fail_count = 0, next_retry = null, last_sync = now(), last_attempt = now(),
      token_enc = coalesce(p_token_enc, token_enc), token_expires_at = coalesce(p_token_exp, token_expires_at), updated_at = now()
    where email = p_email and provider = p_provider;
    if p_data is not null then
      insert into public.source_cache (email, provider, household_id, label, data, updated_at)
      values (p_email, p_provider, (select household_id from public.app_users where email = p_email),
        (select label from public.data_sources where email = p_email and provider = p_provider), p_data, now())
      on conflict (email, provider) do update set data = excluded.data, household_id = excluded.household_id, label = excluded.label, updated_at = now();
    end if;
  else
    -- Backoff: 10 min, 20, 40 … högst 6 h (eller Retry-After vid 429). Ogiltig nyckel: inga fler försök tills nyckeln byts.
    update public.data_sources set status = p_status, error = left(p_error, 200), fail_count = fails + 1, last_attempt = now(),
      next_retry = case when p_status = 'invalid' then null
        else now() + case when p_retry_after_s is not null then make_interval(secs => least(greatest(p_retry_after_s, 60), 21600))
        else least(interval '6 hours', interval '10 minutes' * power(2, least(fails, 6))) end end,
      token_enc = case when p_status = 'invalid' then null else token_enc end,
      token_expires_at = case when p_status = 'invalid' then null else token_expires_at end,
      updated_at = now()
    where email = p_email and provider = p_provider;
  end if;
end
$$;
revoke all on function public._apply_source_result(text, text, text, timestamptz, text, text, jsonb, int) from public, anon, authenticated;

-- Min status (aldrig chiffertext).
create or replace function public.my_sources()
returns table (provider text, enabled boolean, label text, metrics text[], has_key boolean, status text, error text, last_sync timestamptz, last_attempt timestamptz, next_retry timestamptz)
language sql stable security definer set search_path = '' as $$
  select d.provider, d.enabled, d.label, d.metrics, d.key_enc is not null, d.status, d.error, d.last_sync, d.last_attempt, d.next_retry
  from public.data_sources d where d.email = lower(auth.jwt()->>'email') and public.is_allowed()
$$;
revoke all on function public.my_sources() from public, anon;
grant execute on function public.my_sources() to authenticated;

-- Lägg till/byt nyckel (p_key_enc redan krypterad), av/på och valda mätvärden. Ny nyckel nollställer token och status.
create or replace function public.save_my_source(p_provider text, p_key_enc text default null, p_enabled boolean default null, p_metrics text[] default null, p_label text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare me text := lower(auth.jwt()->>'email');
begin
  if me is null or not public.is_allowed() then return false; end if;
  if p_provider !~ '^[a-z0-9_-]{1,20}$' then return false; end if;
  if p_key_enc is not null and char_length(p_key_enc) > 2000 then return false; end if;
  if p_metrics is not null and (cardinality(p_metrics) > 20 or exists (select 1 from unnest(p_metrics) m where m !~ '^[a-z0-9_]{1,24}$')) then return false; end if;
  if p_label is not null and char_length(trim(p_label)) > 30 then return false; end if;
  insert into public.data_sources (email, provider, key_enc, enabled, metrics, label)
  values (me, p_provider, p_key_enc, coalesce(p_enabled, true), coalesce(p_metrics, '{}'), nullif(trim(p_label), ''))
  on conflict (email, provider) do update set
    key_enc = coalesce(p_key_enc, public.data_sources.key_enc),
    token_enc = case when p_key_enc is not null then null else public.data_sources.token_enc end,
    token_expires_at = case when p_key_enc is not null then null else public.data_sources.token_expires_at end,
    status = case when p_key_enc is not null then 'new' else public.data_sources.status end,
    error = case when p_key_enc is not null then null else public.data_sources.error end,
    fail_count = case when p_key_enc is not null then 0 else public.data_sources.fail_count end,
    next_retry = case when p_key_enc is not null then null else public.data_sources.next_retry end,
    enabled = coalesce(p_enabled, public.data_sources.enabled),
    metrics = coalesce(p_metrics, public.data_sources.metrics),
    label = case when p_label is not null then nullif(trim(p_label), '') else public.data_sources.label end,
    updated_at = now();
  if p_label is not null then update public.source_cache set label = nullif(trim(p_label), '') where email = me and provider = p_provider; end if;
  return true;
end
$$;
revoke all on function public.save_my_source(text, text, boolean, text[], text) from public, anon;
grant execute on function public.save_my_source(text, text, boolean, text[], text) to authenticated;

-- Ta bort kopplingen och dess data.
create or replace function public.delete_my_source(p_provider text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare me text := lower(auth.jwt()->>'email');
begin
  if me is null or not public.is_allowed() then return false; end if;
  delete from public.source_cache where email = me and provider = p_provider;
  delete from public.data_sources where email = me and provider = p_provider;
  return true;
end
$$;
revoke all on function public.delete_my_source(text) from public, anon;
grant execute on function public.delete_my_source(text) to authenticated;

-- Egen chiffertext till webbens server (testa anslutningen). Når aldrig webbläsaren: bara serverkoden anropar den.
create or replace function public.my_source_secret(p_provider text)
returns table (key_enc text, token_enc text, token_expires_at timestamptz, metrics text[])
language sql stable security definer set search_path = '' as $$
  select d.key_enc, d.token_enc, d.token_expires_at, d.metrics from public.data_sources d
  where d.email = lower(auth.jwt()->>'email') and d.provider = p_provider and public.is_allowed()
$$;
revoke all on function public.my_source_secret(text) from public, anon;
grant execute on function public.my_source_secret(text) to authenticated;

-- Resultat av "Testa anslutningen" (egen rad).
create or replace function public.put_my_source_result(p_provider text, p_token_enc text, p_token_exp timestamptz, p_status text, p_error text, p_data jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare me text := lower(auth.jwt()->>'email');
begin
  if me is null or not public.is_allowed() then return false; end if;
  perform public._apply_source_result(me, p_provider, p_token_enc, p_token_exp, p_status, p_error, p_data, null);
  return true;
end
$$;
revoke all on function public.put_my_source_result(text, text, timestamptz, text, text, jsonb) from public, anon;
grant execute on function public.put_my_source_result(text, text, timestamptz, text, text, jsonb) to authenticated;

-- Bakgrundsjobbet (pg_cron -> /api/refresh?what=garmin, nyckeln cron_secret ur Vault kontrolleras här): vilka ska hämtas nu?
create or replace function public.sources_due(p_secret text, p_provider text)
returns table (email text, key_enc text, token_enc text, token_expires_at timestamptz, metrics text[])
language plpgsql security definer set search_path = '' as $$
begin
  if p_secret is null or p_secret <> (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret') then return; end if;
  return query select d.email, d.key_enc, d.token_enc, d.token_expires_at, d.metrics
    from public.data_sources d join public.app_users u on u.email = d.email
    where d.provider = p_provider and d.enabled and d.key_enc is not null and d.status <> 'invalid'
      and (d.next_retry is null or d.next_retry <= now())
      and (d.last_attempt is null or d.last_attempt <= now() - interval '45 minutes');
end
$$;
revoke all on function public.sources_due(text, text) from public;
grant execute on function public.sources_due(text, text) to anon, authenticated;

create or replace function public.put_source_result(p_secret text, p_email text, p_provider text, p_token_enc text, p_token_exp timestamptz,
  p_status text, p_error text, p_data jsonb, p_retry_after_s int default null)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_secret is null or p_secret <> (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret') then return false; end if;
  perform public._apply_source_result(lower(p_email), p_provider, p_token_enc, p_token_exp, p_status, p_error, p_data, p_retry_after_s);
  return true;
end
$$;
revoke all on function public.put_source_result(text, text, text, text, timestamptz, text, text, jsonb, int) from public;
grant execute on function public.put_source_result(text, text, text, text, timestamptz, text, text, jsonb, int) to anon, authenticated;

-- Admin: vilka som kopplat vad, utan nycklar och tokens.
create or replace function public.sources_admin()
returns table (email text, household_id text, provider text, enabled boolean, status text, error text, last_sync timestamptz, next_retry timestamptz)
language sql stable security definer set search_path = '' as $$
  select d.email, u.household_id, d.provider, d.enabled, d.status, d.error, d.last_sync, d.next_retry
  from public.data_sources d left join public.app_users u on u.email = d.email
  where exists (select 1 from public.app_users a where a.email = lower(auth.jwt()->>'email') and a.is_admin)
  order by d.email, d.provider
$$;
revoke all on function public.sources_admin() from public, anon;
grant execute on function public.sources_admin() to authenticated;
