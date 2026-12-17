// Garmin Connect Personal API (https://developer.garmin.com/gc-developer-program/personal): ren logik utan nätverksberoenden
// utöver fetch (som kan bytas i test). Nyckeln byts mot en access-token (giltig i 24 h, ingen refresh-token), sedan GET mot
// https://personal.connectapi.garmin.com. Endpoints och fält är hämtade ur Garmins OpenAPI-specifikation.

export const GARMIN_BASE = 'https://personal.connectapi.garmin.com';
export const GARMIN_TOKEN_URL = `${GARMIN_BASE}/personalapitoken-service/personal-api/personal-api-key/token`;

/** Mätvärden som kan visas på kortet (id → rubrik). */
export const GARMIN_METRICS = {
  steps: 'Steg',
  sleep: 'Sömn',
  hr: 'Puls',
  bodybattery: 'Body Battery',
  stress: 'Stress',
  activity: 'Senaste aktivitet',
} as const;
export type GarminMetric = keyof typeof GARMIN_METRICS;
export const GARMIN_ALL = Object.keys(GARMIN_METRICS) as GarminMetric[];
/** Giltiga mätvärden ur en lista (okända tas bort); tom/saknad lista = alla. */
export const pickMetrics = (v: unknown): GarminMetric[] => {
  const l = Array.isArray(v) ? GARMIN_ALL.filter((m) => v.includes(m)) : [];
  return l.length ? l : GARMIN_ALL;
};

export type GarminData = {
  v: 1;
  /** Dagen (Stockholm, YYYY-MM-DD) som dagsvärdena gäller. */
  date: string;
  steps?: { n: number; goal?: number };
  hr?: { resting?: number; min?: number; max?: number };
  bodyBattery?: { now?: number; high?: number; low?: number; charged?: number; drained?: number };
  stress?: { avg?: number; max?: number };
  sleep?: { date: string; seconds: number; deep?: number; light?: number; rem?: number; awake?: number };
  activity?: { name: string; type?: string; start?: string; durationS?: number; distanceM?: number; calories?: number; avgHr?: number };
};

export type GarminErrorKind = 'invalid' | 'auth' | 'rate' | 'server' | 'network';
export class GarminError extends Error {
  kind: GarminErrorKind;
  status?: number;
  retryAfter?: number;
  constructor(kind: GarminErrorKind, message: string, status?: number, retryAfter?: number) {
    super(message);
    this.kind = kind; this.status = status; this.retryAfter = retryAfter;
  }
}

type Fetch = typeof fetch;
const TIMEOUT = 12_000;

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Datum (YYYY-MM-DD) i svensk tid, `back` dagar bakåt. */
export function sthlmDate(now: Date, back = 0): string {
  const d = new Date(now.getTime() - back * 86_400_000);
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** Tolkar svaret från token-anropet. Garmin dokumenterar inte formatet, så både JSON (access_token/accessToken/token) och ren text godtas. */
export function parseToken(body: string, now: Date): { token: string; exp: Date } {
  const t = body.trim();
  let token = '';
  let secs: number | undefined;
  try {
    const j = obj(JSON.parse(t));
    const c = j.access_token ?? j.accessToken ?? j.token;
    token = typeof c === 'string' ? c : '';
    secs = num(j.expires_in) ?? num(j.expiresIn);
  } catch {
    token = /^[\w.~+/=-]{20,}$/.test(t) ? t : '';
  }
  if (!token) throw new GarminError('server', 'Oväntat svar från Garmin vid tokenhämtning');
  // Garmin: 24 h. Räkna med en timme mindre om inget annat anges, förnya i god tid.
  return { token, exp: new Date(now.getTime() + (secs ? Math.min(secs, 86_400) : 82_800) * 1000) };
}

/** Kort, rensad text ur ett felsvar (högst 120 tecken) så att orsaken syns i Inställningar; nyckel och token tas bort. */
async function snippet(res: Response, secrets: string[]): Promise<string> {
  let t = (await res.text().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 120);
  for (const s of secrets) if (s) t = t.split(s).join('***');
  return t ? ` (${t})` : '';
}

async function fail(res: Response, what: string, secrets: string[] = []): Promise<never> {
  const ra = Number(res.headers.get('retry-after'));
  const retryAfter = Number.isFinite(ra) && ra > 0 ? ra : undefined;
  if (res.status === 429) throw new GarminError('rate', 'Garmin begränsar anropen just nu (429)', 429, retryAfter);
  if (res.status === 401) throw new GarminError('auth', `${what}: ej behörig (401)`, 401);
  if (res.status === 403) throw new GarminError('auth', `${what}: nekad (403)`, 403);
  throw new GarminError('server', `${what}: Garmin svarade ${res.status}${await snippet(res, secrets)}`, res.status, retryAfter);
}

async function call(f: Fetch, url: string, init: RequestInit): Promise<Response> {
  try {
    return await f(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT) });
  } catch {
    throw new GarminError('network', 'Kunde inte nå Garmin');
  }
}

/** Byter API-nyckeln mot en access-token. 400/401/403 = nyckeln är ogiltig eller har gått ut. */
export async function fetchToken(apiKey: string, now = new Date(), f: Fetch = fetch): Promise<{ token: string; exp: Date }> {
  const res = await call(f, GARMIN_TOKEN_URL, { method: 'POST', headers: { Authorization: `ApiKey ${apiKey}`, Accept: 'application/json' } });
  if (res.status === 400 || res.status === 401 || res.status === 403) throw new GarminError('invalid', `Garmin avvisade nyckeln (${res.status}). Skapa en ny i Garmin Connect.`, res.status);
  if (!res.ok) await fail(res, 'Token', [apiKey]);
  return parseToken(await res.text(), now);
}

async function getJson(f: Fetch, token: string, path: string, what: string): Promise<unknown> {
  const res = await call(f, `${GARMIN_BASE}${path}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
  if (res.status === 204 || res.status === 404) return null;
  if (!res.ok) await fail(res, what, [token]);
  try { return await res.json(); } catch { return null; }
}

// --- Tolkning (alla fält valfria; saknas ett fält utelämnas det) ---

export function parseSummary(j: unknown, want: Set<GarminMetric>): Pick<GarminData, 'steps' | 'hr' | 'bodyBattery' | 'stress'> {
  const o = obj(j);
  const out: Pick<GarminData, 'steps' | 'hr' | 'bodyBattery' | 'stress'> = {};
  const steps = num(o.totalSteps);
  if (want.has('steps') && steps !== undefined) out.steps = { n: steps, goal: num(o.dailyStepGoal) };
  if (want.has('hr')) {
    const hr = { resting: num(o.restingHeartRate), min: num(o.minHeartRate), max: num(o.maxHeartRate) };
    if (Object.values(hr).some((x) => x !== undefined)) out.hr = hr;
  }
  if (want.has('bodybattery')) {
    const b = { now: num(o.bodyBatteryMostRecentValue), high: num(o.bodyBatteryHighestValue), low: num(o.bodyBatteryLowestValue), charged: num(o.bodyBatteryChargedValue), drained: num(o.bodyBatteryDrainedValue) };
    if (Object.values(b).some((x) => x !== undefined)) out.bodyBattery = b;
  }
  if (want.has('stress')) {
    const s = { avg: num(o.averageStressLevel), max: num(o.maxStressLevel) };
    // Garmin ger -1/-2 när stress inte kunnat mätas.
    if (s.avg !== undefined && s.avg >= 0) out.stress = { avg: s.avg, max: s.max !== undefined && s.max >= 0 ? s.max : undefined };
  }
  return out;
}

/** Senaste natten (högst calendarDate) med någon sömntid. */
export function parseSleep(j: unknown): GarminData['sleep'] | undefined {
  const rows = (Array.isArray(j) ? j : []).map(obj).filter((r) => typeof r.calendarDate === 'string' && (num(r.sleepTimeSeconds) ?? 0) > 0);
  rows.sort((a, b) => String(b.calendarDate).localeCompare(String(a.calendarDate)));
  const r = rows[0];
  return r ? { date: String(r.calendarDate), seconds: num(r.sleepTimeSeconds)!, deep: num(r.deepSleepSeconds), light: num(r.lightSleepSeconds), rem: num(r.remSleepSeconds), awake: num(r.awakeSleepSeconds) } : undefined;
}

export function parseActivity(j: unknown): GarminData['activity'] | undefined {
  const r = obj((Array.isArray(j) ? j : [])[0]);
  const name = typeof r.activityName === 'string' ? r.activityName.trim() : '';
  if (!name && r.activityId === undefined) return undefined;
  const type = obj(r.activityType).typeKey;
  return {
    name: name || 'Aktivitet',
    type: typeof type === 'string' ? type : undefined,
    start: typeof r.startTimeLocal === 'string' ? r.startTimeLocal : undefined,
    durationS: num(r.duration),
    distanceM: num(r.distance),
    calories: num(r.calories),
    avgHr: num(r.averageHR),
  };
}

/** Hämtar valda mätvärden: bara de anrop som behövs (dagssammanfattning, sömn, senaste aktivitet). */
export async function fetchGarmin(token: string, metrics: GarminMetric[], now = new Date(), f: Fetch = fetch): Promise<GarminData> {
  const want = new Set(metrics);
  const today = sthlmDate(now);
  const data: GarminData = { v: 1, date: today };
  const jobs: Promise<void>[] = [];
  if (['steps', 'hr', 'bodybattery', 'stress'].some((m) => want.has(m as GarminMetric))) {
    jobs.push(getJson(f, token, `/usersummary-service/usersummary/daily?calendarDate=${today}`, 'Dagssammanfattning').then((j) => { Object.assign(data, parseSummary(j, want)); }));
  }
  if (want.has('sleep')) {
    jobs.push(getJson(f, token, `/sleep-service/sleep/dailySleepSummariesByDate?startDate=${sthlmDate(now, 3)}&endDate=${today}`, 'Sömn').then((j) => { const s = parseSleep(j); if (s) data.sleep = s; }));
  }
  if (want.has('activity')) {
    jobs.push(getJson(f, token, '/activitylist-service/activities/search/activities?start=0&limit=1', 'Aktivitet').then((j) => { const a = parseActivity(j); if (a) data.activity = a; }));
  }
  await Promise.all(jobs);
  return data;
}

export type SyncInput = { key: string; token?: string | null; tokenExp?: Date | null; metrics: string[] };
export type SyncResult = { status: 'ok' | 'error' | 'invalid'; error?: string; token?: string; tokenExp?: Date; data?: GarminData; retryAfter?: number };

/**
 * Ett helt varv: skaffa token vid behov (ingen eller snart utgången), hämta data, och vid 401 en gång med ny token.
 * Fel blir en status (ok/error/invalid) med kort svensk text utan nyckel eller token.
 */
export async function syncGarmin(input: SyncInput, now = new Date(), f: Fetch = fetch): Promise<SyncResult> {
  const metrics = pickMetrics(input.metrics);
  let token = input.token ?? null;
  let exp = input.tokenExp ?? null;
  let fresh = false;
  const renew = async () => { const t = await fetchToken(input.key, now, f); token = t.token; exp = t.exp; fresh = true; };
  try {
    if (!token || !exp || exp.getTime() - now.getTime() < 10 * 60_000) await renew();
    let data: GarminData;
    try {
      data = await fetchGarmin(token!, metrics, now, f);
    } catch (e) {
      if (!(e instanceof GarminError) || e.kind !== 'auth' || fresh) throw e;
      await renew();
      data = await fetchGarmin(token!, metrics, now, f);
    }
    return { status: 'ok', token: fresh ? token! : undefined, tokenExp: fresh ? exp! : undefined, data };
  } catch (e) {
    if (e instanceof GarminError) {
      if (e.kind === 'invalid') return { status: 'invalid', error: e.message };
      // 401/403 på data trots ny token: nyckeln saknar åtkomst.
      if (e.kind === 'auth' && fresh) return { status: 'invalid', error: 'Garmin nekar åtkomst med den här nyckeln. Skapa en ny i Garmin Connect.' };
      return { status: 'error', error: e.message, retryAfter: e.retryAfter, token: fresh && token ? token : undefined, tokenExp: fresh && exp ? exp : undefined };
    }
    return { status: 'error', error: 'Oväntat fel vid hämtning från Garmin' };
  }
}
