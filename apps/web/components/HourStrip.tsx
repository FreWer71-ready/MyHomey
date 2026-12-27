'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { WarnMark } from './WarnMark';
import { WeatherIcon } from './WeatherIcon';
import { LEVEL_NAME, warningAt, type SmhiWarning } from '@/lib/warnings';
import { skyState, solarElevation, type SkyState } from '@/lib/sky';
import { hourLabel, symbolInfo, weatherKind, type WeatherHour } from '@/lib/weather';

const num = (v: number, d = 1) => v.toLocaleString('sv-SE', { maximumFractionDigits: d });
const DIRS = ['norr', 'nordost', 'öst', 'sydost', 'syd', 'sydväst', 'väst', 'nordväst'];
const fromDir = (deg: number) => DIRS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
const dayTime = (ms: number) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', weekday: 'long', hour: '2-digit', minute: '2-digit' }).format(ms);

/** Säger åt väderscenen (SkyScene) att visa ett visst väder och ljus; null = tillbaka till nu. */
const preview = (detail: { sky: SkyState; el: number } | null) => window.dispatchEvent(new CustomEvent('wx-preview', { detail }));

const HOUR_MS = 1500; // tid per timme när raden spelas upp
const HOLD_MS = 1200; // paus vid sista timmen
const BACK_MS = 1800; // glider tillbaka till nu
const STEP_REM = 4; // en timmes bredd: 3,75 rem + 0,25 rem mellanrum
const HOUR = 3600_000;
const NONE: SmhiWarning[] = [];
const ease = (x: number) => (x < 0.5 ? 2 * x * x : 1 - (2 - 2 * x) ** 2 / 2);

/** Tonar över när innehållet byts: det gamla ligger kvar och tonas ut medan det nya tonas in på samma plats. */
function CrossFade({ k, className = '', children }: { k: string; className?: string; children: React.ReactNode }) {
  const [old, setOld] = useState<{ k: string; node: React.ReactNode; id: number }[]>([]);
  const last = useRef({ k, node: children });
  const id = useRef(0);
  useEffect(() => {
    if (last.current.k !== k) {
      const gone = { ...last.current, id: ++id.current };
      setOld((l) => [...l.slice(-1), gone]);
    }
    last.current = { k, node: children };
  }, [k, children]);
  useEffect(() => {
    if (!old.length) return;
    const t = setTimeout(() => setOld([]), 600);
    return () => clearTimeout(t);
  }, [old]);
  return (
    <span className={`grid ${className}`}>
      {old.map((o) => <span key={`o${o.id}`} aria-hidden="true" className="tona-ut col-start-1 row-start-1">{o.node}</span>)}
      <span key={k} className={`col-start-1 row-start-1 ${old.length ? 'tona-in' : ''}`}>{children}</span>
    </span>
  );
}

/**
 * Timprognos som rad att svepa i (som Yr): vald timme visas stort och kortets väderscen följer med.
 * Raden spelas upp steglöst (V2.27.2): läget är ett decimaltal som ökar jämnt; raden och markeringen glider, temperatur, klocka,
 * solhöjd, moln, vind och nederbörd räknas fram mellan timmarna och symbol och text tonas över. Efter sista timmen glider den
 * tillbaka till nu. Svep eller tryck på en timme pausar; knappen startar igen. Pausar när kortet inte syns, startar inte själv
 * vid "minska rörelse". Timmar med SMHI-varning (`warnings`) har en triangel och visas som en egen rad (V2.28.0). `interactive=false` (Hem-kortet, som är en länk): bara svepbar rad, utan val och uppspelning.
 */
export function HourStrip({ hours, lat, lon, interactive = true, warnings = NONE }: { hours: WeatherHour[]; lat: number; lon: number; interactive?: boolean; warnings?: SmhiWarning[] }) {
  const [sel, setSel] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [seen, setSeen] = useState(true);
  /** Mellan två timmar under uppspelning: klockslag och temperatur. null = exakt vald timme. */
  const [mid, setMid] = useState<{ label: string; temp: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLSpanElement>(null);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touching = useRef(false);
  /** Skroll som koden gjort själv ska inte välja timme (raden når inte fram till de sista timmarna). */
  const auto = useRef(0);
  const pos = useRef(0);
  const list = useRef(hours);
  useEffect(() => { list.current = hours; }, [hours]);
  const count = hours.length;

  const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  /** Hur långt raden ska vara förskjuten (px) så att läget står längst till vänster, högst till radens slut. */
  const offset = (x: number) => {
    const v = view.current, t = track.current;
    return v && t ? Math.min(Math.max(0, t.offsetWidth - v.clientWidth), x * STEP_REM * rem()) : 0;
  };

  useEffect(() => {
    if (!interactive || !box.current) return;
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) setPlaying(true);
    const io = new IntersectionObserver(([x]) => setSeen(x.isIntersecting));
    io.observe(box.current);
    return () => { io.disconnect(); preview(null); };
  }, [interactive]);

  // Pausad: markeringen och scenen visar exakt den valda timmen.
  useEffect(() => {
    if (!interactive || playing) return;
    if (mark.current) {
      mark.current.style.transition = 'transform 0.45s ease-out';
      mark.current.style.transform = `translate3d(${sel * STEP_REM}rem, 0, 0)`;
    }
    const x = hours[sel];
    preview(sel === 0 || !x ? null : { sky: skyState(x), el: solarElevation(x.time, lat, lon) });
  }, [interactive, playing, sel, hours, lat, lon]);

  // Uppspelning: allt räknas ur `pos` i varje bildruta. Raden flyttas med transform (jämnare än skroll, som går i hela pixlar).
  useEffect(() => {
    if (!interactive || !playing || !seen || count < 2) return;
    const v = view.current, t = track.current, m = mark.current;
    if (!v || !t || !m) return;
    m.style.transition = 'none';
    let raf = 0, last = performance.now(), sent = -Infinity, hold = 0, back = -1, shown = '', at = -1;
    const place = (x: number) => {
      t.style.transform = `translate3d(${-offset(x)}px, 0, 0)`;
      m.style.transform = `translate3d(${x * STEP_REM}rem, 0, 0)`;
    };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(100, Math.max(0, now - last)); // första bildrutans tid kan ligga före starten
      last = now;
      const hs = list.current, end = hs.length - 1;
      if (back >= 0) { // glider tillbaka till nu
        back = Math.min(1, back + dt / BACK_MS);
        pos.current = end * (1 - ease(back)); // paus under återgången stannar där raden är
        place(pos.current);
        if (back === 1) back = -1;
        return;
      }
      if (pos.current >= end) {
        hold += dt;
        if (hold < HOLD_MS) return;
        hold = 0; back = 0; at = 0; shown = '';
        setSel(0); setMid(null); preview(null);
        return;
      }
      pos.current = Math.min(end, pos.current + dt / HOUR_MS);
      const x = pos.current, i = Math.min(end - 1, Math.floor(x)), f = x - i, a = hs[i], b = hs[i + 1];
      place(x);
      const near = f < 0.5 ? i : i + 1;
      if (near !== at) { at = near; setSel(near); }
      const mix = (p: number, q: number) => p + (q - p) * f;
      const from = i === 0 ? Math.min(b.time, Math.max(a.time, Date.now())) : a.time;
      const time = mix(from, b.time);
      const temp = Number.isFinite(a.temp) && Number.isFinite(b.temp) ? Math.round(mix(a.temp, b.temp)) : Math.round(hs[near].temp);
      const label = x < 0.2 ? 'Nu' : dayTime(Math.floor(time / 600_000) * 600_000);
      if (`${label}${temp}` !== shown) { shown = `${label}${temp}`; setMid({ label, temp }); }
      if (now - sent > 200) {
        sent = now;
        const p = skyState(a), q = skyState(b), n = f < 0.5 ? p : q;
        preview({ el: solarElevation(time, lat, lon), sky: { ...n, precip: mix(p.precip, q.precip), wind: mix(p.wind, q.wind), clouds: mix(p.clouds, q.clouds) } });
      }
    };
    v.scrollLeft = 0;
    place(pos.current);
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interactive, playing, seen, count, lat, lon]);

  /** Skrollar bara raden i sidled, aldrig sidan. */
  const show = (i: number) => {
    auto.current = Date.now() + 900;
    view.current?.scrollTo({ left: offset(i), behavior: 'smooth' });
  };
  /** Pausar där raden är: förskjutningen blir vanlig skroll, så att fingret kan ta över utan hopp. */
  const stop = () => {
    if (!playing) return;
    const x = pos.current;
    if (track.current) track.current.style.transform = '';
    auto.current = Date.now() + 200;
    if (view.current) view.current.scrollLeft = offset(x);
    setPlaying(false); setMid(null); setSel(Math.round(x));
  };
  const choose = () => {
    const v = view.current;
    if (!v || touching.current) return;
    const i = Math.min(count - 1, Math.max(0, Math.round(v.scrollLeft / (STEP_REM * rem()))));
    setSel(i); show(i);
  };
  // Svep: när raden stannat väljs timmen längst till vänster och raden glider rätt.
  const onScroll = () => {
    if (!interactive || playing || Date.now() < auto.current) return;
    if (settle.current) clearTimeout(settle.current);
    settle.current = setTimeout(choose, 160);
  };
  const pick = (i: number) => { stop(); setSel(i); show(i); };
  const play = () => { pos.current = sel >= count - 1 ? 0 : sel; setPlaying(true); };

  const h = hours[sel];
  const temp = mid?.temp ?? (h ? Math.round(h.temp) : NaN);
  const wind = h?.wind != null ? `${num(h.wind, 0)} m/s` : '';
  const from = h?.wind != null && h.windFrom != null ? ` ${fromDir(h.windFrom)}` : '';
  const gust = h?.gust != null ? `byar ${num(h.gust, 0)} m/s` : '';
  const wet = h && h.precip >= 0.1 ? `${num(h.precip)} mm nederbörd` : 'Ingen nederbörd';
  const warns = useMemo(() => hours.map((x) => warningAt(warnings, x.time, x.time + HOUR)), [hours, warnings]);
  const warn = warns[sel] ?? null;
  const items = useMemo(() => hours.map((x, i) => (
    <>
      <span className="flex items-center gap-1 text-[0.9375rem] text-dim tabular-nums">{i === 0 && interactive ? 'Nu' : hourLabel(x.time)}{warns[i] && <WarnMark level={warns[i].level} size={13} />}</span>
      <WeatherIcon kind={weatherKind(x.symbol)} size={interactive ? 34 : 28} label={symbolInfo(x.symbol).label} />
      <span className="text-[1rem] font-semibold tabular-nums">{Number.isFinite(x.temp) ? `${Math.round(x.temp)}°` : '–'}</span>
      {interactive && <span className="h-4 text-[0.8125rem] text-[#4FA3FF] tabular-nums">{x.precip >= 0.1 ? `${num(x.precip)}` : ''}</span>}
    </>
  )), [hours, interactive, warns]);
  const cell = (i: number) => `flex w-[3.75rem] shrink-0 snap-start flex-col items-center rounded-[0.75rem] py-1.5 ${i % 2 ? 'bg-white/[0.04]' : ''}`;

  return (
    <div ref={box} className="flex min-w-0 flex-col gap-3">
      {interactive && h && (
        <div aria-live={playing ? 'off' : 'polite'} className="flex items-end justify-between gap-x-3">
          <span className="flex min-w-0 flex-col">
            <span className="text-[1rem] font-semibold text-dim tabular-nums first-letter:uppercase">{mid?.label ?? (sel === 0 ? 'Nu' : dayTime(h.time))}</span>
            <span className="flex items-center gap-2">
              <span className="text-[3.5rem] leading-none font-extrabold tabular-nums">{Number.isFinite(temp) ? `${temp}°` : '–'}</span>
              <CrossFade k={weatherKind(h.symbol)}><WeatherIcon kind={weatherKind(h.symbol)} size={64} label={symbolInfo(h.symbol).label} /></CrossFade>
            </span>
            <CrossFade k={symbolInfo(h.symbol).label} className="text-[1rem] font-semibold">{symbolInfo(h.symbol).label}</CrossFade>
          </span>
          {/* Fasta rader, så att kortet inte hoppar när timmarna växlar. */}
          <span className="flex shrink-0 flex-col items-end text-right text-[1rem] whitespace-nowrap">
            <button type="button" onClick={() => (playing ? stop() : play())} aria-label={playing ? 'Pausa timmarna' : 'Spela upp timmarna'}
              className="mb-1 flex h-11 items-center gap-2 rounded-full border border-white/20 bg-black/30 px-4 text-[0.9375rem] font-semibold">
              <svg viewBox="0 0 16 16" width="0.875rem" height="0.875rem" fill="currentColor" aria-hidden="true">
                {playing ? <path d="M3 2h4v12H3zM9 2h4v12H9z" /> : <path d="M3 1.5v13l11-6.5z" />}
              </svg>
              {playing ? 'Pausa' : 'Spela'}
            </button>
            {hours.some((x) => x.wind != null) && <CrossFade k={wind + from} className="justify-items-end"><span className="font-semibold">{wind}</span>{from}&nbsp;</CrossFade>}
            {hours.some((x) => x.gust != null) && <CrossFade k={gust} className="justify-items-end text-dim">{gust}&nbsp;</CrossFade>}
            <CrossFade k={wet} className="justify-items-end text-dim">{wet}</CrossFade>
          </span>
        </div>
      )}
      {/* Egen rad med fast höjd när någon timme har en varning, så att kortet inte hoppar. */}
      {interactive && warns.some(Boolean) && (
        <CrossFade k={warn?.id ?? ''} className="min-h-6 text-[1rem] leading-6 font-semibold">
          {warn ? <span className="flex items-center gap-2"><WarnMark level={warn.level} size={18} /><span className="truncate">{LEVEL_NAME[warn.level]} · {warn.event.toLowerCase()}</span></span> : <>&nbsp;</>}
        </CrossFade>
      )}
      <div ref={view} onScroll={onScroll} onPointerDown={interactive ? stop : undefined} onWheel={interactive ? stop : undefined}
        onTouchStart={interactive ? () => { touching.current = true; } : undefined}
        onTouchEnd={interactive ? () => { touching.current = false; onScroll(); } : undefined}
        onTouchCancel={interactive ? () => { touching.current = false; onScroll(); } : undefined}
        className={`scroll-x -mx-1 overflow-x-auto px-1 pt-0.5 pb-1 ${interactive ? '' : 'snap-x snap-mandatory'}`}>
        <div ref={track} className="relative w-max">
          {interactive && <span ref={mark} aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 w-[3.75rem] rounded-[0.75rem] bg-white/[0.14] ring-2 ring-sun/70 ring-inset" />}
          <ol aria-label="Kommande timmar" className="relative flex gap-1">
            {hours.map((x, i) => (
              <li key={x.time}>
                {interactive
                  ? <button type="button" onClick={() => pick(i)} aria-pressed={sel === i} aria-label={`${i === 0 ? 'Nu' : dayTime(x.time)}: ${Math.round(x.temp)} grader, ${symbolInfo(x.symbol).label}${warns[i] ? `, ${LEVEL_NAME[warns[i].level].toLowerCase()}: ${warns[i].event.toLowerCase()}` : ''}`} className={cell(i)}>{items[i]}</button>
                  : <span className={cell(i)}>{items[i]}</span>}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}
