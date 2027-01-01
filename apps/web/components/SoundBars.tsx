'use client';
import { useState, type PointerEvent } from 'react';
import type { SoundSlot } from '@/lib/sound';

const TZ = 'Europe/Stockholm';
const hour = (t: number) => Number(new Date(t * 1000).toLocaleString('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: TZ }));
const pad = (n: number) => String(n % 24).padStart(2, '0');
const day = (t: number) => new Date(t * 1000).toLocaleDateString('sv-SE', { weekday: 'short', day: 'numeric', timeZone: TZ });

/** "tis 22 · 14–15" eller "tis 22" för en dygnsstapel. */
const slotName = (s: SoundSlot) => {
  if (s.hours === 24) return day(s.t);
  const h = Math.floor(hour(s.t) / s.hours) * s.hours;
  return `${day(s.t)} · ${pad(h)}–${pad(h + s.hours)}`;
};

/** Ljudnivån som staplar från lägsta till högsta dB per tidsfack. Tryck eller dra för att läsa av en stapel. */
export function SoundBars({ slots }: { slots: SoundSlot[] }) {
  const [sel, setSel] = useState<number | null>(null);
  const vals = slots.flatMap((s) => (s.low !== null && s.high !== null ? [s.low, s.high] : []));
  const lo = Math.floor(Math.min(...vals) / 10) * 10, hi = Math.max(lo + 20, Math.ceil(Math.max(...vals) / 10) * 10);
  const step = hi - lo > 40 ? 20 : 10;
  const lines = Array.from({ length: Math.floor((hi - lo) / step) + 1 }, (_, i) => lo + i * step);
  const pct = (v: number) => ((v - lo) / (hi - lo)) * 100;
  const hours = slots[0].hours;
  // Etiketter: timmar var 1/3/6:e, dagar vid midnatt, var sjunde dag för dygnsstaplar.
  const every = slots.length <= 6 ? 1 : slots.length <= 14 ? 3 : 6;
  const label = (s: SoundSlot, i: number) => {
    if (hours === 24) return (slots.length - 1 - i) % 7 === 0 ? day(s.t) : null;
    if (hours === 6) return hour(s.t) < 6 && i < slots.length - 1 ? day(s.t).split(' ')[0] : null;
    return hour(s.t) % every === 0 ? pad(hour(s.t)) : null;
  };
  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setSel(Math.min(slots.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * slots.length))));
  };
  const s = sel === null ? null : slots[sel];
  const per = hours === 1 ? 'timme' : hours === 6 ? 'sex timmar' : 'dygn';

  return (
    <figure className="avlas flex flex-col gap-2">
      <p role="status" className="min-h-12 px-1 text-[0.9375rem] tabular-nums">
        {s ? <><b>{slotName(s)}</b> <span className="text-dim">{s.low === null ? 'ingen mätning' : `${s.low}–${s.high} dB, medel ${s.avg}`}</span></>
          : <span className="text-dim">Lägsta till högsta dB per {per}. Tryck på en stapel för värden.</span>}
      </p>
      <div className="flex gap-2 pt-2">
        <div aria-hidden className="relative h-52 w-6 shrink-0 text-right text-[0.75rem] font-semibold text-dim tabular-nums">
          {lines.map((v) => <span key={v} className="absolute right-0 translate-y-1/2" style={{ bottom: `${pct(v)}%` }}>{v}</span>)}
        </div>
        <div className="min-w-0 grow">
          <div role="img" aria-label={`Ljudnivå, lägsta ${Math.min(...vals)} och högsta ${Math.max(...vals)} dB i perioden`}
            className="relative flex h-52 touch-pan-y" onPointerDown={pick} onPointerMove={(e) => { if (e.pointerType === 'mouse' || e.buttons) pick(e); }}
            onPointerLeave={(e) => { if (e.pointerType === 'mouse') setSel(null); }}>
            {lines.map((v) => <span key={v} className="pointer-events-none absolute inset-x-0 border-t border-white/10" style={{ bottom: `${pct(v)}%` }} />)}
            {slots.map((x, i) => (
              <div key={x.t} className={`relative h-full min-w-0 flex-1 ${sel === i ? 'bg-white/10' : ''}`}>
                {x.low !== null && x.high !== null && (
                  <span className="absolute inset-x-[18%] mx-auto max-w-6 rounded-full" style={{ bottom: `${pct(x.low)}%`, height: `max(4px, ${pct(x.high) - pct(x.low)}%)`, background: 'linear-gradient(to top, #12B76A, #E8418C)' }} />
                )}
              </div>
            ))}
          </div>
          <div aria-hidden className="relative mt-1.5 h-5 text-[0.75rem] font-semibold text-dim">
            {slots.map((x, i) => {
              const l = label(x, i), at = ((i + 0.5) / slots.length) * 100;
              return l && <span key={x.t} className="absolute whitespace-nowrap" style={at > 90 ? { right: 0 } : { left: `${at}%`, transform: at < 8 ? undefined : 'translateX(-50%)' }}>{l}</span>;
            })}
          </div>
        </div>
      </div>
    </figure>
  );
}
