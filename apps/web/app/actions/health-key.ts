'use server';
import { createClient } from '@/lib/supabase/server';

/**
 * Skapar en ny nyckel för hälsoflödet (Android: HC Webhook, iPhone: Health Auto Export) i den inloggades hushåll.
 * Databasfunktionen create_health_token slumpar nyckeln, sparar bara sha256 och lämnar nyckeln en gång; den visas
 * bara för den inloggade (Inställningar) och loggas aldrig. Äldre nycklar fortsätter att fungera.
 */
export async function createHealthKey(): Promise<{ ok: boolean; key?: string; error?: string }> {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { ok: false, error: 'Inte inloggad' };
  const { data, error } = await sb.rpc('create_health_token');
  if (error || typeof data !== 'string' || data.length < 32) return { ok: false, error: 'Kunde inte skapa nyckeln (är databasfunktionen create_health_token skapad?)' };
  return { ok: true, key: data };
}
