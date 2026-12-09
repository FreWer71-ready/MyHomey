import { inferTrain, type Pos } from './onboard.ts';
import { km, type LatLon } from './trip.ts';

const MIN = 60_000;
/** Inom så här långt från stationen räknas man vara där, och så här långt bort har tåget gått. */
export const AT_STATION_KM = 0.6;
export const AWAY_KM = 2;

/** En resa mellan stationerna enligt positionerna: sist vid stationen, första punkten en bit bort och framme vid målstationen. */
export type Ride = { lastNear: number; firstAway: number; arrivedAt: number | null };

/**
 * Senaste avfärden från `from` mot `to` i positionerna: sista positionen vid stationen (≤ 600 m) före den första
 * som är mer än 2 km bort och närmare målet. Framme: första positionen vid `to` därefter (≤ 600 m), annars null.
 */
export function rideFrom(pos: Pos[], from: LatLon, to: LatLon): Ride | null {
  return ridesBetween(pos, from, to).at(-1) ?? null;
}

/** Alla resor från `from` till `to` i positionerna (som `rideFrom`), framme inom 3 h efter avfärden. */
export function ridesBetween(pos: Pos[], from: LatLon, to: LatLon): Ride[] {
  const ps = [...pos].sort((a, b) => a.ts - b.ts);
  const span = km(from, to);
  const out: Ride[] = [];
  let near: number | null = null;
  for (const p of ps) {
    const d = km(p.at, from);
    if (d <= AT_STATION_KM) near = p.ts;
    // Tåget går strax efter sista positionen vid stationen: längre glapp än 30 min är inte samma avfärd.
    else if (near != null && d > AWAY_KM && km(p.at, to) < span && p.ts - near <= 30 * MIN) {
      const firstAway = p.ts;
      const at = ps.find((q) => q.ts > firstAway && q.ts - firstAway < 3 * 60 * MIN && km(q.at, to) <= AT_STATION_KM);
      out.push({ lastNear: near, firstAway, arrivedAt: at?.ts ?? null });
      near = null;
    }
  }
  return out;
}

export type RideTrain = { ident: string; dep: number; actual: number; arr: number | null; canceled?: boolean };

/**
 * Tåget som passar resan: avgick (faktisk tid) mellan 4 min före sista positionen vid stationen och 1 min efter
 * första positionen en bit bort; vid flera det som går senast. Är man framme ska ankomsten stämma (±10 min).
 */
export function matchRide(ride: Ride, trains: RideTrain[]): RideTrain | null {
  return trains
    .filter((t) => !t.canceled && t.actual >= ride.lastNear - 4 * MIN && t.actual <= ride.firstAway + MIN)
    .filter((t) => ride.arrivedAt == null || t.arr == null || Math.abs(t.arr - ride.arrivedAt) <= 10 * MIN)
    .sort((a, b) => b.actual - a.actual)[0] ?? null;
}

/** Hur länge efter framkomsten resan räknas som pågående (byte och sista biten), som `ONWARD_MAX` i onboard. */
const ONWARD = 75 * MIN;

/**
 * Live: tåget man åker enligt positionerna (lämnat `from` och på väg mot `to`, eller framme högst 75 min sedan),
 * bland pendlingens tåg (faktisk/beräknad avgång). Går före gissningen ur sista positionen vid stationen.
 */
export function rideTrain<T extends { ident: string; dep: number; est: number | null; arr: number | null; canceled: boolean }>(
  pos: Pos[], from: LatLon, to: LatLon, trains: T[], now = Date.now(),
): string | null {
  const ride = rideFrom(pos.filter((p) => now - p.ts <= 2 * 3600_000), from, to);
  if (!ride || (ride.arrivedAt != null && now - ride.arrivedAt > ONWARD)) return null;
  return matchRide(ride, trains.map((t) => ({ ident: t.ident, dep: t.dep, actual: t.est ?? t.dep, arr: t.arr, canceled: t.canceled })))?.ident ?? null;
}

/** Gissat tåg: resan ur positionerna (`rideTrain`) i första hand, annars sista positionen vid stationen (`inferTrain`). */
export function guessTrain<T extends { ident: string; dep: number; est: number | null; arr: number | null; canceled: boolean }>(
  pos: Pos[], from: LatLon, to: LatLon, trains: T[], now = Date.now(),
): string | null {
  return rideTrain(pos, from, to, trains, now) ?? inferTrain(pos, from, trains, now);
}
