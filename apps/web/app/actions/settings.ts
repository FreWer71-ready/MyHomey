'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { parseSettings, type RoomButton, type Settings } from '@/lib/settings';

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

/** Sparar knapparna för ett rum (Styrning) utan att röra övriga inställningar. Tom lista = standard (Ljust, Mys, Släck). */
export async function saveRoomButtons(zone: string, buttons: RoomButton[]): Promise<{ ok: boolean; error?: string }> {
  if (!/^[\w-]{1,64}$/.test(zone)) return { ok: false, error: 'Ogiltigt rum' };
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { ok: false, error: 'Inte inloggad' };
  const { data: row } = await sb.from('settings').select('data').maybeSingle();
  const cur = parseSettings(row?.data);
  const map = { ...(cur.roomButtons ?? {}) };
  if (buttons.length) map[zone] = buttons; else delete map[zone];
  const { error } = await sb.from('settings').upsert({ data: parseSettings({ ...cur, roomButtons: map }), updated_at: new Date().toISOString() }, { onConflict: 'household_id' });
  if (error) return { ok: false, error: 'Kunde inte spara' };
  revalidatePath('/favoriter');
  return { ok: true };
}
