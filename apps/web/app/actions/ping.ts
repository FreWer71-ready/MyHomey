'use server';
import { createClient } from '@/lib/supabase/server';
import { loadSettings } from '@/lib/settings-source';

// "Ringa mobilen" via ntfy (Android): brådskande notis som larmar tills den stängs (appens upprepade larm).
// NTFY_TOPICS = "Ulrika=<hemlig kanal>,Fredrik=<...>" (förnamn=kanal) och mobiler tillagda på Inställningar, NTFY_SERVER (standard https://ntfy.sh).
// Kanalnamnen är hemliga: den som känner till en kanal kan pinga telefonen. De får aldrig hamna i loggar eller svar.

/** Förnamn → kanal: NTFY_TOPICS i Vercel plus mobiler tillagda på Inställningar (de går före vid samma namn). */
async function topics(): Promise<Map<string, string>> {
  const st = await loadSettings();
  const gone = new Set((st.hiddenPhones ?? []).map((n) => n.toLowerCase()));
  const env = (process.env.NTFY_TOPICS ?? '').split(',').map((x) => x.split('=').map((s) => s.trim()))
    .filter(([n, t]) => n && t && /^[\w-]{12,64}$/.test(t)).map(([n, t]) => [n.toLowerCase(), t] as [string, string])
    .filter(([n]) => !gone.has(n)); // borttagna på Inställningar
  return new Map([...env, ...(st.phones ?? []).map((p) => [p.name.toLowerCase(), p.topic] as [string, string])]);
}

/** Förnamn med en Ringa-knapp: de med kopplad mobil, begränsat till de valda på Inställningar. */
export async function pingableNames(): Promise<string[]> {
  const st = await loadSettings();
  const all = [...(await topics()).keys()];
  return st.pingPeople ? all.filter((n) => st.pingPeople!.some((p) => p.toLowerCase() === n)) : all;
}

/** Alla förnamn med kopplad mobil (för Inställningar). */
export async function phoneNames(): Promise<string[]> {
  return [...(await topics()).keys()];
}

export async function pingPhone(first: string): Promise<{ ok: boolean; error?: string }> {
  const topic = (await topics()).get(first.toLowerCase());
  if (!topic) return { ok: false, error: 'Ingen mobil kopplad' };
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { ok: false, error: 'Inte inloggad' };
  const { data: allowed } = await sb.rpc('is_allowed');
  if (allowed !== true) return { ok: false, error: 'Saknar behörighet' };
  try {
    const res = await fetch(`${process.env.NTFY_SERVER || 'https://ntfy.sh'}/${topic}`, {
      method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(8000),
      headers: { Title: 'Hitta mobilen', Priority: 'urgent', Tags: 'rotating_light,mag' },
      body: 'Här är jag! Larmet skickades från dashboarden – stäng det här.',
    });
    return res.ok ? { ok: true } : { ok: false, error: `ntfy svarade ${res.status}` };
  } catch {
    return { ok: false, error: 'ntfy svarar inte' };
  }
}
