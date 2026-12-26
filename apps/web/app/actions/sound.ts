'use server';
import { loadSoundTrend } from '@/lib/data';
import { createClient } from '@/lib/supabase/server';

/** Sparar ljudnivån (medel och högsta dB över ca 5 min) för hushållet. Bara siffror, aldrig ljud. */
export async function saveSoundLevel(avg: number, max: number): Promise<boolean> {
  const a = Math.round(avg), m = Math.round(max);
  if (!Number.isFinite(a) || !Number.isFinite(m) || a < 0 || a > 140 || m < a || m > 140) return false;
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return false;
  const { error } = await sb.from('sound_levels').insert({ avg_db: a, max_db: m });
  return !error;
}

/** Senaste dygnets ljudnivå per timme till minigrafen (hämtas bara på enheter där mätningen är på). */
export async function getSoundTrend(): Promise<[number, number][]> {
  return loadSoundTrend().catch(() => []);
}
