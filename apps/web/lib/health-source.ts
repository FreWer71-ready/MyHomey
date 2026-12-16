import 'server-only';
import { cache } from 'react';
import { createClient } from './supabase/server';
import { clean, dedupeWorkouts, type Pt, type Range, type Workout } from './health';

// Hälsosidans data. Vikt och kroppssammansättning kommer ur Homey (Withings, `history`), träning och dygnsvärden ur
// tabellerna workouts och health_daily (Strava, Apple Hälsa). Saknas en tabell eller källa blir svaret tomt, aldrig fel.

export type BodyMetric = 'weight' | 'fat' | 'muscle' | 'fatMass' | 'leanMass' | 'water';
export const BODY_CAPS: Record<BodyMetric, string> = {
  weight: 'nh_measure_weight',
  fat: 'nh_measure_fat_ratio',
  muscle: 'nh_measure_muscle_mass',
  fatMass: 'nh_measure_fat_mass_weight',
  leanMass: 'nh_measure_fat_free_mass',
  water: 'nh_measure_hydration',
};
export type DailyMetric = 'steps' | 'sleep_h' | 'resting_hr' | 'hrv' | 'active_kcal' | 'waist_cm';

const DAY = 86_400_000;
const demo = () => process.env.NODE_ENV === 'development' && !!process.env.DEMO_DATA;

/** Påhittad men jämn demodata (bara `next dev` med DEMO_DATA), så att sidan går att granska utan Supabase. */
function demoSeries(days: number, base: number, amp: number, step: number, seed: number): Pt[] {
  const now = Date.now();
  return Array.from({ length: Math.ceil(days / step) + 1 }, (_, i) => {
    const k = i * step;
    return { t: now - (days - k) * DAY, v: Math.round((base + amp * Math.sin((k + seed) / 5) - (k / days) * amp * 1.4 + ((k * 7 + seed) % 5) * amp * 0.06) * 100) / 100 };
  });
}

/**
 * Personens våg i Homey (Withings-appen): enheten som heter "Våg …", eller den vars namn innehåller `HEALTH_DEVICE`
 * (Vercel, valfri) om flera vågar finns. Andra personers profiler (t.ex. "Withings Linus") visas aldrig.
 */
export const loadBodyDevice = cache(async (): Promise<{ id: string; name: string } | null> => {
  try {
    const sb = await createClient();
    const { data } = await sb.from('devices').select('id,name').ilike('driver_id', '%com.nokia.health%');
    const all = (data ?? []) as { id: string; name: string }[];
    const want = process.env.HEALTH_DEVICE?.trim().toLowerCase();
    return (want ? all.find((d) => d.name.toLowerCase().includes(want)) : all.find((d) => /^våg/i.test(d.name.trim()))) ?? null;
  } catch {
    return null;
  }
});

/** Kroppsvärden för perioden: dagsvärden (veckomedel vid ett år). Tomma serier när personen saknar värden. */
export async function loadBody(days: Range): Promise<{ name: string; heightCm: number | null; series: Record<BodyMetric, Pt[]> } | null> {
  if (demo()) {
    return { name: 'Våg Demo', heightCm: 177, series: {
      weight: demoSeries(days, 85.6, 0.5, days > 90 ? 7 : 1, 1), fat: demoSeries(days, 23.3, 0.3, days > 90 ? 7 : 1, 2),
      muscle: demoSeries(days, 62.5, 0.2, days > 90 ? 7 : 1, 3), fatMass: demoSeries(days, 19.9, 0.3, days > 90 ? 7 : 1, 4),
      leanMass: demoSeries(days, 65.7, 0.2, days > 90 ? 7 : 1, 5), water: demoSeries(days, 45.3, 0.3, days > 90 ? 7 : 1, 11),
    } };
  }
  const dev = await loadBodyDevice();
  if (!dev) return null;
  try {
    const sb = await createClient();
    const since = new Date(Date.now() - days * DAY).toISOString();
    const bucket = days > 90 ? '7 days' : '1 day';
    const keys = Object.keys(BODY_CAPS) as BodyMetric[];
    const rows = await Promise.all(keys.map((k) => sb.rpc('history', { cap: BODY_CAPS[k], since, bucket })));
    const series = Object.fromEntries(keys.map((k, i) => [k, clean(
      ((rows[i].data ?? []) as { device_id: string; t: string; v: number }[]).filter((r) => r.device_id === dev.id).map((r) => ({ t: Date.parse(r.t), v: r.v })),
    )])) as Record<BodyMetric, Pt[]>;
    // Längd (m) och, när historik saknas, senaste värdet som en enda punkt (Homey loggar inte alltid Withings-värden).
    const { data: cur } = await sb.from('capability_state').select('capability_id,value_num,last_updated').eq('device_id', dev.id).in('capability_id', [...keys.map((k) => BODY_CAPS[k]), 'nh_measure_height']);
    let heightCm: number | null = null;
    for (const r of (cur ?? []) as { capability_id: string; value_num: number | null; last_updated: string }[]) {
      if (r.value_num == null) continue;
      if (r.capability_id === 'nh_measure_height') { if (r.value_num > 0.5 && r.value_num < 2.6) heightCm = Math.round(r.value_num * 100); continue; }
      const k = keys.find((x) => BODY_CAPS[x] === r.capability_id);
      if (k && series[k].length === 0) series[k] = clean([{ t: Date.parse(r.last_updated), v: r.value_num }]);
    }
    return { name: dev.name, heightCm, series };
  } catch {
    return null;
  }
}

/** Dygnsvärden (sömn, vilopuls, HRV, steg) för perioden, en punkt per dygn. */
export async function loadDaily(days: Range): Promise<Record<DailyMetric, Pt[]>> {
  const empty: Record<DailyMetric, Pt[]> = { steps: [], sleep_h: [], resting_hr: [], hrv: [], active_kcal: [], waist_cm: [] };
  if (demo()) return { ...empty, steps: demoSeries(days, 8200, 2500, 1, 6), sleep_h: demoSeries(days, 7.2, 0.6, 1, 7), resting_hr: demoSeries(days, 53, 3, 1, 8), hrv: demoSeries(days, 48, 8, 1, 9), waist_cm: demoSeries(days, 98, 0.6, 7, 10) };
  try {
    const sb = await createClient();
    const since = new Date(Date.now() - days * DAY).toISOString().slice(0, 10);
    const { data } = await sb.from('health_daily').select('day,metric,value').gte('day', since).order('day');
    for (const r of (data ?? []) as { day: string; metric: DailyMetric; value: number }[]) {
      if (r.metric in empty) empty[r.metric].push({ t: Date.parse(`${r.day}T12:00:00Z`), v: r.value });
    }
  } catch { /* tabellen saknas: inga dygnsvärden */ }
  return empty;
}

/** Träningspass, senaste `max(days, 56)` dygnen (minst åtta veckor för veckodiagrammet), nyast först, utan dubbletter mellan källor. */
export async function loadWorkouts(days: Range): Promise<Workout[]> {
  if (demo()) {
    const now = Date.now();
    const sports = ['Run', 'Ride', 'WeightTraining', 'Run', 'Walk'];
    return Array.from({ length: 22 }, (_, i) => ({
      id: `demo-${i}`, source: i % 4 === 3 ? 'apple' : 'strava', sport: sports[i % 5], name: i % 5 === 0 ? 'Morgonrunda' : null,
      startedAt: new Date(now - (i * 2.4 + 0.3) * DAY).toISOString(), durationS: 1800 + (i % 6) * 600,
      distanceM: sports[i % 5] === 'WeightTraining' ? null : 5000 + (i % 7) * 1500, elevationM: sports[i % 5] === 'Run' || sports[i % 5] === 'Ride' ? 40 + (i % 5) * 35 : null, avgHr: 140 + (i % 5) * 4,
      maxHr: 165 + (i % 5) * 4, calories: 320 + (i % 6) * 60,
    }));
  }
  try {
    const sb = await createClient();
    const since = new Date(Date.now() - Math.max(days, 56) * DAY).toISOString();
    const { data } = await sb.from('workouts')
      .select('id,source,sport,name,started_at,duration_s,distance_m,elevation_m,avg_hr,max_hr,calories')
      .gte('started_at', since).order('started_at', { ascending: false }).limit(500);
    return dedupeWorkouts(((data ?? []) as Record<string, unknown>[]).map((r) => ({
      id: String(r.id), source: String(r.source), sport: String(r.sport ?? ''), name: (r.name as string | null) ?? null,
      startedAt: String(r.started_at), durationS: Number(r.duration_s ?? 0),
      distanceM: r.distance_m == null ? null : Number(r.distance_m), elevationM: r.elevation_m == null ? null : Number(r.elevation_m),
      avgHr: r.avg_hr == null ? null : Number(r.avg_hr),
      maxHr: r.max_hr == null ? null : Number(r.max_hr), calories: r.calories == null ? null : Number(r.calories),
    })));
  } catch {
    return [];
  }
}

/** Finns det något att visa? Styr om fliken Hälsa visas i menyn (inga tomma flikar). */
export const loadHealthAvail = cache(async (): Promise<boolean> => {
  if (demo()) return true;
  if (await loadBodyDevice()) return true;
  try {
    const sb = await createClient();
    const [w, d] = await Promise.all([sb.from('workouts').select('id').limit(1), sb.from('health_daily').select('day').limit(1)]);
    return (w.data?.length ?? 0) + (d.data?.length ?? 0) > 0;
  } catch {
    return false;
  }
});
