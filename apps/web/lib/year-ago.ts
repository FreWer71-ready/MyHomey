// Vädret samma dag för ett år sedan (Open-Meteos väderarkiv), som en liten anekdot i Ute-kortet på Hem. Ren logik.
import type { WeatherKind } from './weather.ts';

export type YearAgo = { date: string; max: number | null; min: number | null; rain: number | null; snow: number | null; code: number | null;
  /** Samma timme i fjol (temperatur och väderkod). */ hour?: { h: number; temp: number; code: number | null } | null };

/** Åren som visas på Väder-sidan (arkivet går tillbaka till 1940). */
export const YEARS_AGO = [1, 10, 20, 30, 40, 50, 60, 70];

/** Samma datum `years` år tidigare i Stockholm ("2025-11-30"); 29 februari blir 28 februari när året inte är skottår. */
export function yearAgoDate(now: number, years = 1): string {
  const [y, m, d] = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now).split('-');
  const year = Number(y) - years;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  return `${year}-${m}-${m === '02' && d === '29' && !leap ? '28' : d}`;
}

const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Timmen i Stockholm, 0–23. */
export const hourSthlm = (now: number) => Number(new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', hour: '2-digit', hourCycle: 'h23' }).format(now));

/** Arkivets dygnsvärden (och timmen `h` om den anges), eller null om dagen saknas. */
export function parseYearAgo(raw: unknown, date: string, h?: number): YearAgo | null {
  const d = (raw as { daily?: Record<string, unknown[]> })?.daily;
  const i = Array.isArray(d?.time) ? d.time.indexOf(date) : -1;
  if (!d || i < 0) return null;
  const at = (k: string) => n((d[k] as unknown[] | undefined)?.[i]);
  const hourly = (raw as { hourly?: Record<string, unknown[]> })?.hourly;
  const hi = h != null && Array.isArray(hourly?.time) ? hourly.time.indexOf(`${date}T${String(h).padStart(2, '0')}:00`) : -1;
  const temp = hi >= 0 ? n(hourly!.temperature_2m?.[hi]) : null;
  const hour = temp == null ? null : { h: h!, temp: Math.round(temp * 10) / 10, code: n(hourly!.weather_code?.[hi]) };
  const y = { date, max: at('temperature_2m_max'), min: at('temperature_2m_min'), rain: at('precipitation_sum'), snow: at('snowfall_sum'), code: at('weather_code'), hour };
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

/** WMO-väderkod → vädersymbol. */
export function wmoKind(code: number | null, night = false): WeatherKind | null {
  if (code == null) return null;
  if (code === 0) return night ? 'moon' : 'sun';
  if (code <= 2) return night ? 'partly-night' : 'partly-day';
  if (code === 3) return 'cloud';
  if (code === 45 || code === 48) return 'fog';
  if ([56, 57, 66, 67].includes(code)) return 'sleet';
  if ((code >= 51 && code <= 65) || (code >= 80 && code <= 82)) return 'rain';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  return code >= 95 ? 'thunder' : null;
}

/** Skillnaden nu mot samma timme i fjol: "5,2° varmare nu", "3° kallare nu" eller "ungefär som nu" (under 0,5°). Null utan timvärde. */
export function yearAgoDiff(y: YearAgo, nowTemp: number | null): { text: string; dir: 'up' | 'down' | 'same' } | null {
  if (nowTemp == null || !y.hour) return null;
  const d = Math.round((nowTemp - y.hour.temp) * 10) / 10;
  if (Math.abs(d) < 0.5) return { text: 'ungefär som nu', dir: 'same' };
  return { text: `${Math.abs(d).toLocaleString('sv-SE', { maximumFractionDigits: 1 })}° ${d > 0 ? 'varmare' : 'kallare'} nu`, dir: d > 0 ? 'up' : 'down' };
}

const deg = (v: number) => `${Math.round(v) === 0 ? 0 : Math.round(v)}°`.replace('-', '−');

/** Hela dygnet i fjol: "Dygnet: regn, 3° / −1°, 4 mm nederbörd" (nederbörd från 1 mm, snö från 1 cm). */
export function yearAgoText(y: YearAgo): string {
  const temp = y.max != null && y.min != null ? `${deg(y.max)} / ${deg(y.min)}` : deg((y.max ?? y.min)!);
  const snow = y.snow != null && y.snow >= 1 ? `${Math.round(y.snow)} cm snö` : null;
  const rain = !snow && y.rain != null && y.rain >= 1 ? `${Math.round(y.rain)} mm nederbörd` : null;
  return [wmoText(y.code), temp, snow ?? rain].filter(Boolean).join(', ');
}
