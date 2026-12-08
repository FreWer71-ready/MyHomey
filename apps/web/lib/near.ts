import type { Train } from './commute.ts';

const MIN = 60_000;

/**
 * Tåg att välja bland när tågläget är gissat: tåg som gått och fortfarande är på väg (ankomst inklusive
 * försening inte passerad, högst `back` sedan avgång; utan ankomsttid högst 20 min sedan) och avgångar
 * inom `ahead`. Ett per tågnummer och avgång, i tidsordning. Så syns även ett tidigare tåg än det gissade.
 */
export function nearDepartures(lists: Train[][], now: number, ahead = 20 * MIN, back = 90 * MIN): Train[] {
  const seen = new Set<string>();
  return lists.flat()
    .filter((t) => {
      const d = t.est ?? t.dep, k = `${t.ident}|${t.dep}`;
      if (t.canceled || seen.has(k)) return false;
      const ok = d > now ? d - now <= ahead
        : t.arr != null ? now - d <= back && t.arr + Math.max(0, t.delay) * MIN > now
        : now - d <= 20 * MIN;
      if (ok) seen.add(k);
      return ok;
    })
    .sort((a, b) => (a.est ?? a.dep) - (b.est ?? b.dep));
}
