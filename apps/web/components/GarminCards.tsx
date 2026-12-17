import { Suspense } from 'react';
import { Icon } from './Icon';
import { sourceCards } from '@/lib/sources-source';
import { GARMIN_METRICS, type GarminData } from '@/lib/sources/garmin';
import { sourceName, type SourceCard } from '@/lib/sources/types';

const hm = (s: number) => `${Math.floor(s / 3600)} h ${String(Math.round((s % 3600) / 60)).padStart(2, '0')}`;
const clock = (iso: string) => new Date(iso).toLocaleTimeString('sv-SE', { timeZone: 'Europe/Stockholm', hour: '2-digit', minute: '2-digit' });
const dayWord = (d: string, today: string) => (d === today ? 'i natt' : d);

type Tile = { key: string; label: string; value: string; sub?: string };

/** Rutorna på kortet i fast ordning; bara det som finns i datat (valda mätvärden hämtas, resten saknas). */
function tiles(d: GarminData): Tile[] {
  const t: Tile[] = [];
  if (d.steps) t.push({ key: 'steps', label: GARMIN_METRICS.steps, value: d.steps.n.toLocaleString('sv-SE'), sub: d.steps.goal ? `av ${d.steps.goal.toLocaleString('sv-SE')}` : undefined });
  if (d.sleep) t.push({ key: 'sleep', label: GARMIN_METRICS.sleep, value: hm(d.sleep.seconds), sub: dayWord(d.sleep.date, d.date) });
  if (d.hr) t.push({ key: 'hr', label: 'Vilopuls', value: d.hr.resting != null ? `${d.hr.resting}` : d.hr.max != null ? `${d.hr.max}` : '–', sub: d.hr.resting != null ? 'slag/min' : 'maxpuls' });
  if (d.bodyBattery) t.push({ key: 'bb', label: GARMIN_METRICS.bodybattery, value: d.bodyBattery.now != null ? `${d.bodyBattery.now}` : d.bodyBattery.high != null ? `${d.bodyBattery.high}` : '–', sub: d.bodyBattery.low != null && d.bodyBattery.high != null ? `${d.bodyBattery.low}–${d.bodyBattery.high} idag` : undefined });
  if (d.stress?.avg != null) t.push({ key: 'stress', label: GARMIN_METRICS.stress, value: `${d.stress.avg}`, sub: 'snitt idag' });
  return t;
}

function Card({ c }: { c: SourceCard<GarminData> }) {
  const d = c.data;
  const ts = tiles(d);
  const age = Date.now() - Date.parse(c.updatedAt);
  const a = d.activity;
  return (
    <section aria-label={`Garmin, ${sourceName(c.label, c.email)}`} className="surface flex min-w-0 flex-col gap-3 p-5 lg:p-6" data-tint="skiffer">
      <h2 className="flex items-center gap-2.5 text-[1.125rem] font-semibold text-dim"><Icon name="heart" size={22} />Garmin · {sourceName(c.label, c.email)}</h2>
      {ts.length > 0 && (
        <ul className="grid grid-cols-2 gap-2.5 min-[420px]:grid-cols-3">
          {ts.map((t) => (
            <li key={t.key} className="flex min-w-0 flex-col rounded-xl bg-white/[0.05] px-3 py-2.5">
              <span className="truncate text-[0.8125rem] text-dim">{t.label}</span>
              <span className="text-[1.5rem] leading-tight font-bold whitespace-nowrap tabular-nums">{t.value}</span>
              {t.sub && <span className="truncate text-[0.8125rem] text-mute">{t.sub}</span>}
            </li>
          ))}
        </ul>
      )}
      {a && (
        <p className="rounded-xl bg-white/[0.05] px-3 py-2.5 text-[0.9375rem]">
          <span className="block text-[0.8125rem] text-dim">{GARMIN_METRICS.activity}{a.start ? ` · ${a.start.slice(5, 10).replace('-', '/')}` : ''}</span>
          <span className="font-semibold">{a.name}</span>
          <span className="text-dim">{[a.durationS ? `${Math.round(a.durationS / 60)} min` : '', a.distanceM ? `${(a.distanceM / 1000).toLocaleString('sv-SE', { maximumFractionDigits: 1 })} km` : '', a.calories ? `${Math.round(a.calories)} kcal` : '', a.avgHr ? `${Math.round(a.avgHr)} slag/min` : ''].filter(Boolean).map((x) => ` · ${x}`).join('')}</span>
        </p>
      )}
      {ts.length === 0 && !a && <p className="text-[0.9375rem] text-dim">Inga värden ännu.</p>}
      <p className={`text-[0.8125rem] ${age > 4 * 3600_000 ? 'text-warn' : 'text-mute'}`}>Uppdaterad {new Date(c.updatedAt).toDateString() === new Date().toDateString() ? 'kl' : `${new Date(c.updatedAt).toLocaleDateString('sv-SE', { timeZone: 'Europe/Stockholm', day: 'numeric', month: 'short' })} kl`} {clock(c.updatedAt)}{age > 4 * 3600_000 ? ' · gammal data' : ''}</p>
    </section>
  );
}

async function Cards() {
  const cards = await sourceCards<GarminData>('garmin');
  if (!cards.length) return null;
  return (
    <div className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(min(100%,21rem),1fr))] gap-4 lg:mt-5">
      {cards.map((c) => <Card key={c.email} c={c} />)}
    </div>
  );
}

/** Ett Garmin-kort per hushållsmedlem som kopplat sitt konto (data läses från databasens cache, aldrig direkt från Garmin). Inget kort om ingen kopplat. */
export function GarminCards() {
  return <Suspense fallback={null}><Cards /></Suspense>;
}
