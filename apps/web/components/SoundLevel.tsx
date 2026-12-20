'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

import { getSoundTrend, saveSoundLevel } from '@/app/actions/sound';
import { SOUND_DEVICE_KEY } from '@/lib/sound';

/** Ungefärlig ljudnivå (dB) från enhetens mikrofon. Ljudet analyseras bara i webbläsaren – inget spelas in eller skickas. */
const OFFSET = 100; // dBFS → ungefärlig dB SPL (mikrofoner är olika, siffran är en uppskattning)
const MIN = 20, MAX = 110;
const REPORT_S = 300; // spara medel/högsta var 5:e minut

/** Minigraf (timmedel, senaste dygnet). */
function Spark({ v }: { v: number[] }) {
  const lo = Math.min(...v), hi = Math.max(...v, lo + 10);
  const pts = v.map((x, i) => `${(i / (v.length - 1)) * 64},${20 - ((x - lo) / (hi - lo)) * 18 - 1}`).join(' ');
  return <svg aria-hidden="true" viewBox="0 0 64 20" className="ml-auto h-5 w-16 shrink-0 opacity-80"><polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" /></svg>;
}

export function levelLabel(db: number): { text: string; cls: string } {
  if (db < 35) return { text: 'Tyst', cls: 'text-ok' };
  if (db < 50) return { text: 'Lugnt', cls: 'text-ok' };
  if (db < 65) return { text: 'Samtal', cls: 'text-fg' };
  if (db < 80) return { text: 'Högt', cls: 'text-sun' };
  return { text: 'Mycket högt', cls: 'text-danger' };
}

type Status = 'idle' | 'on' | 'denied' | 'unsupported';

/** Egen ruta för ljudnivå. Visas och mäter bara när någon är hemma (home) och på enheter där mätningen slagits på. */
export function SoundLevel({ home }: { home: boolean }) {
  const [enabled, setEnabled] = useState(false); // bara på enheter där det slagits på (Inställningar)
  const [trend, setTrend] = useState<number[]>([]);
  const [status, setStatus] = useState<Status>('idle');
  const [db, setDb] = useState<number | null>(null);
  const stopRef = useRef<(() => void) | null>(null);

  const stop = useCallback(() => { stopRef.current?.(); stopRef.current = null; setStatus('idle'); setDb(null); }, []);

  const start = useCallback(async (quiet = false) => {
    if (stopRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia) { setStatus('unsupported'); return; }
    try {
      // Utan brusreducering och automatisk förstärkning, annars jämnar webbläsaren ut nivåerna.
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const ctx = new (window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      await ctx.resume().catch(() => {});
      if (quiet && ctx.state !== 'running') { stream.getTracks().forEach((t) => t.stop()); void ctx.close(); return; } // kräver tryck först
      const an = ctx.createAnalyser();
      an.fftSize = 2048;
      ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Float32Array(an.fftSize);
      let avg = 0, n = 0;
      let win = 0, winN = 0, winMax = 0; // 5-minutersfönster för historiken
      const tick = setInterval(() => {
        if (document.hidden) return;
        an.getFloatTimeDomainData(buf);
        let s = 0;
        for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
        avg += s / buf.length; n++;
        if (n >= 4) { // medelvärde över ca 1 s (energi, inte dB)
          const rms = Math.sqrt(avg / n);
          avg = 0; n = 0;
          const v = Math.min(MAX, Math.max(MIN, 20 * Math.log10(Math.max(rms, 1e-6)) + OFFSET));
          setDb(Math.round(v));
          win += 10 ** (v / 10); winN++; winMax = Math.max(winMax, v);
          if (winN >= REPORT_S) {
            void saveSoundLevel(10 * Math.log10(win / winN), winMax).catch(() => {});
            win = 0; winN = 0; winMax = 0;
          }
        }
      }, 250);
      const onVis = () => { if (!document.hidden) void ctx.resume(); };
      document.addEventListener('visibilitychange', onVis);
      stopRef.current = () => { clearInterval(tick); document.removeEventListener('visibilitychange', onVis); stream.getTracks().forEach((t) => t.stop()); void ctx.close(); };
      setStatus('on');
    } catch (e) {
      if (!quiet) setStatus((e as DOMException)?.name === 'NotAllowedError' ? 'denied' : 'unsupported');
    }
  }, []);

  // Har mikrofonen redan tillåtits startar mätningen av sig själv (vägg-surfplattan); annars krävs ett tryck.
  useEffect(() => {
    setEnabled(localStorage.getItem(SOUND_DEVICE_KEY) === '1');
  }, []);
  useEffect(() => {
    if (!enabled || !home) return;
    let off = false;
    getSoundTrend().then((t) => { if (!off) setTrend(t); }).catch(() => {});
    navigator.permissions?.query({ name: 'microphone' as PermissionName }).then((p) => { if (!off && p.state === 'granted') void start(true); }).catch(() => {});
    return () => { off = true; stopRef.current?.(); stopRef.current = null; setStatus('idle'); setDb(null); };
  }, [enabled, home, start]);

  if (!enabled || !home) return null;
  const box = 'surface relative flex min-h-0 min-w-0 flex-col gap-3 overflow-hidden p-5 order-4 lg:order-none lg:shrink-0 lg:p-6';
  const head = (right?: React.ReactNode) => (
    <h2 className="flex items-center gap-2.5 text-[1.125rem] font-semibold text-dim">
      <span aria-hidden="true">🎙️</span>Ljud{right}
    </h2>
  );
  if (status === 'on') {
    const l = db != null ? levelLabel(db) : null;
    return (
      <section data-tint="ljung" aria-label={db != null ? `Ljudnivå ungefär ${db} decibel, ${l?.text}` : 'Mäter ljudnivå'} className={box}>
        {head(<button type="button" onClick={stop} className="pill ml-auto min-h-11 px-4 text-[0.9375rem] text-fg">Stäng av</button>)}
        <div className="flex items-center gap-3">
          <span className={`text-[3rem] leading-none font-bold tracking-tight tabular-nums ${l?.cls ?? 'text-dim'}`}>{db ?? '–'}<span className="ml-1.5 text-[1.25rem] font-semibold text-dim">dB</span></span>
          <span className={`min-w-0 grow truncate text-[1rem] font-semibold ${l?.cls ?? 'text-dim'}`}>{l?.text ?? 'Lyssnar…'}</span>
          {trend.length > 1 && <Spark v={trend} />}
        </div>
      </section>
    );
  }
  const msg = status === 'denied' ? 'Mikrofonen är nekad – tillåt den i webbläsaren' : status === 'unsupported' ? 'Mikrofon saknas eller kräver https' : 'Mät ljudnivå';
  return (
    <section data-tint="ljung" className={box}>
      {head()}
      <button type="button" onClick={() => void start()} className={`pill min-h-12 self-start px-5 text-[1rem] ${status === 'idle' ? '' : 'text-danger'}`}>{msg}</button>
    </section>
  );
}
