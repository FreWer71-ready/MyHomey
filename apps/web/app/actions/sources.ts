'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { encryptionConfigured } from '@/lib/crypto';
import { encryptKey, testMyGarmin } from '@/lib/sources-source';
import { pickMetrics } from '@/lib/sources/garmin';
import type { SourceStatus } from '@/lib/sources/types';

type R = { ok: boolean; error?: string; status?: SourceStatus };

async function me() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  return { sb, email: user?.email?.toLowerCase() ?? null };
}
const done = () => revalidatePath('/', 'layout');

/** Lägger till eller byter Garmin-nyckeln (krypteras innan den sparas) och testar den direkt. */
export async function saveGarminKey(raw: string): Promise<R> {
  const key = raw.trim();
  if (key.length < 16 || key.length > 600 || /\s/.test(key)) return { ok: false, error: 'Det ser inte ut som en API-nyckel. Kopiera hela nyckeln från Garmin Connect.' };
  if (!encryptionConfigured()) return { ok: false, error: 'Garmin är inte påslaget på servern ännu (SOURCES_ENC_KEY saknas).' };
  const { sb, email } = await me();
  if (!email) return { ok: false, error: 'Inte inloggad' };
  const { data: ok } = await sb.rpc('save_my_source', { p_provider: 'garmin', p_key_enc: encryptKey(email, 'garmin', key) });
  if (ok !== true) return { ok: false, error: 'Kunde inte spara (är tabellen data_sources skapad?)' };
  const t = await testMyGarmin(email);
  done();
  return { ok: t.status === 'ok', status: t.status, error: t.error };
}

/** Testa anslutningen med den sparade nyckeln. */
export async function testGarmin(): Promise<R> {
  const { email } = await me();
  if (!email) return { ok: false, error: 'Inte inloggad' };
  if (!encryptionConfigured()) return { ok: false, error: 'SOURCES_ENC_KEY saknas på servern' };
  const t = await testMyGarmin(email);
  done();
  return { ok: t.status === 'ok', status: t.status, error: t.error };
}

/** Av/på, valda mätvärden och namn på kortet. */
export async function saveGarminPrefs(p: { enabled: boolean; metrics: string[]; label: string }): Promise<R> {
  const { sb, email } = await me();
  if (!email) return { ok: false, error: 'Inte inloggad' };
  const { data: ok } = await sb.rpc('save_my_source', { p_provider: 'garmin', p_enabled: p.enabled, p_metrics: pickMetrics(p.metrics), p_label: p.label.trim().slice(0, 30) });
  done();
  return ok === true ? { ok: true } : { ok: false, error: 'Kunde inte spara' };
}

/** Tar bort kopplingen: nyckel, token och sparad data. */
export async function removeGarmin(): Promise<R> {
  const { sb, email } = await me();
  if (!email) return { ok: false, error: 'Inte inloggad' };
  const { data: ok } = await sb.rpc('delete_my_source', { p_provider: 'garmin' });
  done();
  return ok === true ? { ok: true } : { ok: false, error: 'Kunde inte ta bort' };
}
