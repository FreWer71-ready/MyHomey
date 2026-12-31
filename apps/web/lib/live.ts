// Vilka ändringar i capability_state som ska hämta om sidan, och när. Ren logik (testas i live.test.ts); används av LiveRefresh.
// Varje omhämtning (router.refresh) tömmer klientens sidcache, så att nästa sidhopp måste vänta på servern. Därför bara när något syns.

/** Ändras ofta utan att något syns: Life360:s bekräftelser, signalstyrka, knappar, ljusstripsens interna värden, vågens mått (Hälsa hämtar själv). */
const SILENT = /^(life360_(last_update|gps_age|gps_update|stay|distance|accuracy|data_status)|rssi|deviceGen1|speaker_(prev|next)|button\..*|nh_measure_.*|(lightDiyScenes|musicMode|snapshots|segmentControlColor|segmentControlBright)\..*)$/;
/** Mätvärden som glider: räcker att visa en gång i minuten. Lampor, dörrar, rörelse, närvaro m.m. visas inom 3 s. */
const SLOW = /^(measure_|meter_|light_)/;

export const FAST_MS = 3_000;
export const SLOW_MS = 60_000;
/** Ur minnet äldre än så här: Pendling (avgångar) visas direkt men hämtas om i bakgrunden. */
export const TIMED_MS = 30_000;
/** Samma tid som staleTimes.dynamic i next.config.ts. */
export const CACHE_MS = 180_000;

/** Hur länge en omhämtning får vänta efter en ändring av värdet, eller null när den inte ska ge någon. */
export function refreshDelay(cap: string): number | null {
  return SILENT.test(cap) ? null : SLOW.test(cap) ? SLOW_MS : FAST_MS;
}

/** Sidor som visar hemmets värden just nu. Övriga (Väder, Kalender, Historik, Hälsa, Pendling …) hämtas inte om av en lampa. */
const LIVE = ['/favoriter', '/lampor', '/temperatur', '/dorrar', '/larm', '/energi', '/rum', '/hitta'];
export const isLive = (path: string) => path === '/' || LIVE.some((p) => path === p || path.startsWith(`${p}/`));

/**
 * Ska sidan hämtas om när man kommer till den? `fetchedAt` = när den senast hämtades (null = inte i minnet, hämtas ändå nu),
 * `changedAt` = senaste ändringen i hemmet av något som ska synas snabbt (lampor, dörrar, närvaro). Temperatur och liknande får vara
 * SLOW_MS gamla, annars skulle varje återbesök tömma minnet.
 */
export function refreshOnArrival(path: string, fetchedAt: number | null, changedAt: number, now: number): boolean {
  if (fetchedAt === null || now - fetchedAt >= CACHE_MS) return false;
  if (isLive(path) && (changedAt > fetchedAt || now - fetchedAt > SLOW_MS)) return true;
  return path === '/pendling' && now - fetchedAt > TIMED_MS;
}
