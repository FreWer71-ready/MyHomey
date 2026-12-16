import Link from 'next/link';
import { after } from 'next/server';
import { BodyHud, Curve, Delta, Gauge, Kpi, fmt1, lastDay, type HudItem } from '@/components/HealthParts';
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

export default async function HalsaPage({ searchParams }: { searchParams: Promise<{ d?: string; strava?: string }> }) {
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
  const measured = weight.filter((p) => p.t >= since);
  const avg: Pt[] = measured.length >= 5 ? movingAvg(weight, 7) : [];
  const all = [...weight, ...avg];
  const dom = all.length >= 2
    ? { min: Math.min(...all.map((p) => p.v)), max: Math.max(...all.map((p) => p.v)), t0: weight[0].t, t1: weight[weight.length - 1].t }
    : undefined;
  const kpis: { label: string; key: 'fat' | 'muscle' | 'fatMass' | 'leanMass'; unit: string }[] = [
    { label: 'Fett', key: 'fat', unit: '%' },
    { label: 'Muskler', key: 'muscle', unit: 'kg' },
    { label: 'Fettmassa', key: 'fatMass', unit: 'kg' },
    { label: 'Fettfri massa', key: 'leanMass', unit: 'kg' },
  ];
  const hasBody = !!weightNow;

  // ----- Träning -----
  const weeks = weekly(workouts, 8, now);
  const cur = weeks[weeks.length - 1], prev = weeks[weeks.length - 2];
  const byKm = weeks.some((w) => w.km > 0);
  const metric = (w: { km: number; seconds: number }) => (byKm ? w.km : w.seconds / 3600);
  const maxMetric = Math.max(...weeks.map(metric), 0.01);

  // ----- Dygnet -----
  const sleep = latest(daily.sleep_h), rhr = latest(daily.resting_hr), hrv = latest(daily.hrv), steps = latest(daily.steps);
  const hasDaily = !!(sleep || rhr || hrv || steps);

  // ----- Kroppen (hjälten): ett nyckeltal per kroppsdel, bara det som har data -----
  const fatNow = S ? latest(S.fat) : null, muscleNow = S ? latest(S.muscle) : null;
  const hud: HudItem[] = [];
  if (sleep) hud.push({ key: 'sleep', label: 'Sömn', value: hm(sleep.v), unit: 'tim', side: 'l', y: 62, hx: 210, hy: 48 });
  if (weightNow) hud.push({ key: 'weight', label: 'Vikt', value: sv(weightNow.v, 1), unit: 'kg', sub: [body?.heightCm ? `${body.heightCm} cm` : '', fatNow ? `Fett ${sv(fatNow.v, 1)} %` : ''].filter(Boolean).join(' · ') || undefined, side: 'l', y: 215, hx: 210, hy: 215 });
  if (steps) hud.push({ key: 'steps', label: 'Steg', value: int(steps.v), unit: '', side: 'l', y: 345, hx: 180, hy: 320 });
  if (rhr) hud.push({ key: 'rhr', label: 'Vilopuls', value: String(Math.round(rhr.v)), unit: 'slag', sub: hrv ? `HRV ${Math.round(hrv.v)} ms` : undefined, side: 'r', y: 135, hx: 224, hy: 142 });
  if (muscleNow) hud.push({ key: 'muscle', label: 'Muskler', value: sv(muscleNow.v, 1), unit: 'kg', side: 'r', y: 232, hx: 284, hy: 160 });
  if (workouts.length > 0) hud.push({ key: 'train', label: 'Träning vecka', value: byKm ? sv(cur.km, cur.km < 100 ? 1 : 0) : fmtDuration(cur.seconds), unit: byKm ? 'km' : 'tim', side: 'r', y: 345, hx: 240, hy: 320 });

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
              <Link key={r.d} href={`/halsa?d=${r.d}`} aria-current={r.d === days ? 'true' : undefined} className="h-pill shrink-0">{r.label}</Link>
            ))}
          </nav>
        </header>

        {sp.strava === 'ok' && <p role="status" className="h-card text-[1rem] font-semibold">Strava är anslutet.</p>}
        {sp.strava === 'fel' && <p role="alert" className="h-card text-[1rem] font-semibold" style={{ color: 'var(--h-heart)' }}>Det gick inte att ansluta Strava. Försök igen.</p>}

        {!hasBody && workouts.length === 0 && !hasDaily && (
          <p className="h-card h-muted text-[1.0625rem]">Inga hälsodata än.</p>
        )}

        <div className="h-layout">
          {hud.length > 0 && (
            <section className="h-card h-a-hero" aria-label="Kroppen">
              <BodyHud items={hud} />
            </section>
          )}

          <div className="h-a-side flex flex-col gap-3.5">
            {hasBody && weightNow && (
              <section className="h-card flex flex-col gap-3" aria-label="Vikt">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="h-label">Vikt</h2>
                  <Delta pts={weight} d={1} unit="kg" eps={0.05} label={period(days)} />
                </div>
                {dom && dom.max > dom.min ? (
                  <Gauge id="gw-gauge" value={weightNow.v} min={dom.min} max={dom.max} lo={sv(dom.min, 1)} hi={sv(dom.max, 1)}>
                    <p className="h-num h-big">{sv(weightNow.v, 1)}<span className="h-unit">kg</span></p>
                  </Gauge>
                ) : (
                  <p className="h-num h-hero">{sv(weightNow.v, 1)}<span className="h-unit">kg</span></p>
                )}
                <p className="h-muted text-center text-[0.875rem] font-medium">
                  {measured.length ? `Senast vägd ${fmtDay(measured[measured.length - 1].t)}` : `Ingen vägning ${period(days)}`}
                </p>
                <div className="grid">
                  {avg.length > 0 && (
                    <div style={{ gridArea: '1 / 1' }}><Curve pts={weight} color="rgb(255 255 255 / 0.28)" id="gw-raw" w={600} h={140} thin dot={false} dom={dom} /></div>
                  )}
                  <div style={{ gridArea: '1 / 1' }}><Curve pts={avg.length ? avg : weight} color={C.body} id="gw" w={600} h={140} dom={dom} /></div>
                </div>
                <div className="h-muted flex justify-between text-[0.75rem] font-semibold">
                  <span>{fmtDay(weight[0].t)}</span>
                  <span>{fmtDay(weight[weight.length - 1].t)}</span>
                </div>
              </section>
            )}

            {S && hasBody && (
              <div className="h-grid">
                {kpis.map((k) => (
                  <Kpi key={k.key} label={k.label} unit={k.unit} id={`k-${k.key}`} color={C.body} pts={S[k.key]}
                    value={fmt1(latest(S[k.key])?.v, 1)} eps={0.05} />
                ))}
              </div>
            )}

            {workouts.length > 0 && (
              <section className="h-card flex flex-col gap-3" aria-label="Träning denna vecka">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h3 className="h-label">Träning · denna vecka</h3>
                  {prev && (byKm ? prev.km > 0 : prev.seconds > 0) && (
                    <Delta pts={[{ t: 0, v: metric(prev) }, { t: 1, v: metric(cur) }]} d={byKm ? 0 : 1} unit={byKm ? 'km' : 'h'} eps={0.01} label="mot förra" />
                  )}
                </div>
                <p className="h-num h-big" style={{ color: C.train }}>
                  {byKm ? sv(cur.km, cur.km < 100 ? 1 : 0) : fmtDuration(cur.seconds)}<span className="h-unit">{byKm ? 'km' : 'tim'}</span>
                </p>
                <p className="h-muted text-[0.875rem] font-medium">
                  {cur.count} pass{byKm && cur.seconds > 0 ? ` · ${fmtDuration(cur.seconds)}` : ''}
                </p>
                <div className="flex h-24 items-end gap-2" role="img" aria-label="Träning per vecka, åtta veckor">
                  {weeks.map((w, i) => (
                    <div key={w.start} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                      <div className={`h-bar w-full ${i === weeks.length - 1 ? 'now' : ''}`} style={{ height: `${Math.max(4, (metric(w) / maxMetric) * 100)}%` }} />
                    </div>
                  ))}
                </div>
                <div className="h-muted flex gap-2 text-[0.6875rem] font-semibold">
                  {weeks.map((w) => <span key={w.start} className="flex-1 text-center">v{isoWeek(w.start)}</span>)}
                </div>
              </section>
            )}
          </div>

          <div className="h-a-main flex flex-col gap-3.5">
            {workouts.length > 0 && (
              <section className="h-card" aria-label="Senaste passen">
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

            {hasDaily && (
              <div className="h-grid cols-4">
                <Kpi label="Sömn" value={sleep ? hm(sleep.v) : null} unit="tim" id="k-sleep" color={C.sleep} pts={daily.sleep_h} eps={0.1} d={1} note={lastDay(daily.sleep_h)} />
                <Kpi label="Vilopuls" value={rhr ? String(Math.round(rhr.v)) : null} unit="slag" id="k-rhr" color={C.heart} pts={daily.resting_hr} d={0} eps={0.5} note={lastDay(daily.resting_hr)} />
                <Kpi label="HRV" value={hrv ? String(Math.round(hrv.v)) : null} unit="ms" id="k-hrv" color={C.sleep} pts={daily.hrv} d={0} eps={0.5} note={lastDay(daily.hrv)} />
                <Kpi label="Steg" value={steps ? int(steps.v) : null} unit="" id="k-steps" color={C.train} pts={daily.steps} d={0} eps={50} note={lastDay(daily.steps)} />
              </div>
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
