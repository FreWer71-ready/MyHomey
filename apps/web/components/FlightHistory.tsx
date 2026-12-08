import Link from 'next/link';
import { TONE_COLOR } from '@/lib/commute';
import { hhmm } from '@/lib/prices';
import { CO2_KG_PER_KM, EU_DELAY_MIN, LATE_MIN, airportName, eu261, flightStats, type Flight } from '@/lib/flights';
import { HideFlight } from './FlightButtons';
import { RANGES, Tile, type RangeKey } from './TrainHistory';

const date = (ms: number) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', weekday: 'short', day: 'numeric', month: 'short', year: '2-digit' }).format(ms);
const num = (v: number, d = 0) => v.toLocaleString('sv-SE', { maximumFractionDigits: d });
const hm = (min: number) => `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, '0')}`;
const chip = (on: boolean) => `pill ${on ? 'on' : ''}`;
const EU_URL = 'https://europa.eu/youreurope/citizens/travel/passenger-rights/air/index_sv.htm';

function badge(f: Flight): { text: string; color?: string } {
  if (f.canceled) return { text: 'Inställt', color: TONE_COLOR.bad };
  if (f.delay == null) return { text: f.settled ? '–' : 'Väntar' };
  if (f.delay < LATE_MIN) return { text: 'I tid', color: TONE_COLOR.ok };
  return { text: `+${f.delay} min`, color: f.delay >= EU_DELAY_MIN ? TONE_COLOR.bad : TONE_COLOR.warn };
}

/** Historik för flyg: statistik för vald period och flygen (ur kalendern och positionen), med EU261 vid 3 h eller mer. */
export function FlightHistory({ flights, range }: { flights: Flight[]; range: RangeKey }) {
  const since = Date.now() - RANGES[range].days * 86400_000;
  const list = flights.filter((f) => f.dep >= since);
  const s = flightStats(list);
  return (
    <>
      <nav aria-label="Period" className="scroll-x flex gap-1.5 max-md:-mx-3 max-md:overflow-x-auto max-md:px-3 md:flex-wrap">
        {(Object.keys(RANGES) as RangeKey[]).map((k) => (
          <Link key={k} href={`/historik?m=flight&r=${k}`} aria-current={k === range ? 'page' : undefined} className={chip(k === range)}>{RANGES[k].label}</Link>
        ))}
      </nav>
      <section aria-label="Statistik, flyg" className="grid grid-cols-2 gap-2 md:grid-cols-3">
        <Tile label="Flyg">{s.flights}</Tile>
        <Tile label="Flugna mil">{num(s.km / 10)} mil</Tile>
        <Tile label="Tid i luften">{hm(s.airMin)}</Tile>
        <Tile label="Flygplatser · länder">{s.airports} · {s.countries}</Tile>
        {s.known > 0 && <Tile label={`Försenade ${LATE_MIN}+ min`}>{s.late}/{s.known}</Tile>}
        {s.avgDelay != null && <Tile label="Medelförsening">{num(s.avgDelay)} min</Tile>}
        {s.canceled > 0 && <Tile label="Inställda">{s.canceled}</Tile>}
        <Tile label="CO₂, ungefär" aria={`Ungefär ${num(s.co2 / 1000, 1)} ton koldioxid (${CO2_KG_PER_KM} kg per km)`}>{num(s.co2 / 1000, 1)} t</Tile>
        {s.eu261n > 0 && <Tile label={`EU261 · ${s.eu261n} flyg`}>{num(s.eu261)} €</Tile>}
      </section>

      {list.length === 0 && <p className="rounded-[1.5rem] glass p-6 text-center text-lg font-bold text-dim">Inga flyg i perioden.</p>}
      {list.length > 0 && (
        <section aria-label="Flyg" className="flex flex-col gap-1 rounded-[1.5rem] glass p-3">
          <h2 className="text-xl font-extrabold">Flyg</h2>
          <ul className="flex flex-col">
            {list.map((f, i) => {
              const b = badge(f), eu = eu261(f), approx = f.source === 'position';
              const label = `${f.no ?? 'flyg'} ${f.from ?? '?'}–${f.to ?? '?'}`;
              return (
                <li key={f.id} className={`flex min-w-0 items-center gap-2 py-1 ${i > 0 ? 'border-t border-white/[0.07]' : ''}`}>
                  <span className="flex min-w-0 grow flex-col leading-tight">
                    <span className="text-[0.9375rem] font-semibold tabular-nums">{date(f.dep)} · {approx ? 'ca ' : ''}{hhmm(f.dep)}{f.no ? ` · ${f.no}` : ''}</span>
                    <span className="truncate text-[0.875rem] text-dim">
                      {airportName(f.from)} → {airportName(f.to)} · {num(f.km)} km · {hm((f.arr - f.dep) / 60_000)}{approx ? ' · ur positionen' : ''}
                    </span>
                    {eu != null && <a href={EU_URL} target="_blank" rel="noopener noreferrer" className="text-[0.8125rem] font-bold underline" style={{ color: TONE_COLOR.bad }}>EU261: {eu} € att begära ↗</a>}
                  </span>
                  <span className="shrink-0 text-[0.9375rem] font-bold tabular-nums" style={b.color ? { color: b.color } : undefined}>{b.text}</span>
                  <HideFlight id={f.id} label={label} />
                </li>
              );
            })}
          </ul>
          <p className="text-[0.8125rem] text-mute">Flyg ur kalendern (bokningar med flygnummer) och ur positionen. Förseningar från Swedavia (svenska flygplatser).</p>
        </section>
      )}
    </>
  );
}
