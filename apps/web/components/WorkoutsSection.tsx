'use client';

import { useState } from 'react';
import WorkoutCard from '@/components/WorkoutCard';
import { summarizeWorkouts, type Workout } from '@/lib/health';

/** Träning: som standard en sammanfattning för vald period (pass, minuter per dag, kcal). Tryck på den för att se passkorten; tryck på ett kort för detaljer. */
export default function WorkoutsSection({ workouts, days, period }: { workouts: Workout[]; days: number; period: string }) {
  const [open, setOpen] = useState(false);
  if (workouts.length === 0) return null;
  const s = summarizeWorkouts(workouts, days);
  const stats: { label: string; value: string; unit?: string }[] = [
    { label: 'Pass', value: String(s.count) },
    { label: 'Min per dag', value: String(Math.round(s.minPerDay)), unit: 'min' },
    ...(s.kcal > 0 ? [{ label: 'Energi', value: Math.round(s.kcal).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' '), unit: 'kcal' }] : []),
  ];
  return (
    <section className="h-card" aria-label="Träning">
      <button type="button" className="h-wo-sum" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="flex items-center justify-between gap-2">
          <span className="h-label">Träning · {period}</span>
          <span aria-hidden className="h-muted text-[0.875rem] font-semibold">{open ? 'Dölj pass ▴' : 'Visa pass ▾'}</span>
        </span>
        <span className="h-wo-sumgrid">
          {stats.map((x) => (
            <span key={x.label} className="min-w-0">
              <span className="h-label block !text-[0.6875rem]">{x.label}</span>
              <span className="h-num block pt-1.5 text-[1.625rem]">{x.value}{x.unit ? <span className="h-unit">{x.unit}</span> : null}</span>
            </span>
          ))}
        </span>
      </button>
      {open && (
        <ul className="h-wo-grid">
          {workouts.slice(0, 30).map((w) => <WorkoutCard key={w.id} w={w} />)}
        </ul>
      )}
    </section>
  );
}
