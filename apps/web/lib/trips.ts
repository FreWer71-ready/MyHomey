// Tågresor jag varit på: statistik (resor, mil, förseningar) och ersättningslista. Ren logik (testas i trips.test.ts);
// hämtning och sparande i trips-source.ts.
import { station, type Train } from './commute.ts';

/** Spårvägen Eskilstuna C – Stockholm C i km. */
export const ROUTE_KM = 109;
/** Försenad från och med så här många minuters ankomstförsening. */
export const DELAYED_MIN = 5;
/** Ersättning kan begäras från och med så här många minuters ankomstförsening. */
export const CLAIM_MIN = 20;

export type Claim = 'none' | 'sent' | 'paid' | 'rejected';
export const CLAIMS: Claim[] = ['none', 'sent', 'paid', 'rejected'];
export const CLAIM_LABEL: Record<Claim, string> = { none: 'Ej begärd', sent: 'Begärd', paid: 'Utbetald', rejected: 'Avslagen' };

export type Trip = {
  ident: string; dep: number; arr: number; from: string; to: string; product: string | null; km: number;
  actualArr: number | null; delayMin: number | null; canceled: boolean; settled: boolean; claim: Claim;
  /** Hur resan hittades: bekräftad av användaren, tågets GPS eller gissad ur positionen. */ source?: TripSource;
  /** Dörr till dörr i minuter (lämnade hemmet/jobbet till framme), mätt ur positionshistoriken; null om okänt. */ doorMin?: number | null;
  /** Inte avstämd än: aktuell försening och beräknad ankomst ur trafikläget (`withLive`). */ live?: { delay: number; canceled: boolean; arrEst: number };
};
export type TripSource = 'user' | 'gps' | 'guess';
type Row = {
  ident: string; dep: string; arr: string; from_sig: string; to_sig: string; product: string | null; km: number | string;
  actual_arr: string | null; delay_min: number | null; canceled: boolean; settled: boolean; claim: string; source?: string;
  door_from?: string | null; door_to?: string | null;
};
export const fromRow = (r: Row): Trip => ({
  ident: r.ident, dep: Date.parse(r.dep), arr: Date.parse(r.arr), from: r.from_sig, to: r.to_sig, product: r.product, km: Number(r.km),
  actualArr: r.actual_arr ? Date.parse(r.actual_arr) : null, delayMin: r.delay_min, canceled: r.canceled, settled: r.settled,
  claim: (CLAIMS as string[]).includes(r.claim) ? (r.claim as Claim) : 'none',
  source: r.source === 'gps' || r.source === 'guess' ? r.source : 'user',
  doorMin: r.door_from && r.door_to ? Math.round((Date.parse(r.door_to) - Date.parse(r.door_from)) / 60_000) : null,
});

export type Ann = { LocationSignature: string; ActivityType?: string; Canceled?: boolean; AdvertisedTimeAtLocation?: string; TimeAtLocation?: string };

/** Utfallet ur tågets passager: faktisk ankomst vid slutstationen (närmast planerad tid, högst 10 min ifrån) eller inställt. Null om det inte är känt än. */
/** "Kristianstad C", "Kristianstad Centralstation" och "Kristianstad" blir samma nyckel. */
const stationKey = (n: string) => n.toLowerCase().replace(/\s+(c|central|centralstation|station)$/, '').trim();

/**
 * Faktisk ankomst vid slutstationen, närmast planerad tid. `toSig` är Trafikverkets signatur (pendlingen) eller stationens
 * namn (Dagens resa, ur ResRobot): namnet slås upp i `names` (signatur → namn ur trafik-funktionen). Hittas ingen station
 * används ankomsten med exakt den planerade tiden (samma tåg, samma minut).
 */
export function outcome(anns: Ann[], toSig: string, plannedArr: number, names: Record<string, string> = {}): { actualArr: number | null; canceled: boolean } | null {
  const diff = (a: Ann) => Math.abs(Date.parse(a.AdvertisedTimeAtLocation ?? '') - plannedArr);
  const sigs = new Set([toSig, ...Object.entries(names).filter(([, n]) => stationKey(n) === stationKey(toSig)).map(([sig]) => sig)]);
  const arrivals = anns.filter((x) => x.ActivityType === 'Ankomst' && x.AdvertisedTimeAtLocation);
  const at = arrivals.filter((x) => sigs.has(x.LocationSignature) && diff(x) <= 10 * 60_000);
  const a = (at.length ? at : arrivals.filter((x) => diff(x) < 60_000)).sort((x, y) => diff(x) - diff(y))[0];
  if (!a) return abroad(anns, toSig, plannedArr);
  if (a.Canceled) return { actualArr: null, canceled: true };
  return a.TimeAtLocation ? { actualArr: Date.parse(a.TimeAtLocation), canceled: false } : null;
}

/**
 * Slutstation utomlands (ResRobot-namn som "Köpenhamn H (Danmark)") finns inte hos Trafikverket. Då uppskattas ankomsten med
 * förseningen vid sista rapporterade punkten i Sverige (högst 60 min före planerad ankomst), t.ex. Peberholm på Öresundsbron.
 */
function abroad(anns: Ann[], toSig: string, plannedArr: number): { actualArr: number | null; canceled: boolean } | null {
  const land = toSig.match(/\(([^)]+)\)\s*$/)?.[1];
  if (!land || /^sverige$/i.test(land)) return null;
  const adv = (x: Ann) => Date.parse(x.AdvertisedTimeAtLocation ?? '');
  const last = anns.filter((x) => x.TimeAtLocation && adv(x) <= plannedArr && plannedArr - adv(x) <= 60 * 60_000)
    .sort((x, y) => adv(y) - adv(x))[0];
  if (!last) return null;
  return { actualArr: plannedArr + Math.max(0, Date.parse(last.TimeAtLocation!) - adv(last)), canceled: false };
}

/** Ankomstförsening i hela minuter (aldrig negativ). */
export const delayOf = (planned: number, actual: number) => Math.max(0, Math.round((actual - planned) / 60_000));

/** Resa att begära ersättning för: försenad {CLAIM_MIN} min eller mer vid ankomst. */
export const claimable = (t: Trip) => !t.canceled && (t.delayMin ?? 0) >= CLAIM_MIN;

/** Avslutat ärende: utbetald eller avslagen ersättning. Döljs i listan (kan visas igen under "Avslutade"). */
export const claimDone = (t: Trip) => t.claim === 'paid' || t.claim === 'rejected';

/** Pendlingen: Eskilstuna C ↔ Stockholm C (Trafikverkets signaturer). */
export const isCommute = (t: Pick<Trip, 'from' | 'to'>) => ['Et', 'Cst'].includes(t.from) && ['Et', 'Cst'].includes(t.to) && t.from !== t.to;

/** Spåret är längre än fågelvägen: ungefär 20 % (Eskilstuna–Stockholm 89 km fågelväg, 109 km spår). */
export const RAIL_FACTOR = 1.2;

export function stats(trips: Trip[]) {
  const ran = trips.filter((t) => !t.canceled);
  const delays = ran.flatMap((t) => (t.delayMin == null ? [] : [t.delayMin]));
  const total = delays.reduce((a, b) => a + b, 0);
  const km = ran.reduce((a, t) => a + t.km, 0);
  const commute = ran.filter(isCommute);
  const commuteKm = commute.reduce((a, t) => a + t.km, 0);
  return {
    trips: trips.length, canceled: trips.length - ran.length, km, mil: km / 10,
    commuteTrips: trips.filter(isCommute).length, commuteKm, commuteMil: commuteKm / 10,
    known: delays.length, avg: delays.length ? total / delays.length : 0, total,
    onTime: delays.filter((d) => d < DELAYED_MIN).length,
    late: delays.filter((d) => d >= DELAYED_MIN && d < CLAIM_MIN).length,
    claimable: delays.filter((d) => d >= CLAIM_MIN).length,
    // Dörr till dörr (bara mätta pendlingsresor): snitt totalt och per riktning.
    ...doorStats(ran),
  };
}

const hm = (ms: number) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ms);
const ymd = (ms: number) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms);

/** Underlag att klistra in i ersättningsformuläret. */
export function claimText(t: Trip, ticket?: Ticket): string {
  const rows = [
    `Ersättning för försenat tåg`,
    `Tåg: ${t.product ?? 'Tåg'} ${t.ident}, ${station(t.from)} – ${station(t.to)}`,
    `Datum: ${ymd(t.dep)}`,
    `Tåget kördes av: ${OPERATORS[claimAt(t)].name} (ansökan till ${OPERATORS[claimAt(t)].where})`,
    `Planerad avgång: ${hm(t.dep)}, planerad ankomst: ${hm(t.arr)}`,
  ];
  if (t.actualArr != null) rows.push(`Faktisk ankomst: ${hm(t.actualArr)} (${t.delayMin ?? delayOf(t.arr, t.actualArr)} min försenad)`);
  if (ticket) {
    const c = compensation(t, ticket);
    rows.push(`Biljett: ${MOVINGO_LABEL[ticket.type]}`);
    if (c.pct) rows.push(`Ersättning: ${c.pct} % av snittpriset per resa${c.kr != null ? ` (ca ${c.kr} kr)` : ''}`);
  }
  return rows.join('\n');
}

// ---- Ersättning enligt Mälardalstrafik (malardalstrafik.se, "Ersättning vid försening", uppdaterad 27 okt 2026) ----

/** Ansökan för resa med Mälartåg. */
export const CLAIM_URL = 'https://www.malardalstrafik.se/kundservice/ansoek-om-ersaettning-vid-foersening/';
/** Reglerna i sin helhet. */
export const RULES_URL = 'https://www.malardalstrafik.se/kundservice/ersaettning-vid-foersening/';

/** Movingo (förstärkta rättigheter, oavsett tågets sträcka): andel av snittpriset per resa efter ankomstförsening. */
export const compPct = (delayMin: number) => (delayMin >= 60 ? 100 : delayMin >= 40 ? 75 : delayMin >= CLAIM_MIN ? 50 : 0);

/** Resdagar som Movingo-priset delas med (biljett köpt från och med 8 januari). */
export const MOVINGO_DAYS = { '5/30': 10, '30': 30, '90': 90, 'år': 365 } as const;
export type MovingoType = keyof typeof MOVINGO_DAYS;
export const MOVINGO_LABEL: Record<MovingoType, string> = { '5/30': 'Movingo 5/30', '30': 'Movingo 30 dagar', '90': 'Movingo 90 dagar', 'år': 'Movingo år' };
export const isMovingo = (v: string | undefined): v is MovingoType => !!v && v in MOVINGO_DAYS;

/** Biljetten (MOVINGO_TYPE, MOVINGO_PRICE i kr); pris saknas → bara procent. */
export type Ticket = { type: MovingoType; price: number | null };

/**
 * Vem som kört tåget avgör var man ansöker (Mälardalstrafik, "Var du ansöker om ersättning", hämtat 2026-11-25):
 * Mälartåg → Mälardalstrafik. Movingo på SJ:s avgångar (SJ Regional, Snabbtåg/X 2000 m.fl.) → SJ Kundservice.
 * Movingo på Tåg i Bergslagen → Länstrafiken Örebro eller VL (efter vilket län resan startar i).
 * Mälardalstrafik betalar bara när ett Mälartåg är försenat.
 */
export type Operator = 'mt' | 'sj' | 'tib';
export function claimAt(t: Trip): Operator {
  const p = t.product ?? '';
  if (/\bSJ\b|snabbtåg|x ?2000|intercity|nattåg|euronight/i.test(p)) return 'sj';
  if (/tåg i bergslagen|\bTiB\b/i.test(p)) return 'tib';
  return 'mt';
}

/** SJ: Movingo-ersättning och ansökan (sidorna finns i sj.se:s sitemap, hämtat 2026-11-25). */
export const SJ_CLAIM_URL = 'https://www.sj.se/kundservice/fragor-och-svar/348/hur-ansoker-jag-om-ersattning-vid-forsening';
export const SJ_MOVINGO_URL = 'https://www.sj.se/kundservice/fragor-och-svar/224/movingo---ersattning-vid-forsening';
export const SJ_RIGHTS_URL = 'https://www.sj.se/om-sj/regler-och-villkor/rattigheter-vid-forsening';

/** Var och hur man ansöker per bolag. claimUrl saknas när ansökan går till ett annat län beroende på resan. */
export const OPERATORS: Record<Operator, { name: string; where: string; claimUrl: string | null; rulesUrl: string }> = {
  mt: { name: 'Mälartåg', where: 'Mälardalstrafik', claimUrl: CLAIM_URL, rulesUrl: RULES_URL },
  sj: { name: 'SJ', where: 'SJ Kundservice', claimUrl: SJ_CLAIM_URL, rulesUrl: SJ_MOVINGO_URL },
  tib: { name: 'Tåg i Bergslagen', where: 'Länstrafiken Örebro eller VL (efter län där resan startar)', claimUrl: null, rulesUrl: RULES_URL },
};

/** Ersättningen för en resa: andel av snittpriset och belopp (kr, avrundat) om priset är känt. */
export function compensation(t: Trip, ticket: Ticket): { pct: number; kr: number | null } {
  const pct = compPct(t.delayMin ?? 0);
  const kr = ticket.price != null && pct > 0 ? Math.round((ticket.price / MOVINGO_DAYS[ticket.type]) * (pct / 100)) : null;
  return { pct, kr };
}

/**
 * Resor som inte är avstämda (pågår eller väntar på Trafikverket) får aktuell försening och beräknad ankomst
 * ur pendlingens tåg (samma tågnummer, avgång inom 30 min). Övriga lämnas orörda.
 */
export function withLive(trips: Trip[], trains: Train[]): Trip[] {
  return trips.map((t) => {
    if (t.settled) return t;
    const m = trains.find((x) => x.ident === t.ident && Math.abs(x.dep - t.dep) < 30 * 60_000);
    if (!m) return t;
    const delay = Math.max(0, m.delay);
    return { ...t, live: { delay, canceled: m.canceled, arrEst: t.arr + delay * 60_000 } };
  });
}

const RANK: Record<TripSource, number> = { user: 0, gps: 1, guess: 2 };
/** Minsta tid efter ankomst innan man kan åka samma sträcka igen (man måste ta sig tillbaka först). */
export const SAME_DIR_GAP_MIN = 60;

/**
 * Tar bort omöjliga resor: två tåg i samma riktning efter varandra (nästa avgår före förra ankomsten
 * + `SAME_DIR_GAP_MIN`) kan inte båda stämma. Kvar blir den säkraste (bekräftad före GPS före gissad),
 * vid lika den tidigare. Ordningen i listan behålls.
 */
export function plausibleTrips<T extends Pick<Trip, 'dep' | 'arr' | 'from' | 'to' | 'source'>>(trips: T[]): T[] {
  const drop = new Set<T>();
  let prev: T | null = null;
  for (const t of [...trips].sort((a, b) => a.dep - b.dep)) {
    if (prev && prev.from === t.from && prev.to === t.to && t.dep < prev.arr + SAME_DIR_GAP_MIN * 60_000) {
      const better = RANK[t.source ?? 'user'] < RANK[prev.source ?? 'user'];
      if (better) { drop.add(prev); prev = t; } else drop.add(t);
      continue;
    }
    prev = t;
  }
  return trips.filter((t) => !drop.has(t));
}

const avgOf = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
/** Dörr till dörr: antal mätta resor och snitt i minuter, totalt, till jobbet (från Eskilstuna) och hem. */
export function doorStats(trips: Trip[]) {
  const m = trips.filter((t) => t.doorMin != null && isCommute(t));
  const out = m.filter((t) => t.from === 'Et').map((t) => t.doorMin!), home = m.filter((t) => t.from !== 'Et').map((t) => t.doorMin!);
  return { doorKnown: m.length, doorAvg: avgOf([...out, ...home]), doorOut: avgOf(out), doorHome: avgOf(home) };
}
