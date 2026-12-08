'use server';
import { createClient } from '@/lib/supabase/server';

/** Döljer ett flyg (fel hittat); döljs i stället för att raderas så att samma flyg inte hittas igen. */
export async function hideFlight(id: string): Promise<{ ok: boolean }> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return { ok: false };
  const sb = await createClient();
  const { error } = await sb.from('flights').update({ hidden: true }).eq('id', id);
  return { ok: !error };
}
