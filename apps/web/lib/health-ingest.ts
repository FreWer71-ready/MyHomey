// Apple Hälsa → hälsosidan: tolkar JSON från appen Health Auto Export (REST-automation) till dygnsvärden och pass
// för databasfunktionen put_health. Tolerant: okända mått och trasiga poster hoppas över. Ren logik, testad.

export type DailyRow = { day: string; metric: 'steps' | 'sleep_h' | 'resting_hr' | 'hrv' | 'active_kcal' | 'waist_cm'; value: number; source: 'apple' };
export type WorkoutRow = {
  source: 'apple'; external_id: string; sport: string; name: string | null; started_at: string;
  duration_s: number; distance_m: number | null; elevation_m: number | null; avg_hr: number | null; max_hr: number | null; calories: number | null;
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null);

/** Måttets namn i appen → vårt mått, och hur flera värden samma dag slås ihop. */
const METRICS: Record<string, { metric: DailyRow['metric']; agg: 'sum' | 'avg' }> = {
  step_count: { metric: 'steps', agg: 'sum' },
  active_energy: { metric: 'active_kcal', agg: 'sum' },
  resting_heart_rate: { metric: 'resting_hr', agg: 'avg' },
  heart_rate_variability: { metric: 'hrv', agg: 'avg' },
  heart_rate_variability_sdnn: { metric: 'hrv', agg: 'avg' },
  sleep_analysis: { metric: 'sleep_h', agg: 'sum' },
  waist_circumference: { metric: 'waist_cm', agg: 'avg' },
};

/** "2026-12-15 06:00:00 +0100" → "2026-12-15T06:00:00+01:00" (ISO). Null om det inte går att tolka. */
export function isoDate(s: unknown): string | null {
  if (typeof s !== 'string') return null;
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)(?:\.\d+)?\s*(Z|[+-]\d{2}:?\d{2})?$/.exec(s.trim());
  if (!m) return null;
  const tz = !m[3] ? 'Z' : m[3] === 'Z' ? 'Z' : m[3].includes(':') ? m[3] : `${m[3].slice(0, 3)}:${m[3].slice(3)}`;
  const iso = `${m[1]}T${m[2].length === 5 ? `${m[2]}:00` : m[2]}${tz}`;
  return Number.isNaN(Date.parse(iso)) ? null : iso;
}

/** Värdet i en datapunkt: qty (de flesta mått), annars Avg eller value. */
const pointValue = (p: Obj): number | null => num(p.qty) ?? num(p.Avg) ?? num(p.avg) ?? num(p.value);

/** Sömn i timmar: totalSleep, annars asleep, annars kärn-, djup- och REM-sömn tillsammans. Enhet min räknas om. */
function sleepHours(p: Obj, units: unknown): number | null {
  const v = num(p.totalSleep) ?? num(p.asleep) ?? ((a, b, c) => (a === null && b === null && c === null ? null : (a ?? 0) + (b ?? 0) + (c ?? 0)))(num(p.core), num(p.deep), num(p.rem));
  if (v === null || v <= 0) return null;
  return units === 'min' ? v / 60 : v;
}

const toMeters = (q: unknown): number | null => {
  if (!isObj(q)) return num(q);
  const v = num(q.qty);
  if (v === null) return null;
  const u = String(q.units ?? 'km').toLowerCase();
  return u === 'm' ? v : u === 'mi' ? v * 1609.344 : v * 1000;
};
const qty = (q: unknown): number | null => (isObj(q) ? num(q.qty) : num(q));

export function mapHealthExport(body: unknown): { daily: DailyRow[]; workouts: WorkoutRow[] } {
  const data = isObj(body) && isObj(body.data) ? body.data : isObj(body) ? body : {};
  const daily: DailyRow[] = [];
  for (const m of Array.isArray(data.metrics) ? data.metrics : []) {
    if (!isObj(m) || typeof m.name !== 'string') continue;
    const spec = METRICS[m.name];
    if (!spec) continue;
    const perDay = new Map<string, number[]>();
    for (const p of Array.isArray(m.data) ? m.data : []) {
      if (!isObj(p)) continue;
      const iso = isoDate(p.date);
      const raw = spec.metric === 'sleep_h' ? sleepHours(p, m.units) : pointValue(p);
      // Midjan anges i cm, tum eller m: spara alltid cm.
      const v = raw !== null && spec.metric === 'waist_cm' ? raw * (/^in/i.test(String(m.units)) ? 2.54 : /^m$/i.test(String(m.units)) ? 100 : 1) : raw;
      if (!iso || v === null) continue;
      const day = iso.slice(0, 10);
      perDay.set(day, [...(perDay.get(day) ?? []), v]);
    }
    for (const [day, vs] of perDay) {
      const sum = vs.reduce((a, b) => a + b, 0);
      const value = spec.agg === 'sum' ? sum : sum / vs.length;
      if (value > 0) daily.push({ day, metric: spec.metric, value: Math.round(value * 100) / 100, source: 'apple' });
    }
  }
  const workouts: WorkoutRow[] = [];
  for (const w of Array.isArray(data.workouts) ? data.workouts : []) {
    if (!isObj(w)) continue;
    const start = isoDate(w.start);
    if (!start) continue;
    const sport = typeof w.name === 'string' ? w.name : '';
    const end = isoDate(w.end);
    const duration = num(w.duration) ?? (end ? (Date.parse(end) - Date.parse(start)) / 1000 : 0);
    workouts.push({
      source: 'apple',
      external_id: typeof w.id === 'string' && w.id ? w.id : `${start}-${sport}`,
      sport, name: sport || null, started_at: start,
      duration_s: Math.max(0, Math.round(duration)),
      distance_m: toMeters(w.distance),
      elevation_m: qty(w.elevationUp),
      avg_hr: qty(w.avgHeartRate) ?? (isObj(w.heartRate) ? qty(w.heartRate.avg) : null),
      max_hr: qty(w.maxHeartRate) ?? (isObj(w.heartRate) ? qty(w.heartRate.max) : null),
      calories: qty(w.activeEnergyBurned) ?? qty(w.activeEnergy),
    });
  }
  return { daily, workouts };
}
