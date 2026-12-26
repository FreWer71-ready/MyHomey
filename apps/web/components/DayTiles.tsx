import { Curve } from '@/components/HealthParts';
import { asOfDaily, fmtDay, freshness, mean, sv, trendLine, type Pt } from '@/lib/health';

// Dygnsmått utan egen plats på kroppen (Apple Hälsa, Withings): rutor med senaste värde och en liten kurva. Bara rutor med data visas.
export type Tile = { key: string; label: string; pts: Pt[]; unit: string; d: number; color: string; value?: string; note?: string; at?: number };
export type TileGroup = { title: string; tiles: Tile[] };

const num = (v: number, d: number) => (d === 0 ? String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : sv(v, d));
const hm = (h: number) => `${Math.floor(h)}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`.replace(/:60$/, ':00');

/** Rutans lilla kurva med trendlinje, i gemensam skala så att linjens ändar ryms. */
function TileCurve({ t }: { t: Tile }) {
  const tl = trendLine(t.pts), vs = [...t.pts, ...(tl ?? [])].map((p) => p.v), ts = t.pts.map((p) => p.t);
  const min = Math.min(...vs), max = Math.max(...vs);
  const lo = num(min, t.d), hi = num(max, t.d);
  return (
    <div className="flex items-stretch gap-1.5">
      <div className="min-w-0 grow"><Curve pts={t.pts} color={t.color} id={`tl-${t.key}`} w={240} h={56} thin dot={false} trendTo={tl} dom={{ min, max, t0: Math.min(...ts), t1: Math.max(...ts) }} /></div>
      {lo !== hi && <div aria-hidden className="h-scale flex flex-col justify-between !text-[0.5625rem] !leading-none"><span>{hi}</span><span>{lo}</span></div>}
    </div>
  );
}

export function TileGrid({ groups, now, period, latestOnly = false }: { groups: TileGroup[]; now: number; period: string; latestOnly?: boolean }) {
  return (
    <>
      {groups.map((g) => (
        <section key={g.title} className="h-card" aria-label={g.title}>
          <h3 className="h-label pb-3">{g.title} · {period}</h3>
          <ul className="h-tiles">
            {g.tiles.map((t) => {
              const last = t.pts[t.pts.length - 1];
              const stale = now - last.t > 3 * 86_400_000;
              const avg = mean(t.pts);
              const fr = freshness(t.at ?? asOfDaily(last), now);
              return (
                <li key={t.key} className="h-tile">
                  <p className="h-label !text-[0.6875rem]">{t.label}</p>
                  <p className="h-num pt-1.5 text-[1.625rem]" style={latestOnly && fr.hours >= 168 ? { opacity: 0.5 } : undefined}>{t.value ?? num(last.v, t.d)}{t.unit ? <span className="h-unit">{t.unit}</span> : null}</p>
                  <p className="h-muted text-[0.6875rem] font-medium">
                    {latestOnly ? <><i aria-hidden className="h-fresh" style={{ background: fr.color }} />{fr.text}{t.note ? ` · ${t.note}` : ''}</> : stale ? `senast ${fmtDay(last.t)} · ` : ''}{!latestOnly && t.pts.length >= 2 && avg !== null && t.key !== 'bp' ? `snitt ${num(avg, t.d)}` : ''}
                  </p>
                  {!latestOnly && t.pts.length >= 2 && <div className="pt-2"><TileCurve t={t} /></div>}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}

const PHASES = [
  { k: 'deep', label: 'Djup', c: '#5B6CFF' }, { k: 'rem', label: 'REM', c: '#B58CFF' },
  { k: 'core', label: 'Kärn', c: '#5CC4FF' }, { k: 'awake', label: 'Vaken', c: '#FF8A2B' },
] as const;

/** Sömnen som ett segmenterat band: djup, REM, kärn och vaken, som snitt per natt under perioden. `vals` i timmar; saknade faser utelämnas.
 *  `last` = senaste natten (visas som en rad under bandet). */
export function SleepPhases({ vals, total, period, nights, last, latestOnly = false }: {
  vals: Partial<Record<(typeof PHASES)[number]['k'], number>>; total: number | null; period: string; nights: number; last: { v: number; day: number; asOf: number } | null; latestOnly?: boolean;
}) {
  const fr = last ? freshness(last.asOf, Date.now()) : null;
  const ph = PHASES.filter((p) => (vals[p.k] ?? 0) > 0);
  if (ph.length === 0) return null;
  const sum = ph.reduce((a, p) => a + (vals[p.k] ?? 0), 0);
  return (
    <section className="h-card @container" aria-label="Sömnfaser">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="h-label">{latestOnly ? 'Sömn · senaste natten' : `Sömn · snitt per natt · ${period}`}</h3>
        {total ? <p className="h-num text-[1.5rem]">{hm(total)}<span className="h-unit">tim</span></p> : null}
      </div>
      <div className="mt-3 flex h-3 overflow-hidden rounded-full" role="img" aria-label="Sömnfaser">
        {ph.map((p) => <i key={p.k} style={{ width: `${((vals[p.k] ?? 0) / sum) * 100}%`, background: p.c }} />)}
      </div>
      <p className="h-muted mt-1 text-[0.875rem]">{latestOnly ? (last ? <><i aria-hidden className="h-fresh" style={{ background: fr!.color }} />natten till {fmtDay(last.day)} · {fr!.text}</> : '') : `${nights} nätter${last ? ` · senaste natten ${hm(last.v)} (${fmtDay(last.day)})` : ''}`}</p>
      <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 @lg:grid-cols-4">
        {ph.map((p) => (
          <li key={p.k} className="flex items-center gap-2 text-[0.9375rem] font-semibold">
            <span aria-hidden className="size-2.5 rounded-full" style={{ background: p.c }} />
            <span className="h-muted font-medium">{p.label}</span> {hm(vals[p.k] ?? 0)}
          </li>
        ))}
      </ul>
    </section>
  );
}
