'use client';
import { useEffect, useState } from 'react';
import { useNow } from '@/components/LeaveIn';
import { countdownText } from '@/lib/home-kpi';
import { levelLabel, SOUND_EVENT } from '@/lib/sound';

/** Nedräkning i rutan överst på Hem: tickar i klienten ("12 min", "1:05 h", "Nu", sen "−3 min"; larmet sätts av rutan). */
export function KpiCountdown({ at, serverNow }: { at: number; serverNow: number }) {
  const now = useNow(serverNow);
  const c = countdownText(Math.round((at - now) / 60_000));
  return (
    <span className="tabular-nums">
      {c.num}{c.unit && <span className="text-[0.4em] font-semibold"> {c.unit}</span>}
    </span>
  );
}

/** Senaste ljudnivån; på en enhet som mäter visas nivån direkt (händelsen från SoundLevel). */
function useSound(db: number) {
  const [v, setV] = useState(db);
  useEffect(() => {
    setV(db);
    const on = (e: Event) => { const d = (e as CustomEvent<number>).detail; if (Number.isFinite(d)) setV(d); };
    window.addEventListener(SOUND_EVENT, on);
    return () => window.removeEventListener(SOUND_EVENT, on);
  }, [db]);
  return v;
}

export function KpiSound({ db, part }: { db: number; part: 'value' | 'label' }) {
  const v = useSound(db);
  const l = levelLabel(v);
  if (part === 'label') return <>Ljud · {l.text.toLowerCase()}</>;
  return <span className={`tabular-nums ${v >= 65 ? l.cls : ''}`}>{v}<span className="text-[0.4em] font-semibold"> dB</span></span>;
}
