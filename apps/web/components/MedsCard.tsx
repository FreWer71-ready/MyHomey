'use client';

import { useState } from 'react';
import type { MedDot, MedSummary } from '@/lib/health';

const DOT: Record<MedDot, { bg: string; label: string }> = {
  ok: { bg: 'var(--h-train)', label: 'tagen' },
  part: { bg: 'linear-gradient(90deg, var(--h-train) 50%, rgb(255 255 255 / 0.14) 50%)', label: 'delvis tagen' },
  // Hoppad, ej registrerad, väntande och ingen dos ser likadana ut: bara tagna doser markeras.
  miss: { bg: 'rgb(255 255 255 / 0.1)', label: 'inte tagen' },
  open: { bg: 'rgb(255 255 255 / 0.1)', label: 'inte tagen' },
  none: { bg: 'rgb(255 255 255 / 0.1)', label: 'inte tagen' },
};

/** Läkemedel och tillskott: en rad per preparat med sju dygns prickar (äldst vänster, idag höger) och följsamhet. Döljs utan data. */
export default function MedsCard({ meds, today }: { meds: MedSummary[]; today: { taken: number; planned: number } }) {
  const [open, setOpen] = useState(false);
  if (meds.length === 0) return null;
  return (
    <section className="h-card" aria-label="Läkemedel och tillskott">
      <button type="button" className="h-wo-sum" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="flex items-center justify-between gap-2">
          <span className="h-label">Läkemedel och tillskott</span>
          <span aria-hidden className="h-muted text-[0.875rem] font-semibold">{open ? 'Dölj ▴' : 'Visa ▾'}</span>
        </span>
        <span className="h-num block pt-1.5 text-[1.625rem]">{today.taken}/{today.planned}<span className="h-unit">tagna idag</span></span>
      </button>
      {open && <p className="h-label pt-3 !text-[0.6875rem]">Senaste 7 dygnen</p>}
      {open && <ul className="divide-y divide-white/10">
        {meds.map((m) => (
          <li key={m.name} className="flex min-h-14 items-center justify-between gap-3 py-2">
            <div className="min-w-0">
              <p className="truncate text-[1.0625rem] font-semibold">{m.name}</p>
              <p className="h-muted text-[0.875rem]">{[m.label, m.planned > 0 ? `${m.taken}/${m.planned} tagna` : ''].filter(Boolean).join(' · ')}</p>
            </div>
            <ol className="flex shrink-0 gap-1.5" aria-label="Senaste sju dygnen, äldst först">
              {m.dots.map((d, i) => (
                <li key={i} role="img" aria-label={DOT[d].label} className="size-3.5 rounded-full"
                  style={{ background: DOT[d].bg, outline: i === m.dots.length - 1 ? '1.5px solid rgb(255 255 255 / 0.35)' : undefined, outlineOffset: 2 }} />
              ))}
            </ol>
          </li>
        ))}
      </ul>}
    </section>
  );
}
