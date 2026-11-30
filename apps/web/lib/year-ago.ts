// Vädret samma dag för ett år sedan (Open-Meteos väderarkiv), som en liten anekdot i Ute-kortet på Hem. Ren logik.

export type YearAgo = { date: string; max: number | null; min: number | null; rain: number | null; snow: number | null; code: number | null };

/** Samma datum förra året i Stockholm ("2025-11-30"); 29 februari blir 28 februari. */
export function yearAgoDate(now: number): string {
  const [y, m, d] = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now).split('-');
  return `${Number(y) - 1}-${m}-${m === '02' && d === '29' ? '28' : d}`;
}

const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Arkivets dygnsvärden, eller null om dagen saknas. */
export function parseYearAgo(raw: unknown, date: string): YearAgo | null {
  const d = (raw as { daily?: Record<string, unknown[]> })?.daily;
  const i = Array.isArray(d?.time) ? d.time.indexOf(date) : -1;
  if (!d || i < 0) return null;
  const at = (k: string) => n((d[k] as unknown[] | undefined)?.[i]);
  const y = { date, max: at('temperature_2m_max'), min: at('temperature_2m_min'), rain: at('precipitation_sum'), snow: at('snowfall_sum'), code: at('weather_code') };
  return y.max == null && y.min == null ? null : y;
}

/** WMO-väderkod i ord (Open-Meteo). */
export function wmoText(code: number | null): string | null {
  if (code == null) return null;
  if (code === 0) return 'klart';
  if (code <= 2) return 'halvklart';
  if (code === 3) return 'mulet';
  if (code === 45 || code === 48) return 'dimma';
  if (code >= 51 && code <= 57) return 'duggregn';
  if (code >= 61 && code <= 67) return 'regn';
  if (code >= 71 && code <= 77) return 'snö';
  if (code >= 80 && code <= 82) return 'regnskurar';
  if (code === 85 || code === 86) return 'snöbyar';
  if (code >= 95) return 'åska';
  return null;
}

const deg = (v: number) => `${Math.round(v) === 0 ? 0 : Math.round(v)}°`.replace('-', '−');

/** "halvklart, 3° / −1°, 4 mm regn" (nederbörd från 1 mm, snö från 1 cm). */
export function yearAgoText(y: YearAgo): string {
  const temp = y.max != null && y.min != null ? `${deg(y.max)} / ${deg(y.min)}` : deg((y.max ?? y.min)!);
  const snow = y.snow != null && y.snow >= 1 ? `${Math.round(y.snow)} cm snö` : null;
  const rain = !snow && y.rain != null && y.rain >= 1 ? `${Math.round(y.rain)} mm nederbörd` : null;
  return [wmoText(y.code), temp, snow ?? rain].filter(Boolean).join(', ');
}
