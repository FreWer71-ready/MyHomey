import { NextResponse } from 'next/server';
import { bearer } from '@/lib/briefing-auth';
import { describeExport, isTestPayload, mapHealthExport, mapMedications } from '@/lib/health-ingest';
import { createClient } from '@/lib/supabase/server';

// Tar emot Apple Hälsa-data utan inloggning: appen Health Auto Export (REST API-automation, JSON) postar hit med
// "Authorization: Bearer <nyckel>". Nyckeln finns bara som sha256 i tabellen health_tokens (databasfunktionen put_health
// kontrollerar den och skriver till rätt hushåll). Släpps förbi inloggningen i middleware.ts; nyckeln är skyddet.
// Svaret har bara antal rader (och namn/nycklar på det som inte tolkas än, aldrig värden). Max 5 MB.
export const dynamic = 'force-dynamic';

const noStore = { 'Cache-Control': 'private, no-store' };
const MAX_BYTES = 5_000_000;

export async function POST(req: Request) {
  const key = bearer(req.headers.get('authorization'));
  if (!key) return NextResponse.json({ error: 'Saknar behörighet.' }, { status: 401, headers: noStore });
  const text = await req.text();
  if (text.length > MAX_BYTES) return NextResponse.json({ error: 'För stort.' }, { status: 413, headers: noStore });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: 'Ogiltig JSON.' }, { status: 400, headers: noStore });
  }
  // Testknappen i HC Webhook skickar påhittade värden ("test": true): nyckeln kontrolleras, inget sparas.
  const test = isTestPayload(body);
  const { daily, workouts } = test ? { daily: [], workouts: [] } : mapHealthExport(body);
  const meds = test ? [] : mapMedications(body);
  console.info('health-ingest antal', JSON.stringify({ dygn: daily.length, pass: workouts.length, ...(test ? { test } : {}) })); // bara antal, aldrig värden
  const seen = describeExport(body); // bara namn och nyckelstruktur, aldrig värden
  if (seen.unknownMetrics.length || Object.keys(seen.sections).length) console.info('health-ingest ej tolkat', JSON.stringify(seen));
  const sb = await createClient();
  const { data, error } = await sb.rpc('put_health', { p_token: key, p_daily: daily, p_workouts: workouts });
  if (error) return NextResponse.json({ error: 'Kunde inte spara.' }, { status: 502, headers: noStore });
  if (!data) return NextResponse.json({ error: 'Saknar behörighet.' }, { status: 401, headers: noStore });
  // Läkemedel i egen funktion; saknas den (migrationen inte körd) hoppas de över utan att övrig data påverkas.
  let medsSaved: number | null = null;
  if (meds.length > 0) {
    const r = await sb.rpc('put_meds', { p_token: key, p_meds: meds });
    medsSaved = r.error || !r.data ? null : Number((r.data as { meds?: number }).meds ?? 0);
  }
  return NextResponse.json({ ok: true, ...(data as object), ...(meds.length > 0 ? { meds: medsSaved } : {}), skipped: daily.length + workouts.length + meds.length === 0, ...(seen.unknownMetrics.length || Object.keys(seen.sections).length ? { seen } : {}) }, { headers: noStore });
}
