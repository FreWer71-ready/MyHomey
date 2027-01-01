'use client';

import { memo, useEffect, useRef, useState } from 'react';
import { fmtDay, sv, type Pt } from '@/lib/health';
import { EKG_W, MAX_LANES, HEART_KEYS, beatSec, ecgPath, ekgRange, ekgT, ekgX, headDay, heldAt, smoothPath, toggleLane, valueAt } from '@/lib/ekg';

// EKG i monitorläge (V2.21.0): ett band per mått (högst fem), stora värden till höger i måttets färg och ett skrivhuvud som sveper
// från vänster till höger. Bakom huvudet lyser kurvan och bleknar (efterglöd), framför syns förra svepet dämpat med en raderad lucka.
// Pulsmåtten ritas som EKG-slag (ett per dygn, toppens höjd = värdet). Hjärtat i rubriken slår i takt med senaste vilopulsen.
// Rutorna till höger visar värdet för dygnet som huvudet just passerat (V2.31.0), datumet står i rubriken.
// Pekar man pausas svepet, hela kurvan lyser och rutorna visar värdena den dagen. Bara transform och mask animeras.
export type EkgSeries = { key: string; label: string; pts: Pt[]; unit: string; d: number; color: string };

/** Svepets fart: sekunder per svep. Valet sparas på enheten. */
const SPEEDS = [{ k: 'lugn', label: 'Lugn', s: 14 }, { k: 'normal', label: 'Normal', s: 8 }, { k: 'snabb', label: 'Snabb', s: 4 }] as const;
const SPEED_KEY = 'ekg-fart';
const H = 100, M = 12;
/** Egna färger per mått (väl skilda), så att kanalerna går att särskilja. */
const COLORS: Record<string, string> = {
  hr_avg: '#FF5A3C', hr_max: '#FF8FB0', walking_hr: '#FF9A3C', spo2: '#5CC4FF', resp_rate: '#B58CFF',
  exercise_min: '#FFD23C', distance_km: '#9BE564', flights: '#FF6AD9', stand_h: '#4FE8C8',
  resting_hr: '#FFA66B', hrv: '#A0FFE0', sleep_h: '#7C83FF', steps: '#E6F05A', active_kcal: '#FF7A00', vo2max: '#E0A8FF',
  walk_speed: '#7DF0FF', step_len_cm: '#C9FF7D', walk_asym: '#FFB27D', double_support: '#FF8C8C', daylight_min: '#FFE066', breath_dist: '#9A8CFF', headphone_db: '#66FFB2',
  cardio_recovery: '#FF4D6D', run_speed: '#4DD2FF', run_power: '#FFC24D', run_stride_cm: '#B6FF4D', run_gct_ms: '#E34DFF', run_vert_cm: '#4DFFA8',
};
const num = (v: number, d: number) => (d === 0 ? String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : sv(v, d));
const last = (pts: Pt[]) => pts[pts.length - 1]?.v ?? null;

export default function EkgStrip({ series: raw, period, initial, bare = false }: { series: EkgSeries[]; period: string; initial: string[]; bare?: boolean }) {
  const series = raw.map((s) => ({ ...s, color: COLORS[s.key] ?? s.color }));
  const [on, setOn] = useState<string[]>(() => initial.slice(0, MAX_LANES));
  const [at, setAt] = useState<{ x: number; t: number } | null>(null);
  const traces = useRef<HTMLDivElement>(null);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]['k']>('normal');
  useEffect(() => { const v = localStorage.getItem(SPEED_KEY); if (SPEEDS.some((x) => x.k === v)) setSpeed(v as typeof speed); }, []);
  const pick = (k: typeof speed) => { setSpeed(k); try { localStorage.setItem(SPEED_KEY, k); } catch { /* privat läge */ } };
  const r = ekgRange(series.map((s) => s.pts));
  // Skrivhuvudets dygn läses ur CSS-animationen (samma klocka som svepet) några gånger i sekunden, bara när monitorn syns.
  // Utan animation ("minska rörelse") är det null och rutorna visar senaste värdet.
  const [head, setHead] = useState<number | null>(null);
  const headEl = useRef<HTMLElement>(null);
  const t0 = r?.t0, t1 = r?.t1;
  useEffect(() => {
    const el = traces.current;
    if (!el || t0 == null || t1 == null) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const read = () => {
      const p = headEl.current?.getAnimations()[0]?.effect?.getComputedTiming().progress;
      setHead(p == null ? null : headDay(p, { t0, t1 }));
    };
    const io = new IntersectionObserver(([e]) => { clearInterval(timer); if (e.isIntersecting) timer = setInterval(read, 100); });
    io.observe(el);
    return () => { io.disconnect(); clearInterval(timer); };
  }, [t0, t1]);
  if (!r || series.length === 0) return null;
  const shown = series.filter((s) => on.includes(s.key));
  // Hjärtat i rubriken: senaste vilopuls, annars senaste snittpuls.
  const bpm = last(series.find((s) => s.key === 'resting_hr')?.pts ?? []) ?? last(series.find((s) => s.key === 'hr_avg')?.pts ?? []);

  // Kurvorna står still (tiden går från vänster till höger), så markören läser bara av tiden under fingret/musen.
  const point = (e: React.PointerEvent) => {
    const b = traces.current;
    if (!b) return;
    const box = b.getBoundingClientRect(), x = Math.min(box.width, Math.max(0, e.clientX - box.left));
    const q = 6 * 3_600_000, t = Math.round(ekgT((x / box.width) * EKG_W, r) / q) * q;
    setAt((p) => (p && p.x === x && p.t === t ? p : { x, t }));
  };
  const leave = () => setAt(null);
  const ticks = [0, 1, 2, 3, 4].map((k) => r.t0 + (k * (r.t1 - r.t0)) / 4);
  const secs = SPEEDS.find((x) => x.k === speed)!.s;

  return (
    <Wrap bare={bare}>
      <div className="flex items-center justify-between gap-3 pb-3">
        <h3 className="h-label flex items-center gap-2">
          <span aria-hidden="true" className="ekgm-heart" style={{ '--beat': `${beatSec(bpm)}s` } as React.CSSProperties}>♥</span>
          Monitor · {period}
        </h3>
        <p className="h-muted shrink-0 text-[0.875rem] font-semibold whitespace-nowrap" aria-live="off">
          {(at ?? head) != null && <span className="ekgm-date">{fmtDay(at ? at.t : head!)}</span>}
          {at ? null : bpm != null ? <>{head != null && ' · '}{Math.round(bpm)} i vila</> : head == null ? 'senaste värde' : null}
        </p>
      </div>
      <div className="ekgm" style={{ '--n': shown.length, '--sweep': `${secs}s` } as React.CSSProperties} data-paused={at ? '' : undefined}>
        <div ref={traces} className="ekgm-traces" onPointerMove={point} onPointerDown={point} onPointerLeave={leave} onPointerCancel={leave}
          onPointerUp={(e) => { if (e.pointerType !== 'mouse') leave(); }}>
          {shown.map((s) => <Lane key={s.key} pts={s.pts} color={s.color} heart={HEART_KEYS.includes(s.key)} t0={r.t0} t1={r.t1} />)}
          <i ref={headEl} aria-hidden="true" className="ekgm-head" />
          {at && <i aria-hidden="true" className="ekgm-cursor" style={{ left: at.x }} />}
        </div>
        <ul className="ekgm-vals">
          {shown.map((s) => {
            const held = !at && head != null ? heldAt(s.pts, head) : null;
            const v = at ? valueAt(s.pts, at.t) : head != null ? held?.v ?? null : last(s.pts);
            return (
              <li key={s.key} className="ekgm-val" style={{ color: s.color }}>
                <span className="ekgm-vlabel" title={s.label}>{s.label}</span>
                <span className="ekgm-vnum" style={held?.old ? { opacity: 0.5 } : undefined}>{v == null ? '–' : num(v, s.d)}{s.unit && v != null ? <span className="ekgm-vunit">{s.unit}</span> : null}</span>
              </li>
            );
          })}
        </ul>
        <div className="ekgm-axis" aria-hidden="true">
          {ticks.map((t, k) => <span key={t} className={k === 0 ? 'first' : k === ticks.length - 1 ? 'last' : undefined} style={{ left: `${(ekgX(t, r) / EKG_W) * 100}%` }}>{fmtDay(t)}</span>)}
        </div>
      </div>
      <details className="ekgm-more mt-3">
        <summary className="ekgm-sum">Kanaler · {shown.length} av {series.length}<span className="h-muted text-[0.8125rem] font-normal">högst fem åt gången</span></summary>
        <ul className="ekg-chips mt-2" aria-label="Kanaler (högst fem)">
          {series.map((s) => {
            const isOn = on.includes(s.key);
            return (
              <li key={s.key}>
                <button type="button" aria-pressed={isOn} onClick={() => setOn((v) => toggleLane(v, s.key))} className="ekg-chip" style={isOn ? { borderColor: s.color } : undefined}>
                  <i aria-hidden="true" className="size-2.5 rounded-full" style={{ background: isOn ? s.color : 'transparent', boxShadow: `inset 0 0 0 1.5px ${s.color}` }} />
                  <span className="h-muted font-semibold">{s.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </details>
      <div className="mt-3 flex items-center gap-2" role="group" aria-label="Svepets fart">
        <span className="h-muted text-[0.8125rem] font-semibold">Fart</span>
        {SPEEDS.map((x) => <button key={x.k} type="button" aria-pressed={speed === x.k} onClick={() => pick(x.k)} className="ekg-chip justify-center !px-4" style={speed === x.k ? { borderColor: 'var(--h-accent)', opacity: 1 } : undefined}>{x.label}</button>)}
      </div>
      <p className="h-muted pt-2 text-[0.75rem]">Varje kanal skalas efter sitt eget lägsta och högsta värde. Pulsen ritas som ett EKG-slag per dygn; toppens höjd är värdet. Siffrorna följer linjen; dämpad siffra = senaste mätningen är äldre än ett dygn.</p>
    </Wrap>
  );
}

/** En kanal. Egen komponent med memo: kurvorna räknas inte om när siffrorna följer svepet. */
const Lane = memo(function Lane({ pts, color, heart, t0, t1 }: { pts: Pt[]; color: string; heart: boolean; t0: number; t1: number }) {
  const r = { t0, t1 };
  const d = heart ? ecgPath(pts, r, H).d : smoothPath(pts, r, H, M);
  const svg = (cls: string) => (
    <svg viewBox={`0 0 ${EKG_W} ${H}`} preserveAspectRatio="none" className={cls} aria-hidden="true">
      <path d={d} fill="none" stroke={color} strokeOpacity={heart ? 0.14 : 0.22} strokeWidth={heart ? 4 : 7} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      <path d={d} fill="none" stroke={color} strokeWidth={heart ? 2 : 2.25} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
  return <div className="ekgm-lane">{svg('ekgm-dim')}{svg('ekgm-lit')}</div>;
});

function Wrap({ bare, children }: { bare: boolean; children: React.ReactNode }) {
  return bare ? <div className="ekg-wrap avlas" aria-label="Hjärta, andning och rörelse" role="group">{children}</div> : <section className="h-card avlas" aria-label="Hjärta, andning och rörelse">{children}</section>;
}
