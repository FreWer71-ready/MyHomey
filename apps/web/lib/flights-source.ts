import 'server-only';
import { createClient } from './supabase/server';
import { loadLocate } from './data';
import { loadCalendarServer } from './calendar-source';
import { positionHistory } from './onboard-source';
import { positionDevices } from './onboard.ts';
import { detectFlights, mergeFlight, parseFlightEvent, sameFlight, swedaviaLookup, type Flight, type FlightCand } from './flights.ts';

const iso = (ms: number) => new Date(ms).toISOString();
const H = 3600_000, DAY = 24 * H;
/** Positionerna sparas sedan 15 nov 2026; äldre finns inte. */
const SCAN_START = Date.parse('2026-11-15T00:00:00Z');
/** Kalendern läses 60 dagar bakåt (flyg i framtiden räknas först när de gått). */
const CAL_BACK = 60;

type Row = { id: string; flight_no: string | null; dep: string; arr: string; from_code: string | null; to_code: string | null; km: number;
  source: Flight['source']; delay_min: number | null; canceled: boolean; settled: boolean; hidden?: boolean };
const toCand = (r: Row): FlightCand => ({ no: r.flight_no, dep: Date.parse(r.dep), arr: Date.parse(r.arr), from: r.from_code, to: r.to_code, km: r.km, source: r.source });
const toRow = (c: Partial<FlightCand>) => ({
  ...(c.no !== undefined && { flight_no: c.no }), ...(c.dep != null && { dep: iso(c.dep) }), ...(c.arr != null && { arr: iso(c.arr) }),
  ...(c.from !== undefined && { from_code: c.from }), ...(c.to !== undefined && { to_code: c.to }), ...(c.km != null && { km: c.km }),
  ...(c.source && { source: c.source }),
});

type Sb = Awaited<ReturnType<typeof createClient>>;

/** Nya flyg ur positionen sedan förra genomsökningen (högst 4 omgångar à 1 000 positioner per anrop). */
async function scanPositions(sb: Sb, now: number): Promise<FlightCand[]> {
  const { data: scan } = await sb.from('flight_scan').select('until').maybeSingle();
  let since = scan?.until ? Date.parse(scan.until as string) : SCAN_START;
  const locate = await loadLocate();
  const devices = positionDevices(locate.members, locate.items, process.env.HOUSEHOLD ?? '');
  if (!devices.length) return [];
  const found: FlightCand[] = [];
  for (let i = 0; i < 4 && since < now; i++) {
    const pos = await positionHistory(devices, since, undefined, 1); // 1 000 rader per omgång
    found.push(...detectFlights(pos));
    const last = pos.at(-1)?.ts;
    // Fler än 1 000 positioner: fortsätt från den sista (den tas med igen så att ett hopp över gränsen hittas).
    since = pos.length >= 1000 && last && last > since ? last : now;
    if (since === now) break;
  }
  await sb.from('flight_scan').upsert({ until: iso(Math.min(since, now)) });
  return found;
}

async function calendarFlights(now: number): Promise<FlightCand[]> {
  const cal = await loadCalendarServer({ back: CAL_BACK, days: 1 });
  return (cal?.days ?? []).flatMap((d) => d.timed).map(parseFlightEvent)
    .filter((f): f is FlightCand => !!f && f.dep < now);
}

/** Förseningen ur Swedavia (ankomst, annars avgång), högst 3 dygn efter flyget; därefter ges flyget upp som okänt. */
async function settleDelays(sb: Sb, now: number) {
  const { data } = await sb.from('flights').select('id,flight_no,dep,arr,from_code,to_code').eq('settled', false).eq('hidden', false)
    .lt('arr', iso(now - 30 * 60_000)).order('dep', { ascending: false }).limit(5);
  for (const r of (data ?? []) as Row[]) {
    const dep = Date.parse(r.dep), arr = Date.parse(r.arr);
    const q = swedaviaLookup({ from: r.from_code, to: r.to_code, no: r.flight_no });
    if (!q || now - arr > 3 * DAY) { await sb.from('flights').update({ settled: true }).eq('id', r.id); continue; }
    const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm' }).format(q.kind === 'arrivals' ? arr : dep);
    const { data: d, error } = await sb.functions.invoke('flyg', { body: { airport: q.airport, kind: q.kind, date: day, flight: r.flight_no } });
    if (error || !d?.found) continue; // Ingen nyckel eller inte publicerat än: försök igen senare.
    const sched = Date.parse(d.scheduled), act = Date.parse(d.actual ?? '');
    if (d.canceled) { await sb.from('flights').update({ canceled: true, settled: true }).eq('id', r.id); continue; }
    if (!Number.isFinite(sched) || !Number.isFinite(act)) continue;
    const delay = Math.max(0, Math.round((act - sched) / 60_000));
    // Kalenderns tider ersätts med de riktiga när de finns (ankomsten vid ankomstflygplatsen, annars avgången).
    await sb.from('flights').update({ delay_min: delay, settled: true, ...(q.kind === 'arrivals' ? { arr: iso(act) } : { dep: iso(act) }) }).eq('id', r.id);
  }
}

/** Letar nya flyg (kalender och position), slår ihop dubbletter och stämmer av förseningar. Tyst vid fel. */
export async function settleFlights(now = Date.now()): Promise<void> {
  try {
    const sb = await createClient();
    const [cal, pos] = await Promise.all([calendarFlights(now).catch(() => []), scanPositions(sb, now).catch(() => [])]);
    const cands = [...cal, ...pos];
    if (cands.length) {
      const lo = Math.min(...cands.map((c) => c.dep)) - 4 * H;
      const { data } = await sb.from('flights').select('id,flight_no,dep,arr,from_code,to_code,km,source,hidden').gte('dep', iso(lo));
      const rows = (data ?? []) as Row[];
      for (const c of cands) {
        const old = rows.find((r) => sameFlight(toCand(r), c));
        if (!old) {
          const { data: ins } = await sb.from('flights').insert(toRow(c)).select('id,flight_no,dep,arr,from_code,to_code,km,source,hidden').single();
          if (ins) rows.push(ins as Row);
          continue;
        }
        const up = mergeFlight(toCand(old), c);
        if (up) {
          await sb.from('flights').update(toRow(up)).eq('id', old.id);
          Object.assign(old, toRow(up));
        }
      }
    }
    await settleDelays(sb, now);
  } catch {
    // Tomt: fliken visas när det finns flyg.
  }
}

export async function loadFlights(): Promise<Flight[]> {
  try {
    const sb = await createClient();
    const { data } = await sb.from('flights').select('id,flight_no,dep,arr,from_code,to_code,km,source,delay_min,canceled,settled')
      .eq('hidden', false).order('dep', { ascending: false }).limit(500);
    return ((data ?? []) as Row[]).map((r) => ({ id: r.id, no: r.flight_no, dep: Date.parse(r.dep), arr: Date.parse(r.arr), from: r.from_code, to: r.to_code,
      km: r.km, source: r.source, delay: r.delay_min, canceled: r.canceled, settled: r.settled }));
  } catch {
    return [];
  }
}
