import { Icon } from '@/components/Icon';
import { loadWine } from '@/lib/data';
import { WINE_URL, wineGroups, wineLine, wineLink } from '@/lib/wine';

export const dynamic = 'force-dynamic';

const card = 'flex min-w-0 flex-col gap-2 rounded-[1.25rem] bg-card p-5 lg:p-6';

/** Vinkällaren (V1.33.0): flaskorna i källaren med namn, årgång och druva, grupperade på färg. Varje rad länkar till vinappen. */
export default async function WinePage() {
  const wine = await loadWine();
  const groups = wineGroups(wine?.bottles ?? []);
  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6">
      <header className="flex items-end justify-between gap-3 lg:col-span-12">
        <span className="flex min-w-0 flex-col">
          <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight">Vinkällaren</h1>
          {wine && <p className="text-[1rem] text-dim">{wine.total} flaskor{groups.length ? ` · ${groups.map((g) => `${g.count} ${g.label.toLowerCase()}`).join(' · ')}` : ''}</p>}
        </span>
        <a href={WINE_URL} target="_blank" rel="noopener" className="btn min-h-11 shrink-0 text-[1rem]">Vinappen ↗</a>
      </header>

      {groups.length === 0 && <p className="text-[1.0625rem] text-dim lg:col-span-12">Ingen flasklista än. Den kommer när källaren ändras i vinappen.</p>}

      {groups.map((g) => (
        <section key={g.key} aria-label={g.label} className={`${card} lg:col-span-6`}>
          <h2 className="flex items-center gap-2.5 text-[1.125rem] font-semibold text-dim"><Icon name="wine" size={22} />{g.label}<span className="ml-auto tabular-nums">{g.count}</span></h2>
          <ul>
            {g.items.map((b) => (
              <li key={b.id} className="border-b border-line last:border-b-0">
                <a href={wineLink(b.id)} target="_blank" rel="noopener" aria-label={`${b.name ?? 'Okänt vin'}${b.year ? ` ${b.year}` : ''}. Läs mer i vinappen.`}
                  className="row-hit flex min-h-[3.75rem] items-center gap-3 py-2">
                  <span className="flex min-w-0 grow flex-col leading-tight">
                    <span className="flex min-w-0 items-baseline gap-1.5 text-[1.0625rem] font-semibold"><span className="truncate">{b.name ?? 'Okänt vin'}</span>{b.q > 1 && <span className="shrink-0 text-dim">×{b.q}</span>}</span>
                    {wineLine(b) && <span className="truncate text-[0.9375rem] text-dim">{wineLine(b)}</span>}
                  </span>
                  {b.ready && <span className="shrink-0 rounded-full bg-white/[0.06] px-2.5 py-0.5 text-[0.875rem] font-semibold text-ok">Drick nu</span>}
                  {b.past && <span className="shrink-0 rounded-full bg-white/[0.06] px-2.5 py-0.5 text-[0.875rem] font-semibold text-warn">Passerad</span>}
                  <span aria-hidden="true" className="shrink-0 text-dim">↗</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
