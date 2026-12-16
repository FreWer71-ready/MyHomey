// Strava API per hushåll: OAuth och hämtning av pass (bara läsning). Appen sparar passen själv (RLS), funktionen ger rådata.
// Användaranrop (JWT): authorize {state, redirect} · exchange {code, redirect} · status · activities {after?}
// Appens nycklar i Vault: strava_client_id, strava_client_secret. Inloggning per hushåll i strava_auth (bara denna funktion når den).
// Strava-appen (strava.com/settings/api) ska ha "Authorization Callback Domain" = trand.se.
import { createClient } from "npm:@supabase/supabase-js@2";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const db = createClient(SB_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const API = "https://www.strava.com/api/v3";
const SCOPE = "read,activity:read_all";
/** Återkomstadressen måste vara dashboardens egen. */
const REDIRECT = /^https:\/\/trand\.se\/[\w-]+\/api\/strava\/callback$/;
const MAX_PAGES = 5; // högst 500 pass per hämtning (Stravas gräns är 100 anrop per 15 min)

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function secret(name: string): Promise<string | null> {
  const { data, error } = await db.rpc("get_secret", { secret_name: name });
  return error || !data ? null : (data as string);
}
async function creds() {
  const [id, sec] = await Promise.all([secret("strava_client_id"), secret("strava_client_secret")]);
  return id && sec ? { id, secret: sec } : null;
}

type Auth = { access_token: string; refresh_token: string; expires_at: string; athlete_id?: number | null };

async function token(body: Record<string, string>): Promise<Auth> {
  const c = await creds();
  if (!c) throw new Error("Strava-appen saknas");
  const res = await fetch("https://www.strava.com/oauth/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: c.id, client_secret: c.secret, ...body }),
  });
  const t = await res.json().catch(() => ({}));
  if (!res.ok || !t.access_token) throw new Error(`Strava token ${res.status}`);
  return {
    access_token: t.access_token,
    refresh_token: t.refresh_token,
    // Strava anger utgången som sekunder sedan 1970; en minut marginal.
    expires_at: new Date((Number(t.expires_at) - 60) * 1000).toISOString(),
    athlete_id: t.athlete?.id ?? null,
  };
}

/** Gällande inloggning för hushållet; förnyas automatiskt när åtkomstnyckeln gått ut. */
async function auth(hh: string) {
  const { data } = await db.from("strava_auth").select("access_token,refresh_token,expires_at,last_sync").eq("household_id", hh).maybeSingle();
  if (!data) return null;
  if (Date.parse(data.expires_at) > Date.now()) return data;
  const fresh = await token({ grant_type: "refresh_token", refresh_token: data.refresh_token });
  await db.from("strava_auth").update({ ...fresh, updated_at: new Date().toISOString() }).eq("household_id", hh);
  return { ...data, ...fresh };
}

Deno.serve(async (req) => {
  const p = await req.json().catch(() => ({}));
  const user = createClient(SB_URL, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { authorization: req.headers.get("authorization") ?? "" } },
    auth: { persistSession: false },
  });
  const { data: hh } = await user.rpc("my_household");
  if (!hh) return json({ error: "unauthorized" }, 401);

  try {
    if (p.action === "authorize") {
      const c = await creds();
      if (!c) return json({ configured: false }, 404);
      if (!p.state || !/^[\w-]{16,64}$/.test(p.state) || !REDIRECT.test(p.redirect ?? "")) return json({ error: "ogiltigt" }, 400);
      const q = new URLSearchParams({ client_id: c.id, response_type: "code", redirect_uri: p.redirect, approval_prompt: "auto", scope: SCOPE, state: p.state });
      return json({ url: `https://www.strava.com/oauth/authorize?${q}` });
    }
    if (p.action === "exchange") {
      if (!p.code || !REDIRECT.test(p.redirect ?? "")) return json({ error: "ogiltigt" }, 400);
      const t = await token({ grant_type: "authorization_code", code: p.code });
      await db.from("strava_auth").upsert({ household_id: hh, ...t, last_sync: null, updated_at: new Date().toISOString() });
      return json({ ok: true });
    }

    if (!(await creds())) return json({ configured: false, connected: false });
    const a = await auth(hh);
    if (!a) return json({ configured: true, connected: false });
    if (p.action === "status") return json({ configured: true, connected: true, lastSync: a.last_sync ?? null });

    if (p.action === "activities") {
      // Första gången: 90 dygn bakåt; sedan från senaste hämtningen med ett dygns marginal (pass kan ändras i efterhand).
      const after = Number.isInteger(p.after) ? p.after
        : Math.floor((a.last_sync ? Date.parse(a.last_sync) - 86_400_000 : Date.now() - 90 * 86_400_000) / 1000);
      const out: Record<string, unknown>[] = [];
      for (let page = 1; page <= MAX_PAGES; page++) {
        const res = await fetch(`${API}/athlete/activities?after=${after}&per_page=100&page=${page}`, { headers: { authorization: `Bearer ${a.access_token}` } });
        if (res.status === 429) return json({ error: "Strava: för många anrop, försök igen senare" }, 429);
        if (!res.ok) throw new Error(`Strava ${res.status}`);
        const list = await res.json();
        if (!Array.isArray(list)) break;
        for (const x of list) {
          out.push({
            id: x.id, name: x.name, sport_type: x.sport_type, type: x.type, start_date: x.start_date, moving_time: x.moving_time,
            elapsed_time: x.elapsed_time, distance: x.distance, total_elevation_gain: x.total_elevation_gain,
            average_heartrate: x.average_heartrate, max_heartrate: x.max_heartrate,
          });
        }
        if (list.length < 100) break;
      }
      await db.from("strava_auth").update({ last_sync: new Date().toISOString() }).eq("household_id", hh);
      return json({ activities: out });
    }
    return json({ error: "okänd åtgärd" }, 400);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "fel" }, 502);
  }
});
