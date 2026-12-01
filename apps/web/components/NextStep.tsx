'use client';
import { useEffect, useState } from 'react';
import { TONE_COLOR } from '@/lib/commute';
import { hhmm } from '@/lib/prices';
import { nextLegIndex } from '@/lib/transit-view';
import type { Track, TransitLeg } from '@/lib/transit';
import { PlanTrack } from './PlanTrack';

/**
 * Rubriken i en vald resa, ett steg i taget: "Gå om 11 min" tills man gått, sedan "Nästa: 30 → Liljeholmen om 3 min"
 * eller "Nu: Mälartåg 951 → Eskilstuna C · framme 16:56". Målet ("hemma 17:08") till höger. Tickar var 15:e sekund.
 */
export function NextStep({ legs, serverNow, pos, goal, track, earlier }: { legs: TransitLeg[]; serverNow: number; pos?: { known: boolean; done: number; waiting: boolean }; goal: string; track?: Track | null; earlier?: string | null }) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);
  if (!legs.length) return null;
  const step = nextLegIndex(legs, now, pos);
  const min = (at: number) => Math.round((at - now) / 60_000);
  const what = (l: TransitLeg) => (l.kind === 'walk' ? `gå till ${l.to}` : `${l.label ?? 'Linje'} → ${l.to}`);
  let main: string, sub: string | null = null, tone: string | undefined;
  if (step <= 0 || pos?.waiting) {
    const m = min(legs[0].dep);
    main = m < -1 ? `Sen ${-m} min` : m <= 0 ? 'Gå nu' : `Gå om ${m} min`;
    sub = m < -1 ? 'ta cykel eller taxi' : `kl ${hhmm(legs[0].dep)}`;
    tone = m < -1 ? TONE_COLOR.bad : m <= 5 ? 'var(--color-sun-hi)' : undefined;
  } else {
    const l = legs[step];
    const m = min(l.dep);
    if (m > 0) { main = `Nästa om ${m} min`; sub = `${hhmm(l.dep)} ${what(l)}`; tone = m <= 3 ? 'var(--color-sun-hi)' : undefined; }
    else { main = 'Nu'; sub = `${what(l)} · framme ${hhmm(l.arr)}`; }
  }
  return (
    <div className="flex flex-col gap-0.5">
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5" aria-live="polite">
      <span className="text-[1.75rem] font-extrabold leading-tight tabular-nums" style={tone ? { color: tone } : undefined} suppressHydrationWarning>{main}</span>
      {sub && <span className="min-w-0 truncate text-[1rem] font-semibold text-dim" suppressHydrationWarning>{sub}</span>}
      <span className="ml-auto shrink-0 text-[1rem] font-semibold">{goal}</span>
    </div>
    {/* Positionen ligger i planen: i tid eller efter. */}
    <PlanTrack track={track} earlier={earlier} />
    </div>
  );
}
