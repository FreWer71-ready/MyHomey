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
export default function MedsCard({ meds }: { meds: MedSummary[] }) {
  if (meds.length === 0) return null;
  return (
    <section className="h-card" aria-label="Läkemedel och tillskott">
      <h3 className="h-label pb-1">Läkemedel och tillskott · senaste 7 d</h3>
      <ul className="divide-y divide-white/10">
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
      </ul>
    </section>
  );
}
