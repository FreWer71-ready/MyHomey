import type { Pos } from './onboard.ts';
import { km, type LatLon } from './trip.ts';

const MIN = 60_000;
/** Inom så här många km från hemmet/jobbet räknas man vara där. */
export const DOOR_KM = 0.4;
/** Längsta tid från dörren till tåget och från tåget till dörren. */
export const DOOR_MAX_MIN = 90;

/**
 * Dörr till dörr för en pendlingsresa ur positionshistoriken (bara klockslagen används, inga positioner sparas).
 * Lämnade: första positionen utanför `start` efter den sista vid `start` före avgång (högst 90 min före).
 * Framme: första positionen vid `goal` därefter (högst 4 h senare). Oberoende av tågets tider, så ett felgissat
 * tåg ger ändå rätt dörr till dörr. Saknas något: null.
 */
export function doorTimes(pos: Pos[], start: LatLon, goal: LatLon, dep: number): { from: number; to: number } | null {
  const ps = [...pos].sort((a, b) => a.ts - b.ts);
  const lastAtStart = ps.filter((p) => p.ts <= dep && km(p.at, start) <= DOOR_KM).at(-1);
  if (!lastAtStart) return null;
  const left = ps.find((p) => p.ts > lastAtStart.ts && p.ts <= dep && km(p.at, start) > DOOR_KM);
  if (!left || dep - left.ts > DOOR_MAX_MIN * MIN) return null;
  const at = ps.find((p) => p.ts > left.ts && p.ts <= left.ts + 4 * 60 * MIN && km(p.at, goal) <= DOOR_KM);
  return at ? { from: left.ts, to: at.ts } : null;
}
