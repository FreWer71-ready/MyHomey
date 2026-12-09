// Homey skickar en ögonblicksbild varje minut (HomeyScript → homey-ingest); Life360 tickar varje minut, så något ändras alltid.
// Har inget kommit på 30 min har flödet stannat (Homey omstartad, flödet av, skriptfel): då varnar Hem.
const MIN = 60_000;
export const HOMEY_SILENT_MIN = 30;

/** Varning när Homey varit tyst i minst 30 min; null om allt är som det ska eller hushållet saknar Homey. */
export function homeySilence(lastSeen: number | null, now = Date.now()): { since: number; min: number } | null {
  if (lastSeen == null) return null;
  const min = Math.floor((now - lastSeen) / MIN);
  return min >= HOMEY_SILENT_MIN ? { since: lastSeen, min } : null;
}

/** "45 min", "3 h", "2 dygn". */
export const silentFor = (min: number) => (min < 60 ? `${min} min` : min < 48 * 60 ? `${Math.floor(min / 60)} h` : `${Math.floor(min / 1440)} dygn`);
