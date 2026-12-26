// Hälsosidan (/halsa): ren logik för trender, kurvor och formatering. Testad i health.test.ts.

/** `u` = när värdet senast sparades (dygnsvärden); används för att se om ett dygn bara är en ögonblicksbild. */
export type Pt = { t: number; v: number; u?: number };
export type Range = 1 | 7 | 30 | 90 | 365;

export const RANGES: { d: Range; label: string }[] = [
  { d: 1, label: 'Nu' },
  { d: 7, label: '7 d' },
  { d: 30, label: '30 d' },
  { d: 90, label: '90 d' },
  { d: 365, label: '1 år' },
];

export function parseRange(s: string | undefined): Range {
  const n = Number(s);
  return n === 1 || n === 7 || n === 30 || n === 90 || n === 365 ? n : 30;
}

const DAY = 86_400_000;
const byTime = (a: Pt, b: Pt) => a.t - b.t;

/** Punkter i tidsordning, utan ogiltiga värden. */
export const clean = (pts: Pt[]): Pt[] => pts.filter((p) => Number.isFinite(p.t) && Number.isFinite(p.v)).sort(byTime);

/** Rimliga värden per mått (min, max). Utanför räknas som mätfel och visas inte; rådatan i databasen rörs aldrig. */
export const PLAUSIBLE: Record<string, [number, number]> = {
  weight: [30, 250], fat: [3, 60], muscle: [15, 100], fatMass: [1, 150], leanMass: [20, 150], water: [15, 100], bone: [1, 8],
  steps: [0, 60000], sleep_h: [3, 14], resting_hr: [30, 110], hrv: [5, 250], active_kcal: [0, 6000], waist_cm: [50, 200],
  sleep_deep_h: [0, 5], sleep_rem_h: [0, 5], sleep_core_h: [0, 9], sleep_awake_h: [0, 5],
  spo2: [80, 100], resp_rate: [6, 40], vo2max: [15, 80], walking_hr: [50, 160], hr_avg: [35, 180], hr_max: [60, 230],
  exercise_min: [0, 600], stand_h: [0, 24], flights: [0, 300], distance_km: [0, 100], basal_kcal: [800, 4000],
  bmi: [12, 50], bp_sys: [70, 230], bp_dia: [40, 140], body_temp: [34, 42], wrist_temp: [30, 40],
  weight_kg: [30, 250], body_fat: [3, 60], lean_kg: [20, 150], walk_speed: [1, 9], step_len_cm: [20, 120], walk_asym: [0, 60], double_support: [10, 60],
  daylight_min: [0, 1000], breath_dist: [0, 100], headphone_db: [30, 130],
  cardio_recovery: [5, 80], run_speed: [3, 25], run_power: [50, 700], run_stride_cm: [50, 220], run_gct_ms: [120, 500], run_vert_cm: [2, 20],
};
/** Släpper bara rimliga punkter för måttet `key` (okänt mått: allt behålls). */
export const plausible = (key: string, pts: Pt[]): Pt[] => {
  const r = PLAUSIBLE[key];
  return r ? pts.filter((p) => p.v >= r[0] && p.v <= r[1]) : pts;
};
/** Medelvärdet av punkterna (null utan punkter). */
export const mean = (pts: Pt[]): number | null => (pts.length ? pts.reduce((a, p) => a + p.v, 0) / pts.length : null);

/** Pass som troligen är mätfel (under 2 minuter eller över 6 timmar) och orimlig puls/distans rensas bort. */
export function sanePass(w: Workout): Workout | null {
  if (w.durationS < 120 || w.durationS > 6 * 3600) return null;
  const ok = (v: number | null, lo: number, hi: number) => (v !== null && v >= lo && v <= hi ? v : null);
  const dist = w.distanceM !== null && w.distanceM > 0 && w.distanceM / 1000 / (w.durationS / 3600) <= 60 && w.distanceM <= 250_000 ? w.distanceM : null;
  return { ...w, distanceM: dist, avgHr: ok(w.avgHr, 40, 220), maxHr: ok(w.maxHr, 60, 230), calories: ok(w.calories, 1, 6000), elevationM: ok(w.elevationM, 0, 6000) };
}

export const latest = (pts: Pt[]): Pt | null => clean(pts).at(-1) ?? null;

export type Trend = { from: number; to: number; delta: number; dir: 'up' | 'down' | 'flat' };

/**
 * Förändring från första till sista värdet i perioden. `eps` = högsta ändring som räknas som "oförändrat".
 * Första värdet = det äldsta inom perioden (historiken bär med sig värdet före perioden, så linjen är jämn).
 */
export function trend(pts: Pt[], eps = 0): Trend | null {
  const c = clean(pts);
  if (c.length < 2) return null;
  const from = c[0].v, to = c[c.length - 1].v, delta = to - from;
  return { from, to, delta, dir: Math.abs(delta) <= eps ? 'flat' : delta > 0 ? 'up' : 'down' };
}

/** Jämna skalstreck (2–5 st) inom [min, max]: steg 1/2/5 × tiopotens, för timmar (`hm`) kvart, halvtimme eller hel timme. */
export function scaleTicks(min: number, max: number, hm = false): number[] {
  const span = max - min;
  if (!(span > 0)) return [];
  const p = 10 ** Math.floor(Math.log10(span));
  const steps = hm ? [0.25, 0.5, 1, 2, 5] : [0.1, 0.2, 0.5, 1, 2, 5].map((x) => x * p);
  const count = (st: number) => Math.floor(max / st + 1e-9) - Math.ceil(min / st - 1e-9) + 1;
  const step = steps.find((st) => count(st) <= 4) ?? steps[steps.length - 1];
  const from = Math.ceil(min / step - 1e-9);
  return Array.from({ length: Math.max(0, count(step)) }, (_, i) => Number(((from + i) * step).toFixed(6)));
}

/** Rät trendlinje (minsta kvadrat) genom punkterna som start- och slutpunkt. Under fem punkter eller utan tidsspann: ingen linje. */
export function trendLine(pts: Pt[]): [Pt, Pt] | null {
  const c = clean(pts), n = c.length;
  if (n < 5 || c[n - 1].t === c[0].t) return null;
  const mt = c.reduce((a, p) => a + p.t, 0) / n, mv = c.reduce((a, p) => a + p.v, 0) / n;
  const k = c.reduce((a, p) => a + (p.t - mt) * (p.v - mv), 0) / c.reduce((a, p) => a + (p.t - mt) ** 2, 0);
  const at = (t: number): Pt => ({ t, v: mv + k * (t - mt) });
  return [at(c[0].t), at(c[n - 1].t)];
}

/** Glidande medelvärde över `days` dygn bakåt i tid (för en lugnare kurva). */
export function movingAvg(pts: Pt[], days: number): Pt[] {
  const c = clean(pts);
  return c.map((p, i) => {
    const win = c.slice(0, i + 1).filter((q) => q.t > p.t - days * DAY);
    return { t: p.t, v: win.reduce((a, q) => a + q.v, 0) / win.length };
  });
}

export type Spark = { line: string; area: string; last: { x: number; y: number }; min: number; max: number };

/**
 * SVG-banor för en kurva i en ruta w × h (med marginal `pad`). Tid på x, värde på y; alla lika värden ger en rak linje
 * i mitten. `area` är linjen stängd mot botten (för tonad yta). `dom` = gemensam skala för flera kurvor i samma ruta.
 */
export function spark(pts: Pt[], w: number, h: number, pad = 6, dom?: { min: number; max: number; t0: number; t1: number }): Spark | null {
  const c = clean(pts);
  if (c.length < 2) return null;
  const t0 = dom?.t0 ?? c[0].t, t1 = dom?.t1 ?? c[c.length - 1].t;
  const vs = c.map((p) => p.v);
  const min = dom?.min ?? Math.min(...vs), max = dom?.max ?? Math.max(...vs);
  const x = (t: number) => (t1 === t0 ? w / 2 : pad + ((t - t0) / (t1 - t0)) * (w - 2 * pad));
  const y = (v: number) => (max === min ? h / 2 : h - pad - ((v - min) / (max - min)) * (h - 2 * pad));
  const f = (n: number) => Math.round(n * 10) / 10;
  const line = c.map((p, i) => `${i ? 'L' : 'M'}${f(x(p.t))} ${f(y(p.v))}`).join(' ');
  const last = c[c.length - 1];
  return { line, area: `${line} L${f(x(last.t))} ${h} L${f(x(c[0].t))} ${h} Z`, last: { x: f(x(last.t)), y: f(y(last.v)) }, min, max };
}

/** ISO-veckonummer för ett datum (YYYY-MM-DD). */
export function isoWeek(ymd: string): number {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + 3); // torsdagen i veckan
  const jan4 = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((d.getTime() - jan4.getTime()) / DAY - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
}

/** Svensk siffra med komma: sv(85.66, 1) → "85,7". */
export const sv = (v: number, d = 0) => v.toFixed(d).replace('.', ',');

/** Förändring med tecken: "+1,2 kg", "−0,4 %", "±0". */
export function fmtDelta(v: number, d = 1, unit = ''): string {
  const r = Math.round(Math.abs(v) * 10 ** d) / 10 ** d;
  if (r === 0) return `±0${unit ? ` ${unit}` : ''}`;
  const [int, dec] = sv(r, d).split(',');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0');
  return `${v > 0 ? '+' : '−'}${dec === undefined ? grouped : `${grouped},${dec}`}${unit ? ` ${unit}` : ''}`;
}

/** "15 dec" (svensk tid). */
export const fmtDay = (t: number) =>
  new Intl.DateTimeFormat('sv-SE', { day: 'numeric', month: 'short', timeZone: 'Europe/Stockholm' }).format(t).replace('.', '');

/** Sekunder → "1:23" (timmar:minuter) eller "42 min". */
export function fmtDuration(s: number): string {
  const m = Math.round(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}` : `${m} min`;
}

/** Tempo i min/km ur distans (m) och tid (s): "5:12". Null utan underlag. */
export function fmtPace(distanceM: number, durationS: number): string | null {
  if (!(distanceM > 0) || !(durationS > 0)) return null;
  const spk = durationS / (distanceM / 1000);
  const m = Math.floor(spk / 60), s = Math.round(spk % 60);
  return s === 60 ? `${m + 1}:00` : `${m}:${String(s).padStart(2, '0')}`;
}

export type Workout = {
  id: string; source: string; sport: string; name: string | null; startedAt: string;
  durationS: number; distanceM: number | null; elevationM: number | null; avgHr: number | null;
  maxHr: number | null; calories: number | null;
};

/** Måndagen (YYYY-MM-DD, svensk tid) för veckan som tiden ligger i. */
export function weekStart(t: number): string {
  const d = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm' }).format(t); // YYYY-MM-DD
  const u = Date.parse(`${d}T00:00:00Z`);
  const dow = (new Date(u).getUTCDay() + 6) % 7; // mån = 0
  return new Date(u - dow * DAY).toISOString().slice(0, 10);
}

export type Week = { start: string; km: number; seconds: number; count: number };

/** Träning per vecka, de senaste `weeks` veckorna (äldst först, även veckor utan pass). */
export function weekly(workouts: Workout[], weeks: number, now: number): Week[] {
  const cur = Date.parse(`${weekStart(now)}T00:00:00Z`);
  const out: Week[] = Array.from({ length: weeks }, (_, i) => ({
    start: new Date(cur - (weeks - 1 - i) * 7 * DAY).toISOString().slice(0, 10), km: 0, seconds: 0, count: 0,
  }));
  const idx = new Map(out.map((w, i) => [w.start, i]));
  for (const w of workouts) {
    const i = idx.get(weekStart(Date.parse(w.startedAt)));
    if (i === undefined) continue;
    out[i].km += (w.distanceM ?? 0) / 1000;
    out[i].seconds += w.durationS;
    out[i].count += 1;
  }
  return out;
}

const SPORTS: Record<string, string> = {
  run: 'Löpning', trailrun: 'Terränglöpning', virtualrun: 'Löpning', ride: 'Cykling', virtualride: 'Cykling', gravelride: 'Cykling',
  mountainbikeride: 'MTB', ebikeride: 'Cykling', walk: 'Promenad', hike: 'Vandring', swim: 'Simning', weighttraining: 'Styrka',
  workout: 'Träning', yoga: 'Yoga', crossfit: 'Crossfit', rowing: 'Rodd', elliptical: 'Crosstrainer', alpineski: 'Utför',
  nordicski: 'Längdskidor', backcountryski: 'Skidor', iceskate: 'Skridsko', golf: 'Golf', tennis: 'Tennis', padel: 'Padel',
  running: 'Löpning', cycling: 'Cykling', walking: 'Promenad', swimming: 'Simning', hiking: 'Vandring',
  // Apple Hälsa (Health Auto Export skickar passen på telefonens språk)
  inomhusgång: 'Promenad', utomhusgång: 'Promenad', gång: 'Promenad', inomhuslöpning: 'Löpning', utomhuslöpning: 'Löpning', löpband: 'Löpning',
  utomhuscykling: 'Cykling', inomhuscykling: 'Cykling', traditionellstyrketräning: 'Styrka', funktionellstyrketräning: 'Styrka', styrketräning: 'Styrka',
  kärnträning: 'Styrka', övrigt: 'Träning', other: 'Träning', indoorwalk: 'Promenad', outdoorwalk: 'Promenad', indoorrun: 'Löpning', outdoorrun: 'Löpning',
  outdoorcycle: 'Cykling', indoorcycle: 'Cykling', traditionalstrengthtraining: 'Styrka', functionalstrengthtraining: 'Styrka', coretraining: 'Styrka',
  // Health Connect (Android, HC Webhook): exercise_type_… utan prefix
  biking: 'Cykling', bikingstationary: 'Cykling', runningtreadmill: 'Löpning', swimmingpool: 'Simning', swimmingopenwater: 'Simning',
  strengthtraining: 'Styrka', weightlifting: 'Styrka', calisthenics: 'Styrka', highintensityintervaltraining: 'Träning', otherworkout: 'Träning',
  pilates: 'Pilates', dancing: 'Dans', skiing: 'Skidor', snowboarding: 'Snowboard', rowingmachine: 'Rodd', stairclimbing: 'Trappor', badminton: 'Badminton',
};

/** Klockslag "07:12" (svensk tid). */
export const fmtClock = (t: number) =>
  new Intl.DateTimeFormat('sv-SE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Stockholm' }).format(t);

export type SportKind = 'run' | 'ride' | 'walk' | 'swim' | 'strength' | 'other';
/** Grov grupp för ikon och färg. */
export function sportKind(s: string): SportKind {
  const k = sportName(s);
  if (/löpning|terräng/i.test(k)) return 'run';
  if (/cykling|mtb|spinning/i.test(k)) return 'ride';
  if (/promenad|vandring/i.test(k)) return 'walk';
  if (/simning/i.test(k)) return 'swim';
  if (/styrka|crossfit|träning/i.test(k)) return 'strength';
  return 'other';
}

/** Svenskt namn på träningsform (Strava/Apple); okänd form visas som den är. */
export function sportName(s: string): string {
  const k = s.toLowerCase().replace(/[\s_-]/g, '');
  return SPORTS[k] ?? (s ? s.charAt(0).toUpperCase() + s.slice(1) : 'Träning');
}

/**
 * Samma pass kan komma från flera källor (Strava-pass finns ofta också i Apple Hälsa). Strava går före: ett pass från
 * Apple/Motra som startar inom 10 minuter från ett Strava-pass (och har samma träningsform eller grupp, eller någon saknar form
 * eller är allmän "Träning") släpps. Det som Strava saknar (kalorier, puls, sträcka, höjd) fylls i från det släppta passet.
 */
export function dedupeWorkouts(ws: Workout[]): Workout[] {
  const rank = (w: Workout) => (w.source === 'strava' ? 0 : w.source === 'motra' ? 1 : 2);
  const same = (a: Workout, b: Workout) => {
    if (!a.sport || !b.sport) return true;
    const x = sportName(a.sport), y = sportName(b.sport);
    if (x === y || x === 'Träning' || y === 'Träning') return true;
    const kx = sportKind(a.sport);
    return kx !== 'other' && kx === sportKind(b.sport);
  };
  const kept: Workout[] = [];
  for (const w of [...ws].sort((a, b) => rank(a) - rank(b))) {
    const t = Date.parse(w.startedAt);
    const k = kept.find((k) => Math.abs(Date.parse(k.startedAt) - t) <= 10 * 60_000 && same(k, w));
    if (!k) { kept.push({ ...w }); continue; }
    for (const f of ['calories', 'avgHr', 'maxHr', 'distanceM', 'elevationM'] as const) if ((k[f] == null || k[f] === 0) && w[f]) k[f] = w[f];
  }
  return kept.sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
}

// --- Läkemedel och tillskott (Apple Hälsa → Health Auto Export) ---
export type MedDose = { name: string; dose: number | null; unit: string; status: string; at: string; archived: boolean };
export type DoseState = 'taken' | 'skipped' | 'open';
/** Dosens status (Apple skickar den på telefonens språk): "Tagen"/"taken" = tagen, "Hoppad"/"skipped" = hoppad över, allt annat ("Ej interagerat", planerad) = öppen. */
export const doseState = (status: string): DoseState => {
  const s = status.trim().toLowerCase();
  return s === 'taken' || s === 'tagen' ? 'taken' : s.includes('skip') || s.startsWith('hopp') ? 'skipped' : 'open';
};
export type MedDot = 'ok' | 'part' | 'miss' | 'open' | 'none';
export type MedSummary = { name: string; label: string; today: MedDot; dots: MedDot[]; taken: number; planned: number };

const stockholmDay = (ms: number) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm' }).format(ms);

/** Sju dygn (äldst först, idag sist) per läkemedel: prick per dag + följsamhet "tagna/planerade" (kommande doser räknas inte). Arkiverade döljs. */
export function summarizeMeds(doses: MedDose[], now: number, days = 7): MedSummary[] {
  const keys = Array.from({ length: days }, (_, i) => stockholmDay(now - (days - 1 - i) * 86_400_000));
  const by = new Map<string, MedDose[]>();
  for (const d of doses) if (!d.archived) by.set(d.name, [...(by.get(d.name) ?? []), d]);
  const out: MedSummary[] = [];
  for (const [name, list] of by) {
    let taken = 0, planned = 0;
    const dots = keys.map((k, i): MedDot => {
      const day = list.filter((d) => stockholmDay(Date.parse(d.at)) === k);
      if (day.length === 0) return 'none';
      const done = day.filter((d) => doseState(d.status) === 'taken').length;
      const due = day.filter((d) => Date.parse(d.at) <= now || doseState(d.status) !== 'open').length;
      taken += done; planned += due;
      if (done === day.length) return 'ok';
      if (done > 0) return 'part';
      return i === days - 1 && due < day.length ? 'open' : 'miss';
    });
    const last = list.reduce((a, b) => (Date.parse(b.at) > Date.parse(a.at) ? b : a));
    const unit = last.unit === 'count' ? 'st' : last.unit;
    const label = last.dose != null && last.dose > 0 ? `${sv(last.dose, last.dose % 1 ? 1 : 0)} ${unit}`.trim() : unit;
    out.push({ name, label, today: dots[days - 1], dots, taken, planned });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'sv'));
}

/** Mått som växer under dygnet (summor och max): ett dygn som sparades före dygnets slut är en ögonblicksbild, inte dygnets värde. */
export const CUMULATIVE = new Set<string>(['steps', 'active_kcal', 'basal_kcal', 'distance_km', 'exercise_min', 'stand_h', 'flights', 'hr_avg', 'hr_max']);
/** Ögonblicksbild: sparades samma svenska dygn som värdet gäller (kan alltså ha ökat sedan). */
export const isSnapshot = (metric: string, p: Pt): boolean => CUMULATIVE.has(metric) && p.u !== undefined && stockholmDay(p.u) === stockholmDay(p.t);
/** Klockslag (svensk tid) för en sparning, t.ex. "14:42". */
export const clockSv = (ms: number): string => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', hour: '2-digit', minute: '2-digit' }).format(ms);

/** Diagram och snitt: dygnsvärden för idag tas bort (ofullständiga), liksom ögonblicksbilder av summamått (steg, energi m.m.) från tidigare dygn.
 *  Sömn undantas: nattens värde hör till dagens datum och är komplett. */
const KEEP_TODAY = new Set(['sleep_h', 'sleep_deep_h', 'sleep_rem_h', 'sleep_core_h', 'sleep_awake_h']);
export function withoutToday<T extends string>(daily: Record<T, Pt[]>, now: number): Record<T, Pt[]> {
  const today = stockholmDay(now);
  const out = {} as Record<T, Pt[]>;
  for (const k of Object.keys(daily) as T[]) out[k] = KEEP_TODAY.has(k) ? daily[k] : daily[k].filter((p) => stockholmDay(p.t) !== today && !isSnapshot(k, p));
  return out;
}

// --- Färskhet (läget "Nu"): hur gammalt det senaste värdet är, i timmar ---
export type Fresh = { hours: number; color: string; text: string };
/** Grönt under 2 tim, gult 2–5, orange 5–8, grått 8 tim och mer (ej aktuellt). */
export function freshness(asOf: number, now: number): Fresh {
  const hours = Math.max(0, (now - asOf) / 3_600_000);
  const color = hours < 2 ? '#4ADE80' : hours < 5 ? '#FACC15' : hours < 8 ? '#FF9A3C' : '#7C7C7C';
  const text = hours < 1 ? 'nyss' : hours < 24 ? `${Math.floor(hours)} tim sedan` : `${Math.floor(hours / 24)} d sedan`;
  return { hours, color, text };
}
export const FRESH_LEGEND: { color: string; text: string }[] = [
  { color: '#4ADE80', text: '< 2 tim' }, { color: '#FACC15', text: '2–5 tim' }, { color: '#FF9A3C', text: '5–8 tim' }, { color: '#7C7C7C', text: '8 tim +' },
];
/** Första ögonblicket efter svenskt dygn `day` (YYYY-MM-DD). */
const endOfDay = (day: string): number => [22, 23].map((h) => Date.parse(`${day}T${h}:00:00Z`)).find((ms) => stockholmDay(ms) !== day) ?? Date.parse(`${day}T23:00:00Z`);
/** Tidpunkten ett dygnsvärde gäller "per": sparades det samma dygn är det läget då (ögonblicksbild), annars dygnets slut. */
export const asOfDaily = (p: Pt): number => (p.u !== undefined && stockholmDay(p.u) === stockholmDay(p.t) ? p.u : endOfDay(stockholmDay(p.t)));
/** "idag kl 14:42", "igår kl 14:42" eller "12 dec kl 14:42". */
export function whenSv(ms: number, now: number): string {
  const d = stockholmDay(ms), today = stockholmDay(now);
  const word = d === today ? 'idag' : d === stockholmDay(now - 86_400_000) ? 'igår' : fmtDay(ms);
  return `${word} kl ${clockSv(ms)}`;
}

/** Trendriktning för pilen vid ett mått: snitt av periodens sista tredjedel mot första tredjedelen (jämnare än första mot sista värdet). Under sex punkter: första mot sista. */
export function trendDir(pts: Pt[], eps = 0): { dir: 'up' | 'down' | 'flat'; delta: number } | null {
  const c = clean(pts);
  if (c.length < 2) return null;
  const n = c.length >= 6 ? Math.floor(c.length / 3) : 1;
  const avg = (a: Pt[]) => a.reduce((x, p) => x + p.v, 0) / a.length;
  const delta = avg(c.slice(-n)) - avg(c.slice(0, n));
  return { dir: Math.abs(delta) <= eps ? 'flat' : delta > 0 ? 'up' : 'down', delta };
}

/** Sammanfattning av träningen i en period: antal pass, minuter per dygn (hela perioden, vilodagar räknas) och summa kcal. */
export function summarizeWorkouts(ws: Workout[], days: number): { count: number; minPerDay: number; kcal: number; km: number } {
  const sec = ws.reduce((a, w) => a + w.durationS, 0);
  return {
    count: ws.length, minPerDay: days > 0 ? sec / 60 / days : 0,
    kcal: ws.reduce((a, w) => a + (w.calories && w.calories >= 1 ? w.calories : 0), 0), km: ws.reduce((a, w) => a + (w.distanceM ?? 0), 0) / 1000,
  };
}

/** Dagens doser (svensk dag, ej arkiverade): tagna av planerade, t.ex. 4/9. */
export function medsToday(doses: MedDose[], now: number): { taken: number; planned: number } {
  const today = stockholmDay(now);
  const day = doses.filter((d) => !d.archived && stockholmDay(Date.parse(d.at)) === today);
  return { taken: day.filter((d) => doseState(d.status) === 'taken').length, planned: day.length };
}
