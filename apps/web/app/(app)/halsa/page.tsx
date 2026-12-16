import Link from 'next/link';
import { after } from 'next/server';
import WorkoutCard from '@/components/WorkoutCard';
import MedsCard from '@/components/MedsCard';
import { SleepPhases, TileGrid, type Tile, type TileGroup } from '@/components/DayTiles';
import { BodyHud, type HudChart, type HudItem } from '@/components/HealthParts';
import { loadBody, loadDaily, loadMeds, loadWorkouts } from '@/lib/health-source';
import { stravaState, syncStrava } from '@/lib/strava-source';
import { syncDue } from '@/lib/strava-map';
import { BASE_PATH } from '@/lib/paths';
import { RANGES, fmtDuration, mean, summarizeMeds, isoWeek, latest, movingAvg, parseRange, sv, weekly, type Pt } from '@/lib/health';

export const dynamic = 'force-dynamic';

// Hälsa (/halsa): personlig hälsosida med eget, mörkt glasutseende och kroppen som hjälte (se .h-page i globals.css). Kropp ur Homey (Withings), Träning ur
// Strava/Apple, Dygnet (sömn, vilopuls, HRV, steg) ur Apple Hälsa. Avsnitt utan data visas inte (regeln om tomma avsnitt).
const DAY = 86_400_000;
const C = { body: 'var(--h-body)', train: 'var(--h-train)', sleep: 'var(--h-sleep)', heart: 'var(--h-heart)' };
const period = (d: number) => (d === 365 ? 'på 1 år' : `på ${d} d`);
const int = (v: number) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
/** 7,4 timmar → "7:24". */
const hm = (h: number) => `${Math.floor(h)}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`.replace(/:60$/, ':00');

export default async function HalsaPage({ searchParams }: { searchParams: Promise<{ d?: string; strava?: string }> }) {
  const sp = await searchParams;
  const days = parseRange(sp.d);
  const now = Date.now();
  const since = now - days * DAY;
  const [body, daily, workouts, strava, medDoses] = await Promise.all([loadBody(days), loadDaily(days), loadWorkouts(days), stravaState(), loadMeds()]);
  const meds = summarizeMeds(medDoses, now);
  // Nya Strava-pass hämtas i bakgrunden (visas vid nästa sidhämtning), högst var 20:e minut.
  if (strava?.connected && syncDue(strava.lastSync, now)) after(() => { void syncStrava(); });

  // ----- Kropp -----
  const S = body?.series;
  const weight = S?.weight ?? [];
  const weightNow = latest(weight);

  // ----- Träning -----
  const weeks = weekly(workouts, 8, now);
  const cur = weeks[weeks.length - 1];
  const byKm = weeks.some((w) => w.km > 0);
  const metric = (w: { km: number; seconds: number }) => (byKm ? w.km : w.seconds / 3600);

  // ----- Dygnet -----
  const sleep = latest(daily.sleep_h), rhr = latest(daily.resting_hr), hrv = latest(daily.hrv), steps = latest(daily.steps);
  const waist = latest(daily.waist_cm), vo2 = latest(daily.vo2max), basal = latest(daily.basal_kcal);

  // ----- Diagram: visas när man pekar på ett tal vid kroppen (kurva per mått, staplar för träning) -----
  const href = (over: { d?: number }) => `/halsa?d=${over.d ?? days}`;
  const line = (title: string, pts: Pt[], unit: string, d: number, eps: number, color: string, smooth: Pt[] = [], asHm = false): HudChart | undefined =>
    pts.length >= 2 ? { title: `${title} · ${period(days)}`, unit, d, eps, color, pts, smooth, hm: asHm } : undefined;
  const weightSmooth = weight.filter((p) => p.t >= since).length >= 5 ? movingAvg(weight, 7) : [];
  const trainChart: HudChart | undefined = workouts.length > 0
    ? { title: 'Träning · per vecka', unit: byKm ? 'km' : 'h', d: 0, eps: 0.01, color: C.train, bars: weeks.map((w) => ({ label: `v${isoWeek(w.start)}`, v: metric(w) })),
        note: `${cur.count} pass denna vecka${byKm && cur.seconds > 0 ? ` · ${fmtDuration(cur.seconds)}` : ''} · snitt ${byKm ? `${sv(weeks.reduce((a, w) => a + metric(w), 0) / weeks.length, 1)} km` : hm(weeks.reduce((a, w) => a + metric(w), 0) / weeks.length)}/vecka` }
    : undefined;

  // ----- Kroppen (hjälten): ett nyckeltal per kroppsdel, bara det som har data -----
  const fatNow = S ? latest(S.fat) : null, muscleNow = S ? latest(S.muscle) : null;
  const waterNow = S ? latest(S.water) : null, fatMassNow = S ? latest(S.fatMass) : null;
  const waterPct = waterNow && weightNow ? Math.round((waterNow.v / weightNow.v) * 1000) / 10 : null;
  const fatPct = fatNow ? fatNow.v : null;
  const AMBER = '#FFB347', BLUE = '#5CC4FF';
  const hud: HudItem[] = [];
  // Vänster: sömn (huvudet), midja (+ längd), fett (nivån i benen), steg. Höger: vilopuls, muskler, vatten (nivån), träning.
  // Vikten visas på vågen under kroppen (egen tryckyta); den platta reservkroppen (utan WebGL) får den som vanlig ruta.
  if (sleep) hud.push({ key: 'sleep', label: 'Sömn', value: hm(sleep.v), unit: 'tim', side: 'l', y: 62, hx: 210, hy: 48, a: [0, 1.68, 0.04], chart: line('Sömn', daily.sleep_h, 'tim', 1, 0.1, C.sleep, [], true) });
  if (vo2) hud.push({ key: 'vo2', label: 'VO₂ max', value: sv(vo2.v, 1), unit: '', sub: 'ml/kg/min', side: 'l', y: 120, hx: 192, hy: 140, a: [-0.075, 1.34, 0.07], chart: line('VO₂ max', daily.vo2max, 'ml/kg/min', 1, 0.2, C.train) });
  if (weightNow) hud.push({ key: 'weight', label: 'Vikt', value: sv(weightNow.v, 1), unit: 'kg', side: 'l', y: 215, hx: 210, hy: 215, flat: true, chart: line('Vikt', weight, 'kg', 1, 0.05, C.body, weightSmooth) });
  if (waist) hud.push({ key: 'waist', label: 'Midja', value: String(Math.round(waist.v)), unit: 'cm', sub: body?.heightCm ? `Längd\u00a0${body.heightCm}\u00a0cm` : undefined, side: 'l', y: 165, hx: 210, hy: 205, a: [0, 1.0, 0.13], chart: line('Midja', daily.waist_cm, 'cm', 1, 0.2, C.body) });
  else if (body?.heightCm) hud.push({ key: 'height', label: 'Längd', value: String(body.heightCm), unit: 'cm', side: 'l', y: 165, hx: 210, hy: 205, a: [0, 1.0, 0.12] });
  if (fatPct !== null) hud.push({ key: 'fat', label: 'Fett', value: sv(fatPct, 1), unit: '%', sub: fatMassNow ? `${sv(fatMassNow.v, 1)}\u00a0kg` : undefined, side: 'l', y: 275, hx: 190, hy: 330, a: [-0.1, 0, 0.07], lv: 'fat', tint: AMBER, chart: line('Fett', S?.fat ?? [], '%', 1, 0.05, C.body) });
  if (steps) hud.push({ key: 'steps', label: 'Steg', value: int(steps.v), unit: '', side: 'l', y: 375, hx: 180, hy: 320, a: [-0.09, 0.17, 0.06], chart: line('Steg', daily.steps, '', 0, 50, C.train) });
  if (rhr) hud.push({ key: 'rhr', label: 'Vilopuls', value: String(Math.round(rhr.v)), unit: 'slag', sub: hrv ? `HRV ${Math.round(hrv.v)} ms` : undefined, side: 'r', y: 112, hx: 224, hy: 142, a: [0.06, 1.32, 0.1], beat: rhr.v, chart: line('Vilopuls', daily.resting_hr, 'slag', 0, 0.5, C.heart) });
  if (muscleNow) hud.push({ key: 'muscle', label: 'Muskler', value: sv(muscleNow.v, 1), unit: 'kg', side: 'r', y: 200, hx: 284, hy: 160, a: [0.245, 1.27, 0], chart: line('Muskler', S?.muscle ?? [], 'kg', 1, 0.05, C.body) });
  if (basal) hud.push({ key: 'basal', label: 'Energi i vila', value: int(basal.v), unit: '', sub: 'kcal/dygn', side: 'r', y: 240, hx: 228, hy: 232, a: [0.05, 0.98, 0.12], chart: line('Energi i vila', daily.basal_kcal, 'kcal', 0, 5, C.train) });
  if (waterPct !== null) hud.push({ key: 'water', label: 'Kroppsvatten', value: sv(waterPct, 1), unit: '%', side: 'r', y: 290, hx: 240, hy: 300, a: [0.14, 0, 0.06], lv: 'water', tint: BLUE, chart: line('Kroppsvatten', S?.water ?? [], 'kg', 1, 0.05, BLUE) });
  if (workouts.length > 0) hud.push({ key: 'train', label: 'Träning vecka', value: byKm ? sv(cur.km, cur.km < 100 ? 1 : 0) : fmtDuration(cur.seconds), unit: byKm ? 'km' : 'tim', side: 'r', y: 385, hx: 240, hy: 320, a: [0.09, 0.17, 0.06], chart: trainChart });
  // Jämn fördelning av måtten på varje sida (2–5 st), uppifrån och ned
  for (const side of ['l', 'r'] as const) {
    const col = hud.filter((h) => h.side === side && !h.flat);
    col.forEach((h, k) => { h.y = col.length === 1 ? 220 : Math.round(55 + (k * 330) / (col.length - 1)); });
  }

  // ----- Övriga mått (inte knutna till en kroppsdel): grupperade rutor, bara de som har data -----
  const tile = (key: string, label: string, pts: Pt[], unit: string, d: number, color: string, value?: string): Tile | null =>
    pts.length > 0 ? { key, label, pts, unit, d, color, value } : null;
  const bp = latest(daily.bp_sys), bpd = latest(daily.bp_dia);
  const groups: TileGroup[] = ([
    { title: 'Hjärta och andning', tiles: [
      tile('hr_avg', 'Puls, snitt', daily.hr_avg, 'slag', 0, C.heart), tile('hr_max', 'Puls, högsta', daily.hr_max, 'slag', 0, C.heart),
      tile('walking_hr', 'Gångpuls', daily.walking_hr, 'slag', 0, C.heart), tile('spo2', 'Syremättnad', daily.spo2, '%', 0, C.sleep),
      tile('resp_rate', 'Andning', daily.resp_rate, '/min', 1, C.sleep),
    ] },
    { title: 'Rörelse', tiles: [
      tile('exercise_min', 'Träningsminuter', daily.exercise_min, 'min', 0, C.train), tile('distance_km', 'Distans', daily.distance_km, 'km', 1, C.train),
      tile('flights', 'Trappor', daily.flights, 'vån', 0, C.train), tile('stand_h', 'Stå-timmar', daily.stand_h, 'tim', 0, C.train),
      tile('active_kcal', 'Aktiv energi', daily.active_kcal, 'kcal', 0, C.train),
    ] },
    { title: 'Kropp', tiles: [
      tile('bmi', 'BMI', daily.bmi, '', 1, C.body), tile('bone', 'Benmassa', S?.bone ?? [], 'kg', 1, C.body),
      tile('bp', 'Blodtryck', daily.bp_sys, 'mmHg', 0, C.heart, bp && bpd ? `${Math.round(bp.v)}/${Math.round(bpd.v)}` : undefined),
      tile('body_temp', 'Kroppstemp.', daily.body_temp, '°C', 1, C.body), tile('wrist_temp', 'Handled, natt', daily.wrist_temp, '°C', 1, C.sleep),
    ] },
  ] as { title: string; tiles: (Tile | null)[] }[]).map((g) => ({ title: g.title, tiles: g.tiles.filter((t): t is Tile => t !== null) })).filter((g) => g.tiles.length > 0);
  const night = latest(daily.sleep_h);
  const phases = { deep: mean(daily.sleep_deep_h) ?? undefined, rem: mean(daily.sleep_rem_h) ?? undefined, core: mean(daily.sleep_core_h) ?? undefined, awake: mean(daily.sleep_awake_h) ?? undefined };

  return (
    <div className="h-page">
      <div className="h-wrap">
        <header className="flex flex-col gap-4">
          <div>
            <p className="h-label" style={{ color: 'var(--h-accent)' }}>Personlig hälsocentral</p>
            <h1 className="h-title pt-1">Hälsa</h1>
          </div>
          <nav aria-label="Period" className="scroll-x flex gap-2 overflow-x-auto">
            {RANGES.map((r) => (
              <Link key={r.d} href={href({ d: r.d })} aria-current={r.d === days ? 'true' : undefined} className="h-pill shrink-0">{r.label}</Link>
            ))}
          </nav>
        </header>

        {sp.strava === 'ok' && <p role="status" className="h-card text-[1rem] font-semibold">Strava är anslutet.</p>}
        {sp.strava === 'fel' && <p role="alert" className="h-card text-[1rem] font-semibold" style={{ color: 'var(--h-heart)' }}>Det gick inte att ansluta Strava. Försök igen.</p>}

        {hud.length === 0 && workouts.length === 0 && meds.length === 0 && (
          <p className="h-card h-muted text-[1.0625rem]">Inga hälsodata än.</p>
        )}

        <div className="h-layout">
          {hud.length > 0 && (
            <section className="h-card h-a-hero" aria-label="Kroppen">
              <BodyHud items={hud} waterPct={waterPct} fatPct={fatPct}
                scale={weightNow ? { text: sv(weightNow.v, 1), key: weight.length >= 2 ? 'weight' : undefined } : undefined} />
            </section>
          )}

          <div className="h-a-main flex min-w-0 flex-col gap-3.5">
          {night && <SleepPhases vals={phases} total={mean(daily.sleep_h)} nights={daily.sleep_h.length} last={{ v: night.v, day: night.t }} period={`senaste ${period(days).replace('på ', '')}`} />}
          <MedsCard meds={meds} />
          <TileGrid groups={groups} now={now} period={`senaste ${period(days).replace('på ', '')}`} />

          {workouts.length > 0 && (
            <section className="h-card" aria-label="Senaste passen">
              <h3 className="h-label pb-1">Senaste pass</h3>
              <ul className="h-wo-grid">
                {workouts.slice(0, 6).map((w) => <WorkoutCard key={w.id} w={w} />)}
              </ul>
            </section>
          )}
          </div>
        </div>

        {strava?.configured && !strava.connected && (
          <a href={`${BASE_PATH}/api/strava/login`} className="h-card flex min-h-14 items-center justify-between gap-3 text-[1.0625rem] font-semibold">
            Anslut Strava för träningen
            <span className="rounded-full px-4 py-1.5" style={{ background: 'linear-gradient(135deg, #FF9A3C, #FF6A12)', color: '#1A0C03' }}>Anslut</span>
          </a>
        )}
      </div>
    </div>
  );
}
