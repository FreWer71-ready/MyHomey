'use server';
import { plan, pool, type Item } from '@/lib/homey-batch';
import { createClient } from '@/lib/supabase/server';

const SCENES = ['ljust', 'mys', 'slack', 'stad', 'varmt'];
type Result = { ok: boolean; error?: string };

/**
 * Hushåll med Hue som källa (CONTROL=hue): samma kommandon går direkt till Hue via edge-funktionen hue.
 * Ljust/Mys/Släck → rum, mood → Hue-scen, lampa → lampa.
 */
function hueBody(tag: Record<string, string>): Record<string, unknown> | null {
  if (tag.zone && tag.scene) return { action: 'room', zone: tag.zone, scene: tag.scene };
  if (tag.mood) return { action: 'activate', id: tag.mood };
  if (tag.device) {
    const num = (k: string) => (tag[k] === undefined ? undefined : Number(tag[k]));
    return { action: 'light', id: tag.device, on: tag.on === undefined ? undefined : tag.on === 'true', dim: num('dim'), temp: num('temp'), hue: num('hue'), sat: num('sat') };
  }
  return null;
}

// Skydd mot överbelastning av Homey: en skur med ~100 samtidiga webhook-anrop stängde av flödet. Därför skickas
// flera kommandon med högst CONC åt gången och en kort paus, och (HOMEY_BATCH=1, kräver uppdaterad DB Scen) lampor
// med samma värden slås ihop till ett anrop per BATCH lampor.
const CONC = 4;
const GAP_MS = 250;

/** Skickar ett kommando: Homeys webhook "scen" (flödet kör DB Scen) eller Hue i Hue-hushåll. */
async function deliver(sb: Awaited<ReturnType<typeof createClient>>, tag: Record<string, string>): Promise<Result> {
  if (process.env.CONTROL === 'hue') {
    const body = hueBody(tag);
    if (!body) return { ok: false, error: 'Stöds inte med Hue' };
    const { data, error: e } = await sb.functions.invoke('hue', { body });
    return !e && data?.ok === true ? { ok: true } : { ok: false, error: 'Hue svarar inte' };
  }
  const homeyId = process.env.HOMEY_ID;
  if (!homeyId) return { ok: false, error: 'HOMEY_ID saknas' };
  try {
    const res = await fetch(`https://webhook.homey.app/${homeyId}/scen?tag=${encodeURIComponent(JSON.stringify(tag))}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    return res.ok ? { ok: true } : { ok: false, error: `Homey svarade ${res.status}` };
  } catch {
    return { ok: false, error: 'Homey svarar inte' };
  }
}

/** Kontrollerar inloggning och behörighet en gång, skickar kommandona begränsat och loggar dem i ett svep. */
async function commands(items: Item[]): Promise<Result[]> {
  if (!items.length) return [];
  if (process.env.NODE_ENV === 'development' && process.env.DEMO_DATA) return items.map(() => ({ ok: true }));

  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return items.map(() => ({ ok: false, error: 'Inte inloggad' }));
  const { data: allowed } = await sb.rpc('is_allowed');
  if (allowed !== true) return items.map(() => ({ ok: false, error: 'Saknar behörighet' }));

  const units = plan(items, process.env.HOMEY_BATCH === '1' && process.env.CONTROL !== 'hue');
  const sent = await pool(units, CONC, GAP_MS, (u) => deliver(sb, u.tag));
  const results: Result[] = items.map(() => ({ ok: false, error: 'Inte skickat' }));
  units.forEach((u, k) => u.idx.forEach((i) => { results[i] = sent[k]; }));
  await sb.from('commands').insert(items.map((it, i) => ({ ...it.log, ok: results[i].ok, error: results[i].error ?? null })));
  return results;
}

/** Ett kommando (loggas). */
async function command(tag: Record<string, string>, log: Record<string, unknown>): Promise<Result> {
  return (await commands([{ tag, log }]))[0];
}

/** Det första felet, annars ok. */
const firstBad = (all: Result[]): Result => all.find((r) => !r.ok) ?? { ok: true };

/** Ljust/Mys/Släck i ett rum. */
export async function runScene(zoneId: string, scene: string): Promise<Result> {
  if (!SCENES.includes(scene)) return { ok: false, error: 'Okänd scen' };
  return command({ zone: zoneId, scene }, { type: 'scene', zone_id: zoneId, scene });
}

/** Samma scen i flera rum samtidigt (t.ex. Släck alla lampor). Lyckas om alla rum lyckas. */
export async function runScenes(zoneIds: string[], scene: string): Promise<Result> {
  if (!zoneIds.length) return { ok: false, error: 'Inga rum' };
  return firstBad(await commands(zoneIds.map((z) => ({ tag: { zone: z, scene }, log: { type: 'scene', zone_id: z, scene } }))));
}

/** Aktivera ett Homey-mood. */
export async function runMood(moodId: string): Promise<Result> {
  if (!/^[\w-]{1,64}$/.test(moodId)) return { ok: false, error: 'Ogiltigt mood' };
  return command({ mood: moodId }, { type: 'mood', mood_id: moodId });
}

export type LightCommand = { on?: boolean; dim?: number; temp?: number; hue?: number; sat?: number };

/** Taggen till Homey för en lampa (värden 0–1), eller ett felmeddelande. */
function lightTag(deviceId: string, c: LightCommand): { tag: Record<string, string> } | { error: string } {
  if (!/^[\w-]{1,64}$/.test(deviceId)) return { error: 'Ogiltig lampa' };
  const tag: Record<string, string> = { device: deviceId };
  if (typeof c.on === 'boolean') tag.on = String(c.on);
  for (const k of ['dim', 'temp', 'hue', 'sat'] as const) {
    const v = c[k];
    if (v === undefined) continue;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1) return { error: `Ogiltigt värde för ${k}` };
    tag[k] = String(Math.round(v * 1000) / 1000);
  }
  if (Object.keys(tag).length === 1) return { error: 'Inget att ändra' };
  return { tag };
}

/** Styr en enskild lampa: av/på, ljusstyrka, färgtemperatur eller färg (värden 0–1). */
export async function runLight(deviceId: string, c: LightCommand): Promise<Result> {
  const t = lightTag(deviceId, c);
  if ('error' in t) return { ok: false, error: t.error };
  return command(t.tag, { type: 'light', device_id: deviceId, payload: c });
}

/** Samma kommando till flera lampor (ett rum eller hela huset), t.ex. av/på eller ljusstyrka. */
export async function runLights(deviceIds: string[], c: LightCommand): Promise<Result> {
  if (!deviceIds.length || deviceIds.length > 60) return { ok: false, error: 'Inga lampor' };
  const items: Item[] = [];
  for (const id of deviceIds) {
    const t = lightTag(id, c);
    if ('error' in t) return { ok: false, error: t.error };
    items.push({ tag: t.tag, log: { type: 'light', device_id: id, payload: c } });
  }
  return firstBad(await commands(items));
}

/** Starta ett Homey-flow (vanligt eller avancerat). */
export async function runFlow(flowId: string, advanced: boolean): Promise<Result> {
  if (!/^[\w-]{1,64}$/.test(flowId)) return { ok: false, error: 'Ogiltigt flow' };
  return command({ flow: flowId, advanced: String(advanced) }, { type: 'flow', flow_id: flowId });
}

/** Aktivera en Hue-scen (statisk eller dynamisk) via edge-funktionen hue. */
export async function runHueScene(sceneId: string, dynamic: boolean): Promise<Result> {
  if (!/^[\w-]{1,64}$/.test(sceneId)) return { ok: false, error: 'Ogiltig scen' };
  if (process.env.NODE_ENV === 'development' && process.env.DEMO_DATA) return { ok: true };
  const sb = await createClient();
  const { data, error } = await sb.functions.invoke('hue', { body: { action: 'activate', id: sceneId, dynamic } });
  return error || !data?.ok ? { ok: false, error: 'Hue svarar inte' } : { ok: true };
}

/** Fjärrkontroll (TV, Google TV, soundbar): tillåtna capabilities och deras värden. */
const DEVICE_CAPS: Record<string, 'bool' | 'button' | 'level'> = {
  onoff: 'bool', volume_mute: 'bool', speaker_playing: 'bool',
  volume_up: 'button', volume_down: 'button', channel_up: 'button', channel_down: 'button', speaker_next: 'button', speaker_prev: 'button',
  volume_set: 'level',
  // Apple Hitta: spela ljud på prylen.
  send_sound: 'button',
};

/** Sätter en capability på en enhet i Homey (t.ex. volym upp på TV:n). */
export async function runDevice(deviceId: string, cap: string, value: boolean | number = true): Promise<Result> {
  if (!/^[\w-]{1,64}$/.test(deviceId)) return { ok: false, error: 'Ogiltig enhet' };
  const kind = DEVICE_CAPS[cap];
  if (!kind) return { ok: false, error: 'Stöds inte' };
  if (kind === 'level' && (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1)) return { ok: false, error: 'Ogiltig nivå' };
  if (kind !== 'level' && typeof value !== 'boolean') return { ok: false, error: 'Ogiltigt värde' };
  const v = kind === 'level' ? String(Math.round((value as number) * 100) / 100) : String(value);
  return command({ device: deviceId, cap, value: v }, { type: 'device', device_id: deviceId, payload: { cap, value } });
}

/** Släck alla tända lampor (begränsat antal samtidiga anrop, eller några få batch-anrop med HOMEY_BATCH=1). */
export async function allLightsOff(ids: string[]): Promise<Result> {
  if (!Array.isArray(ids) || ids.length > 200) return { ok: false, error: 'Ogiltig lista' };
  const items: Item[] = [];
  for (const id of ids) {
    const t = lightTag(id, { on: false });
    if ('error' in t) return { ok: false, error: t.error };
    items.push({ tag: t.tag, log: { type: 'light', device_id: id, payload: { on: false } } });
  }
  const res = await commands(items);
  const failed = res.filter((r) => !r.ok).length;
  return failed ? { ok: false, error: `${failed} av ${ids.length} lampor svarade inte` } : { ok: true };
}
