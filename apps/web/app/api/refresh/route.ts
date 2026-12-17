import { NextResponse } from 'next/server';
import { buildCalendar, calendarConfigured } from '@/lib/calendar-source';
import { monthsWindow } from '@/lib/calendar-view';
import { calKey, household, writeSnapshot } from '@/lib/snapshot-source';
import { createClient, SUPABASE_URL } from '@/lib/supabase/server';
import { encryptionConfigured } from '@/lib/crypto';
import { syncAllGarmin } from '@/lib/sources-source';

// Hämtar data i förväg och sparar den i tabellen snapshots, så att Hem läser färdigt i stället för att anropa källorna.
// Anropas av pg_cron (header x-refresh-secret = cron_secret ur Vault; databasen kontrollerar den, webben sparar ingen egen)
// och av knappen "Hämta färsk data" (inloggad). ?what=trafik | cal | all (standard all) | garmin (varje timme, bara med nyckel: alla användares Garmin-data).
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function POST(req: Request) {
  const secret = req.headers.get('x-refresh-secret');
  const what = new URL(req.url).searchParams.get('what') ?? 'all';
  if (!secret) {
    const sb = await createClient();
    const { data } = await sb.auth.getClaims();
    if (!data?.claims) return NextResponse.json({ error: 'Logga in' }, { status: 401 });
  }
  const t0 = Date.now();
  const done: Record<string, boolean> = {};

  if (what === 'trafik' || what === 'all') {
    // Med nyckeln anropas trafik-funktionen direkt (x-cron-secret), annars som den inloggade användaren.
    const raw = secret
      ? await fetch(`${SUPABASE_URL}/functions/v1/trafik`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-cron-secret': secret }, body: '{}', signal: AbortSignal.timeout(15_000) })
        .then((r) => (r.ok ? r.json() : null)).catch(() => null)
      : await (await createClient()).functions.invoke('trafik', { body: {} }).then((r) => r.data).catch(() => null);
    done.trafik = !!raw && !raw.error && await writeSnapshot('*', 'trafik', raw, secret);
  }

  if ((what === 'cal' || what === 'all') && calendarConfigured() && household()) {
    // Hems fönster (idag + 30 dagar) och Kalender-sidans två månader.
    const w = monthsWindow();
    for (const range of [{ back: 0, days: 30 }, { back: w.back, days: w.ahead }]) {
      const cal = await buildCalendar(range).catch(() => null);
      done[calKey(range)] = !!cal && await writeSnapshot(household(), calKey(range), cal, secret);
    }
  }

  // Datakällor per användare (Garmin): bara bakgrundsjobbet, ingår inte i all. Utan SOURCES_ENC_KEY görs inget (inga felmarkeringar).
  if (what === 'garmin' && secret) {
    if (!encryptionConfigured()) {
      console.info('Garmin: SOURCES_ENC_KEY saknas, hoppar över');
      return NextResponse.json({ ok: true, skipped: 'SOURCES_ENC_KEY saknas' });
    }
    const g = await syncAllGarmin(secret).catch(() => null);
    console.info(`Garmin due=${g?.due ?? '?'} ok=${g?.ok ?? '?'} fel=${g?.failed ?? '?'} ms=${Date.now() - t0}`);
    return NextResponse.json({ ok: !!g && g.failed === 0, ...g, ms: Date.now() - t0 }, { status: g && g.failed === 0 ? 200 : 207 });
  }

  const ok = Object.values(done).every(Boolean);
  console.info(`Uppdatera ${Object.entries(done).map(([k, v]) => `${k}=${v ? 'ok' : 'fel'}`).join(' ')} ms=${Date.now() - t0}`);
  // 207: något gick inte att spara (sidan visar då det som fanns).
  return NextResponse.json({ ok, done, ms: Date.now() - t0 }, { status: ok ? 200 : 207 });
}
