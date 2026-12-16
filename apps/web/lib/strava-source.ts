import 'server-only';
import { createClient } from './supabase/server';
import { mapStrava } from './strava-map';

// Strava på hälsosidan: status och hämtning via edge-funktionen strava (nycklar och inloggning ligger där), passen sparas här
// med den inloggades egen session (RLS tillåter bara source 'strava' i eget hushåll). Allt är best effort: fel stoppar aldrig sidan.

export type StravaState = { configured: boolean; connected: boolean; lastSync: string | null };

/** Läget: konfigurerad (appens nycklar finns), ansluten, senaste hämtning. Null om funktionen inte svarar (inte driftsatt). */
export async function stravaState(): Promise<StravaState | null> {
  if (process.env.NODE_ENV === 'development' && process.env.DEMO_DATA) return null;
  try {
    const sb = await createClient();
    const { data, error } = await sb.functions.invoke('strava', { body: { action: 'status' } });
    if (error || !data) return null;
    return { configured: !!data.configured, connected: !!data.connected, lastSync: (data.lastSync as string | null) ?? null };
  } catch {
    return null;
  }
}

/** Hämtar nya pass från Strava och sparar dem. Returnerar antal sparade pass, eller null vid fel. */
export async function syncStrava(): Promise<number | null> {
  try {
    const sb = await createClient();
    const { data, error } = await sb.functions.invoke('strava', { body: { action: 'activities' } });
    if (error || !data) return null;
    const rows = mapStrava(data.activities);
    if (rows.length === 0) return 0;
    const { error: e2 } = await sb.from('workouts').upsert(rows, { onConflict: 'household_id,source,external_id' });
    return e2 ? null : rows.length;
  } catch {
    return null;
  }
}
