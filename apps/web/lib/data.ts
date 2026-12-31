import 'server-only';
import { cache } from 'react';
import { createClient } from './supabase/server';
import { TEMP_MAX_DAYS, buildHome, CAPS, type Cap, type Device, type Home, type Mood, type Zone } from './home';
import { PRICE_AREA, type Price } from './prices';
import { startOfDayStockholm } from './time';
import { solarElevation } from './sky';
import { parseMet, parseSmhi, smhiDays, summarizeWeather, type WeatherSummary } from './weather';
import { MEDIA_CAPS, TV_CAPS, nowPlaying, tvRemote, type MediaCap, type NowPlaying, type TvCap, type TvDevice, type TvRemote } from './media';
import { summarizeNet, type Net, type NetDevice, type NetIsp, type NetStatusRow } from './net';
import { smhiWarnings, storms, vmas, type SmhiWarning, type Storm, type Vma } from './warnings';
import { buildPresence, buildTimeline, type OnOffRow, type RoomLines } from './timeline';
import { parseCommute, parseRoad, type Train, type Commute, type RawCommute, type RawDeviation, type RoadEvent } from './commute';
import { homeWalkMin } from './transit-source';
import { expandAreas, parsePolice, type PoliceEvent, type RawPolice } from './police';
import { readSnapshot } from './snapshot-source';
import { buildLocate, type Item, type LocCap, type Member } from './locate';
import { extractHits, toItems, type MuniItem } from './municipal';
import { usableHit, type GeoHit } from './trip';
import { slotHours, soundSlots, type SoundRow, type SoundSlot } from './sound';
import { allRows } from './pages';
import { buildSeries, METRICS, PERIODS, STALE_CHECKED, type MetricKey, type PeriodKey, type Row, type Series } from './history';
import type { WineBottle } from './wine';

/** Lokalt demoläge (bara `next dev`): läser JSON i stället för Supabase. */
export const DEMO = process.env.NODE_ENV === 'development' ? process.env.DEMO_DATA : undefined;

async function loadHomeFresh(): Promise<Home> {
  if (DEMO) {
    const { readFile } = await import('node:fs/promises');
    const d = JSON.parse(await readFile(DEMO, 'utf8'));
    // Demo: några rum och ute med trend.
    return buildHome(d.zones, d.devices, d.caps, d.moods ?? [], Date.now(), { vt: 0.6, st: -0.5, wx: -0.9, ...(d.trends ?? {}) });
  }
  const sb = await createClient();
  const [zones, devices, caps, moods, hour, humHour] = await Promise.all([
    sb.from('zones').select('id,name,parent_id'),
    sb.from('devices').select('id,name,zone_id,class,available,driver_id'),
    sb.from('capability_state').select('device_id,capability_id,value_num,value_bool,last_updated').in('capability_id', CAPS),
    sb.from('moods').select('id,name,zone_id,favorite'),
    // Temperaturen för en timme sedan (första minutbucketen bär med värdet före perioden).
    sb.rpc('history', { cap: 'measure_temperature', since: new Date(Date.now() - 3600_000).toISOString(), bucket: '1 minute' }),
    sb.rpc('history', { cap: 'measure_humidity', since: new Date(Date.now() - 3600_000).toISOString(), bucket: '1 minute' }),
  ]);
  const error = zones.error ?? devices.error ?? caps.error ?? moods.error;
  if (error) throw new Error(`Kunde inte läsa data: ${error.message}`);
  return buildHome(zones.data as Zone[], devices.data as Device[], caps.data as Cap[], moods.data as Mood[], Date.now(),
    { ...tempTrends((hour.data ?? []) as Row[], caps.data as Cap[]), ...tempTrends((humHour.data ?? []) as Row[], caps.data as Cap[], 'measure_humidity', 'h:') });
}

export async function loadHistory(metric: MetricKey, period: PeriodKey): Promise<Series[]> {
  const cfg = METRICS[metric];
  const p = PERIODS[period];
  const since = new Date(Date.now() - p.hours * 3600_000).toISOString();
  const bucket = cfg.delta ? p.barBucket : p.bucket;

  if (DEMO) {
    const { readFile } = await import('node:fs/promises');
    const d = JSON.parse(await readFile(DEMO, 'utf8'));
    return buildSeries(metric, demoRows(d.caps, cfg.cap, p.hours, cfg.delta ? 3600 : 600), d.devices, d.zones);
  }

  const sb = await createClient();
  const [zones, devices, rows, latest, est] = await Promise.all([
    sb.from('zones').select('id,name,parent_id'),
    sb.from('devices').select('id,name,zone_id,class,available'),
    allRows<Row>((a, b) => sb.rpc('history', { cap: cfg.cap, since, bucket }).order('t').order('device_id').range(a, b)),
    sb.from('capability_state').select('device_id,last_updated').eq('capability_id', cfg.cap),
    // Effekt: Homeys uppskattning för enheter utan egen mätare.
    metric === 'power' ? allRows<Row>((a, b) => sb.rpc('history', { cap: 'measure_power.homey', since, bucket }).order('t').order('device_id').range(a, b)) : Promise.resolve({ data: [], error: null }),
  ]);
  const error = zones.error ?? devices.error ?? rows.error ?? latest.error;
  if (error) throw new Error(`Kunde inte läsa historik: ${error.message}`);
  // Inaktuella sensorer (inget nytt värde på TEMP_MAX_DAYS dagar) visas inte.
  const stale = new Set(
    STALE_CHECKED.includes(metric)
      ? (latest.data ?? []).filter((c) => Date.now() - Date.parse(c.last_updated) > TEMP_MAX_DAYS * 86400_000).map((c) => c.device_id)
      : [],
  );
  // Senaste rapporten per givare (visas som "senast hh:mm" i rutorna under grafen).
  const lastBy = new Map((latest.data ?? []).map((c) => [c.device_id as string, c.last_updated as string]));
  const measured = new Set((rows.data as Row[]).map((r) => r.device_id));
  const estRows = ((est.data ?? []) as Row[]).filter((r) => !measured.has(r.device_id));
  const estIds = new Set(estRows.map((r) => r.device_id));
  return buildSeries(metric, [...(rows.data as Row[]), ...estRows], devices.data as Device[], zones.data as Zone[], Math.floor(Date.now() / 1000), stale)
    .map((x) => (estIds.has(x.id) ? { ...x, estimated: true } : x))
    .map((x) => ({ ...x, updated: lastBy.get(x.id) ?? null }));
}

/**
 * Ändring senaste timmen per enhet: nuvärde minus första värdet i perioden (temperatur, eller fukt med nyckeln "h:<id>").
 * Trenden får aldrig stoppa sidan.
 */
function tempTrends(rows: Row[], caps: Cap[], capId = 'measure_temperature', prefix = ''): Record<string, number> {
  const first = new Map<string, number>();
  for (const r of [...rows].sort((a, b) => a.t.localeCompare(b.t))) if (!first.has(r.device_id)) first.set(r.device_id, r.v);
  const out: Record<string, number> = {};
  for (const c of caps) {
    const was = first.get(c.device_id);
    if (c.capability_id === capId && c.value_num != null && was != null) out[prefix + c.device_id] = c.value_num - was;
  }
  return out;
}

/** Påhittade kurvor kring nuvarande värden, bara för demoläget. */
function demoRows(caps: Cap[], cap: string, hours: number, step: number): Row[] {
  const now = Math.floor(Date.now() / 1000 / step) * step;
  const out: Row[] = [];
  const meter = cap === 'meter_power';
  const source = meter ? caps.filter((c) => c.capability_id === 'measure_power') : caps.filter((c) => c.capability_id === cap);
  for (const c of source) {
    let total = 100;
    for (let t = now - hours * 3600; t <= now; t += step) {
      const day = Math.sin((t / 86400) * 2 * Math.PI + c.device_id.length);
      const base = c.value_num ?? 0;
      const v = meter ? (total += Math.max(0, (base + 5 * day) * (step / 3600) / 1000)) : base + (cap === 'measure_temperature' ? 1.5 : 0.2 * base + 3) * day;
      out.push({ device_id: c.device_id, t: new Date(t * 1000).toISOString(), v, vmin: v - 0.2, vmax: v + 0.2 });
    }
  }
  return out;
}

export async function loadLightTimeline(period: PeriodKey): Promise<{ rooms: RoomLines[]; since: number; now: number }> {
  const now = Date.now();
  const since = now - PERIODS[period].hours * 3600_000;
  if (DEMO) {
    const { readFile } = await import('node:fs/promises');
    const d = JSON.parse(await readFile(DEMO, 'utf8'));
    const rows: OnOffRow[] = (d.caps as Cap[]).filter((c) => c.capability_id === 'onoff').flatMap((c, i) =>
      [0, 1, 2, 3].map((k) => ({ device_id: c.device_id, ts: new Date(since + ((k * 6 + (i % 5)) * 3600_000 * PERIODS[period].hours) / 24).toISOString(), value: (k + i) % 2 })));
    return { rooms: buildTimeline(rows, d.devices, d.zones, since, now), since, now };
  }
  const sb = await createClient();
  const [zones, devices, rows] = await Promise.all([
    sb.from('zones').select('id,name,parent_id'),
    sb.from('devices').select('id,name,zone_id,class,available'),
    allRows<OnOffRow>((a, b) => sb.rpc('onoff_timeline', { since: new Date(since).toISOString() }).order('ts').order('device_id').range(a, b)),
  ]);
  const error = zones.error ?? devices.error ?? rows.error;
  if (error) throw new Error(`Kunde inte läsa tidslinje: ${error.message}`);
  return { rooms: buildTimeline(rows.data as OnOffRow[], devices.data as Device[], zones.data as Zone[], since, now), since, now };
}

/** Spotpriser från i går kväll till och med i morgon (öre/kWh). */
async function loadPricesFresh(): Promise<Price[]> {
  const now = Date.now();
  if (DEMO) {
    const first = Math.floor((now - 14 * 3600_000) / 900_000) * 900_000;
    return Array.from({ length: 50 * 4 }, (_, i) => {
      const start = first + i * 900_000;
      const h = new Date(start).getHours();
      const peak = (h >= 7 && h < 9) || (h >= 17 && h < 20) ? 120 : 0;
      return { start, end: start + 900_000, ore: 140 + 70 * Math.sin(((h - 9) / 24) * 2 * Math.PI) + peak };
    });
  }
  const sb = await createClient();
  const { data, error } = await sb
    .from('spot_prices')
    .select('start_ts,end_ts,sek_per_kwh')
    .eq('area', PRICE_AREA)
    .gte('start_ts', new Date(now - 26 * 3600_000).toISOString())
    .lt('start_ts', new Date(now + 36 * 3600_000).toISOString())
    .order('start_ts');
  if (error) throw new Error(`Kunde inte läsa elpriser: ${error.message}`);
  return (data ?? []).map((p) => ({ start: Date.parse(p.start_ts), end: Date.parse(p.end_ts), ore: p.sek_per_kwh * 100 }));
}

/**
 * Dygnssnitt för de senaste `days` hela dygnen före i dag (databasfunktionen spot_daily), för jämförelse med fast pris.
 * Varje dygn blir ett "pris" från midnatt med dygnets täckta tid som längd.
 */
export async function loadPriceHistory(days = 360): Promise<Price[]> {
  if (DEMO) return [];
  const sb = await createClient();
  const { data, error } = await sb.rpc('spot_daily', { p_area: PRICE_AREA, p_days: days });
  if (error) throw new Error(`Kunde inte läsa elprishistorik: ${error.message}`);
  return ((data ?? []) as { day: string; ore: number; covered_s: number }[]).map((d) => {
    const start = Date.parse(`${d.day}T00:00:00+01:00`);
    return { start, end: start + d.covered_s * 1000, ore: d.ore };
  });
}

/** Plats för väder och bakgrund (WEATHER_LAT/WEATHER_LON i Vercel, annars Eskilstuna). */
export const PLACE = { lat: Number(process.env.WEATHER_LAT ?? 59.3712), lon: Number(process.env.WEATHER_LON ?? 16.5098) };

/** Väderprognos från SMHI (Yr som reserv), cachas 30 min. Plats via WEATHER_LAT/WEATHER_LON. */
async function loadWeatherFresh(): Promise<WeatherSummary | null> {
  const now = Date.now();
  if (DEMO) {
    const sym = ['partlycloudy_night', 'partlycloudy_night', 'lightrain', 'rain', 'cloudy', 'partlycloudy_day', 'clearsky_day', 'fair_day'];
    const hours = Array.from({ length: 24 }, (_, h) => ({ time: Math.floor(now / 3600_000) * 3600_000 + h * 3600_000, symbol: sym[Math.floor(h / 3) % 8], precip: [2, 3].includes(Math.floor(h / 3) % 8) ? 0.4 + (h % 3) * 0.3 : 0, temp: 2 + 3 * Math.sin(h / 4) }));
    const days = Array.from({ length: 10 }, (_, i) => ({
      date: new Date(now + (i + 1) * 86400_000).toISOString().slice(0, 10), min: -2 + i, max: 3 + (i % 3),
      precip: [0, 2.4, 0.3, 0, 5.1][i % 5], symbol: ['partlycloudy_day', 'rain', 'lightrainshowers_day', 'clearsky_day', 'heavyrain'][i % 5], ...(i > 2 ? { rough: true } : {}),
    }));
    return { ...summarizeWeather(hours, now)!, source: 'SMHI', days };
  }
  const { lat, lon } = PLACE;
  const get = async (url: string, headers?: Record<string, string>) => {
    try {
      const res = await fetch(url, { headers, next: { revalidate: 1800 }, signal: AbortSignal.timeout(6000) });
      return res.ok ? await res.json() : null;
    } catch {
      return null; // Vädret får aldrig stoppa sidan.
    }
  };
  const smhi = await get(`https://opendata-download-metfcst.smhi.se/api/category/snow1g/version/1/geotype/point/lon/${lon.toFixed(4)}/lat/${lat.toFixed(4)}/data.json`);
  const fromSmhi = smhi && summarizeWeather(parseSmhi(smhi, (ms) => solarElevation(ms, lat, lon) > -0.833), now);
  if (fromSmhi) return { ...fromSmhi, source: 'SMHI', days: smhiDays(smhi, now) };
  const met = await get(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat}&lon=${lon}`, { 'User-Agent': 'MyHomey-dashboard/1.0' });
  const fromMet = met && summarizeWeather(parseMet(met), now);
  return fromMet ? { ...fromMet, source: 'Yr' } : null;
}

/** Antal öppningar per dörr/fönster (alarm_contact → öppen) sedan midnatt. */
async function loadOpeningsTodayFresh(): Promise<Record<string, number>> {
  if (DEMO) return { hd: 7 };
  const sb = await createClient();
  const { data, error } = await sb
    .from('readings')
    .select('device_id')
    .eq('capability_id', 'alarm_contact')
    .eq('value', 1)
    .gte('ts', new Date(startOfDayStockholm()).toISOString());
  if (error) throw new Error(`Kunde inte läsa dörröppningar: ${error.message}`);
  const counts: Record<string, number> = {};
  for (const r of data ?? []) counts[r.device_id] = (counts[r.device_id] ?? 0) + 1;
  return counts;
}

/** Dagens namnsdag ur tabellen name_days (fylls månadsvis av edge-funktionen name-days). */
async function loadNameDayFresh(): Promise<string[]> {
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit' }).format(Date.now());
  if (DEMO) return ['Mårten'];
  const sb = await createClient();
  const { data } = await sb.from('name_days').select('names').eq('date', day).maybeSingle();
  return data?.names ?? []; // Namnsdagen får aldrig stoppa sidan.
}

/** Vad som spelas på Chromecast-enheter (Google TV, Nest hub; Spotify syns när den castar). */
async function loadNowPlayingFresh(): Promise<NowPlaying[]> {
  if (DEMO) return [
    { id: 'tv', device: 'Google TV vardagsrum', kind: 'tv', playing: true, title: 'Netflix', subtitle: 'Stranger Things' },
    { id: 'hub', device: 'Nest hub', kind: 'music', playing: true, title: 'Feels Like I’m Falling in Love', subtitle: 'Coldplay · Spotify' },
  ];
  const sb = await createClient();
  const [devices, caps] = await Promise.all([
    sb.from('devices').select('id,name').eq('class', 'speaker').eq('available', true).like('driver_id', '%chromecast%'),
    sb.from('capability_state').select('device_id,capability_id,value_bool,value_text,last_updated').in('capability_id', MEDIA_CAPS),
  ]);
  if (devices.error || caps.error) return []; // Media får aldrig stoppa sidan.
  return nowPlaying(devices.data, caps.data as MediaCap[]);
}

/** Internet- och nätverkshälsa (UniFi, senaste 24 h). Null om UniFi-data saknas. */
async function loadNetFresh(): Promise<Net | null> {
  if (DEMO) {
    const t = Math.floor(Date.now() / 300_000) * 300_000;
    const isp = Array.from({ length: 288 }, (_, i) => ({
      ts: new Date(t - (288 - i) * 300_000).toISOString(), latency_ms: 3 + (i % 37 === 0 ? 9 : i % 3), packet_loss: 0,
      download_kbps: 300000, upload_kbps: 300000, uptime: 100, downtime: 0,
    }));
    const dev = (id: string, name: string, model: string, is_console = false) => ({ id, name, model, status: 'online', firmware_status: 'upToDate', is_console });
    return summarizeNet({ isp: 'Telia', wifi_clients: 16, wired_clients: 3, internet_issues: [], checked_at: new Date().toISOString() }, isp,
      [dev('ux', 'Wernqvist base', 'Express', true), dev('sw', 'Switch 16 PoE', 'USW 16 PoE'), dev('ap1', 'UAP-AC-Pro Inne', 'AC Pro'), dev('ap2', 'AP AC Mesh Ute', 'AC Mesh')]);
  }
  const sb = await createClient();
  const [status, isp, devices] = await Promise.all([
    sb.from('net_status').select('isp,wifi_clients,wired_clients,internet_issues,checked_at').maybeSingle(),
    sb.from('net_isp').select('ts,latency_ms,packet_loss,download_kbps,upload_kbps,uptime,downtime')
      .gte('ts', new Date(Date.now() - 24 * 3600_000).toISOString()).order('ts'),
    sb.from('net_devices').select('id,name,model,status,firmware_status,is_console').order('is_console', { ascending: false }).order('name'),
  ]);
  if (status.error || isp.error || devices.error) return null; // Nätverket får aldrig stoppa sidan.
  return summarizeNet(status.data as NetStatusRow | null, (isp.data ?? []) as NetIsp[], (devices.data ?? []) as NetDevice[]);
}

export type Flow = { id: string; name: string; advanced: boolean };

/** Favoritflows från Homey (tabellen innehåller bara favoriter). */
async function loadFlowsFresh(): Promise<Flow[]> {
  if (DEMO) return [{ id: 'f1', name: 'Godnatt', advanced: false }, { id: 'f2', name: 'Morgonrutin', advanced: true }, { id: 'f3', name: 'Lämnar huset', advanced: false }, { id: 'f4', name: 'Auto On/Off', advanced: false }];
  const sb = await createClient();
  const { data, error } = await sb.from('flows').select('id,name,advanced').order('name');
  return error ? [] : (data as Flow[]);
}

/** Homeys logikvariabler (namn → värde), t.ex. "Auto På" → true. Tom vid fel. */
async function loadVariablesFresh(): Promise<Record<string, boolean | number | string | null>> {
  if (DEMO) return { 'Auto På': true };
  const sb = await createClient();
  const { data, error } = await sb.from('homey_variables').select('name,type,value_bool,value_num,value_text');
  if (error || !data) return {};
  return Object.fromEntries(data.map((v) => [v.name, v.type === 'boolean' ? v.value_bool : v.type === 'number' ? v.value_num : v.value_text]));
}

/** Närvarohistorik (Smart Presence) som tidslinje per person. */
export async function loadPresenceTimeline(period: PeriodKey): Promise<{ rooms: RoomLines[]; since: number; now: number }> {
  const now = Date.now();
  const since = now - PERIODS[period].hours * 3600_000;
  if (DEMO) {
    const { readFile } = await import('node:fs/promises');
    const d = JSON.parse(await readFile(DEMO, 'utf8'));
    const ids = (d.caps as Cap[]).filter((c) => c.capability_id === 'presence').map((c) => c.device_id);
    const rows: OnOffRow[] = ids.flatMap((id, i) => [0, 1, 2, 3, 4, 5].map((k) => ({
      device_id: id, ts: new Date(since + ((k * 4 + i) / 24) * (now - since)).toISOString(), value: (k + i) % 2 === 0 ? 1 : 0,
    })));
    return { rooms: buildPresence(rows, d.devices, since, now), since, now };
  }
  const sb = await createClient();
  const [devices, rows] = await Promise.all([
    sb.from('devices').select('id,name,zone_id,class,available'),
    allRows<OnOffRow>((a, b) => sb.rpc('bool_timeline', { cap: 'presence', since: new Date(since).toISOString() }).order('ts').order('device_id').range(a, b)),
  ]);
  if (devices.error || rows.error) throw new Error(`Kunde inte läsa närvaro: ${(devices.error ?? rows.error)!.message}`);
  return { rooms: buildPresence(rows.data as OnOffRow[], devices.data as Device[], since, now), since, now };
}

export type HueScene = { id: string; name: string; room: string | null; colors: string[]; dynamic: boolean; active: boolean };

/** Hue-scener via edge-funktionen hue. connected=false om Hue inte är kopplat än. */
async function loadHueScenesFresh(): Promise<{ connected: boolean; scenes: HueScene[] }> {
  if (DEMO) {
    return { connected: true, scenes: [
      { id: 'h1', name: 'Solnedgång Savannah', room: 'Vardagsrum', colors: ['#ff8a3d', '#ff5a5a', '#ffc21a'], dynamic: true, active: false },
      { id: 'h2', name: 'Läsa', room: 'Vardagsrum', colors: ['#fff4e0'], dynamic: false, active: true },
      { id: 'h3', name: 'Nordljus', room: 'Vardagsrum', colors: ['#2bb5c4', '#34c27a', '#8b5cf6'], dynamic: true, active: false },
    ] };
  }
  const sb = await createClient();
  const { data, error } = await sb.functions.invoke('hue', { body: { action: 'scenes' } });
  if (error || !data) return { connected: false, scenes: [] };
  return { connected: !!data.connected, scenes: (data.scenes ?? []) as HueScene[] };
}

export type WineCellar = { total: number; by_color: Record<string, number>; latest: { name?: string; producer?: string; year?: number } | null; bottles?: WineBottle[] | null; updated_at: string };

/** Vilka Historik-vyer som har data för hushållet. Flikar utan data visas inte. */
export type HistoryAvail = { caps: Set<string>; trips: boolean; road: boolean; flights: boolean; sound: boolean };
async function loadHistoryAvailFresh(): Promise<HistoryAvail> {
  if (DEMO) return { caps: new Set(['measure_temperature', 'measure_humidity', 'measure_power', 'meter_power', 'measure_luminance', 'onoff', 'alarm_motion']), trips: true, road: true, flights: false, sound: true };
  const sb = await createClient();
  const [caps, trips, road, flights, sound] = await Promise.all([
    sb.from('capability_state').select('capability_id'),
    sb.from('train_trips').select('ident', { count: 'exact', head: true }).eq('hidden', false), // tabellen har ingen kolumn id (nyckel: household_id, ident, dep)
    loadRoadHistory('429', '24h').catch(() => []),
    sb.from('flights').select('id', { count: 'exact', head: true }).eq('hidden', false),
    sb.from('sound_levels').select('at', { count: 'exact', head: true }),
  ]);
  return { caps: new Set((caps.data ?? []).map((c) => c.capability_id as string)), trips: (trips.count ?? 0) > 0, road: road.length > 0, flights: (flights.count ?? 0) > 0, sound: (sound.count ?? 0) > 0 };
}
export const loadHistoryAvail = cache(loadHistoryAvailFresh);

/** Ljudnivåer för en period: raderna (medel/högsta per ca 5 min) och staplarna till diagrammet (lib/sound.ts). */
export async function loadSoundHistory(period: PeriodKey): Promise<{ rows: SoundRow[]; slots: SoundSlot[] }> {
  const { hours } = PERIODS[period];
  const now = Date.now(), from = now - hours * 3600_000;
  let rows: SoundRow[] = [];
  if (DEMO) {
    rows = Array.from({ length: hours * 12 }, (_, i) => {
      const at = new Date(from + i * 300_000), h = (at.getUTCHours() + 1) % 24;
      const base = h >= 7 && h <= 22 ? 44 + 8 * Math.sin(i / 5) + (i % 29 === 0 ? 14 : 0) : 30 + 2 * Math.sin(i / 3);
      return { at: at.toISOString(), avg_db: Math.round(base), max_db: Math.round(base + 8 + (i % 7)) };
    }).filter((r) => { const h = (new Date(r.at).getUTCHours() + 1) % 24; return h !== 3 && h !== 4; }); // lucka i mätningen
  } else {
    const sb = await createClient();
    // Databasen ger högst 1 000 rader per fråga (en vecka är ca 2 000): hämta sida för sida.
    const PAGE = 1000;
    for (let i = 0; i < 12; i++) {
      const { data } = await sb.from('sound_levels').select('at,avg_db,max_db').gte('at', new Date(from).toISOString())
        .order('at', { ascending: false }).range(i * PAGE, (i + 1) * PAGE - 1);
      rows.push(...((data ?? []) as SoundRow[]));
      if (!data || data.length < PAGE) break;
    }
    rows.reverse();
  }
  return { rows, slots: soundSlots(rows, slotHours(hours), from, now) };
}

/** Senaste ljudnivån (medel dB över ca 5 min) om den är högst 15 min gammal, till rutan överst på Hem. Annars null. */
async function loadSoundNowFresh(): Promise<number | null> {
  if (DEMO) return 42;
  const sb = await createClient();
  const { data } = await sb.from('sound_levels').select('avg_db').gte('at', new Date(Date.now() - 15 * 60_000).toISOString())
    .order('at', { ascending: false }).limit(1).maybeSingle();
  return data?.avg_db != null ? Math.round(Number(data.avg_db)) : null;
}
export const loadSoundNow = cache(loadSoundNowFresh);

/** Senaste dygnets ljudnivå per timme ([lägsta, högsta] dB) till ministaplarna på startsidan. */
export async function loadSoundTrend(): Promise<[number, number][]> {
  return (await loadSoundHistory('24h')).slots.flatMap((s) => (s.low !== null && s.high !== null ? [[s.low, s.high] as [number, number]] : []));
}

/** Vinkällaren (från Trandvine via wine-ingest). Null om hushållet inte har någon källare kopplad. */
async function loadWineFresh(): Promise<WineCellar | null> {
  if (DEMO) return { total: 27, by_color: { red: 21, white: 4, sparkling: 2 }, latest: { name: 'Amarone della Valpolicella Classico', producer: 'Zenato', year: 2020 }, updated_at: new Date().toISOString(),
    bottles: [
      { id: 'd1', name: 'Amarone della Valpolicella Classico', producer: 'Zenato', year: 2020, grapes: ['Corvina', 'Rondinella'], color: 'red', q: 2, ready: true },
      { id: 'd2', name: '150+1 Barbera', producer: 'Casali del Barone', year: 2024, grapes: ['Barbera'], color: 'red', q: 1 },
      { id: 'd3', name: 'Chablis Premier Cru', producer: 'William Fèvre', year: 2021, grapes: ['Chardonnay'], color: 'white', q: 1, ready: true },
      { id: 'd4', name: 'Prosecco Brut', producer: 'Tesco', year: 2025, grapes: ['Glera'], color: 'sparkling', q: 2 },
    ] };
  const sb = await createClient();
  const { data } = await sb.from('wine_cellar').select('total,by_color,latest,bottles,updated_at').maybeSingle();
  return (data as WineCellar | null) ?? null;
}

/** Vinkällarens historik som trappsteg: [unix-sekunder, antal], förlängd till nu. */
export async function loadWineHistory(): Promise<[number, number][]> {
  let rows: { ts: string; total: number }[];
  if (DEMO) {
    rows = [['2025-10-31', 2], ['2026-01-01', 3], ['2026-10-27', 6], ['2026-10-28', 11], ['2026-10-30', 10], ['2026-10-31', 27]]
      .map(([d, n]) => ({ ts: `${d}T00:00:00Z`, total: n as number }));
  } else {
    const sb = await createClient();
    const { data } = await sb.from('wine_history').select('ts,total').order('ts');
    rows = data ?? [];
  }
  const pts: [number, number][] = [];
  for (const r of rows) {
    const t = Math.round(Date.parse(r.ts) / 1000);
    if (pts.length) pts.push([t - 1, pts[pts.length - 1][1]]); // trappsteg: gamla värdet fram till ändringen
    pts.push([t, r.total]);
  }
  if (pts.length) pts.push([Math.round(Date.now() / 1000), pts[pts.length - 1][1]]);
  return pts;
}

export type Warnings = { smhi: SmhiWarning[]; vma: Vma[]; storms: Storm[] };

/**
 * SMHI:s vädervarningar och VMA (Krisinformation) för området (WARNING_AREA, standard Södermanland/Eskilstuna)
 * samt kommande oväder ur prognosen. Cachas 5 min; en källa som inte svarar ger bara tom lista.
 */
async function loadWarningsFresh(weather: WeatherSummary | null): Promise<Warnings> {
  const area = new RegExp(process.env.WARNING_AREA ?? 'Södermanland|Eskilstuna', 'i');
  const stormList = storms(weather?.hours ?? []);
  if (DEMO) {
    return {
      smhi: [{ id: 'd1', level: 'yellow', event: 'Kraftig vind', area: 'Södermanlands län', start: Date.now() + 6 * 3600_000, end: Date.now() + 20 * 3600_000, text: 'Byvindar 23–25 m/s.' }],
      vma: [], storms: stormList,
    };
  }
  const get = async (url: string) => {
    try {
      const res = await fetch(url, { next: { revalidate: 300 }, signal: AbortSignal.timeout(6000) });
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    }
  };
  const [s, v] = await Promise.all([
    get('https://opendata-download-warnings.smhi.se/ibww/api/version/1/warning.json'),
    get('https://api.krisinformation.se/v3/vmas'),
  ]);
  return { smhi: s ? smhiWarnings(s, area) : [], vma: v ? vmas(v, area) : [], storms: stormList };
}

/**
 * Pendling (Trafikverket via edge-funktionen trafik). COMMUTE=off stänger av, COMMUTE=road ger vägen och alla tåg
 * från Eskilstuna C, men ingen tågpendling (t.ex. Ulrikas).
 * Null om avstängt
 * eller om källan inte svarar.
 */
async function loadCommuteFresh(): Promise<Commute | null> {
  if (process.env.COMMUTE === 'off') return null;
  const roadOnly = (c: Commute): Commute => (process.env.COMMUTE === 'road' ? { ...c, out: [], home: [], trains: false } : c);
  if (DEMO) {
    const at = (min: number) => new Date(Math.floor(Date.now() / 60_000) * 60_000 + min * 60_000).toISOString();
    return withHomeAt(roadOnly(parseCommute({
      out: [
        { AdvertisedTrainIdent: '954', AdvertisedTimeAtLocation: at(12), EstimatedTimeAtLocation: at(19), LocationSignature: 'Et', ToLocation: [{ LocationName: 'U' }], TrackAtLocation: '1', Deviation: [{ Description: 'Försenad' }] },
        { AdvertisedTrainIdent: '10922', AdvertisedTimeAtLocation: at(44), LocationSignature: 'Et', ToLocation: [{ LocationName: 'Cst' }], TrackAtLocation: '1' },
        { AdvertisedTrainIdent: '958', AdvertisedTimeAtLocation: at(72), Canceled: true, LocationSignature: 'Et', ToLocation: [{ LocationName: 'U' }], Deviation: [{ Description: 'Inställt' }] },
      ],
      home: [{ AdvertisedTrainIdent: '10921', AdvertisedTimeAtLocation: at(25), LocationSignature: 'Cst', ToLocation: [{ LocationName: 'Et' }], TrackAtLocation: '16a' }],
      arrivals: [{ AdvertisedTrainIdent: '954', LocationSignature: 'Cst', AdvertisedTimeAtLocation: at(75) }],
      situations: [{ Deviation: [{ Id: 'k', MessageType: 'Vägarbete', MessageTypeValue: 'MaintenanceWorks', SeverityCode: 4, Message: 'Ett avstängt körfält. Risk för köbildning.', LocationDescriptor: 'Väg 56 från Stora Ekeby till Kvicksund S', EndTime: '2027-09-30T16:00:00+02:00' }] }],
    })));
  }
  const sb = await createClient();
  // Bakgrundshämtad trafikdata (varje minut, högst 3 min gammal) går före ett direktanrop till trafik-funktionen.
  const snap = await readSnapshot<RawCommute>('*', 'trafik', 3 * 60_000);
  const { data, error } = snap ? { data: snap.data as RawCommute & { error?: string }, error: null } : await sb.functions.invoke('trafik', { body: {} });
  if (error || !data || data.error) return null;
  const c = withHomeAt(roadOnly(parseCommute(data as RawCommute)));
  // Avgångar som hushållet valt att dölja ("Dölj").
  // Gäller även utan tågpendling (COMMUTE=road): listan "Alla tåg från Eskilstuna C" har också Dölj/✕.
  const { data: skip } = c ? await sb.from('commute_skip').select('ident,dep').gt('dep', new Date(Date.now() - 3 * 3600_000).toISOString()) : { data: null };
  if (!c || !skip?.length) return c;
  const hidden = new Set(skip.map((s) => `${s.ident}|${Date.parse(s.dep as string)}`));
  const keep = (l: Train[]) => l.filter((t) => !hidden.has(`${t.ident}|${t.dep}`));
  const skipped = new Set([...c.out, ...c.home, ...c.all].filter((t) => hidden.has(`${t.ident}|${t.dep}`)).map((t) => `${t.ident}|${t.dep}`)).size;
  return { ...c, out: keep(c.out), home: keep(c.home), all: keep(c.all), skipped };
}

/** TV-fjärren (The Frame via SmartThings, Google TV och soundbar via Chromecast). Null utan TV i Homey. */
async function loadTvFresh(): Promise<TvRemote | null> {
  if (DEMO) return { zone: 'vardagsrum', tv: { id: 'tv', name: 'Samsung The Frame 75', on: true }, cast: { id: 'tv', playing: true, muted: false }, bar: null };
  if (process.env.CONTROL === 'hue') return null;
  const sb = await createClient();
  const { data: devices } = await sb.from('devices').select('id,name,class,zone_id,driver_id').in('class', ['tv', 'speaker']).eq('available', true);
  if (!devices?.some((d) => d.class === 'tv')) return null;
  const { data: caps } = await sb.from('capability_state').select('device_id,capability_id,value_bool,value_num')
    .in('device_id', devices.map((d) => d.id)).in('capability_id', TV_CAPS);
  return tvRemote(devices as TvDevice[], (caps ?? []) as TvCap[]);
}

export type TvStatus = { device_id: string; is_on: boolean; app_name: string | null; media_title: string | null; media_artist: string | null; media_status: string; updated_at: string; changed_at?: string; current_app?: string | null };

/**
 * TV-status från den lokala TV-agenten (agents/tv-adb): en rad per enhet (Google TV, The Frame).
 * Bara färsk data (agenten skickar minst varje minut); äldre rader räknas inte.
 */
async function loadTvStatusesFresh(): Promise<TvStatus[]> {
  if (DEMO) return [
    { device_id: 'google-tv', is_on: true, app_name: 'Netflix', media_title: 'Stranger Things', media_artist: 'S4:E1 Chapter One', media_status: 'playing', updated_at: new Date().toISOString() },
    { device_id: 'the-frame', is_on: false, app_name: 'Konstläge', media_title: null, media_artist: null, media_status: 'none', updated_at: new Date().toISOString() },
  ];
  const sb = await createClient();
  const { data } = await sb.from('tv_status').select('device_id,is_on,current_app,app_name,media_title,media_artist,media_status,updated_at,changed_at').order('updated_at', { ascending: false });
  return ((data ?? []) as TvStatus[]).filter((r) => Date.now() - Date.parse(r.updated_at) <= 3 * 60_000);
}

/** Dörr/fönster-händelser: open = true när kontakten bröts. Nyast först. */
export type ContactEvent = { device: string; ts: number; open: boolean };

/** Logg för dörr- och fönstersensorer (alarm_contact) de senaste `days` dagarna. Upprepade värden slås ihop. */
export async function loadContactLog(ids: string[], days = 7): Promise<ContactEvent[]> {
  if (!ids.length) return [];
  let rows: { device_id: string; ts: string; value: number }[];
  if (DEMO) {
    const now = Date.now();
    rows = ids.flatMap((id, i) => Array.from({ length: 6 }, (_, k) => [
      { device_id: id, ts: new Date(now - (k * 9 + i * 3 + 1) * 3600_000).toISOString(), value: 1 },
      { device_id: id, ts: new Date(now - (k * 9 + i * 3 + 1) * 3600_000 + (4 + i * 7) * 60_000).toISOString(), value: 0 },
    ]).flat());
  } else {
    const sb = await createClient();
    const { data } = await sb.from('readings').select('device_id,ts,value')
      .eq('capability_id', 'alarm_contact').in('device_id', ids)
      .gte('ts', new Date(Date.now() - days * 86400_000).toISOString()).order('ts', { ascending: true }).limit(2000);
    rows = data ?? [];
  }
  rows.sort((a, b) => a.ts.localeCompare(b.ts));
  const last = new Map<string, boolean>();
  const out: ContactEvent[] = [];
  for (const r of rows) {
    const open = r.value > 0;
    if (last.get(r.device_id) === open) continue;
    last.set(r.device_id, open);
    out.push({ device: r.device_id, ts: Date.parse(r.ts), open });
  }
  return out.reverse();
}

/** Vägärenden inom en ruta [minLon, minLat, maxLon, maxLat] (helgtrafik och resor från kalendern), med position. */
export async function loadArea(box: [number, number, number, number]): Promise<RoadEvent[]> {
  const keep = (d: RawDeviation) => !!d.Geometry?.Point?.WGS84;
  if (DEMO) {
    const dev = (Id: string, WGS84: string, RoadNumber: string, MessageType: string, MessageTypeValue: string, SeverityCode: number, LocationDescriptor: string) =>
      ({ Deviation: [{ Id, Geometry: { Point: { WGS84 } }, RoadNumber, MessageType, MessageTypeValue, SeverityCode, LocationDescriptor }] });
    return parseRoad([
      dev('d1', 'POINT (16.95 59.31)', 'E20', 'Vägarbete', 'RoadMaintenance', 4, 'E20 vid Strängnäs i riktning mot Stockholm'),
      dev('d2', 'POINT (16.47 59.42)', 'Väg 230', 'Olycka', 'Accident', 3, 'Väg 230 vid Torshälla'),
    ], Date.now(), keep);
  }
  const sb = await createClient();
  const { data, error } = await sb.functions.invoke('trafik', { body: { area: box } });
  if (error || !data || data.error) return [];
  return parseRoad((data as { situations: RawCommute['situations'] }).situations, Date.now(), keep);
}

/**
 * Ort → koordinater via OpenStreetMap Nominatim. Bara platsnamnet skickas (aldrig titel eller annat från kalendern),
 * svaret cachas 30 dagar. Null om platsen inte hittas.
 */
export async function geocode(q: string): Promise<{ lat: number; lon: number } | null> {
  const place = q.trim().slice(0, 120);
  if (!place) return null;
  if (DEMO) return /mariefred/i.test(place) ? { lat: 59.2597, lon: 17.2207 } : null;
  // Sverige först; ger det ingen användbar träff (t.ex. holmen "Köpenhamn" i Småland) söks även grannländerna,
  // så att resor till Köpenhamn, Oslo och Helsingfors hittas.
  const search = async (countries: string) => {
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=${countries}&q=${encodeURIComponent(place)}`, {
        headers: { 'User-Agent': 'home-dashboard/1.0', 'Accept-Language': 'sv' },
        next: { revalidate: 30 * 86400 },
        signal: AbortSignal.timeout(5000),
      });
      const [hit] = res.ok ? ((await res.json()) as GeoHit[]) : [];
      return usableHit(hit) ? { lat: Number(hit.lat), lon: Number(hit.lon) } : null;
    } catch {
      return null;
    }
  };
  return (await search('se')) ?? (await search('se,dk,no,fi'));
}

/** Orter för "i närheten" (POLICE_AREAS, kommaseparerade; standard Eskilstuna). */
export const POLICE_AREAS = (process.env.POLICE_AREAS ?? 'Eskilstuna').split(',').map((s) => s.trim()).filter(Boolean);

/** Hur långt bakåt Polisens händelser visas på Larm (Hem visar bara allvarliga från senaste 3 h). */
export const POLICE_DAYS = 7;

/** Polisens händelser i närheten (hela kommunen, `expandAreas`) senaste veckan (öppet API, cachas 10 min). Tom lista vid fel. */
async function loadPoliceFresh(): Promise<PoliceEvent[]> {
  if (DEMO) {
    const t = (min: number) => { const d = new Date(Date.now() - min * 60_000); return `${d.toISOString().slice(0, 10)} ${d.toISOString().slice(11, 19)} +00:00`; };
    return parsePolice([
      { id: 1, datetime: t(40), name: 'x, Brand, Eskilstuna', summary: 'Brand i flerbostadshus, räddningstjänsten på plats.', url: '/a/', type: 'Brand' },
      { id: 2, datetime: t(300), name: 'x, Stöld, Eskilstuna', summary: 'Stöld i butik.', url: '/b/', type: 'Stöld' },
    ], POLICE_AREAS);
  }
  try {
    const places = expandAreas(POLICE_AREAS);
    const res = await fetch(`https://polisen.se/api/events?locationname=${encodeURIComponent(places.join(';'))}`, {
      // Ingen egen User-Agent: polisen.se svarar 400 på "home-dashboard/1.0" (kontrollerat 2026-11-28).
      next: { revalidate: 600 }, signal: AbortSignal.timeout(6000),
    });
    return res.ok ? parsePolice((await res.json()) as RawPolice[], places, Date.now(), POLICE_DAYS * 24) : [];
  } catch {
    return [];
  }
}

/** Personer (Life360) och prylar (Apple Hitta) via Homey-apparna. */
async function loadLocateFresh(): Promise<{ members: Member[]; items: Item[] }> {
  if (DEMO) {
    const t = new Date().toISOString();
    const c = (device_id: string, capability_id: string, v: number | boolean | string) => ({ device_id, capability_id, last_updated: t,
      value_num: typeof v === 'number' ? v : null, value_bool: typeof v === 'boolean' ? v : null, value_text: typeof v === 'string' ? v : null });
    return buildLocate(
      [
        { id: 'l1', name: 'Fredrik Demo', driver_id: 'life360' }, { id: 'l2', name: 'Ulrika Demo', driver_id: 'life360' },
        { id: 'f1', name: 'Apple Watch - Apple Watch för Fredrik', driver_id: 'findmy' }, { id: 'f2', name: 'AirPods - Fredriks AirPods', driver_id: 'findmy' },
      ],
      [
        c('l1', 'life360_place', 'Hem'), c('l1', 'measure_battery', 90), c('l1', 'life360_stay', '1 h 4 min'), c('l1', 'life360_latitude', 59.376), c('l1', 'life360_longitude', 16.5097),
        c('l2', 'life360_place', ''), c('l2', 'life360_address', 'Kungsgatan 3, Eskilstuna'), c('l2', 'measure_battery', 41), c('l2', 'life360_latitude', 59.37), c('l2', 'life360_longitude', 16.51),
        c('f1', 'alarm_is_home', true), c('f1', 'measure_battery', 3), c('f1', 'alarm_battery', true), c('f1', 'send_sound', false),
        c('f2', 'alarm_is_home', false), c('f2', 'measure_distance', 16.05), c('f2', 'send_sound', false), c('f2', 'measure_latitude', 59.3777), c('f2', 'measure_longitude', 16.7927),
      ],
    );
  }
  const sb = await createClient();
  // Life360 via shared_locate(): eget hushåll + hushåll som delar (household_shares). Hitta-prylar bara egna.
  const [shared, own] = await Promise.all([
    sb.rpc('shared_locate'),
    sb.from('devices').select('id,name,driver_id').eq('available', true).ilike('driver_id', '%findmy%'),
  ]);
  const rows = (shared.data ?? []) as (LocCap & { name: string; driver_id: string })[];
  const lifeDevices = [...new Map(rows.map((r) => [r.device_id, { id: r.device_id, name: r.name, driver_id: r.driver_id }])).values()];
  const items = own.data ?? [];
  const { data: caps } = items.length
    ? await sb.from('capability_state').select('device_id,capability_id,value_num,value_bool,value_text,last_updated').in('device_id', items.map((d) => d.id))
    : { data: [] };
  return buildLocate([...lifeDevices, ...items], [...rows, ...(caps ?? [])], PLACE);
}

/**
 * Kommunens driftinformation (Eskilstuna). KOMMUN_AREA = områdestagg (t.ex. munktellstaden-norr),
 * KOMMUN_WORDS = ord i titeln som räknas som "ditt område" (t.ex. Slagsta,Cellovägen). Cachas 30 min.
 */
async function loadMunicipalFresh(): Promise<MuniItem[]> {
  const area = process.env.KOMMUN_AREA?.trim() || null;
  const words = (process.env.KOMMUN_WORDS ?? '').split(',').map((w) => w.trim()).filter(Boolean);
  if (DEMO) {
    return toItems([
      { id: 'b', url: '/d/b', startDate: '14 oktober 2026', endDate: '31 december 2026', title: 'Avstängning av Klostergatan, Axenborgsgatan och S:t Johannesgatan', tags: [{ name: 'munktellstaden-norr', title: 'Munktellstaden / Norr' }] },
      { id: 'a', url: '/d/a', startDate: '10 november 2026', endDate: '24 november 2026', title: 'Avstängning av Storgatan i korsningen med Klostergatan', tags: [{ name: 'torshälla', title: 'Torshälla' }] },
    ], area ?? 'munktellstaden-norr', words);
  }
  const page = async (q: string) => {
    try {
      const res = await fetch(`https://www.eskilstuna.se/driftinformation${q}`, {
        headers: { 'User-Agent': 'home-dashboard/1.0' }, next: { revalidate: 1800 }, signal: AbortSignal.timeout(8000),
      });
      return res.ok ? extractHits(await res.text()) : [];
    } catch {
      return [];
    }
  };
  // Hela listan visar bara de 10 senaste; det egna området hämtas separat så att inget eget missas.
  const [all, mine] = await Promise.all([page(''), area ? page(`?tags=${encodeURIComponent(area)}`) : Promise.resolve([])]);
  return toItems([...mine, ...all], area, words);
}

/** Vägväderhistorik för en VViS-station (Trafikverket sparar ca 7 dygn bakåt). Rader: [t, luft, väg, dagg, fukt, vind, byar, nederbörd mm]. */
export type RoadHistRow = [number, number | null, number | null, number | null, number | null, number | null, number | null, number];
export async function loadRoadHistory(station: string, period: PeriodKey): Promise<RoadHistRow[]> {
  const p = PERIODS[period];
  const [n, unit] = p.bucket.split(' ');
  const bucket = Number(n) * (unit.startsWith('hour') ? 3600 : unit.startsWith('day') ? 86400 : 60);
  if (DEMO) {
    const now = Math.floor(Date.now() / 1000 / bucket) * bucket;
    return Array.from({ length: Math.min(200, (p.hours * 3600) / bucket) }, (_, i) => {
      const t = now - i * bucket, w = Math.sin(t / 20000);
      return [t, 2 + 3 * w, 1 + 3 * w, w, 85 + 10 * w, 3 + 2 * w, 6 + 3 * w, i % 7 === 0 ? 0.4 : 0] as RoadHistRow;
    }).reverse();
  }
  const sb = await createClient();
  const { data, error } = await sb.functions.invoke('trafik', { body: { history: station, hours: p.hours, bucket } });
  if (error || !data || data.error) return [];
  return (data as { rows: RoadHistRow[] }).rows;
}

/** Hemtågen: "hemma hh:mm" = ankomst Eskilstuna C (med försening) + promenaden hem. */
function withHomeAt(c: Commute | null): Commute | null {
  const w = c?.trains ? homeWalkMin(PLACE) : null;
  if (!c || !w) return c;
  const add = (l: Train[]) => l.map((t) => (t.arr != null && !t.canceled ? { ...t, homeAt: t.arr + (t.delay + w) * 60_000 } : t));
  return { ...c, home: add(c.home), recent: c.recent && { ...c.recent, home: add(c.recent.home) } };
}

// Per förfrågan (React cache): layout och sida som läser samma data hämtar den bara en gång.
export const loadHome = cache(loadHomeFresh);

/** Senaste värdet från en Homey-enhet (driver `homey:…`), eller null om hushållet saknar Homey. */
export const loadHomeySeen = cache(async (): Promise<number | null> => {
  if (DEMO) return null;
  try {
    const sb = await createClient();
    const { data } = await sb.from('capability_state').select('last_updated, devices!inner(driver_id)')
      .like('devices.driver_id', 'homey:%').order('last_updated', { ascending: false }).limit(1);
    const t = data?.[0]?.last_updated as string | undefined;
    return t ? Date.parse(t) : null;
  } catch {
    return null;
  }
});
export const loadWeather = cache(loadWeatherFresh);
export const loadNet = cache(loadNetFresh);
export const loadCommute = cache(loadCommuteFresh);
export const loadLocate = cache(loadLocateFresh);
export const loadPrices = cache(loadPricesFresh);
export const loadFlows = cache(loadFlowsFresh);
export const loadVariables = cache(loadVariablesFresh);
export const loadNowPlaying = cache(loadNowPlayingFresh);
export const loadTv = cache(loadTvFresh);
export const loadTvStatuses = cache(loadTvStatusesFresh);
export const loadWine = cache(loadWineFresh);
export const loadPolice = cache(loadPoliceFresh);
export const loadMunicipal = cache(loadMunicipalFresh);
export const loadHueScenes = cache(loadHueScenesFresh);
export const loadNameDay = cache(loadNameDayFresh);
export const loadOpeningsToday = cache(loadOpeningsTodayFresh);
export const loadWarnings = cache(loadWarningsFresh);
