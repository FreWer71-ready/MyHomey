// Hälsosidan (/halsa): ren logik för trender, kurvor och formatering. Testad i health.test.ts.

export type Pt = { t: number; v: number };
export type Range = 7 | 30 | 90 | 365;

export const RANGES: { d: Range; label: string }[] = [
  { d: 7, label: '7 d' },
  { d: 30, label: '30 d' },
  { d: 90, label: '90 d' },
  { d: 365, label: '1 år' },
];

export function parseRange(s: string | undefined): Range {
  const n = Number(s);
  return n === 7 || n === 30 || n === 90 || n === 365 ? n : 30;
}

const DAY = 86_400_000;
const byTime = (a: Pt, b: Pt) => a.t - b.t;

/** Punkter i tidsordning, utan ogiltiga värden. */
export const clean = (pts: Pt[]): Pt[] => pts.filter((p) => Number.isFinite(p.t) && Number.isFinite(p.v)).sort(byTime);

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
 * Apple/Motra som startar inom 10 minuter från ett Strava-pass (och har samma träningsform, eller någon saknar form) släpps.
 */
export function dedupeWorkouts(ws: Workout[]): Workout[] {
  const rank = (w: Workout) => (w.source === 'strava' ? 0 : w.source === 'motra' ? 1 : 2);
  const kept: Workout[] = [];
  for (const w of [...ws].sort((a, b) => rank(a) - rank(b))) {
    const t = Date.parse(w.startedAt);
    const dup = kept.some((k) => Math.abs(Date.parse(k.startedAt) - t) <= 10 * 60_000 && (!k.sport || !w.sport || sportName(k.sport) === sportName(w.sport)));
    if (!dup) kept.push(w);
  }
  return kept.sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
}
