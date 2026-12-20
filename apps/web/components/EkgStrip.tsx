'use client';

import { useEffect, useRef, useState } from 'react';
import { fmtDay, sv, type Pt } from '@/lib/health';
import { EKG_W, ekgPath, ekgRange, ekgT, ekgX, valueAt } from '@/lib/ekg';

// EKG-remsa: flera dygnsmått i ett bredare diagram som rullar sakta åt vänster. Pekar man (mus, eller håller med fingret) stannar
// rörelsen och alla måttens värden vid markören visas i knapparna. Knapparna slår också på och av måtten.
export type EkgSeries = { key: string; label: string; pts: Pt[]; unit: string; d: number; color: string };

/** Rullhastighet: sekunder per varv. Valet sparas på enheten. */
const SPEEDS = [{ k: 'lugn', label: 'Lugn', s: 36 }, { k: 'normal', label: 'Normal', s: 20 }, { k: 'snabb', label: 'Snabb', s: 9 }] as const;
const SPEED_KEY = 'ekg-fart';
const H = 200, M = 14;
/** Egna färger per mått (väl skilda), så att kurvorna går att särskilja i samma diagram. */
const COLORS: Record<string, string> = {
  hr_avg: '#FF5A3C', hr_max: '#FF8FB0', walking_hr: '#FF9A3C', spo2: '#5CC4FF', resp_rate: '#B58CFF',
  exercise_min: '#FFD23C', distance_km: '#9BE564', flights: '#FF6AD9', stand_h: '#4FE8C8',
  resting_hr: '#FFA66B', hrv: '#A0FFE0', sleep_h: '#7C83FF', steps: '#E6F05A', active_kcal: '#FF7A00', vo2max: '#E0A8FF',
  walk_speed: '#7DF0FF', step_len_cm: '#C9FF7D', walk_asym: '#FFB27D', double_support: '#FF8C8C', daylight_min: '#FFE066', breath_dist: '#9A8CFF', headphone_db: '#66FFB2',
  cardio_recovery: '#FF4D6D', run_speed: '#4DD2FF', run_power: '#FFC24D', run_stride_cm: '#B6FF4D', run_gct_ms: '#E34DFF', run_vert_cm: '#4DFFA8',
};
const num = (v: number, d: number) => (d === 0 ? String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : sv(v, d));

export default function EkgStrip({ series: raw, period, initial, bare = false }: { series: EkgSeries[]; period: string; initial: string[]; bare?: boolean }) {
  const series = raw.map((s) => ({ ...s, color: COLORS[s.key] ?? s.color }));
  const [on, setOn] = useState<string[]>(initial);
  const [at, setAt] = useState<{ x: number; t: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const shown = series.filter((s) => on.includes(s.key));
  const r = ekgRange(series.map((s) => s.pts));
  // Rörelsen fortsätter när man pekar: markören står still och värdena följer kurvorna som rullar förbi (se `measure`).
  const ptrX = useRef<number | null>(null);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]['k']>('normal');
  useEffect(() => { const v = localStorage.getItem(SPEED_KEY); if (SPEEDS.some((x) => x.k === v)) setSpeed(v as typeof speed); }, []);
  const pick = (k: typeof speed) => { setSpeed(k); try { localStorage.setItem(SPEED_KEY, k); } catch { /* privat läge */ } };
  const secs = SPEEDS.find((x) => x.k === speed)!.s;
  const hovering = at !== null;
  const rr = r;
  useEffect(() => {
    if (!hovering || !rr) return;
    let raf = 0;
    const tick = () => { measure(); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hovering, rr?.t0, rr?.t1]);
  if (!r || series.length === 0) return null;

  /** Läser av vad som ligger under markören just nu (kurvorna rullar), avrundat till sex timmar så att bara riktiga ändringar ritar om. */
  function measure() {
    const b = box.current, tr = track.current, x = ptrX.current;
    if (!b || !tr || x === null || !r) return;
    const w = b.clientWidth;
    const tx = new DOMMatrix(getComputedStyle(tr).transform).m41; // nuvarande förskjutning
    const local = (((x - tx) % w) + w) % w; // läge inom en kopia
    const q = 6 * 3_600_000, t = Math.round(ekgT((local / w) * EKG_W, r) / q) * q;
    setAt((p) => (p && p.x === x && p.t === t ? p : { x, t }));
  }
  const point = (e: React.PointerEvent) => {
    const b = box.current;
    if (!b) return;
    ptrX.current = e.clientX - b.getBoundingClientRect().left;
    measure();
  };
  const leave = () => { ptrX.current = null; setAt(null); };
  const toggle = (k: string) => setOn((v) => (v.includes(k) ? (v.length > 1 ? v.filter((x) => x !== k) : v) : [...v, k]));
  // Tunn tidsaxel längst ned: fem datum jämnt fördelade (rullar med kurvorna).
  const ticks = [0, 1, 2, 3, 4].map((k) => r.t0 + (k * (r.t1 - r.t0)) / 4);
  const copy = (i: number) => (
    <div key={i} className="ekg-copy" aria-hidden="true">
    <svg viewBox={`0 0 ${EKG_W} ${H}`} preserveAspectRatio="none" className="ekg-svg">
      {shown.map((s) => {
        const d = ekgPath(s.pts, r, H, M);
        return <g key={s.key}>
          <path d={d} fill="none" stroke={s.color} strokeOpacity={0.2} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          <path d={d} fill="none" stroke={s.color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </g>;
      })}
    </svg>
    <div className="ekg-axis">{ticks.map((t, k) => <span key={t} className={k === 0 ? 'first' : k === ticks.length - 1 ? 'last' : undefined} style={{ left: `${(ekgX(t, r) / EKG_W) * 100}%` }}>{fmtDay(t)}</span>)}</div>
    </div>
  );

  return (
    <Wrap bare={bare}>
      <div className="flex items-baseline justify-between gap-3 pb-3">
        <h3 className="h-label">Hjärta och rörelse · {period}</h3>
        <p className="h-muted shrink-0 text-[0.875rem] font-semibold whitespace-nowrap" aria-live="off">{at ? fmtDay(at.t) : 'senaste värde'}</p>
      </div>
      <div ref={box} className="ekg" onPointerMove={point} onPointerDown={point} onPointerLeave={leave} onPointerCancel={leave} onPointerUp={(e) => { if (e.pointerType !== 'mouse') leave(); }}>
        <div ref={track} className="ekg-track" style={{ animationDuration: `${secs}s` }}>{copy(0)}{copy(1)}</div>
        {at && <i aria-hidden="true" className="ekg-cursor" style={{ left: at.x }} />}
      </div>
      <ul className="ekg-chips mt-3">
        {series.map((s) => {
          const isOn = on.includes(s.key);
          const last = s.pts[s.pts.length - 1];
          const v = at ? valueAt(s.pts, at.t) : last?.v ?? null;
          return (
            <li key={s.key}>
              <button type="button" aria-pressed={isOn} onClick={() => toggle(s.key)} className="ekg-chip" style={isOn ? { borderColor: s.color } : undefined}>
                <i aria-hidden="true" className="size-2.5 rounded-full" style={{ background: isOn ? s.color : 'transparent', boxShadow: `inset 0 0 0 1.5px ${s.color}` }} />
                <span className="h-muted font-semibold">{s.label}</span>
                {isOn && <span className="h-num text-[1.0625rem]">{v == null ? '–' : num(v, s.d)}{s.unit && v != null ? <span className="h-unit">{s.unit}</span> : null}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 flex items-center gap-2" role="group" aria-label="Rullhastighet">
        <span className="h-muted text-[0.8125rem] font-semibold">Fart</span>
        {SPEEDS.map((x) => <button key={x.k} type="button" aria-pressed={speed === x.k} onClick={() => pick(x.k)} className="ekg-chip justify-center !px-4" style={speed === x.k ? { borderColor: 'var(--h-accent)', opacity: 1 } : undefined}>{x.label}</button>)}
      </div>
      <p className="h-muted pt-2 text-[0.75rem]">Varje kurva skalas efter sitt eget lägsta och högsta värde, så formen går att jämföra men inte höjden.</p>
    </Wrap>
  );
}

function Wrap({ bare, children }: { bare: boolean; children: React.ReactNode }) {
  return bare ? <div className="ekg-wrap" aria-label="Hjärta, andning och rörelse" role="group">{children}</div> : <section className="h-card" aria-label="Hjärta, andning och rörelse">{children}</section>;
}
