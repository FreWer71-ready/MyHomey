import 'server-only';
import { allRows } from './pages';
import { createClient } from './supabase/server';
import { matchTrain, pairReadings, parsePoint, type OnTrain, type Pos, type TrainPos } from './onboard.ts';

/** Tåg (GPS) nära positionen via edge-funktionen trafik, matchat mot positionen (bara `allowed`). Null om inget passar eller vid fel. */
export async function detectTrain(pos: Pos | null, now = Date.now(), allowed?: Set<string>): Promise<OnTrain | null> {
  if (!pos) return null;
  if (pos.src === 'life360' && pos.speed != null && pos.speed < 20) return null;
  try {
    const sb = await createClient();
    const { data, error } = await sb.functions.invoke('trafik', { body: { near: [Number(pos.at.lon.toFixed(4)), Number(pos.at.lat.toFixed(4))] } });
    if (error || !data?.trains) return null;
    const trains: TrainPos[] = (data.trains as { Train?: { AdvertisedTrainNumber?: string }; Position?: { WGS84?: string }; TimeStamp?: string; Speed?: number }[])
      .flatMap((t) => {
        const at = parsePoint(t.Position?.WGS84 ?? '');
        return at && t.Train?.AdvertisedTrainNumber && t.TimeStamp
          ? [{ train: t.Train.AdvertisedTrainNumber, at, ts: Date.parse(t.TimeStamp), speed: t.Speed ?? null }] : [];
      });
    return matchTrain(pos, trains, now, allowed);
  } catch {
    return null;
  }
}

/** Positionshistorik sedan `since` (tabellen readings): visar att man var vid stationen även när man har lämnat den. */
export async function positionHistory(devices: { id: string; src: Pos['src'] }[], since: number, until?: number, maxPages = 10): Promise<Pos[]> {
  if (!devices.length) return [];
  try {
    const sb = await createClient();
    // Resdagar ger över 1 000 rader på 40 h: alla sidor hämtas, annars saknas de senaste positionerna.
    const { data } = await allRows((a, b) => {
      let q = sb.from('readings').select('device_id,capability_id,ts,value')
        .in('device_id', devices.map((d) => d.id))
        .in('capability_id', ['life360_latitude', 'life360_longitude', 'measure_latitude', 'measure_longitude'])
        .gte('ts', new Date(since).toISOString());
      if (until != null) q = q.lte('ts', new Date(until).toISOString());
      return q.order('ts').order('device_id').order('capability_id').range(a, b);
    }, maxPages);
    return pairReadings(data as never, devices);
  } catch {
    return [];
  }
}

/** Användarens bekräftelse "Jag är på tåget" (gäller till `until`), annars null. */
export async function loadConfirmed(now = Date.now()): Promise<{ ident: string; dep: number } | null> {
  try {
    const sb = await createClient();
    const { data } = await sb.from('onboard_confirm').select('ident,dep,until').gt('until', new Date(now).toISOString()).maybeSingle();
    return data ? { ident: data.ident as string, dep: Date.parse(data.dep as string) } : null;
  } catch {
    return null;
  }
}
