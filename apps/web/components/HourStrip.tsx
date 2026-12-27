'use client';
import { useEffect, useRef, useState } from 'react';
import { WeatherIcon } from './WeatherIcon';
import { skyState, solarElevation } from '@/lib/sky';
import { hourLabel, symbolInfo, weatherKind, type WeatherHour } from '@/lib/weather';

const num = (v: number, d = 1) => v.toLocaleString('sv-SE', { maximumFractionDigits: d });
const DIRS = ['norr', 'nordost', 'öst', 'sydost', 'syd', 'sydväst', 'väst', 'nordväst'];
const fromDir = (deg: number) => DIRS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
const dayTime = (ms: number) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', weekday: 'long', hour: '2-digit', minute: '2-digit' }).format(ms);

/** Säger åt väderscenen (SkyScene) att visa en viss timmes väder och ljus; null = tillbaka till nu. */
function preview(h: WeatherHour | null, lat: number, lon: number) {
  window.dispatchEvent(new CustomEvent('wx-preview', { detail: h ? { sky: skyState(h), el: solarElevation(h.time, lat, lon) } : null }));
}

const STEP_MS = 2600; // tid per timme när raden spelas upp

/**
 * Timprognos som rad att svepa i (som Yr): vald timme visas stort och kortets väderscen animeras till den timmens väder.
 * Raden spelas upp av sig själv, timme för timme, och börjar om från nu (V2.27.0). Svep eller tryck på en timme pausar;
 * knappen startar igen. Pausar när kortet inte syns, startar inte själv vid "minska rörelse".
 * `interactive=false` (Hem-kortet, som är en länk): bara svepbar rad, utan val och uppspelning.
 */
export function HourStrip({ hours, lat, lon, interactive = true }: { hours: WeatherHour[]; lat: number; lon: number; interactive?: boolean }) {
  const [sel, setSel] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [seen, setSeen] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLOListElement>(null);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Skroll som koden gjort själv ska inte välja timme (raden når inte fram till de sista timmarna). */
  const auto = useRef(0);
  const count = hours.length;

  useEffect(() => {
    if (!interactive) return;
    preview(sel === 0 ? null : hours[sel] ?? null, lat, lon);
  }, [sel, hours, lat, lon, interactive]);
  useEffect(() => () => { if (interactive) preview(null, lat, lon); }, [interactive, lat, lon]);

  useEffect(() => {
    if (!interactive || !box.current) return;
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) setPlaying(true);
    const io = new IntersectionObserver(([x]) => setSeen(x.isIntersecting));
    io.observe(box.current);
    return () => io.disconnect();
  }, [interactive]);

  // Skrollar bara raden i sidled, aldrig sidan.
  const show = (i: number) => {
    const el = row.current;
    const li = el?.children[i] as HTMLElement | undefined;
    const first = el?.firstElementChild as HTMLElement | null | undefined;
    if (!el || !li || !first) return;
    auto.current = Date.now() + 900;
    el.scrollTo({ left: li.offsetLeft - first.offsetLeft, behavior: 'smooth' });
  };
  useEffect(() => {
    if (!playing || !seen || count < 2) return;
    const t = setTimeout(() => {
      if (document.hidden) return; // fortsätter när fliken syns igen (wake)
      const next = (sel + 1) % count;
      setSel(next);
      show(next);
    }, STEP_MS);
    const wake = () => { if (!document.hidden) setSel((i) => (i + 1) % count); };
    document.addEventListener('visibilitychange', wake);
    return () => { clearTimeout(t); document.removeEventListener('visibilitychange', wake); };
  }, [playing, seen, sel, count]);

  // Svep: när raden stannat väljs timmen längst till vänster (snäpp-läget).
  const onScroll = () => {
    if (!interactive || !row.current || Date.now() < auto.current) return;
    if (settle.current) clearTimeout(settle.current);
    settle.current = setTimeout(() => {
      const el = row.current;
      if (!el) return;
      const first = el.firstElementChild as HTMLElement | null;
      const w = first ? first.getBoundingClientRect().width + 4 : 1;
      setSel(Math.min(count - 1, Math.max(0, Math.round(el.scrollLeft / w))));
    }, 120);
  };
  const stop = () => { auto.current = 0; setPlaying(false); };
  const pick = (i: number) => { setPlaying(false); setSel(i); show(i); };

  const h = hours[sel];
  return (
    <div ref={box} className="flex min-w-0 flex-col gap-3">
      {interactive && h && (
        <div aria-live={playing ? 'off' : 'polite'} className="flex items-end justify-between gap-x-3">
          <span className="flex min-w-0 flex-col">
            <span className="text-[1rem] font-semibold text-dim first-letter:uppercase">{sel === 0 ? 'Nu' : dayTime(h.time)}</span>
            <span className="flex items-center gap-2">
              <span className="text-[3.5rem] leading-none font-extrabold tabular-nums">{Number.isFinite(h.temp) ? `${Math.round(h.temp)}°` : '–'}</span>
              <WeatherIcon kind={weatherKind(h.symbol)} size={64} label={symbolInfo(h.symbol).label} />
            </span>
            <span className="text-[1rem] font-semibold">{symbolInfo(h.symbol).label}</span>
          </span>
          {/* Fasta rader, så att kortet inte hoppar när timmarna växlar. */}
          <span className="flex shrink-0 flex-col items-end text-right text-[1rem] whitespace-nowrap">
            <button type="button" onClick={() => { if (playing) stop(); else { setPlaying(true); show(sel); } }} aria-label={playing ? 'Pausa timmarna' : 'Spela upp timmarna'}
              className="mb-1 flex h-11 items-center gap-2 rounded-full border border-white/20 bg-black/30 px-4 text-[0.9375rem] font-semibold">
              <svg viewBox="0 0 16 16" width="0.875rem" height="0.875rem" fill="currentColor" aria-hidden="true">
                {playing ? <path d="M3 2h4v12H3zM9 2h4v12H9z" /> : <path d="M3 1.5v13l11-6.5z" />}
              </svg>
              {playing ? 'Pausa' : 'Spela'}
            </button>
            {hours.some((x) => x.wind != null) && <span><span className="font-semibold">{h.wind != null ? `${num(h.wind, 0)} m/s` : ''}</span>{h.wind != null && h.windFrom != null ? ` ${fromDir(h.windFrom)}` : ''}&nbsp;</span>}
            {hours.some((x) => x.gust != null) && <span className="text-dim">{h.gust != null ? `byar ${num(h.gust, 0)} m/s` : ''}&nbsp;</span>}
            <span className="text-dim">{h.precip >= 0.1 ? `${num(h.precip)} mm nederbörd` : 'Ingen nederbörd'}</span>
          </span>
        </div>
      )}
      <ol ref={row} onScroll={onScroll} onPointerDown={interactive ? stop : undefined} onWheel={interactive ? stop : undefined} aria-label="Kommande timmar"
        className="scroll-x -mx-1 flex relative snap-x snap-mandatory gap-1 overflow-x-auto px-1 pb-1">
        {hours.map((x, i) => {
          const body = (
            <>
              <span className="text-[0.9375rem] text-dim tabular-nums">{i === 0 && interactive ? 'Nu' : hourLabel(x.time)}</span>
              <WeatherIcon kind={weatherKind(x.symbol)} size={interactive ? 34 : 28} label={symbolInfo(x.symbol).label} />
              <span className="text-[1rem] font-semibold tabular-nums">{Number.isFinite(x.temp) ? `${Math.round(x.temp)}°` : '–'}</span>
              {interactive && <span className="h-4 text-[0.8125rem] text-[#4FA3FF] tabular-nums">{x.precip >= 0.1 ? `${num(x.precip)}` : ''}</span>}
            </>
          );
          const cls = `flex w-[3.75rem] shrink-0 snap-start flex-col items-center rounded-[0.75rem] py-1.5 ${i % 2 ? 'bg-white/[0.04]' : ''}`;
          return (
            <li key={x.time}>
              {interactive
                ? <button type="button" onClick={() => pick(i)} aria-pressed={sel === i} aria-label={`${i === 0 ? 'Nu' : dayTime(x.time)}: ${Math.round(x.temp)} grader, ${symbolInfo(x.symbol).label}`}
                    className={`${cls} ${sel === i ? '!bg-white/[0.14] ring-2 ring-sun/70' : ''}`}>{body}</button>
                : <span className={cls}>{body}</span>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
