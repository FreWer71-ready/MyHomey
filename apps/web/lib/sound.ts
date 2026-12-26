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

/** Ett tidsfack i ljuddiagrammet. `low` = lägsta femminutersmedlet, `high` = starkaste ljudet; null = ingen mätning. */
export type SoundSlot = { t: number; hours: number; low: number | null; avg: number | null; high: number | null };

const LOCAL = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
/** Svensk tid: fackets nyckel (datum + del av dygnet) för en tidpunkt i ms. */
function slotKey(ms: number, hours: number): string {
  const p = Object.fromEntries(LOCAL.formatToParts(ms).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}|${Math.floor(Number(p.hour) / hours)}`;
}

/** Timmar per stapel: en timme upp till ett dygn, sex timmar för en vecka, annars ett dygn (så att staplarna ryms i mobilen). */
export const slotHours = (periodHours: number): number => (periodHours <= 24 ? 1 : periodHours <= 168 ? 6 : 24);

/** Alla fack mellan from och to (ms) i svensk tid, även de utan mätning. */
export function soundSlots(rows: SoundRow[], hours: number, from: number, to: number): SoundSlot[] {
  const by = new Map<string, SoundRow[]>();
  for (const r of rows) {
    const ms = Date.parse(r.at);
    if (Number.isFinite(ms)) { const k = slotKey(ms, hours); by.set(k, [...(by.get(k) ?? []), r]); }
  }
  const out = new Map<string, SoundSlot>();
  for (let ms = Math.floor(from / 3600_000) * 3600_000; ms <= to; ms += 3600_000) {
    const k = slotKey(ms, hours);
    if (out.has(k)) continue;
    const v = by.get(k) ?? [], a = v.map((r) => r.avg_db);
    out.set(k, {
      t: ms / 1000, hours,
      low: a.length ? Math.round(Math.min(...a)) : null,
      avg: a.length ? Math.round(dbMean(a)) : null,
      high: a.length ? Math.round(Math.max(...v.map((r) => r.max_db))) : null,
    });
  }
  return [...out.values()];
}
