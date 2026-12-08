// Flygets tider hos Swedavia (FlightInfo v2): { airport: "ARN", kind: "arrivals" | "departures", date: "2026-12-08", flight: "SK1417" }
// → { scheduled, estimated, actual, canceled } (UTC, ISO) för flyget, eller { found: false }.
// Anropas av webben med användarens JWT. Nyckeln ligger i Vault (swedavia_api_key); saknas den svarar funktionen 503.
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const AIRPORTS = new Set(["ARN", "BMA", "GOT", "MMX", "LLA", "UME", "OSD", "KRN", "VBY", "RNB"]);
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const cache = new Map<string, { at: number; flights: unknown[] }>();
let key: string | null = null;

type Time = { scheduledUtc?: string; estimatedUtc?: string; actualUtc?: string };
type F = { flightId?: string; departureTime?: Time; arrivalTime?: Time; locationAndStatus?: { flightLegStatus?: string };
  codeShareData?: { codeShareFlightId?: string }[] | string[] };
const norm = (s: string) => s.replace(/\s+/g, "").toUpperCase();

Deno.serve(async (req) => {
  try {
    const jwt = req.headers.get("authorization")?.replace(/^Bearer /i, "");
    if (!jwt || !(await db.auth.getUser(jwt)).data.user) return json({ error: "unauthorized" }, 401);
    const p = await req.json().catch(() => ({}));
    const airport = String(p.airport ?? ""), kind = p.kind === "arrivals" ? "arrivals" : p.kind === "departures" ? "departures" : null;
    const date = String(p.date ?? ""), flight = norm(String(p.flight ?? ""));
    if (!AIRPORTS.has(airport) || !kind || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^[A-Z0-9]{2}\d{1,4}[A-Z]?$/.test(flight)) return json({ error: "ogiltig fråga" }, 400);
    if (!key) key = (await db.rpc("get_secret", { secret_name: "swedavia_api_key" })).data as string | null;
    if (!key) return json({ error: "nyckel saknas" }, 503);
    const ck = `${airport}:${kind}:${date}`;
    let hit = cache.get(ck);
    if (!hit || Date.now() - hit.at > 300_000) {
      const res = await fetch(`https://api.swedavia.se/flightinfo/v2/${airport}/${kind}/${date}`, {
        headers: { "Ocp-Apim-Subscription-Key": key, accept: "application/json" },
      });
      if (!res.ok) return json({ error: `swedavia ${res.status}` }, 502);
      const body = await res.json();
      hit = { at: Date.now(), flights: (body.flights ?? []) as unknown[] };
      if (cache.size > 60) cache.clear();
      cache.set(ck, hit);
    }
    const f = (hit.flights as F[]).find((x) => (x.flightId && norm(x.flightId) === flight)
      || (x.codeShareData ?? []).some((c) => norm(typeof c === "string" ? c : c.codeShareFlightId ?? "") === flight));
    if (!f) return json({ found: false });
    const t = kind === "arrivals" ? f.arrivalTime : f.departureTime;
    return json({ found: true, scheduled: t?.scheduledUtc ?? null, estimated: t?.estimatedUtc ?? null, actual: t?.actualUtc ?? null,
      canceled: f.locationAndStatus?.flightLegStatus === "CAN", status: f.locationAndStatus?.flightLegStatus ?? null });
  } catch (e) {
    return json({ error: String(e) }, 502);
  }
});
