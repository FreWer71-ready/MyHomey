'use client';

import { useState } from 'react';
import { fmtClock, fmtDay, fmtDuration, fmtPace, sportKind, sportName, sv, type SportKind, type Workout } from '@/lib/health';

const TINT: Record<SportKind, string> = { run: '#FF8A2B', ride: '#5CC4FF', walk: '#7BE0A4', swim: '#6FA8FF', strength: '#FF6B8A', other: '#C9A7FF' };

const ICON: Record<SportKind, string> = {
  run: 'M13 4.5a1.8 1.8 0 1 0 0 .01M7 21l3-6 3 2v5M10 15l-1-5 4-2 3 4h3M9 10l-3 2',
  ride: 'M6 17.5a3.5 3.5 0 1 0 0 .01M18 17.5a3.5 3.5 0 1 0 0 .01M6 17.5l4-8h5l3 8M10 9.5l5 8M9 7h3',
  walk: 'M13 4.5a1.8 1.8 0 1 0 0 .01M10 21l2-7-2-3 1-4 3 2 2 3M12 14l3 3 1 4',
  swim: 'M3 17c2 0 2-1.5 4-1.5S9 17 11 17s2-1.5 4-1.5S17 17 21 17M3 21c2 0 2-1.5 4-1.5S9 21 11 21s2-1.5 4-1.5S17 21 21 21M14 6.5a1.8 1.8 0 1 0 0 .01M6 13l5-4 4 2 2 3',
  strength: 'M3 9v6M6 7v10M18 7v10M21 9v6M6 12h12',
  other: 'M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7z',
};

function Stat({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="min-w-0">
      <p className="h-label !text-[0.6875rem]">{label}</p>
      <p className="h-num pt-1.5 text-[1.375rem]">{value}{unit ? <span className="h-unit">{unit}</span> : null}</p>
    </div>
  );
}

/** Ett träningspass som kort: ikon, rubrik, stor huvudsiffra och alla nyckeltal vi har (visar bara det som finns). */
export default function WorkoutCard({ w }: { w: Workout }) {
  const [open, setOpen] = useState(false);
  const kind = sportKind(w.sport), c = TINT[kind], t = Date.parse(w.startedAt);
  const title = w.name && w.name !== w.sport ? w.name : sportName(w.sport);
  const km = w.distanceM ? w.distanceM / 1000 : null;
  const pace = kind === 'run' || kind === 'walk' ? (w.distanceM ? fmtPace(w.distanceM, w.durationS) : null) : null;
  const speed = kind === 'ride' && km && w.durationS > 0 ? km / (w.durationS / 3600) : null;
  const stats: { label: string; value: string; unit?: string }[] = [];
  if (km) stats.push({ label: 'Tid', value: fmtDuration(w.durationS) });
  if (pace) stats.push({ label: 'Tempo', value: pace, unit: '/km' });
  if (speed) stats.push({ label: 'Fart', value: sv(speed, 1), unit: 'km/h' });
  if (w.avgHr) stats.push({ label: 'Puls', value: String(Math.round(w.avgHr)), unit: w.maxHr ? `/ ${Math.round(w.maxHr)}` : 'slag' });
  if (w.elevationM && w.elevationM >= 1) stats.push({ label: 'Stigning', value: String(Math.round(w.elevationM)), unit: 'm' });
  if (w.calories && w.calories >= 1) stats.push({ label: 'Energi', value: String(Math.round(w.calories)), unit: 'kcal' });
  // Detaljer vid tryck: allt vi vet om passet, plus härledda tal
  const end = t + w.durationS * 1000, min = w.durationS / 60;
  const details: [string, string][] = [
    ['Start', `${fmtDay(t)} ${fmtClock(t)}`], ['Slut', fmtClock(end)], ['Varaktighet', `${fmtDuration(w.durationS)}${w.durationS >= 3600 ? ' tim' : ''}`],
  ];
  if (km) details.push(['Distans', `${sv(km, 2)} km`]);
  if (pace) details.push(['Tempo', `${pace} /km`]);
  if (km && w.durationS > 0) details.push(['Medelfart', `${sv(km / (w.durationS / 3600), 1)} km/h`]);
  if (w.avgHr) details.push(['Snittpuls', `${Math.round(w.avgHr)} slag`]);
  if (w.maxHr) details.push(['Maxpuls', `${Math.round(w.maxHr)} slag`]);
  if (w.elevationM && w.elevationM >= 1) details.push(['Stigning', `${Math.round(w.elevationM)} m`]);
  if (w.calories && w.calories >= 1) { details.push(['Energi', `${Math.round(w.calories)} kcal`]); if (min >= 1) details.push(['Energi per minut', `${sv(w.calories / min, 1)} kcal`]); }
  details.push(['Källa', w.source === 'strava' ? 'Strava' : w.source === 'apple' ? 'Apple Hälsa' : w.source === 'android' ? 'Health Connect (Android)' : 'Motra']);
  const hrFrac = w.avgHr && w.maxHr && w.maxHr > 0 ? Math.min(1, w.avgHr / w.maxHr) : null;

  return (
    <li className="h-wo" style={{ ['--wo' as string]: c }}>
      <button type="button" className="h-wo-btn" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
      <div className="flex items-center gap-3">
        <span className="h-wo-ico" aria-hidden>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={ICON[kind]} /></svg>
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[1.0625rem] font-semibold tracking-tight">{title}</p>
          <p className="h-muted text-[0.8125rem] font-medium">{title !== sportName(w.sport) ? `${sportName(w.sport)} · ` : ''}{fmtDay(t)} · {fmtClock(t)}</p>
        </div>
        <span className="h-wo-src">{w.source === 'strava' ? 'Strava' : w.source === 'apple' ? 'Apple' : w.source === 'android' ? 'Android' : 'Motra'}</span>
      </div>
      <p className="h-num pt-4 text-[2.75rem]">
        {km ? <>{sv(km, 1)}<span className="h-unit">km</span></> : <>{fmtDuration(w.durationS)}</>}
      </p>
      {stats.length > 0 && (
        <div className="h-wo-stats">
          {stats.map((s) => <Stat key={s.label} {...s} />)}
        </div>
      )}
      {hrFrac != null && <div className="h-wo-bar" role="img" aria-label="Snittpuls i förhållande till maxpuls"><i style={{ width: `${Math.round(hrFrac * 100)}%` }} /></div>}
      </button>
      {open && (
        <dl className="h-wo-det">
          {details.map(([k, v]) => (<div key={k}><dt className="h-label !text-[0.6875rem]">{k}</dt><dd className="text-[1rem] font-semibold">{v}</dd></div>))}
        </dl>
      )}
    </li>
  );
}
