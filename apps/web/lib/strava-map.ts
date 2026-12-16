// Strava → träningspass: tolkar aktiviteter från Strava API (athlete/activities) till rader för tabellen workouts.
// Tolerant: poster utan id eller starttid hoppas över. Ren logik, testad.

export type StravaRow = {
  source: 'strava'; external_id: string; sport: string; name: string | null; started_at: string;
  duration_s: number; distance_m: number | null; elevation_m: number | null; avg_hr: number | null; max_hr: number | null; calories: number | null;
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function mapStrava(list: unknown): StravaRow[] {
  const out: StravaRow[] = [];
  for (const a of Array.isArray(list) ? list : []) {
    if (!isObj(a)) continue;
    const id = typeof a.id === 'number' || typeof a.id === 'string' ? String(a.id) : '';
    const start = typeof a.start_date === 'string' && !Number.isNaN(Date.parse(a.start_date)) ? new Date(a.start_date).toISOString() : null;
    if (!id || !start) continue;
    const distance = num(a.distance);
    out.push({
      source: 'strava',
      external_id: id,
      sport: typeof a.sport_type === 'string' && a.sport_type ? a.sport_type : typeof a.type === 'string' ? a.type : '',
      name: typeof a.name === 'string' && a.name.trim() ? a.name.trim() : null,
      started_at: start,
      duration_s: Math.max(0, Math.round(num(a.moving_time) ?? num(a.elapsed_time) ?? 0)),
      distance_m: distance !== null && distance > 0 ? distance : null,
      elevation_m: num(a.total_elevation_gain),
      avg_hr: num(a.average_heartrate),
      max_hr: num(a.max_heartrate),
      calories: num(a.calories),
    });
  }
  return out;
}

/** Är det dags att hämta nya pass? Efter 20 minuter sedan senaste hämtningen (eller aldrig). */
export const STRAVA_SYNC_MIN = 20;
export function syncDue(lastSync: string | null | undefined, now: number): boolean {
  const t = lastSync ? Date.parse(lastSync) : NaN;
  return !Number.isFinite(t) || now - t >= STRAVA_SYNC_MIN * 60_000;
}
