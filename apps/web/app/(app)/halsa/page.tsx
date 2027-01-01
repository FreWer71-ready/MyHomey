import Link from 'next/link';
import { after } from 'next/server';
import WorkoutsSection from '@/components/WorkoutsSection';
import MedsCard from '@/components/MedsCard';
import EkgStrip, { type EkgSeries } from '@/components/EkgStrip';
import { SleepPhases, TileGrid, type Tile, type TileGroup } from '@/components/DayTiles';
import { BodyHud, type HudChart, type HudItem } from '@/components/HealthParts';
import { loadBody, loadDaily, loadMeds, loadWorkouts } from '@/lib/health-source';
import { stravaState, syncStrava } from '@/lib/strava-source';
import { syncDue } from '@/lib/strava-map';
import { BASE_PATH } from '@/lib/paths';
import { loadSettings } from '@/lib/settings-source';
import { RANGES, fmtDelta, CUMULATIVE, asOfDaily, clockSv, freshness, whenSv, isSnapshot, medsToday, mean, trendDir, withoutToday, summarizeMeds, latest, movingAvg, parseRange, sv, type Pt } from '@/lib/health';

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
  const nowMode = days === 1; // "Nu": bara aktuellt värde (inga diagram, snitt eller kurvor); data hämtas 30 d bakåt för att hitta senaste värdet
  const load = nowMode ? 30 : days;
  const since = now - days * DAY;
  const [body, dailyAll, workouts, strava, medDoses, settings] = await Promise.all([loadBody(load), loadDaily(load), loadWorkouts(load), stravaState(), loadMeds(), loadSettings()]);
  const bodyFill = settings.bodyFill !== false;
  const daily = nowMode ? dailyAll : withoutToday(dailyAll, now);
  const meds = summarizeMeds(medDoses, now);
  // Läget Nu: när dygnsdatan senast sparades (visar hur aktuell siffrorna är)
  const savedAt = Math.max(0, ...Object.values(dailyAll).flat().map((p) => p.u ?? 0));
  const updated = nowMode && savedAt > 0 ? `Dygnsdata sparad ${whenSv(savedAt, now)}` : undefined;
  // Träning: sammanfattning för vald period (Nu = senaste 7 d)
  const wDays = nowMode ? 7 : days;
  const periodWorkouts = workouts.filter((w) => Date.parse(w.startedAt) >= now - wDays * DAY);
  // Nya Strava-pass hämtas i bakgrunden (visas vid nästa sidhämtning), högst var 20:e minut.
  if (strava?.connected && syncDue(strava.lastSync, now)) after(() => { void syncStrava(); });

  // ----- Kropp -----
  const S = body?.series;
  const weight = S?.weight ?? [];
  const weightNow = latest(weight);

  // ----- Dygnet -----
  const sleep = latest(daily.sleep_h), rhr = latest(daily.resting_hr), hrv = latest(daily.hrv), steps = latest(daily.steps);
  const waist = latest(daily.waist_cm), vo2 = latest(daily.vo2max), basal = latest(daily.basal_kcal), active = latest(daily.active_kcal);

  // ----- Diagram: visas när man pekar på ett tal vid kroppen (kurva per mått, staplar för träning) -----
  const alltid = process.env.HEALTH_ALWAYS === '1'; // visa kroppen även utan data (Ulrika)
  const href = (over: { d?: number }) => `/halsa?d=${over.d ?? days}`;
  const line = (title: string, pts: Pt[], unit: string, d: number, eps: number, color: string, smooth: Pt[] = [], asHm = false): HudChart | undefined =>
    !nowMode && pts.length >= 2 ? { title: `${title} · ${period(days)}`, unit, d, eps, color, pts, smooth, hm: asHm } : undefined;
  const weightSmooth = !nowMode && weight.filter((p) => p.t >= since).length >= 5 ? movingAvg(weight, 7) : [];

  // Läget Nu: summamått (steg, energi m.m.) sparade före dygnets slut är en ögonblicksbild; säg det och när den togs i stället för att presentera den som dygnets värde
  const today0 = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm' }).format(now);
  const snapNote = (metric: string, p: Pt | null | undefined): string | undefined =>
    p && CUMULATIVE.has(metric) && isSnapshot(metric, p) ? `${new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm' }).format(p.t) === today0 ? 'hittills' : 'delvis'} kl ${clockSv(p.u!)}` : undefined;

  // ----- Kroppen (hjälten): ett nyckeltal per kroppsdel, bara det som har data -----
  const fatNow = S ? latest(S.fat) : null, muscleNow = S ? latest(S.muscle) : null;
  const waterNow = S ? latest(S.water) : null, fatMassNow = S ? latest(S.fatMass) : null;
  const waterPct = waterNow && weightNow ? Math.round((waterNow.v / weightNow.v) * 1000) / 10 : null;
  const fatPct = fatNow ? fatNow.v : null;
  const AMBER = '#FFB347', BLUE = '#5CC4FF';
  const hud: HudItem[] = [];
  // Vänster: sömn (huvudet), midja (+ längd), fett (nivån i benen), steg. Höger: vilopuls, muskler, vatten (nivån), träning.
  // Vikten visas på vågen under kroppen (egen tryckyta); den platta reservkroppen (utan WebGL) får den som vanlig ruta.
  if (sleep) hud.push({ key: 'sleep', label: 'Sömn', value: hm(nowMode ? sleep.v : mean(daily.sleep_h) ?? sleep.v), unit: 'tim', sub: nowMode ? undefined : 'snitt per natt', side: 'l', y: 62, hx: 210, hy: 48, a: [0, 1.68, 0.04], chart: line('Sömn', daily.sleep_h, 'tim', 1, 0.1, C.sleep, [], true) });
  if (vo2) hud.push({ key: 'vo2', label: 'VO₂ max', value: sv(vo2.v, 1), unit: '', sub: 'ml/kg/min', side: 'l', y: 120, hx: 192, hy: 140, a: [-0.075, 1.34, 0.07], chart: line('VO₂ max', daily.vo2max, 'ml/kg/min', 1, 0.2, C.train) });
  if (weightNow) hud.push({ key: 'weight', label: 'Vikt', value: sv(weightNow.v, 1), unit: 'kg', side: 'l', y: 215, hx: 210, hy: 215, flat: true, chart: line('Vikt', weight, 'kg', 1, 0.05, C.body, weightSmooth) });
  if (waist) hud.push({ key: 'waist', label: 'Midja', value: String(Math.round(waist.v)), unit: 'cm', side: 'l', y: 165, hx: 210, hy: 205, a: [0, 1.0, 0.13], chart: line('Midja', daily.waist_cm, 'cm', 1, 0.2, C.body) });
  if (fatPct !== null) hud.push({ key: 'fat', label: 'Fett', value: sv(fatPct, 1), unit: '%', sub: fatMassNow ? `${sv(fatMassNow.v, 1)}\u00a0kg` : undefined, side: 'l', y: 275, hx: 190, hy: 330, a: [-0.1, 0, 0.07], lv: 'fat', tint: AMBER, chart: line('Fett', S?.fat ?? [], '%', 1, 0.05, C.body) });
  if (steps) hud.push({ key: 'steps', label: 'Steg', value: int(steps.v), unit: '', side: 'l', y: 375, hx: 180, hy: 320, a: [-0.09, 0.17, 0.06], chart: line('Steg', daily.steps, '', 0, 50, C.train) });
  if (rhr) hud.push({ key: 'rhr', label: 'Vilopuls', value: String(Math.round(rhr.v)), unit: 'slag', sub: hrv ? `HRV ${Math.round(hrv.v)} ms` : undefined, side: 'r', y: 112, hx: 224, hy: 142, a: [0.06, 1.32, 0.1], beat: rhr.v, chart: line('Vilopuls', daily.resting_hr, 'slag', 0, 0.5, C.heart) });
  if (muscleNow) hud.push({ key: 'muscle', label: 'Muskler', value: sv(muscleNow.v, 1), unit: 'kg', side: 'r', y: 200, hx: 284, hy: 160, a: [0.245, 1.27, 0], chart: line('Muskler', S?.muscle ?? [], 'kg', 1, 0.05, C.body) });
  if (basal) hud.push({ key: 'basal', label: 'Energi i vila', value: int(basal.v), unit: '', sub: 'kcal/dygn', side: 'r', y: 240, hx: 228, hy: 232, a: [0.05, 0.98, 0.12], chart: line('Energi i vila', daily.basal_kcal, 'kcal', 0, 5, C.train) });
  if (active) hud.push({ key: 'active', label: 'Aktiva kcal', value: int(active.v), unit: '', side: 'r', y: 270, hx: 236, hy: 262, a: [0.19, 0.78, 0.05], chart: line('Aktiv energi', daily.active_kcal, 'kcal', 0, 10, C.train) });
  if (waterPct !== null) hud.push({ key: 'water', label: 'Kroppsvatten', value: sv(waterPct, 1), unit: '%', side: 'r', y: 290, hx: 240, hy: 300, a: [0.14, 0, 0.06], lv: 'water', tint: BLUE, chart: line('Kroppsvatten', S?.water ?? [], 'kg', 1, 0.05, BLUE) });
  // Trendpil efter värdet (riktning över vald period); inte i läget Nu, där inga diagram finns
  for (const h of hud) {
    const t = h.chart?.pts ? trendDir(h.chart.pts, h.chart.eps) : null;
    if (t && h.chart) h.trend = { dir: t.dir, text: t.dir === 'flat' ? `${h.label}: oförändrat ${period(days)}` : `${h.label}: ${t.dir === 'up' ? 'ökar' : 'minskar'} ${fmtDelta(t.delta, h.chart.d, h.chart.unit)} ${period(days)}` };
  }
  // "Nu": färg efter hur gammalt senaste värdet är (grönt → gult, grått = ej aktuellt)
  if (nowMode) {
    const d = (p: Pt | null) => (p ? asOfDaily(p) : undefined); // dygnsvärden: per ögonblicksbildens tid eller dygnets slut
    const at: Record<string, number | undefined> = { sleep: d(sleep), vo2: d(vo2), weight: weightNow?.t, waist: d(waist), fat: fatNow?.t, steps: d(steps), rhr: d(rhr),
      muscle: muscleNow?.t, basal: d(basal), active: d(active), water: waterNow?.t };
    const note: Record<string, string | undefined> = { steps: snapNote('steps', steps), basal: snapNote('basal_kcal', basal), active: snapNote('active_kcal', active) };
    for (const h of hud) { const t = at[h.key]; if (t) { h.note = note[h.key]; h.fresh = freshness(t, now); } }
  }
  // Jämn fördelning av måtten på varje sida (2–5 st), uppifrån och ned
  for (const side of ['l', 'r'] as const) {
    const col = hud.filter((h) => h.side === side && !h.flat);
    col.forEach((h, k) => { h.y = col.length === 1 ? 220 : Math.round(55 + (k * 330) / (col.length - 1)); });
  }

  // ----- Övriga mått (inte knutna till en kroppsdel): grupperade rutor, bara de som har data -----
  const tile = (key: string, label: string, pts: Pt[], unit: string, d: number, color: string, value?: string): Tile | null =>
    pts.length > 0 ? { key, label, pts, unit, d, color, value, note: nowMode ? snapNote(key, pts[pts.length - 1]) : undefined, at: nowMode && key === 'bone' ? pts[pts.length - 1].t : undefined } : null;
  const bp = latest(daily.bp_sys), bpd = latest(daily.bp_dia);
  const groups: TileGroup[] = ([
    { title: 'Hjärta och andning', tiles: [
      tile('hr_avg', 'Puls, snitt', daily.hr_avg, 'slag', 0, C.heart), tile('hr_max', 'Puls, högsta', daily.hr_max, 'slag', 0, C.heart),
      tile('walking_hr', 'Gångpuls', daily.walking_hr, 'slag', 0, C.heart), tile('spo2', 'Syremättnad', daily.spo2, '%', 0, C.sleep),
      tile('resp_rate', 'Andning', daily.resp_rate, '/min', 1, C.sleep), tile('breath_dist', 'Andningsstörn.', daily.breath_dist, '/tim', 1, C.sleep),
      tile('cardio_recovery', 'Pulsåterhämtning', daily.cardio_recovery, 'slag', 0, C.heart),
    ] },
    { title: 'Rörelse', tiles: [
      tile('exercise_min', 'Träningsminuter', daily.exercise_min, 'min', 0, C.train), tile('distance_km', 'Distans', daily.distance_km, 'km', 1, C.train),
      tile('flights', 'Trappor', daily.flights, 'vån', 0, C.train), tile('stand_h', 'Stå-timmar', daily.stand_h, 'tim', 0, C.train),
      tile('walk_speed', 'Gånghastighet', daily.walk_speed, 'km/h', 1, C.train), tile('step_len_cm', 'Steglängd', daily.step_len_cm, 'cm', 0, C.train),
      tile('walk_asym', 'Gångasymmetri', daily.walk_asym, '%', 1, C.train), tile('double_support', 'Dubbelt stöd', daily.double_support, '%', 1, C.train),
      tile('daylight_min', 'Dagsljus', daily.daylight_min, 'min', 0, C.train), tile('headphone_db', 'Hörlursljud', daily.headphone_db, 'dB', 0, C.sleep),
    ] },
    { title: 'Löpning', tiles: [
      tile('run_speed', 'Löptempo', daily.run_speed, 'km/h', 1, C.train), tile('run_power', 'Löpeffekt', daily.run_power, 'W', 0, C.train),
      tile('run_stride_cm', 'Löpsteg', daily.run_stride_cm, 'cm', 0, C.train), tile('run_gct_ms', 'Markkontakt', daily.run_gct_ms, 'ms', 0, C.train),
      tile('run_vert_cm', 'Vertikal rörelse', daily.run_vert_cm, 'cm', 1, C.train),
    ] },
    { title: 'Kropp', tiles: [
      tile('bmi', 'BMI', daily.bmi, '', 1, C.body), tile('bone', 'Benmassa', S?.bone ?? [], 'kg', 1, C.body),
      tile('bp', 'Blodtryck', daily.bp_sys, 'mmHg', 0, C.heart, bp && bpd ? `${Math.round(bp.v)}/${Math.round(bpd.v)}` : undefined),
      tile('body_temp', 'Kroppstemp.', daily.body_temp, '°C', 1, C.body), tile('wrist_temp', 'Handled, natt', daily.wrist_temp, '°C', 1, C.sleep),
    ] },
  ] as { title: string; tiles: (Tile | null)[] }[]).map((g) => ({ title: g.title, tiles: g.tiles.filter((t): t is Tile => t !== null) })).filter((g) => g.tiles.length > 0);
  // EKG-remsa: Hjärta och Rörelse som ett gemensamt, rullande diagram (inte i "Nu": där finns bara enstaka värden). Kropp förblir rutor.
  const extra = ([
    ['resting_hr', 'Vilopuls', daily.resting_hr, 'slag', 0, C.heart], ['hrv', 'HRV', daily.hrv, 'ms', 0, C.heart], ['sleep_h', 'Sömn', daily.sleep_h, 'tim', 1, C.sleep],
    ['steps', 'Steg', daily.steps, '', 0, C.train], ['active_kcal', 'Aktiva kcal', daily.active_kcal, 'kcal', 0, C.train], ['vo2max', 'VO₂ max', daily.vo2max, '', 1, C.body],
  ] as [string, string, Pt[], string, number, string][]).map(([key, label, pts, unit, d, color]) => ({ key, label, pts, unit, d, color }));
  const ekg: EkgSeries[] = nowMode ? [] : [...groups.filter((g) => g.title !== 'Kropp').flatMap((g) => g.tiles), ...extra].filter((t) => t.pts.length >= 2);
  const useEkg = ekg.length >= 2;
  const tileGroups = useEkg ? groups.filter((g) => g.title === 'Kropp') : groups;
  // Dagsljus: dagens värde i "Nu", annars snittet per dag i perioden; "–" tills måttet kommit in
  const dl = nowMode ? latest(daily.daylight_min)?.v : mean(daily.daylight_min) ?? undefined;
  const daylightHud = dl !== undefined && dl > 0
    ? { value: dl >= 60 ? `${Math.floor(dl / 60)}:${String(Math.round(dl % 60)).padStart(2, '0')}` : String(Math.round(dl)), unit: dl >= 60 ? 'tim' : 'min', sub: nowMode ? 'senaste dygnet' : 'snitt per dag' }
    : { value: '–', unit: '', sub: 'ingen data än' };
  const night = latest(daily.sleep_h);
  const atNight = (pts: Pt[]) => (night ? pts.find((p) => Math.abs(p.t - night.t) < DAY / 2)?.v : undefined);
  const val = (pts: Pt[]) => (nowMode ? atNight(pts) : mean(pts) ?? undefined);
  const phases = { deep: val(daily.sleep_deep_h), rem: val(daily.sleep_rem_h), core: val(daily.sleep_core_h), awake: val(daily.sleep_awake_h) };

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

        {!alltid && hud.length === 0 && periodWorkouts.length === 0 && meds.length === 0 && (
          <p className="h-card h-muted text-[1.0625rem]">Inga hälsodata än.</p>
        )}

        <div className="h-layout">
          {(hud.length > 0 || alltid) && (
            <section className="h-card h-a-hero" aria-label="Kroppen">
              <BodyHud fill={bodyFill} daylight={daylightHud} idle={useEkg ? <EkgStrip bare series={ekg} period={period(days).replace('på ', '')} initial={(['hr_avg', 'spo2', 'exercise_min', 'distance_km', 'sleep_h'].filter((k) => ekg.some((e) => e.key === k)).length ? ['hr_avg', 'spo2', 'exercise_min', 'distance_km', 'sleep_h'] : ekg.slice(0, 3).map((e) => e.key))} /> : undefined} items={hud} updated={updated} heightCm={body?.heightCm ?? null} waterPct={waterPct} fatPct={fatPct}
                scale={weightNow ? { text: sv(weightNow.v, 1), key: weight.length >= 2 ? 'weight' : undefined, trend: hud.find((h) => h.key === 'weight')?.trend?.dir } : undefined} />
            </section>
          )}

          <div className="h-a-main grid min-w-0 grid-cols-1 gap-3.5">
          {night && <SleepPhases vals={phases} total={nowMode ? night.v : mean(daily.sleep_h)} latestOnly={nowMode} nights={daily.sleep_h.length} last={{ v: night.v, day: night.t, asOf: asOfDaily(night) }} period={`senaste ${period(days).replace('på ', '')}`} />}
          <WorkoutsSection workouts={periodWorkouts} days={wDays} period={nowMode ? 'senaste 7 d' : `senaste ${period(days).replace('på ', '')}`} />
          <MedsCard meds={meds} today={medsToday(medDoses, now)} />
          <TileGrid groups={tileGroups} now={now} latestOnly={nowMode} period={nowMode ? 'senaste värde' : `senaste ${period(days).replace('på ', '')}`} />

          </div>
        </div>

        {useEkg && hud.length === 0 && <EkgStrip series={ekg} period={period(days).replace('på ', '')} initial={(['hr_avg', 'spo2', 'exercise_min', 'distance_km', 'sleep_h'].filter((k) => ekg.some((e) => e.key === k)).length ? ['hr_avg', 'spo2', 'exercise_min', 'distance_km', 'sleep_h'] : ekg.slice(0, 3).map((e) => e.key))} />}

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
