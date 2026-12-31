import 'server-only';
import { after } from 'next/server';
import { createClient } from './supabase/server';
import { loadCommute, loadLocate, PLACE } from './data';
import { doorTimes, DOOR_MAX_MIN } from './door.ts';
import { positionHistory } from './onboard-source';
import { positionDevices, TERMINALS } from './onboard.ts';
import { matchRide, rideFrom, ridesBetween, type Ride, type RideTrain } from './ride.ts';
import type { LatLon } from './trip.ts';
import { transitGoal } from './transit-source';
import { ROUTE_KM, delayOf, fromRow, outcome, plausibleTrips, type Ann, type Trip, isMovingo, type Ticket, type TripSource } from './trips.ts';

// Sparar tåg man varit på (vid "Jag är på tåget") och fyller i faktisk ankomst efteråt. Allt går via användarens
// inloggning och hushållets RLS. Trafikverket ger ankomsttider bara ett par timmar bakåt, så resor fylls i
// när pendlings- eller historiksidan öppnas inom {GIVE_UP} efter ankomst; därefter räknas förseningen som okänd.

const GIVE_UP = 3 * 24 * 3600_000;
const iso = (ms: number) => new Date(ms).toISOString();

/** Sparar resan för ett bekräftat tåg (riktning och planerad ankomst ur pendlingens avgångar). Gör inget om tåget inte hittas. */
export async function logTrip(ident: string, dep: number): Promise<void> {
  const c = await loadCommute().catch(() => null);
  if (!c) return;
  const pool = (list: typeof c.out) => list.find((t) => t.ident === ident && Math.abs(t.dep - dep) < 30 * 60_000 && t.arr != null);
  const out = pool([...c.out, ...(c.recent?.out ?? [])]);
  const home = out ? undefined : pool([...c.home, ...(c.recent?.home ?? [])]);
  const t = out ?? home;
  if (!t) return;
  const sb = await createClient();
  await sb.from('train_trips').upsert(
    // Bekräftat av användaren: blir "user" och visas igen även om den tagits bort tidigare.
    { ident, dep: iso(dep), arr: iso(t.arr!), from_sig: out ? 'Et' : 'Cst', to_sig: out ? 'Cst' : 'Et', product: t.product, km: ROUTE_KM, source: 'user', hidden: false },
    { onConflict: 'household_id,ident,dep' },
  );
  // Man åker ett tåg i taget: gissade tåg (position/GPS) som överlappar det bekräftade döljs i historiken.
  await sb.from('train_trips').update({ hidden: true }).in('source', ['guess', 'gps']).neq('ident', ident)
    .lt('dep', iso(t.arr!)).gt('arr', iso(dep));
}

/** Tar bort en resa som inte har avgått (man tryckte "Inte på tåget" i tid). */
export async function dropUpcomingTrip(ident: string, dep: number, now = Date.now()): Promise<void> {
  const sb = await createClient();
  await sb.from('train_trips').delete().eq('ident', ident).eq('dep', iso(dep)).gt('dep', iso(now));
}

/** Fyller i faktisk ankomst för avslutade resor (högst 10 åt gången). Fel ignoreras; nästa sidvisning försöker igen. */
export async function settleTrips(now = Date.now()): Promise<void> {
  try {
    const sb = await createClient();
    const { data } = await sb.from('train_trips').select('ident,dep,arr,to_sig').eq('settled', false).lt('arr', iso(now - 2 * 60_000)).limit(10);
    for (const r of data ?? []) {
      const arr = Date.parse(r.arr as string);
      const { data: d } = await sb.functions.invoke('trafik', { body: { train: r.ident, at: r.arr } });
      const o = outcome((d?.announcements ?? []) as Ann[], r.to_sig as string, arr, (d?.names ?? {}) as Record<string, string>);
      const patch = o ? { settled: true, canceled: o.canceled, actual_arr: o.actualArr ? iso(o.actualArr) : null, delay_min: o.actualArr ? delayOf(arr, o.actualArr) : null }
        : now - arr > GIVE_UP ? { settled: true } : null;
      if (patch) await sb.from('train_trips').update(patch).eq('ident', r.ident).eq('dep', r.dep);
    }
  } catch {
    // Tomt: resorna visas som de är.
  }
}

/** Alla sparade resor, nyast först (efter att färdiga resor fyllts i). */
/**
 * Dörr till dörr för pendlingsresor (Eskilstuna C ↔ Stockholm C): när man lämnade hemmet/jobbet och var framme,
 * ur positionshistoriken runt tåget (`doorTimes`). Bara klockslagen sparas. Varje resa prövas en gång när
 * historiken är komplett (90 min efter ankomst), högst 5 per anrop och 30 dagar bakåt. Fel ignoreras.
 */
type Ann2 = { AdvertisedTrainIdent?: string; AdvertisedTimeAtLocation?: string; EstimatedTimeAtLocation?: string; TimeAtLocation?: string;
  Canceled?: boolean; ProductInformation?: { Description?: string }[] };

const ends = (from: 'Et' | 'Cst') => (from === 'Et' ? [TERMINALS[0], TERMINALS[1]] : [TERMINALS[1], TERMINALS[0]]) as [LatLon, LatLon];

/** Rätt tåg ur positionen: avgångarna runt tiden man lämnade stationen (`trafik` { rides }) matchas mot resan (`matchRide`). */
async function rideFix(sb: Awaited<ReturnType<typeof createClient>>, pos: Parameters<typeof rideFrom>[0], from: 'Et' | 'Cst') {
  const ride = rideFrom(pos, ...ends(from));
  return ride ? trainForRide(sb, ride, from) : null;
}

async function trainForRide(sb: Awaited<ReturnType<typeof createClient>>, ride: Ride, from: 'Et' | 'Cst') {
  const { data } = await sb.functions.invoke('trafik', { body: { rides: { from, at: iso(ride.lastNear) } } });
  if (!data?.departures) return null;
  const t = (x: Ann2) => Date.parse((x.TimeAtLocation ?? x.EstimatedTimeAtLocation ?? x.AdvertisedTimeAtLocation)!);
  const arrs = new Map<string, Ann2>();
  for (const x of (data.arrivals ?? []) as Ann2[]) if (x.AdvertisedTrainIdent && x.AdvertisedTimeAtLocation) arrs.set(x.AdvertisedTrainIdent, x);
  const list: (RideTrain & { product?: string; plan: number | null })[] = (data.departures as Ann2[]).filter((x) => x.AdvertisedTrainIdent && x.AdvertisedTimeAtLocation)
    .map((x) => ({ ident: x.AdvertisedTrainIdent!, dep: Date.parse(x.AdvertisedTimeAtLocation!), actual: t(x),
      arr: arrs.has(x.AdvertisedTrainIdent!) ? t(arrs.get(x.AdvertisedTrainIdent!)!) : null,
      plan: arrs.has(x.AdvertisedTrainIdent!) ? Date.parse(arrs.get(x.AdvertisedTrainIdent!)!.AdvertisedTimeAtLocation!) : null, canceled: x.Canceled, product: x.ProductInformation?.[0]?.Description }));
  const m = matchRide(ride, list);
  return m ? (m as RideTrain & { product?: string; plan: number | null }) : null;
}

export async function settleDoor(now = Date.now()): Promise<void> {
  try {
    const work = transitGoal()?.at;
    if (!work) return;
    const sb = await createClient();
    const { data } = await sb.from('train_trips').select('ident,dep,arr,actual_arr,from_sig,to_sig,source,product').eq('door_checked', false).eq('hidden', false)
      .in('from_sig', ['Et', 'Cst']).lt('arr', iso(now - DOOR_MAX_MIN * 60_000)).gt('arr', iso(now - 30 * 86400_000)).order('arr', { ascending: false }).limit(5);
    if (!data?.length) return;
    const locate = await loadLocate();
    const devices = positionDevices(locate.members, locate.items, process.env.HOUSEHOLD ?? '');
    for (const r of data) {
      const dep = Date.parse(r.dep as string), arr = Date.parse((r.actual_arr ?? r.arr) as string), toWork = r.from_sig === 'Et';
      const pos = devices.length ? await positionHistory(devices, dep - 12 * 3600_000, arr + DOOR_MAX_MIN * 60_000) : [];
      const d = doorTimes(pos, toWork ? PLACE : work, toWork ? work : PLACE, dep);
      const door = { door_checked: true, door_from: d ? iso(d.from) : null, door_to: d ? iso(d.to) : null };
      // Gissat tåg: positionen visar när man lämnade stationen och kom fram, då byts det mot tåget som faktiskt gick då.
      const right = r.source === 'user' ? null : await rideFix(sb, pos.filter((p) => p.ts >= dep - 3 * 3600_000), r.from_sig as 'Et' | 'Cst');
      if (right && (right.ident !== r.ident || Math.abs(right.dep - dep) > 60_000)) {
        await sb.from('train_trips').update({ hidden: true, door_checked: true }).eq('ident', r.ident).eq('dep', r.dep);
        await sb.from('train_trips').upsert(
          { ident: right.ident, dep: iso(right.dep), arr: iso(right.plan ?? right.arr ?? right.actual), from_sig: r.from_sig, to_sig: r.to_sig,
            product: right.product ?? r.product, km: ROUTE_KM, source: 'gps', hidden: false, settled: false, ...door },
          { onConflict: 'household_id,ident,dep' },
        );
        continue;
      }
      await sb.from('train_trips').update(door).eq('ident', r.ident).eq('dep', r.dep);
    }
  } catch {
    // Tomt: rutan visas när det finns mätta resor.
  }
}

/**
 * Pendlingsresor ur positionen i efterhand (även när ingen sida var öppen under resan): resorna Eskilstuna C ↔ Stockholm C
 * senaste ~2 dygnen (`ridesBetween`, framme minst 10 min sedan) som saknar sparad resa (även dold) får tåget som gick då
 * (`trainForRide`) och sparas som `gps`; `settleTrips` stämmer sedan av förseningen. Högst 2 nya per anrop. Fel ignoreras.
 */
export async function settleRides(now = Date.now()): Promise<void> {
  try {
    const locate = await loadLocate();
    const devices = positionDevices(locate.members, locate.items, process.env.HOUSEHOLD ?? '');
    if (!devices.length) return;
    const pos = await positionHistory(devices, now - 40 * 3600_000);
    const rides = (['Et', 'Cst'] as const).flatMap((from) => ridesBetween(pos, ...ends(from)).map((r) => ({ r, from })))
      .filter(({ r }) => r.arrivedAt != null && r.arrivedAt < now - 10 * 60_000);
    if (!rides.length) return;
    const sb = await createClient();
    const { data } = await sb.from('train_trips').select('dep,from_sig').in('from_sig', ['Et', 'Cst']).gt('dep', iso(now - 48 * 3600_000));
    const saved = (data ?? []).map((x) => ({ dep: Date.parse(x.dep as string), from: x.from_sig as string }));
    let added = 0;
    for (const { r, from } of rides) {
      if (added >= 2) break;
      // Redan sparad (bekräftad, gissad eller dold "Fel tåg"): rör inte.
      if (saved.some((x) => x.from === from && x.dep >= r.lastNear - 45 * 60_000 && x.dep <= r.firstAway + 15 * 60_000)) continue;
      const t = await trainForRide(sb, r, from);
      if (!t) continue;
      await sb.from('train_trips').upsert(
        { ident: t.ident, dep: iso(t.dep), arr: iso(t.plan ?? t.arr ?? t.actual), from_sig: from, to_sig: from === 'Et' ? 'Cst' : 'Et',
          product: t.product ?? null, km: ROUTE_KM, source: 'gps', hidden: false, settled: false },
        { onConflict: 'household_id,ident,dep', ignoreDuplicates: true },
      );
      saved.push({ dep: t.dep, from });
      added++;
    }
  } catch {
    // Tomt: resan saknas bara i historiken.
  }
}

export async function loadTrips(): Promise<Trip[]> {
  await settleAll();
  return savedTrips();
}

async function settleAll(): Promise<void> {
  await settleRides();
  await settleTrips();
  await settleDoor();
}

/**
 * Samma avstämning som `loadTrips`, men utan att sidan väntar (Hem): den startas nu och får bli klar efter svaret.
 * Löftet skickas till `after`, inte en funktion: i en funktion får en sida inte läsa inloggningskakan.
 */
export function settleLater(): void {
  const t0 = Date.now();
  const job = settleAll().then(() => console.log(`Avstämning tåg klar=${Date.now() - t0}`), () => undefined);
  try { after(job); } catch { /* utanför en förfrågan: jobbet går ändå */ }
}

/** Sparade resor som de är, utan avstämning, nyast först. */
export async function savedTrips(): Promise<Trip[]> {
  try {
    const sb = await createClient();
    const { data } = await sb.from('train_trips').select('*').eq('hidden', false).order('dep', { ascending: false }).limit(2000);
    // Två tåg i samma riktning efter varandra kan inte båda stämma: bara den säkraste tas med (statistik, ersättning, lista).
    return plausibleTrips((data ?? []).map((r) => fromRow(r as never)));
  } catch {
    return [];
  }
}

/** Pendlarbiljetten: MOVINGO_TYPE (5/30, 30, 90, år; standard 30) och MOVINGO_PRICE (kr, valfritt). */
export const ticket = (): Ticket => ({
  type: isMovingo(process.env.MOVINGO_TYPE) ? process.env.MOVINGO_TYPE : '30',
  price: Number(process.env.MOVINGO_PRICE) > 0 ? Number(process.env.MOVINGO_PRICE) : null,
});

/**
 * Sparar resan när tågläget hittat tåget (tågets GPS eller gissat ur positionen). Finns resan redan – även bortagen
 * ("fel tåg") – ändras inget, så en borttagen gissning kommer inte tillbaka.
 */
export async function saveTrip(t: { ident: string; dep: number; arr: number | null; product: string | null }, toWork: boolean, source: TripSource): Promise<void> {
  if (t.arr == null) return;
  try {
    const sb = await createClient();
    const from = toWork ? 'Et' : 'Cst', to = toWork ? 'Cst' : 'Et';
    // Finns redan ett tåg i samma riktning strax före eller efter sparas inte en gissning som inte kan stämma.
    const { data: near } = await sb.from('train_trips').select('ident,dep,arr,source').eq('from_sig', from).eq('hidden', false)
      .gt('dep', iso(t.dep - 4 * 3600_000)).lt('dep', iso(t.arr + 2 * 3600_000));
    const others = (near ?? []).filter((r) => r.ident !== t.ident)
      .map((r) => ({ dep: Date.parse(r.dep as string), arr: Date.parse(r.arr as string), from, to, source: r.source as TripSource }));
    const me = { dep: t.dep, arr: t.arr, from, to, source };
    if (others.length && !plausibleTrips([...others, me]).includes(me)) return;
    await sb.from('train_trips').upsert(
      { ident: t.ident, dep: iso(t.dep), arr: iso(t.arr), from_sig: from, to_sig: to, product: t.product, km: ROUTE_KM, source },
      { onConflict: 'household_id,ident,dep', ignoreDuplicates: true },
    );
  } catch { /* nästa sidvisning försöker igen */ }
}

/** Ett tåg ur Dagens resa (vilket tåg som helst, inte bara pendlingen). */
export type LegTrip = { ident: string; dep: number; arr: number; from: string; to: string; product: string | null; km: number };

/**
 * Sparar ett tåg som användaren själv bekräftat i Dagens resa (source = user). Stationerna sparas med namn (historiken visar
 * dem som de är); verklig ankomst och försening fylls i efteråt av settleTrips, som slår upp namnet bland tågets stationer.
 * Bekräftas ett tåg som tagits bort visas det igen.
 */
export async function logLeg(l: LegTrip): Promise<boolean> {
  try {
    const sb = await createClient();
    const { error } = await sb.from('train_trips').upsert(
      { ident: l.ident, dep: iso(l.dep), arr: iso(l.arr), from_sig: l.from, to_sig: l.to, product: l.product, km: l.km, source: 'user', hidden: false, settled: false },
      { onConflict: 'household_id,ident,dep' },
    );
    return !error;
  } catch {
    return false;
  }
}

/** Ångra: resan döljs (raden finns kvar, så en gissning kommer inte tillbaka). */
export async function unlogLeg(ident: string, dep: number): Promise<boolean> {
  try {
    const sb = await createClient();
    const { error } = await sb.from('train_trips').update({ hidden: true }).eq('ident', ident).eq('dep', iso(dep));
    return !error;
  } catch {
    return false;
  }
}

/** Vilka av tågen (ident + avgång) som redan är sparade och synliga i historiken. Nyckel: `${ident}|${dep}`. */
export async function savedLegs(legs: { ident: string; dep: number }[]): Promise<Set<string>> {
  if (!legs.length) return new Set();
  try {
    const sb = await createClient();
    const { data } = await sb.from('train_trips').select('ident,dep').eq('hidden', false).in('ident', legs.map((l) => l.ident))
      .gte('dep', iso(Math.min(...legs.map((l) => l.dep)) - 60_000)).lte('dep', iso(Math.max(...legs.map((l) => l.dep)) + 60_000));
    return new Set((data ?? []).map((r) => `${r.ident}|${Date.parse(r.dep as string)}`));
  } catch {
    return new Set();
  }
}
