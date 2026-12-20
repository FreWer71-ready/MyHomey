// Apple Hälsa → hälsosidan: tolkar JSON från appen Health Auto Export (REST-automation) till dygnsvärden och pass
// för databasfunktionen put_health. Tolerant: okända mått och trasiga poster hoppas över. Ren logik, testad.

export const DAILY_METRICS = [
  'steps', 'sleep_h', 'resting_hr', 'hrv', 'active_kcal', 'waist_cm',
  'sleep_deep_h', 'sleep_rem_h', 'sleep_core_h', 'sleep_awake_h', 'spo2', 'resp_rate', 'vo2max', 'walking_hr', 'hr_avg', 'hr_max',
  'exercise_min', 'stand_h', 'flights', 'distance_km', 'basal_kcal', 'bmi', 'bp_sys', 'bp_dia', 'body_temp', 'wrist_temp',
  'weight_kg', 'body_fat', 'lean_kg', 'walk_speed', 'step_len_cm', 'walk_asym', 'double_support', 'daylight_min', 'breath_dist', 'headphone_db',
  'cardio_recovery', 'run_speed', 'run_power', 'run_stride_cm', 'run_gct_ms', 'run_vert_cm',
] as const;
export type DailyMetric = (typeof DAILY_METRICS)[number];
export type DailyRow = { day: string; metric: DailyMetric; value: number; source: 'apple' };
export type WorkoutRow = {
  source: 'apple'; external_id: string; sport: string; name: string | null; started_at: string;
  duration_s: number; distance_m: number | null; elevation_m: number | null; avg_hr: number | null; max_hr: number | null; calories: number | null;
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null);

type Spec = { metric: DailyMetric; agg: 'sum' | 'avg' | 'max'; pick?: (p: Obj, units: string) => number | null; conv?: (v: number, units: string) => number };
const kcal = (v: number, u: string) => (/kj|joule/i.test(u) ? v / 4.184 : v); // appen exporterar kJ om telefonen står på kJ
const celsius = (v: number, u: string) => (/f/i.test(u) ? (v - 32) / 1.8 : v);
const km = (v: number, u: string) => (/^mi/i.test(u) ? v * 1.609344 : /^m$/i.test(u) ? v / 1000 : v);
const kgOf = (v: number, u: string) => (/lb/i.test(u) ? v * 0.45359237 : v);
const kmh = (v: number, u: string) => (/m\/s|mps/i.test(u) ? v * 3.6 : /mph|mi/i.test(u) ? v * 1.609344 : v);
const cmOf = (v: number, u: string) => (/^in/i.test(u) ? v * 2.54 : /^m$/i.test(u) ? v * 100 : v);
const mm2cm = (v: number, u: string) => (/^mm/i.test(u) ? v / 10 : /^m$/i.test(u) ? v * 100 : v);
const ms = (v: number, u: string) => (/^s(ec)?$/i.test(u) ? v * 1000 : v);
const percent = (v: number) => (v > 0 && v <= 1 ? v * 100 : v); // syremättnad kan komma som 0–1
const field = (...ks: string[]) => (p: Obj) => { for (const k of ks) { const v = num(p[k]); if (v !== null) return v; } return null; };
const hours = (...ks: string[]) => (p: Obj, u: string) => { const v = field(...ks)(p); return v === null ? null : /^min/i.test(u) ? v / 60 : v; };

/** Måttets namn i appen → våra mått (ett eller flera), och hur flera värden samma dag slås ihop. */
const METRICS: Record<string, Spec[]> = {
  step_count: [{ metric: 'steps', agg: 'sum' }],
  active_energy: [{ metric: 'active_kcal', agg: 'sum', conv: kcal }],
  basal_energy_burned: [{ metric: 'basal_kcal', agg: 'sum', conv: kcal }],
  resting_heart_rate: [{ metric: 'resting_hr', agg: 'avg' }],
  heart_rate_variability: [{ metric: 'hrv', agg: 'avg' }],
  heart_rate_variability_sdnn: [{ metric: 'hrv', agg: 'avg' }],
  walking_heart_rate_average: [{ metric: 'walking_hr', agg: 'avg' }],
  heart_rate: [{ metric: 'hr_avg', agg: 'avg', pick: field('Avg', 'avg') }, { metric: 'hr_max', agg: 'max', pick: field('Max', 'max') }],
  sleep_analysis: [
    { metric: 'sleep_h', agg: 'sum', pick: (p, u) => sleepHours(p, u) },
    { metric: 'sleep_deep_h', agg: 'sum', pick: hours('deep') }, { metric: 'sleep_rem_h', agg: 'sum', pick: hours('rem') },
    { metric: 'sleep_core_h', agg: 'sum', pick: hours('core') }, { metric: 'sleep_awake_h', agg: 'sum', pick: hours('awake') },
  ],
  blood_oxygen_saturation: [{ metric: 'spo2', agg: 'avg', conv: percent }],
  respiratory_rate: [{ metric: 'resp_rate', agg: 'avg' }],
  vo2_max: [{ metric: 'vo2max', agg: 'avg' }],
  apple_exercise_time: [{ metric: 'exercise_min', agg: 'sum' }],
  apple_stand_hour: [{ metric: 'stand_h', agg: 'sum' }],
  flights_climbed: [{ metric: 'flights', agg: 'sum' }],
  walking_running_distance: [{ metric: 'distance_km', agg: 'sum', conv: km }],
  body_mass_index: [{ metric: 'bmi', agg: 'avg' }],
  blood_pressure: [{ metric: 'bp_sys', agg: 'avg', pick: field('systolic') }, { metric: 'bp_dia', agg: 'avg', pick: field('diastolic') }],
  body_temperature: [{ metric: 'body_temp', agg: 'avg', conv: celsius }],
  apple_sleeping_wrist_temperature: [{ metric: 'wrist_temp', agg: 'avg', conv: celsius }],
  // Kroppssammansättning (Apple Hälsa, ofta från vågen), gång, dagsljus, andning i sömn och hörlursljud
  weight_body_mass: [{ metric: 'weight_kg', agg: 'avg', conv: kgOf }],
  lean_body_mass: [{ metric: 'lean_kg', agg: 'avg', conv: kgOf }],
  body_fat_percentage: [{ metric: 'body_fat', agg: 'avg', conv: percent }],
  walking_speed: [{ metric: 'walk_speed', agg: 'avg', conv: kmh }],
  walking_step_length: [{ metric: 'step_len_cm', agg: 'avg', conv: cmOf }],
  walking_asymmetry_percentage: [{ metric: 'walk_asym', agg: 'avg' }],
  walking_double_support_percentage: [{ metric: 'double_support', agg: 'avg' }],
  time_in_daylight: [{ metric: 'daylight_min', agg: 'sum' }],
  breathing_disturbances: [{ metric: 'breath_dist', agg: 'avg' }],
  headphone_audio_exposure: [{ metric: 'headphone_db', agg: 'avg' }],
  // Löpning (Apple Watch) och pulsåterhämtning
  cardio_recovery: [{ metric: 'cardio_recovery', agg: 'avg' }],
  running_speed: [{ metric: 'run_speed', agg: 'avg', conv: kmh }],
  running_power: [{ metric: 'run_power', agg: 'avg' }],
  running_stride_length: [{ metric: 'run_stride_cm', agg: 'avg', conv: cmOf }],
  running_ground_contact_time: [{ metric: 'run_gct_ms', agg: 'avg', conv: ms }],
  running_vertical_oscillation: [{ metric: 'run_vert_cm', agg: 'avg', conv: mm2cm }],
  // Midjan anges i cm, tum eller m: spara alltid cm.
  waist_circumference: [{ metric: 'waist_cm', agg: 'avg', conv: (v, u) => v * (/^in/i.test(u) ? 2.54 : /^m$/i.test(u) ? 100 : 1) }],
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

export type MedRow = {
  external_id: string; name: string; dose: number | null; scheduled_dose: number | null; unit: string; status: string;
  scheduled_at: string | null; taken_at: string | null; archived: boolean;
};

/** Läkemedel och tillskott (Health Auto Export, datatypen Läkemedel): en rad per dos. Namn = smeknamn, annars visningsnamn. */
export function mapMedications(body: unknown): MedRow[] {
  const data = isObj(body) && isObj(body.data) ? body.data : isObj(body) ? body : {};
  const out: MedRow[] = [];
  for (const m of Array.isArray(data.medications) ? data.medications : []) {
    if (!isObj(m)) continue;
    const display = typeof m.displayText === 'string' ? m.displayText.trim() : '';
    const nick = typeof m.nickname === 'string' ? m.nickname.trim() : '';
    const name = nick || display;
    const scheduled = isoDate(m.scheduledDate), taken = isoDate(m.start);
    if (!name || !(scheduled || taken)) continue;
    out.push({
      external_id: `${display || name}|${scheduled ?? taken}`.slice(0, 200), name: name.slice(0, 80),
      dose: num(m.dosage), scheduled_dose: num(m.scheduledDosage), unit: typeof m.units === 'string' ? m.units.slice(0, 30) : '',
      status: typeof m.status === 'string' ? m.status.slice(0, 40) : '', scheduled_at: scheduled, taken_at: taken, archived: m.isArchived === true,
    });
  }
  return out;
}

export function mapHealthExport(body: unknown): { daily: DailyRow[]; workouts: WorkoutRow[] } {
  const data = isObj(body) && isObj(body.data) ? body.data : isObj(body) ? body : {};
  const daily: DailyRow[] = [];
  for (const m of Array.isArray(data.metrics) ? data.metrics : []) {
    if (!isObj(m) || typeof m.name !== 'string') continue;
    const specs = METRICS[m.name];
    if (!specs) continue;
    const units = String(m.units ?? '');
    for (const spec of specs) {
      const perDay = new Map<string, number[]>();
      for (const p of Array.isArray(m.data) ? m.data : []) {
        if (!isObj(p)) continue;
        const iso = isoDate(p.date);
        const raw = spec.pick ? spec.pick(p, units) : pointValue(p);
        const v = raw !== null && spec.conv ? spec.conv(raw, units) : raw;
        if (!iso || v === null) continue;
        const day = iso.slice(0, 10);
        perDay.set(day, [...(perDay.get(day) ?? []), v]);
      }
      for (const [day, vs] of perDay) {
        const sum = vs.reduce((a, b) => a + b, 0);
        const value = spec.agg === 'sum' ? sum : spec.agg === 'max' ? Math.max(...vs) : sum / vs.length;
        if (value > 0) daily.push({ day, metric: spec.metric, value: Math.round(value * 100) / 100, source: 'apple' });
      }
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

/** Nycklar (aldrig värden) i en dataklump, för att kunna bygga stöd för nya datatyper: "[{name,dose,{taken}}]". Max tre nivåer. */
function keysOf(v: unknown, depth = 0): string {
  if (Array.isArray(v)) return `[${v.length ? keysOf(v[0], depth) : ''}]`;
  if (!isObj(v)) return typeof v;
  if (depth >= 3) return '{…}';
  return `{${Object.entries(v).map(([k, x]) => (isObj(x) || Array.isArray(x) ? `${k}:${keysOf(x, depth + 1)}` : k)).join(',')}}`;
}

/** Vad i exporten som inte tolkas än: okända mått (bara namn) och övriga avsnitt (bara nyckelstruktur). Tomt när allt känns igen. */
export function describeExport(body: unknown): { unknownMetrics: string[]; sections: Record<string, string> } {
  const data = isObj(body) && isObj(body.data) ? body.data : isObj(body) ? body : {};
  const unknownMetrics = (Array.isArray(data.metrics) ? data.metrics : [])
    .flatMap((m) => (isObj(m) && typeof m.name === 'string' && !METRICS[m.name] ? [m.name] : [])).slice(0, 40);
  const sections: Record<string, string> = {};
  for (const [k, v] of Object.entries(data)) if (k !== 'metrics' && k !== 'workouts' && k !== 'medications') sections[k] = keysOf(v).slice(0, 400);
  return { unknownMetrics, sections };
}
