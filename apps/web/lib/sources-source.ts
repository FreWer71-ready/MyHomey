import 'server-only';
import { createClient as createAnon } from '@supabase/supabase-js';
import { createClient, SUPABASE_KEY, SUPABASE_URL } from './supabase/server';
import { decrypt, encrypt } from './crypto';
import { syncGarmin } from './sources/garmin';
import type { AdminSourceRow, MySource, SourceCard, SourceStatus } from './sources/types';

// Datakällor per användare (Garmin …). Nycklar och tokens ligger krypterade i databasen (lib/crypto.ts, SOURCES_ENC_KEY) och
// lämnar aldrig servern: sidor och server actions returnerar bara status. Inget av det här loggar nyckel eller token.

const aad = (email: string, provider: string) => `${email.toLowerCase()}|${provider}`;

type MyRow = { provider: string; enabled: boolean; label: string | null; metrics: string[]; has_key: boolean; status: SourceStatus; error: string | null; last_sync: string | null; last_attempt: string | null; next_retry: string | null };

export async function mySources(): Promise<MySource[]> {
  try {
    const sb = await createClient();
    const { data } = await sb.rpc('my_sources');
    return ((data ?? []) as MyRow[]).map((r) => ({ provider: r.provider, enabled: r.enabled, label: r.label, metrics: r.metrics ?? [], hasKey: r.has_key, status: r.status, error: r.error, lastSync: r.last_sync, lastAttempt: r.last_attempt, nextRetry: r.next_retry }));
  } catch {
    return [];
  }
}

/** Hushållets kort för en källa (egen först). RLS visar bara det egna hushållet. */
export async function sourceCards<T>(provider: string): Promise<SourceCard<T>[]> {
  // Demoläge (bara utveckling): två exempelkort så att layouten kan granskas utan databas.
  if (process.env.NODE_ENV === 'development' && process.env.DEMO_DATA && provider === 'garmin') {
    const at = new Date(Date.now() - 25 * 60_000).toISOString();
    const base = { v: 1, date: new Date().toISOString().slice(0, 10), steps: { n: 8123, goal: 10000 }, sleep: { date: new Date().toISOString().slice(0, 10), seconds: 26100 }, hr: { resting: 52 }, bodyBattery: { now: 61, low: 22, high: 90 }, stress: { avg: 31 }, activity: { name: 'Morgonlöpning', start: '2026-12-17 06:10:00', durationS: 1800, distanceM: 5200, calories: 410, avgHr: 150 } };
    return [{ email: 'fredrik@example.com', label: null, data: base as T, updatedAt: at, mine: true }, { email: 'ulrika@example.com', label: 'Ulrika', data: { ...base, steps: { n: 12044, goal: 8000 }, activity: undefined } as T, updatedAt: new Date(Date.now() - 6 * 3600_000).toISOString(), mine: false }];
  }
  try {
    const sb = await createClient();
    const [{ data: rows }, { data: u }] = await Promise.all([
      sb.from('source_cache').select('email,label,data,updated_at').eq('provider', provider),
      sb.auth.getUser(),
    ]);
    const me = u.user?.email?.toLowerCase();
    return (rows ?? []).map((r) => ({ email: r.email as string, label: r.label as string | null, data: r.data as T, updatedAt: r.updated_at as string, mine: r.email === me }))
      .sort((a, b) => Number(b.mine) - Number(a.mine) || a.email.localeCompare(b.email));
  } catch {
    return [];
  }
}

export async function adminSources(): Promise<AdminSourceRow[] | null> {
  try {
    const sb = await createClient();
    const { data, error } = await sb.rpc('sources_admin');
    if (error || !data) return null;
    return (data as { email: string; household_id: string | null; provider: string; enabled: boolean; status: SourceStatus; error: string | null; last_sync: string | null; next_retry: string | null }[])
      .map((r) => ({ email: r.email, household: r.household_id, provider: r.provider, enabled: r.enabled, status: r.status, error: r.error, lastSync: r.last_sync, nextRetry: r.next_retry }));
  } catch {
    return null;
  }
}

export const encryptKey = (email: string, provider: string, key: string) => encrypt(key, aad(email, provider));

/** Kör ett varv mot Garmin för den inloggade (Testa anslutningen): hämtar data, sparar token krypterad och status. */
export async function testMyGarmin(email: string): Promise<{ status: SourceStatus; error?: string }> {
  const sb = await createClient();
  const { data } = await sb.rpc('my_source_secret', { p_provider: 'garmin' });
  const row = (data as { key_enc: string | null; token_enc: string | null; token_expires_at: string | null; metrics: string[] }[] | null)?.[0];
  if (!row?.key_enc) return { status: 'new', error: 'Ingen nyckel sparad' };
  const key = decrypt(row.key_enc, aad(email, 'garmin'));
  if (!key) {
    await sb.rpc('put_my_source_result', { p_provider: 'garmin', p_token_enc: null, p_token_exp: null, p_status: 'invalid', p_error: 'Nyckeln kan inte läsas. Lägg in den igen.', p_data: null });
    return { status: 'invalid', error: 'Nyckeln kan inte läsas. Lägg in den igen.' };
  }
  const token = decrypt(row.token_enc, aad(email, 'garmin'));
  const r = await syncGarmin({ key, token, tokenExp: row.token_expires_at ? new Date(row.token_expires_at) : null, metrics: row.metrics });
  await sb.rpc('put_my_source_result', {
    p_provider: 'garmin',
    p_token_enc: r.token ? encrypt(r.token, aad(email, 'garmin')) : null,
    p_token_exp: r.tokenExp?.toISOString() ?? null,
    p_status: r.status, p_error: r.error ?? null, p_data: r.data ?? null,
  });
  return { status: r.status, error: r.error };
}

type DueRow = { email: string; key_enc: string; token_enc: string | null; token_expires_at: string | null; metrics: string[] };

/**
 * Bakgrundsjobbet (anropas av /api/refresh med cron_secret): hämtar Garmin för alla aktiva användare som är på tur.
 * Databasen kontrollerar nyckeln och räknar ut vilka som är på tur (backoff, 45 min mellan försök).
 */
export async function syncAllGarmin(secret: string): Promise<{ due: number; ok: number; failed: number }> {
  const sb = createAnon(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
  const { data } = await sb.rpc('sources_due', { p_secret: secret, p_provider: 'garmin' });
  const due = (data ?? []) as DueRow[];
  let ok = 0;
  await Promise.all(due.map(async (d) => {
    const a = aad(d.email, 'garmin');
    const key = decrypt(d.key_enc, a);
    const r = key
      ? await syncGarmin({ key, token: decrypt(d.token_enc, a), tokenExp: d.token_expires_at ? new Date(d.token_expires_at) : null, metrics: d.metrics })
      : { status: 'invalid' as const, error: 'Nyckeln kan inte läsas. Lägg in den igen.' };
    const { data: saved } = await sb.rpc('put_source_result', {
      p_secret: secret, p_email: d.email, p_provider: 'garmin',
      p_token_enc: 'token' in r && r.token ? encrypt(r.token, a) : null,
      p_token_exp: 'tokenExp' in r && r.tokenExp ? r.tokenExp.toISOString() : null,
      p_status: r.status, p_error: r.error ?? null, p_data: 'data' in r ? (r.data ?? null) : null,
      p_retry_after_s: 'retryAfter' in r ? (r.retryAfter ?? null) : null,
    });
    if (r.status === 'ok' && saved === true) ok++;
  }));
  return { due: due.length, ok, failed: due.length - ok };
}
