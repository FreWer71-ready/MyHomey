import 'server-only';
import { YEARS_AGO, hourSthlm, parseYearAgo, yearAgoDate, type YearAgo } from './year-ago.ts';

/**
 * Vädret samma dag för `years` år sedan (standard ett) på platsen (Open-Meteos väderarkiv, öppet och utan nyckel; bara koordinaterna skickas).
 * Cachas ett dygn. Null vid fel: det är en anekdot och får aldrig stoppa sidan.
 */
export async function loadYearAgo(at: { lat: number; lon: number }, now = Date.now(), years = 1): Promise<YearAgo | null> {
  const date = yearAgoDate(now, years);
  if (process.env.NODE_ENV === 'development' && process.env.DEMO_DATA) {
    const i = Math.max(0, YEARS_AGO.indexOf(years));
    const temp = [-3.2, 4.1, 1.9, -11.6, 0.4, 2.2, -6.3, -1.5][i], code = [73, 61, 3, 0, 45, 2, 71, 3][i];
    return { date, max: temp + 2.4, min: temp - 3.1, rain: [3, 6, 0, 0, 0.4][i] ?? 0, snow: [3.4, 0, 0, 0, 0][i] ?? 0, code, hour: { h: hourSthlm(now), temp, code } };
  }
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

/** Samma dag för 1 år och vart tionde år till 70 år sedan (Väder-sidan). Hämtas samtidigt, cachas ett dygn, sparas aldrig i databasen; år utan svar utelämnas. */
export async function loadYearsAgo(at: { lat: number; lon: number }, now = Date.now()): Promise<{ years: number; y: YearAgo }[]> {
  const list = await Promise.all(YEARS_AGO.map(async (years) => ({ years, y: await loadYearAgo(at, now, years) })));
  if (list.some((x) => !x.y)) console.log(`Väderarkiv svar=${list.filter((x) => x.y).length}/${list.length}`);
  return list.filter((x): x is { years: number; y: YearAgo } => x.y !== null);
}
