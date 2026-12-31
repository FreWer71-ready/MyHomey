import 'server-only';
import { cache } from 'react';
import { allRows } from './pages';
import { createClient } from './supabase/server';
import { DAILY_METRICS, type DailyMetric } from './health-ingest';
import { clean, dedupeWorkouts, type MedDose, plausible, sanePass, type Pt, type Range, type Workout } from './health';

// Hälsosidans data. Vikt och kroppssammansättning kommer ur Homey (Withings, `history`), träning och dygnsvärden ur
// tabellerna workouts och health_daily (Strava, Apple Hälsa). Saknas en tabell eller källa blir svaret tomt, aldrig fel.

export type BodyMetric = 'weight' | 'fat' | 'muscle' | 'fatMass' | 'leanMass' | 'water' | 'bone';
export const BODY_CAPS: Record<BodyMetric, string> = {
  weight: 'nh_measure_weight',
  fat: 'nh_measure_fat_ratio',
  muscle: 'nh_measure_muscle_mass',
  fatMass: 'nh_measure_fat_mass_weight',
  leanMass: 'nh_measure_fat_free_mass',
  water: 'nh_measure_hydration',
  bone: 'nh_measure_bone_mass',
};
export type { DailyMetric };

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
      leanMass: demoSeries(days, 65.7, 0.2, days > 90 ? 7 : 1, 5), water: demoSeries(days, 45.3, 0.3, days > 90 ? 7 : 1, 11), bone: demoSeries(days, 3.3, 0.02, days > 90 ? 7 : 1, 12),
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
    const series = Object.fromEntries(keys.map((k, i) => [k, plausible(k, clean(
      ((rows[i].data ?? []) as { device_id: string; t: string; v: number }[]).filter((r) => r.device_id === dev.id).map((r) => ({ t: Date.parse(r.t), v: r.v })),
    ))])) as Record<BodyMetric, Pt[]>;
    // Längd (m) och, när historik saknas, senaste värdet som en enda punkt (Homey loggar inte alltid Withings-värden).
    const { data: cur } = await sb.from('capability_state').select('capability_id,value_num,last_updated').eq('device_id', dev.id).in('capability_id', [...keys.map((k) => BODY_CAPS[k]), 'nh_measure_height']);
    let heightCm: number | null = null;
    for (const r of (cur ?? []) as { capability_id: string; value_num: number | null; last_updated: string }[]) {
      if (r.value_num == null) continue;
      if (r.capability_id === 'nh_measure_height') { if (r.value_num > 0.5 && r.value_num < 2.6) heightCm = Math.round(r.value_num * 100); continue; }
      const k = keys.find((x) => BODY_CAPS[x] === r.capability_id);
      if (k && series[k].length === 0) series[k] = plausible(k, clean([{ t: Date.parse(r.last_updated), v: r.value_num }]));
    }
    return { name: dev.name, heightCm, series };
  } catch {
    return null;
  }
}

/** Dygnsvärden (sömn, vilopuls, HRV, steg) för perioden, en punkt per dygn. */
export async function loadDaily(days: Range): Promise<Record<DailyMetric, Pt[]>> {
  const empty = Object.fromEntries(DAILY_METRICS.map((k) => [k, [] as Pt[]])) as Record<DailyMetric, Pt[]>;
  if (demo()) {
    const d = (base: number, amp: number, seed: number, step = 1) => demoSeries(days, base, amp, step, seed);
    const demoDaily = { ...empty, steps: d(8200, 2500, 6), sleep_h: d(7.2, 0.6, 7), resting_hr: d(53, 3, 8), hrv: d(48, 8, 9), waist_cm: d(98, 0.6, 10, 7),
      sleep_deep_h: d(1.2, 0.2, 13), sleep_rem_h: d(1.6, 0.3, 14), sleep_core_h: d(3.9, 0.4, 15), sleep_awake_h: d(0.4, 0.1, 16),
      spo2: d(96.5, 0.8, 17), resp_rate: d(14.5, 0.8, 18), vo2max: d(44, 0.8, 19, 3), walking_hr: d(96, 4, 20), hr_avg: d(72, 5, 21), hr_max: d(148, 14, 22),
      exercise_min: d(42, 18, 23), stand_h: d(11, 2, 24), flights: d(9, 5, 25), distance_km: d(7.5, 2.5, 26), active_kcal: d(640, 200, 27), basal_kcal: d(1850, 60, 28),
      bmi: d(27.3, 0.2, 29, 7), bp_sys: d(121, 5, 30, 3), bp_dia: d(78, 4, 31, 3), body_temp: d(36.7, 0.2, 32, 3), wrist_temp: d(36.1, 0.3, 33),
      daylight_min: d(52, 30, 34), walk_speed: d(5.1, 0.4, 35), step_len_cm: d(74, 2, 36), walk_asym: d(2.5, 1, 37), double_support: d(28, 2, 38), breath_dist: d(2.2, 1, 39), headphone_db: d(68, 4, 40),
      cardio_recovery: d(28, 6, 41, 3), run_speed: d(9.8, 0.8, 42, 3), run_power: d(235, 20, 43, 3), run_stride_cm: d(112, 6, 44, 3), run_gct_ms: d(262, 12, 45, 3), run_vert_cm: d(8.4, 0.6, 46, 3) };
    // Demo: dagens steg och aktiv energi är en ögonblicksbild (sparad två timmar efter dygnets mitt), som riktig data från en tidig export
    for (const k of ['steps', 'active_kcal'] as const) { const l = demoDaily[k][demoDaily[k].length - 1]; if (l) l.u = l.t + 2 * 3_600_000; }
    return Object.fromEntries(DAILY_METRICS.map((k) => [k, plausible(k, demoDaily[k])])) as Record<DailyMetric, Pt[]>;
  }
  try {
    const sb = await createClient();
    const since = new Date(Date.now() - days * DAY).toISOString().slice(0, 10);
    // Ett år är över 6 000 rader: alla sidor hämtas, annars saknas de senaste dygnen.
    const { data } = await allRows((a, b) => sb.from('health_daily').select('day,metric,value,updated_at').gte('day', since).order('day').order('metric').range(a, b));
    for (const r of (data ?? []) as { day: string; metric: DailyMetric; value: number; updated_at: string }[]) {
      if (r.metric in empty) empty[r.metric].push({ t: Date.parse(`${r.day}T12:00:00Z`), v: r.value, u: Date.parse(r.updated_at) });
    }
    for (const k of DAILY_METRICS) empty[k] = plausible(k, empty[k]);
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
    return dedupeWorkouts(((data ?? []) as Record<string, unknown>[]).map((r): Workout | null => sanePass({
      id: String(r.id), source: String(r.source), sport: String(r.sport ?? ''), name: (r.name as string | null) ?? null,
      startedAt: String(r.started_at), durationS: Number(r.duration_s ?? 0),
      distanceM: r.distance_m == null ? null : Number(r.distance_m), elevationM: r.elevation_m == null ? null : Number(r.elevation_m),
      avgHr: r.avg_hr == null ? null : Number(r.avg_hr),
      maxHr: r.max_hr == null ? null : Number(r.max_hr), calories: r.calories == null ? null : Number(r.calories),
    })).filter((w): w is Workout => w !== null));
  } catch {
    return [];
  }
}

/** Läkemedel och tillskott, senaste sju dygnen (nyast först). Tom lista om inget loggats eller tabellen saknas. */
export async function loadMeds(): Promise<MedDose[]> {
  if (demo()) {
    const now = Date.now();
    return Array.from({ length: 7 }, (_, i) => i).flatMap((i): MedDose[] => [
      { name: 'D-vitamin', dose: 1, unit: 'kapsel', status: 'taken', at: new Date(now - i * DAY - 3 * 3_600_000).toISOString(), archived: false },
      { name: 'Omega-3', dose: 2, unit: 'kapslar', status: i === 2 ? 'skipped' : 'taken', at: new Date(now - i * DAY - 2 * 3_600_000).toISOString(), archived: false },
      { name: 'Magnesium', dose: 300, unit: 'mg', status: i === 0 ? 'scheduled' : i === 4 ? 'skipped' : 'taken', at: new Date(now - i * DAY + (i === 0 ? 4 : -1) * 3_600_000).toISOString(), archived: false },
    ]);
  }
  try {
    const sb = await createClient();
    const since = new Date(Date.now() - 8 * DAY).toISOString();
    const { data } = await sb.from('medication_doses')
      .select('name,dose,scheduled_dose,unit,status,scheduled_at,taken_at,archived')
      .or(`scheduled_at.gte.${since},taken_at.gte.${since}`).order('scheduled_at', { ascending: false, nullsFirst: false }).limit(500);
    return ((data ?? []) as Record<string, unknown>[]).flatMap((r): MedDose[] => {
      const at = (r.scheduled_at ?? r.taken_at) as string | null;
      if (!at) return [];
      const dose = r.dose == null ? null : Number(r.dose), sched = r.scheduled_dose == null ? null : Number(r.scheduled_dose);
      return [{ name: String(r.name), dose: dose || sched, unit: String(r.unit ?? ''), status: String(r.status ?? ''), at, archived: r.archived === true }];
    });
  } catch {
    return [];
  }
}

/** Finns det något att visa? Styr om fliken Hälsa visas i menyn (inga tomma flikar). */
export const loadHealthAvail = cache(async (): Promise<boolean> => {
  if (demo() || process.env.HEALTH_ALWAYS === '1') return true; // HEALTH_ALWAYS: visa Hälsa (kroppen) även utan data
  if (await loadBodyDevice()) return true;
  try {
    const sb = await createClient();
    const [w, d] = await Promise.all([sb.from('workouts').select('id').limit(1), sb.from('health_daily').select('day').limit(1)]);
    return (w.data?.length ?? 0) + (d.data?.length ?? 0) > 0;
  } catch {
    return false;
  }
});
