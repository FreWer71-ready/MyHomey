'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { parseSettings, type Settings } from '@/lib/settings';

/** Sparar hushållets inställningar (ersätter hela raden; ogiltiga fält tas bort). */
export async function saveSettings(input: Settings): Promise<{ ok: boolean; error?: string }> {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { ok: false, error: 'Inte inloggad' };
  const { error } = await sb.from('settings').upsert({ data: parseSettings(input), updated_at: new Date().toISOString() }, { onConflict: 'household_id' });
  if (error) return { ok: false, error: 'Kunde inte spara (är tabellen settings skapad?)' };
  revalidatePath('/', 'layout');
  return { ok: true };
}
