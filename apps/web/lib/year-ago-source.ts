import 'server-only';
import { hourSthlm, parseYearAgo, yearAgoDate, type YearAgo } from './year-ago.ts';

/**
 * Vädret samma dag för ett år sedan på platsen (Open-Meteos väderarkiv, öppet och utan nyckel; bara koordinaterna skickas).
 * Cachas ett dygn. Null vid fel: det är en anekdot och får aldrig stoppa sidan.
 */
export async function loadYearAgo(at: { lat: number; lon: number }, now = Date.now()): Promise<YearAgo | null> {
  const date = yearAgoDate(now);
  if (process.env.NODE_ENV === 'development' && process.env.DEMO_DATA) return { date, max: 1.2, min: -4.1, rain: 3, snow: 3.4, code: 73, hour: { h: hourSthlm(now), temp: -3.2, code: 73 } };
  const q = new URLSearchParams({
    latitude: at.lat.toFixed(2), longitude: at.lon.toFixed(2), start_date: date, end_date: date, timezone: 'Europe/Stockholm',
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum,weather_code',
    hourly: 'temperature_2m,weather_code',
  });
  try {
    const res = await fetch(`https://archive-api.open-meteo.com/v1/archive?${q}`, { next: { revalidate: 86400 }, signal: AbortSignal.timeout(4000) });
    return res.ok ? parseYearAgo(await res.json(), date, hourSthlm(now)) : null;
  } catch {
    return null;
  }
}
