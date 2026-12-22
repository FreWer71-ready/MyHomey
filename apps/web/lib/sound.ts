/** Ljudhistorik: buntar rader (medel/högsta dB) i tidsfack. Medel räknas på energi, inte på dB-talen. */
/** Nyckel i enhetens localStorage: mätningen är på bara på de enheter där den slagits på (t.ex. surfplattan, inte mobilen). */
export const SOUND_DEVICE_KEY = 'myhomey-sound-meter';

/** Händelsen som mätningen skickar varje sekund (detail = dB), så att rutan överst på Hem kan visa nivån direkt. */
export const SOUND_EVENT = 'myhomey:ljud';

/** Ljudnivån i ord, med klass för färgen. */
export function levelLabel(db: number): { text: string; cls: string } {
  if (db < 35) return { text: 'Tyst', cls: 'text-ok' };
  if (db < 50) return { text: 'Lugnt', cls: 'text-ok' };
  if (db < 65) return { text: 'Samtal', cls: 'text-fg' };
  if (db < 80) return { text: 'Högt', cls: 'text-sun' };
  return { text: 'Mycket högt', cls: 'text-danger' };
}

export type SoundRow = { at: string; avg_db: number; max_db: number };

/** Energimedel av dB-värden. */
export const dbMean = (v: number[]): number => v.length ? 10 * Math.log10(v.reduce((s, x) => s + 10 ** (x / 10), 0) / v.length) : 0;

/** [unix-sekunder, medel, högsta] per fack (bucketS sekunder), sorterat; tomma fack hoppas över. */
export function bucketSound(rows: SoundRow[], bucketS: number): [number, number, number][] {
  const by = new Map<number, { a: number[]; m: number }>();
  for (const r of rows) {
    const t = Math.floor(Date.parse(r.at) / 1000 / bucketS) * bucketS;
    if (!Number.isFinite(t)) continue;
    const b = by.get(t) ?? { a: [], m: 0 };
    b.a.push(r.avg_db); b.m = Math.max(b.m, r.max_db);
    by.set(t, b);
  }
  return [...by.entries()].sort((x, y) => x[0] - y[0]).map(([t, b]) => [t, Math.round(dbMean(b.a)), b.m]);
}
