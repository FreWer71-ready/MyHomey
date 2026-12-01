'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

/** Sparar hushållets valda avgång (null = släpp valet), så att valet syns på alla enheter. */
export async function savePick(p: { ident: string; dep: number } | null): Promise<{ ok: boolean }> {
  if (p && (!/^[0-9A-Za-z]{1,10}$/.test(p.ident) || !Number.isFinite(p.dep))) return { ok: false };
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { ok: false };
  const { error } = p
    ? await sb.from('commute_pick').upsert({ ident: p.ident, dep: new Date(p.dep).toISOString(), updated_at: new Date().toISOString() }, { onConflict: 'household_id' })
    : await sb.from('commute_pick').delete().neq('ident', '');
  if (error) return { ok: false };
  revalidatePath('/', 'layout');
  return { ok: true };
}
