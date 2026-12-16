import Link from 'next/link';
import { after } from 'next/server';
import { BodyHud, Curve, Delta, type HudItem } from '@/components/HealthParts';
import { loadBody, loadDaily, loadWorkouts } from '@/lib/health-source';
import { stravaState, syncStrava } from '@/lib/strava-source';
import { syncDue } from '@/lib/strava-map';
import { BASE_PATH } from '@/lib/paths';
import { RANGES, fmtDay, fmtDuration, fmtPace, isoWeek, latest, movingAvg, parseRange, sportName, sv, weekly, type Pt } from '@/lib/health';

export const dynamic = 'force-dynamic';

// Hälsa (/halsa): personlig hälsosida med eget, mörkt glasutseende och kroppen som hjälte (se .h-page i globals.css). Kropp ur Homey (Withings), Träning ur
// Strava/Apple, Dygnet (sömn, vilopuls, HRV, steg) ur Apple Hälsa. Avsnitt utan data visas inte (regeln om tomma avsnitt).
const DAY = 86_400_000;
const C = { body: 'var(--h-body)', train: 'var(--h-train)', sleep: 'var(--h-sleep)', heart: 'var(--h-heart)' };
const period = (d: number) => (d === 365 ? 'på 1 år' : `på ${d} d`);
const int = (v: number) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
/** 7,4 timmar → "7:24". */
const hm = (h: number) => `${Math.floor(h)}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`.replace(/:60$/, ':00');

export default async function HalsaPage({ searchParams }: { searchParams: Promise<{ d?: string; m?: string; strava?: string }> }) {
  const sp = await searchParams;
  const days = parseRange(sp.d);
  const now = Date.now();
  const since = now - days * DAY;
  const [body, daily, workouts, strava] = await Promise.all([loadBody(days), loadDaily(days), loadWorkouts(days), stravaState()]);
  // Nya Strava-pass hämtas i bakgrunden (visas vid nästa sidhämtning), högst var 20:e minut.
  if (strava?.connected && syncDue(strava.lastSync, now)) after(() => { void syncStrava(); });

  // ----- Kropp -----
  const S = body?.series;
  const weight = S?.weight ?? [];
  const weightNow = latest(weight);

  // ----- Träning -----
  const weeks = weekly(workouts, 8, now);
  const cur = weeks[weeks.length - 1], prev = weeks[weeks.length - 2];
  const byKm = weeks.some((w) => w.km > 0);
  const metric = (w: { km: number; seconds: number }) => (byKm ? w.km : w.seconds / 3600);
  const maxMetric = Math.max(...weeks.map(metric), 0.01);

  // ----- Dygnet -----
  const sleep = latest(daily.sleep_h), rhr = latest(daily.resting_hr), hrv = latest(daily.hrv), steps = latest(daily.steps);
  const waist = latest(daily.waist_cm);

  // ----- Trender: ett mått i taget, valt via ?m= (tryck på ett mått vid kroppen eller i raden) -----
  type Trend = { key: string; label: string; pts: Pt[]; unit: string; d: number; eps: number; color: string; onBody: boolean };
  const trends: Trend[] = [
    { key: 'weight', label: 'Vikt', pts: weight, unit: 'kg', d: 1, eps: 0.05, color: C.body, onBody: true },
    { key: 'waist', label: 'Midja', pts: daily.waist_cm, unit: 'cm', d: 1, eps: 0.2, color: C.body, onBody: true },
    { key: 'fat', label: 'Fett', pts: S?.fat ?? [], unit: '%', d: 1, eps: 0.05, color: C.body, onBody: true },
    { key: 'muscle', label: 'Muskler', pts: S?.muscle ?? [], unit: 'kg', d: 1, eps: 0.05, color: C.body, onBody: true },
    { key: 'fatMass', label: 'Fettmassa', pts: S?.fatMass ?? [], unit: 'kg', d: 1, eps: 0.05, color: C.body, onBody: false },
    { key: 'leanMass', label: 'Fettfri massa', pts: S?.leanMass ?? [], unit: 'kg', d: 1, eps: 0.05, color: C.body, onBody: false },
    { key: 'sleep', label: 'Sömn', pts: daily.sleep_h, unit: 'tim', d: 1, eps: 0.1, color: C.sleep, onBody: true },
    { key: 'rhr', label: 'Vilopuls', pts: daily.resting_hr, unit: 'slag', d: 0, eps: 0.5, color: C.heart, onBody: true },
    { key: 'hrv', label: 'HRV', pts: daily.hrv, unit: 'ms', d: 0, eps: 0.5, color: C.sleep, onBody: true },
    { key: 'steps', label: 'Steg', pts: daily.steps, unit: '', d: 0, eps: 50, color: C.train, onBody: true },
    { key: 'train', label: 'Träning', pts: [], unit: byKm ? 'km' : 'h', d: byKm ? 0 : 1, eps: 0.01, color: C.train, onBody: true },
  ].filter((t) => (t.key === 'train' ? workouts.length > 0 : t.pts.length > 0));
  const sel = trends.find((t) => t.key === sp.m) ?? trends[0];
  const href = (over: { d?: number; m?: string }) => `/halsa?d=${over.d ?? days}${(over.m ?? sel?.key) ? `&m=${over.m ?? sel?.key}` : ''}`;

  // ----- Kroppen (hjälten): ett nyckeltal per kroppsdel, bara det som har data -----
  const fatNow = S ? latest(S.fat) : null, muscleNow = S ? latest(S.muscle) : null;
  const waterNow = S ? latest(S.water) : null;
  const waterPct = waterNow && weightNow ? Math.round((waterNow.v / weightNow.v) * 1000) / 10 : null;
  const fatPct = fatNow ? fatNow.v : null;
  const AMBER = '#FFB347', BLUE = '#5CC4FF';
  const hud: HudItem[] = [];
  // Vänster: sömn (huvudet), midja (+ längd), fett (nivån i benen), steg. Höger: vilopuls, muskler, vatten (nivån), träning.
  // Vikten visas på vågen under kroppen (egen tryckyta); den platta reservkroppen (utan WebGL) får den som vanlig ruta.
  if (sleep) hud.push({ key: 'sleep', label: 'Sömn', value: hm(sleep.v), unit: 'tim', side: 'l', y: 62, hx: 210, hy: 48, a: [0, 1.68, 0.04] });
  if (weightNow) hud.push({ key: 'weight', label: 'Vikt', value: sv(weightNow.v, 1), unit: 'kg', side: 'l', y: 215, hx: 210, hy: 215, flat: true });
  if (waist) hud.push({ key: 'waist', label: 'Midja', value: String(Math.round(waist.v)), unit: 'cm', sub: body?.heightCm ? `Längd\u00a0${body.heightCm}\u00a0cm` : undefined, side: 'l', y: 165, hx: 210, hy: 205, a: [0, 1.06, 0.12] });
  else if (body?.heightCm) hud.push({ key: 'height', label: 'Längd', value: String(body.heightCm), unit: 'cm', side: 'l', y: 165, hx: 210, hy: 205, a: [0, 1.0, 0.12] });
  if (fatPct !== null) hud.push({ key: 'fat', label: 'Fett', value: sv(fatPct, 1), unit: '%', side: 'l', y: 275, hx: 190, hy: 330, a: [-0.1, Math.min(fatPct / 100, 1) * 1.77, 0.07], tint: AMBER });
  if (steps) hud.push({ key: 'steps', label: 'Steg', value: int(steps.v), unit: '', side: 'l', y: 375, hx: 180, hy: 320, a: [-0.1, 0.2, 0.06] });
  if (rhr) hud.push({ key: 'rhr', label: 'Vilopuls', value: String(Math.round(rhr.v)), unit: 'slag', sub: hrv ? `HRV ${Math.round(hrv.v)} ms` : undefined, side: 'r', y: 112, hx: 224, hy: 142, a: [0.06, 1.32, 0.1] });
  if (muscleNow) hud.push({ key: 'muscle', label: 'Muskler', value: sv(muscleNow.v, 1), unit: 'kg', side: 'r', y: 200, hx: 284, hy: 160, a: [0.245, 1.27, 0] });
  if (waterPct !== null) hud.push({ key: 'water', label: 'Kroppsvatten', value: sv(waterPct, 1), unit: '%', side: 'r', y: 290, hx: 240, hy: 300, a: [0.1, Math.min(waterPct / 100, 1) * 1.77, 0.07], tint: BLUE });
  if (workouts.length > 0) hud.push({ key: 'train', label: 'Träning vecka', value: byKm ? sv(cur.km, cur.km < 100 ? 1 : 0) : fmtDuration(cur.seconds), unit: byKm ? 'km' : 'tim', side: 'r', y: 385, hx: 240, hy: 320, a: [0.1, 0.2, 0.06] });
  for (const h of hud) h.href = href({ m: h.key });

  const series = sel && sel.key !== 'train' ? sel.pts : [];
  const inPeriod = series.filter((p) => p.t >= since);
  const smooth: Pt[] = sel?.key === 'weight' && inPeriod.length >= 5 ? movingAvg(series, 7) : [];
  const allPts = [...series, ...smooth];
  const tdom = allPts.length >= 2 && series.length >= 2
    ? { min: Math.min(...allPts.map((p) => p.v)), max: Math.max(...allPts.map((p) => p.v)), t0: series[0].t, t1: series[series.length - 1].t }
    : undefined;
  const nowVal = series.length ? series[series.length - 1].v : null;
  const fmtV = (v: number) => (sel && sel.d === 0 ? int(v) : sv(v, sel?.d ?? 1));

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

        {trends.length === 0 && hud.length === 0 && workouts.length === 0 && (
          <p className="h-card h-muted text-[1.0625rem]">Inga hälsodata än.</p>
        )}

        <div className="h-layout">
          {hud.length > 0 && (
            <section className="h-card h-a-hero" aria-label="Kroppen">
              <BodyHud items={hud} selected={sel?.key} waterPct={waterPct} fatPct={fatPct}
                scale={weightNow ? { text: sv(weightNow.v, 1), href: trends.some((t) => t.key === 'weight') ? href({ m: 'weight' }) : undefined } : undefined} />
            </section>
          )}

          {sel && (
            <section className="h-card h-a-side flex flex-col gap-3.5" aria-label="Trend">
              <nav aria-label="Välj mått" className="scroll-x -mx-1 flex gap-2 overflow-x-auto px-1">
                {trends.map((t) => (
                  <Link key={t.key} href={href({ m: t.key })} aria-current={t.key === sel.key ? 'true' : undefined} className="h-pill shrink-0">{t.label}</Link>
                ))}
              </nav>

              {sel.key === 'train' ? (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="h-label">Träning · per vecka</h3>
                    {prev && (byKm ? prev.km > 0 : prev.seconds > 0) && (
                      <Delta pts={[{ t: 0, v: metric(prev) }, { t: 1, v: metric(cur) }]} d={byKm ? 0 : 1} unit={byKm ? 'km' : 'h'} eps={0.01} label="mot förra" />
                    )}
                  </div>
                  <div className="flex h-36 items-end gap-2" role="img" aria-label="Träning per vecka, åtta veckor">
                    {weeks.map((w, i) => (
                      <div key={w.start} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                        <div className={`h-bar w-full ${i === weeks.length - 1 ? 'now' : ''}`} style={{ height: `${Math.max(4, (metric(w) / maxMetric) * 100)}%` }} />
                      </div>
                    ))}
                  </div>
                  <div className="h-muted flex gap-2 text-[0.6875rem] font-semibold">
                    {weeks.map((w) => <span key={w.start} className="flex-1 text-center">v{isoWeek(w.start)}</span>)}
                  </div>
                  <p className="h-muted text-[0.875rem] font-medium">{cur.count} pass denna vecka{byKm && cur.seconds > 0 ? ` · ${fmtDuration(cur.seconds)}` : ''}</p>
                </>
              ) : (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="h-label">{sel.label} · {period(days)}</h3>
                    <Delta pts={series} d={sel.d} unit={sel.unit} eps={sel.eps} />
                  </div>
                  {!sel.onBody && nowVal !== null && <p className="h-num h-big">{fmtV(nowVal)}<span className="h-unit">{sel.unit}</span></p>}
                  {tdom ? (
                    <>
                      <div className="grid">
                        {smooth.length > 0 && (
                          <div style={{ gridArea: '1 / 1' }}><Curve pts={series} color="rgb(255 255 255 / 0.28)" id="gt-raw" w={600} h={200} thin dot={false} dom={tdom} /></div>
                        )}
                        <div style={{ gridArea: '1 / 1' }}><Curve pts={smooth.length ? smooth : series} color={sel.color} id="gt" w={600} h={200} dom={tdom} /></div>
                      </div>
                      <div className="h-muted flex justify-between gap-2 text-[0.75rem] font-semibold">
                        <span>{fmtDay(series[0].t)}</span>
                        <span>Lägst {fmtV(tdom.min)} · Högst {fmtV(tdom.max)}</span>
                        <span>{fmtDay(series[series.length - 1].t)}</span>
                      </div>
                    </>
                  ) : (
                    <p className="h-muted text-[0.9375rem] font-medium">Kurvan visas när det finns fler mätningar{series.length ? ` (senast ${fmtDay(series[series.length - 1].t)})` : ''}.</p>
                  )}
                </>
              )}
            </section>
          )}

          {workouts.length > 0 && (
            <section className="h-card h-a-main" aria-label="Senaste passen">
              <h3 className="h-label pb-1">Senaste pass</h3>
              <ul>
                {workouts.slice(0, 6).map((w) => {
                  const pace = /löpning|terräng/i.test(sportName(w.sport)) && w.distanceM ? fmtPace(w.distanceM, w.durationS) : null;
                  return (
                    <li key={w.id} className="h-row">
                      <div className="min-w-0">
                        <p className="truncate text-[1.0625rem] font-semibold tracking-tight">{w.name && w.name !== w.sport ? w.name : sportName(w.sport)}</p>
                        <p className="h-muted text-[0.8125rem] font-medium">
                          {sportName(w.sport)} · {fmtDay(Date.parse(w.startedAt))}{w.avgHr ? ` · ${Math.round(w.avgHr)} slag/min` : ''}{pace ? ` · ${pace}/km` : ''}
                        </p>
                      </div>
                      <p className="h-num h-mid shrink-0 text-right">
                        {w.distanceM ? <>{sv(w.distanceM / 1000, 1)}<span className="h-unit">km</span></> : fmtDuration(w.durationS)}
                        {w.distanceM ? <span className="h-muted block pt-1 text-[0.8125rem] font-medium tracking-normal">{fmtDuration(w.durationS)}</span> : null}
                      </p>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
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
