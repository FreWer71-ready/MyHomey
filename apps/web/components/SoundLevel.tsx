'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

/** Ungefärlig ljudnivå (dB) från enhetens mikrofon. Ljudet analyseras bara i webbläsaren – inget spelas in eller skickas. */
const OFFSET = 100; // dBFS → ungefärlig dB SPL (mikrofoner är olika, siffran är en uppskattning)
const MIN = 20, MAX = 110;

export function levelLabel(db: number): { text: string; cls: string } {
  if (db < 35) return { text: 'Tyst', cls: 'text-ok' };
  if (db < 50) return { text: 'Lugnt', cls: 'text-ok' };
  if (db < 65) return { text: 'Samtal', cls: 'text-fg' };
  if (db < 80) return { text: 'Högt', cls: 'text-sun' };
  return { text: 'Mycket högt', cls: 'text-danger' };
}

type Status = 'idle' | 'on' | 'denied' | 'unsupported';

export function SoundLevel() {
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
      const tick = setInterval(() => {
        if (document.hidden) return;
        an.getFloatTimeDomainData(buf);
        let s = 0;
        for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
        avg += s / buf.length; n++;
        if (n >= 4) { // medelvärde över ca 1 s (energi, inte dB)
          const rms = Math.sqrt(avg / n);
          avg = 0; n = 0;
          setDb(Math.round(Math.min(MAX, Math.max(MIN, 20 * Math.log10(Math.max(rms, 1e-6)) + OFFSET))));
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
    let off = false;
    navigator.permissions?.query({ name: 'microphone' as PermissionName }).then((p) => { if (!off && p.state === 'granted') void start(true); }).catch(() => {});
    return () => { off = true; stopRef.current?.(); stopRef.current = null; };
  }, [start]);

  if (status === 'on') {
    const l = db != null ? levelLabel(db) : null;
    return (
      <button type="button" onClick={stop} aria-label={db != null ? `Ljudnivå ungefär ${db} decibel, ${l?.text}. Tryck för att stänga av mätningen.` : 'Mäter ljudnivå'}
        className="surface flex min-h-11 min-w-0 items-center gap-3 px-4 py-2 text-left">
        <span aria-hidden="true" className="text-[1.25rem]">🎙️</span>
        <span className={`text-[1.5rem] leading-none font-bold tabular-nums ${l?.cls ?? 'text-dim'}`}>{db ?? '–'}<span className="ml-1 text-[1rem] font-semibold text-dim">dB</span></span>
        <span className={`min-w-0 truncate text-[1rem] ${l?.cls ?? 'text-dim'}`}>{l?.text ?? 'Lyssnar…'}</span>
        <span aria-hidden="true" className="ml-auto hidden h-1.5 w-20 overflow-hidden rounded-full bg-white/10 sm:block">
          <span className="block h-full rounded-full bg-current opacity-80" style={{ width: `${db != null ? ((db - MIN) / (MAX - MIN)) * 100 : 0}%` }} />
        </span>
      </button>
    );
  }
  const msg = status === 'denied' ? 'Mikrofonen är nekad – tillåt den i webbläsaren' : status === 'unsupported' ? 'Mikrofon saknas eller kräver https' : 'Mät ljudnivå';
  return (
    <button type="button" onClick={() => void start()} className={`pill min-h-11 self-start px-4 text-[0.9375rem] ${status === 'idle' ? '' : 'text-danger'}`}>
      <span aria-hidden="true">🎙️ </span>{msg}
    </button>
  );
}
