/** Skyddar Homey mot för många samtidiga webhook-anrop (en skur på ~100 anrop stängde av flödet). */
export type Item = { tag: Record<string, string>; log: Record<string, unknown> };
export type Unit = { tag: Record<string, string>; idx: number[] };

/** Högst så många lampor per webhook i batch-läge (URL:en ska vara kort). */
export const BATCH = 10;

/**
 * Delar upp kommandon i webhook-anrop. Med batch=true slås lampor med samma värden ihop (device → devices, högst BATCH
 * per anrop); övrigt (rumsscener, flöden, fjärrkontroll) skickas ett och ett. idx pekar tillbaka på kommandona.
 */
export function plan(items: Item[], batch: boolean): Unit[] {
  const units: Unit[] = [];
  const groups = new Map<string, { rest: Record<string, string>; idx: number[] }>();
  items.forEach((it, i) => {
    const { device, ...rest } = it.tag;
    if (batch && device && !it.tag.cap) {
      const key = JSON.stringify(rest);
      const g = groups.get(key) ?? { rest, idx: [] };
      g.idx.push(i);
      groups.set(key, g);
    } else units.push({ tag: it.tag, idx: [i] });
  });
  for (const g of groups.values()) {
    for (let k = 0; k < g.idx.length; k += BATCH) {
      const idx = g.idx.slice(k, k + BATCH);
      units.push(idx.length === 1 ? { tag: items[idx[0]].tag, idx } : { tag: { devices: idx.map((i) => items[i].tag.device).join(','), ...g.rest }, idx });
    }
  }
  return units;
}

/** Kör fn på alla, högst conc åt gången, med gapMs paus efter varje anrop per arbetare. Svaren i samma ordning. */
export async function pool<T, R>(items: T[], conc: number, gapMs: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    for (let i = next++; i < items.length; i = next++) {
      out[i] = await fn(items[i]);
      if (gapMs > 0 && next < items.length) await new Promise((r) => setTimeout(r, gapMs));
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(conc, items.length)) }, worker));
  return out;
}
