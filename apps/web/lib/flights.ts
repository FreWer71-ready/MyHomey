// Flyghistorik: flyg ur kalendern (bokningar med flygnummer) och ur positionen (stort hopp mellan två positioner),
// statistik och EU261-ersättning. Ren logik, testad.
import { AIRPORTS, EU, byCity, byCode, nearestAirport, type Airport } from './airports.ts';
import type { Pos } from './onboard.ts';
import { km, type LatLon } from './trip.ts';

const MIN = 60_000, H = 3600_000;

export type FlightSource = 'calendar' | 'position' | 'user';
export type Flight = {
  id: string; no: string | null; dep: number; arr: number; from: string | null; to: string | null; km: number;
  source: FlightSource; delay: number | null; canceled: boolean; settled: boolean;
};
/** Ett hittat flyg innan det sparats. */
export type FlightCand = { no: string | null; dep: number; arr: number; from: string | null; to: string | null; km: number; source: FlightSource };

/** Flygets längd i km: fågelvägen mellan flygplatserna. */
export const routeKm = (a: Airport | null, b: Airport | null, fa?: LatLon, fb?: LatLon) => {
  const x = a?.at ?? fa, y = b?.at ?? fb;
  return x && y ? Math.round(km(x, y)) : 0;
};

/** Minsta hopp som räknas som flyg och lägsta snittfart (tåg och bil kommer aldrig upp i den). */
export const JUMP_KM = 150, JUMP_KMH = 250;

/**
 * Flyg ur positionerna: två positioner efter varandra (samma källa) minst 150 km isär med en snittfart över 250 km/h
 * och högst 24 h emellan. Positionen före och efter hoppet ska hänga ihop med sina grannar (annars ett enstaka felvärde).
 * Avgång = sista positionen före, ankomst = första efter (båda ungefärliga). Flygplatserna: närmaste inom 60 km, annars 150 km.
 */
export function detectFlights(pos: Pos[]): FlightCand[] {
  const out: FlightCand[] = [];
  for (const src of ['watch', 'life360'] as const) {
    const ps = pos.filter((p) => p.src === src).sort((a, b) => a.ts - b.ts);
    for (let i = 1; i < ps.length; i++) {
      const a = ps[i - 1], b = ps[i], d = km(a.at, b.at), h = (b.ts - a.ts) / H;
      if (d < JUMP_KM || h <= 0 || h > 24 || d / h < JUMP_KMH) continue;
      const c = ps[i + 1];
      if (c && c.ts - b.ts < 2 * H && km(c.at, b.at) > 100) continue;
      const z = ps[i - 2];
      if (z && a.ts - z.ts < 2 * H && km(z.at, b.at) < 100) continue; // a var ett felvärde
      const fa = nearestAirport(a.at) ?? nearestAirport(a.at, 150), fb = nearestAirport(b.at) ?? nearestAirport(b.at, 150);
      if (fa && fb && fa.code === fb.code) continue;
      const cand = { no: null, dep: a.ts, arr: b.ts, from: fa?.code ?? null, to: fb?.code ?? null, km: routeKm(fa, fb, a.at, b.at), source: 'position' as const };
      if (!out.some((o) => sameFlight(o, cand))) out.push(cand);
    }
  }
  return out.sort((a, b) => a.dep - b.dep);
}

const CONTEXT = /\b(flyg|flight|flug|vol|fly)\b|✈/i;
const FLIGHT_NO = /\b((?=[A-Z0-9]{2}\b|[A-Z0-9]{2}\s?\d)(?:[A-Z]{2}|[A-Z]\d|\d[A-Z]))\s?(\d{1,4})\b/;
const PAIR = /\b([A-Z]{3})\s*(?:-|–|—|→|>|to|till)\s*([A-Z]{3})\b/;
const TO_CITY = /\b(?:to|till|nach|à|naar)\s+([^(),\n·|]+)/i;

const codeIn = (s: string) => {
  for (const m of s.matchAll(/\b([A-Z]{3})\b/g)) { const a = byCode(m[1]); if (a) return a; }
  return null;
};
const cityIn = (s: string) => {
  for (const part of s.split(/[,(·|\-–]/)) {
    const words = part.trim().split(/\s+/);
    for (let n = Math.min(3, words.length); n > 0; n--) for (let i = 0; i + n <= words.length; i++) {
      const a = byCity(words.slice(i, i + n).join(' '));
      if (a) return a;
    }
  }
  return null;
};

/**
 * Flyg ur en kalenderhändelse ("Flyg till Köpenhamn (SK 1417)", "Flight to Copenhagen (SK 1417)", "ARN–CPH SK1417"),
 * med platsen som avreseort ("Stockholm ARN", "Arlanda"). Kräver ett flygord eller ett par flygplatskoder, och flygnummer eller mål.
 */
export function parseFlightEvent(ev: { title: string; location: string | null; start: number | null; end: number | null }): FlightCand | null {
  if (ev.start == null) return null;
  const text = `${ev.title} ${ev.location ?? ''}`;
  const pair = ev.title.match(PAIR);
  const pa = pair ? [byCode(pair[1]), byCode(pair[2])] : null;
  const isPair = !!(pa?.[0] && pa[1]);
  if (!CONTEXT.test(text) && !isPair) return null;
  const m = text.match(FLIGHT_NO);
  const no = m && /[A-Z]/.test(m[1]) ? `${m[1]}${m[2]}` : null;
  let to: Airport | null = isPair ? pa![1] : null, from: Airport | null = isPair ? pa![0] : null;
  if (!to) { const c = ev.title.match(TO_CITY); to = c ? cityIn(c[1]) ?? codeIn(c[1]) : null; }
  if (!from && ev.location) from = codeIn(ev.location) ?? cityIn(ev.location);
  if (from && to && from.code === to.code) from = null;
  if (!no && !to) return null;
  const end = ev.end != null && ev.end > ev.start ? ev.end : ev.start + 2 * H;
  return { no, dep: ev.start, arr: end, from: from?.code ?? null, to: to?.code ?? null, km: routeKm(from, to), source: 'calendar' };
}

/** Samma flyg: avgång inom 3 h och inga motstridiga flygplatser. */
export function sameFlight(a: { dep: number; from: string | null; to: string | null }, b: { dep: number; from: string | null; to: string | null }) {
  if (Math.abs(a.dep - b.dep) > 3 * H) return false;
  const clash = (x: string | null, y: string | null) => !!x && !!y && x !== y;
  return !clash(a.from, b.from) && !clash(a.to, b.to);
}

/**
 * Slår ihop ett hittat flyg med ett sparat: kalendern vet flygnummer och tider, positionen bara ungefär.
 * Ger fälten som ska uppdateras, eller null om inget nytt.
 */
export function mergeFlight(old: FlightCand, cand: FlightCand): Partial<FlightCand> | null {
  if (cand.source === 'position' && old.source !== 'position') {
    const up: Partial<FlightCand> = {};
    if (!old.from && cand.from) up.from = cand.from;
    if (!old.to && cand.to) up.to = cand.to;
    if (!old.km && cand.km) up.km = cand.km;
    return Object.keys(up).length ? up : null;
  }
  if (cand.source === 'calendar' && old.source === 'position') {
    const from = cand.from ?? old.from, to = cand.to ?? old.to;
    return { no: cand.no ?? old.no, dep: cand.dep, arr: cand.arr, from, to, km: cand.km || old.km, source: 'calendar' };
  }
  return null;
}

/** EU261: 3 h eller mer sent framme (eller inställt) ger 250 € (högst 1 500 km), 400 € (inom EU eller högst 3 500 km), annars 600 €. */
export const EU_DELAY_MIN = 180;
export function eu261(f: { km: number; delay: number | null; canceled: boolean; from: string | null; to: string | null }): number | null {
  if (!(f.canceled || (f.delay ?? 0) >= EU_DELAY_MIN)) return null;
  const cc = (c: string | null) => (c ? byCode(c)?.cc ?? null : null);
  const a = cc(f.from), b = cc(f.to);
  // Gäller flyg från EU (och till EU med EU-bolag, som vi inte vet): kräver att någon ände är inom EU.
  if (!(a && EU.has(a)) && !(b && EU.has(b))) return null;
  if (f.km <= 1500) return 250;
  if ((a && EU.has(a) && b && EU.has(b)) || f.km <= 3500) return 400;
  return 600;
}

/** Ungefärliga utsläpp per personkilometer (kg CO₂, utan höghöjdseffekt). */
export const CO2_KG_PER_KM = 0.15;
/** Försenat = 15 min eller mer (luftfartens vanliga gräns). */
export const LATE_MIN = 15;

export function flightStats(flights: Flight[]) {
  const ok = flights.filter((f) => !f.canceled);
  const known = ok.filter((f) => f.delay != null);
  const claims = flights.map(eu261).filter((x): x is number => x != null);
  const codes = new Set(flights.flatMap((f) => [f.from, f.to]).filter((c): c is string => !!c));
  const countries = new Set([...codes].map((c) => byCode(c)?.cc).filter(Boolean));
  return {
    flights: ok.length,
    km: Math.round(ok.reduce((s, f) => s + f.km, 0)),
    airMin: Math.round(ok.reduce((s, f) => s + Math.max(0, f.arr - f.dep), 0) / MIN),
    co2: Math.round(ok.reduce((s, f) => s + f.km, 0) * CO2_KG_PER_KM),
    known: known.length,
    late: known.filter((f) => f.delay! >= LATE_MIN).length,
    avgDelay: known.length ? known.reduce((s, f) => s + f.delay!, 0) / known.length : null,
    canceled: flights.filter((f) => f.canceled).length,
    airports: codes.size,
    countries: countries.size,
    eu261: claims.reduce((s, x) => s + x, 0),
    eu261n: claims.length,
  };
}

/** Swedavias flygplatser (bara dessa har flyginformation hos Swedavia). */
export const SWEDAVIA = new Set(['ARN', 'BMA', 'GOT', 'MMX', 'LLA', 'UME', 'OSD', 'KRN', 'VBY', 'RNB']);

/** Var förseningen kan läsas: ankomsten om den är på en Swedavia-flygplats (EU261 räknas på ankomsten), annars avgången. */
export function swedaviaLookup(f: { from: string | null; to: string | null; no: string | null }): { airport: string; kind: 'arrivals' | 'departures' } | null {
  if (!f.no) return null;
  if (f.to && SWEDAVIA.has(f.to)) return { airport: f.to, kind: 'arrivals' };
  if (f.from && SWEDAVIA.has(f.from)) return { airport: f.from, kind: 'departures' };
  return null;
}

export const airportName = (code: string | null) => (code ? AIRPORTS.find((a) => a.code === code)?.name ?? code : 'Okänd');
