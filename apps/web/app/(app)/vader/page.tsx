import { Fragment, Suspense } from 'react';
import { Icon } from '@/components/Icon';
import { SkyScene } from '@/components/SkyScene';
import { conditionOf, skyState, solarElevation } from '@/lib/sky';
import { WeatherIcon } from '@/components/WeatherIcon';
import { loadCommute, loadHome, loadWarnings, loadWeather, PLACE } from '@/lib/data';
import { when } from '@/components/WarningBanners';
import { WarnMark } from '@/components/WarnMark';
import { LEVEL_COLOR, LEVEL_NAME, warningAt, type SmhiWarning, type Storm } from '@/lib/warnings';
import { dayStart } from '@/lib/weather';
import { fmtTemp } from '@/lib/scale';
import { hourSthlm, wmoKind, wmoText, yearAgoDiff, yearAgoText } from '@/lib/year-ago';
import { loadYearsAgo } from '@/lib/year-ago-source';
import { HourStrip } from '@/components/HourStrip';
import { symbolInfo, weatherKind } from '@/lib/weather';
import { FREE_BG, FREE_CHIP, FREE_FG, dayInfo } from '@/lib/calendar-view';

export const dynamic = 'force-dynamic';

const num = (v: number, d = 1) => v.toLocaleString('sv-SE', { maximumFractionDigits: d });
const card = 'flex min-w-0 flex-col gap-3 rounded-[1.25rem] bg-card p-5 lg:p-6';
const h2 = 'flex items-center gap-2.5 text-[1.125rem] font-semibold text-dim';

/** Aktuella varningar överst: SMHI:s (gul, orange, röd) med tid, område och text, sedan oväder ur prognosen. Inget utan varningar. */
function WeatherWarnings({ smhi, storms, now }: { smhi: SmhiWarning[]; storms: Storm[]; now: number }) {
  if (!smhi.length && !storms.length) return null;
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const row = 'flex gap-3 rounded-[0.875rem] p-3.5';
  const paint = (c: string) => ({ background: `color-mix(in srgb, ${c} 11%, transparent)`, boxShadow: `inset 3px 0 0 ${c}` });
  return (
    <section aria-label="Vädervarningar" className={`${card} lg:col-span-12`}>
      <h2 className={h2}><Icon name="bellAlert" size={22} />Vädervarningar</h2>
      <ul className="flex flex-col gap-2.5">
        {smhi.map((w) => (
          <li key={w.id} className={row} style={paint(LEVEL_COLOR[w.level])}>
            <WarnMark level={w.level} size={26} />
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="text-[1.125rem] leading-snug font-bold">{cap(w.event)}</span>
              <span className="text-[1rem] font-semibold" style={{ color: LEVEL_COLOR[w.level] }}>
                {LEVEL_NAME[w.level]} · {w.start != null && w.start > now ? `från ${when(w.start)}` : 'gäller nu'}{w.end != null ? ` till ${when(w.end)}` : ''}
              </span>
              {w.text && <p className="text-[1rem] leading-snug">{w.text}</p>}
              <span className="text-[0.875rem] text-dim">{w.area} · SMHI</span>
            </div>
          </li>
        ))}
        {storms.map((s) => (
          <li key={s.kind} className={row} style={paint('#8BA6B3')}>
            <Icon name={s.kind === 'gust' ? 'wind' : s.kind === 'thunder' ? 'thunder' : s.kind === 'snow' ? 'snow' : 'rain'} size={26} />
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="text-[1.125rem] leading-snug font-bold">{s.label}</span>
              <span className="text-[0.9375rem] text-dim">{s.at > now ? `Från ${when(s.at)}` : 'Nu'} · ur prognosen, ingen varning från SMHI</span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Samma dag och timme för 1 år och vart tionde år till 70 år sedan, med skillnaden mot temperaturen nu (samma källa som Ute på Hem).
 * Strömmas in, så att prognosen inte väntar på arkivet. Utan data visas inget.
 */
async function YearsAgo({ forecast }: { forecast: number }) {
  const now = Date.now();
  const [list, commute, home] = await Promise.all([loadYearsAgo(PLACE, now), loadCommute().catch(() => null), loadHome().catch(() => null)]);
  if (!list.length) return null;
  const temp = commute?.station?.air ?? home?.outdoorTemp ?? (Number.isFinite(forecast) ? Math.round(forecast * 10) / 10 : null);
  const night = solarElevation(now, PLACE.lat, PLACE.lon) < 0;
  return (
    <section aria-label="Samma dag genom åren" className={`${card} lg:col-span-7`}>
      <h2 className={h2}><Icon name="chart" size={22} />Samma dag genom åren</h2>
      {temp != null && <p className="text-[1rem]">Nu <span className="font-bold">{fmtTemp(temp)}</span> jämfört med samma dag kl {hourSthlm(now)}. <span className="text-dim">Hela dygnet står under.</span></p>}
      <ol className="flex flex-col">
        {list.map(({ years, y }) => {
          const code = y.hour?.code ?? y.code;
          const kind = wmoKind(code, night);
          const diff = yearAgoDiff(y, temp);
          return (
            <li key={years} className="flex items-center gap-2.5 border-t border-line py-3 first:border-t-0 first:pt-0 last:pb-0">
              <span className="flex w-[5rem] shrink-0 flex-col leading-tight whitespace-nowrap">
                <span className="text-[1.125rem] font-bold tabular-nums">{y.date.slice(0, 4)}</span>
                <span className="text-[0.875rem] text-dim">{years} år sedan</span>
              </span>
              {kind && <WeatherIcon kind={kind} size={38} label={wmoText(code) ?? ''} />}
              <span className="flex min-w-0 grow flex-col">
                <span className="flex flex-wrap items-baseline gap-x-2.5">
                  {y.hour && <span className="text-[1.375rem] leading-tight font-bold tabular-nums">{fmtTemp(y.hour.temp)}</span>}
                  {diff && <span className="text-[1rem] font-semibold" style={{ color: diff.dir === 'up' ? '#FFB59A' : diff.dir === 'down' ? '#9CCBFF' : undefined }}>{diff.text.replace(/(varmare|kallare) nu$/, '$1')}</span>}
                </span>
                <span className="text-[0.875rem] text-dim">{yearAgoText(y)}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Prognosen i detalj: 24 timmar och kommande tio dygn, och samma dag genom åren. */
export default async function WeatherPage() {
  const w = await loadWeather();
  const now = Date.now();
  if (!w) return <p className={`${card} text-[1.0625rem] text-dim`}>Ingen väderprognos just nu.</p>;
  const wx = await loadWarnings(w);
  const rough = w.days?.find((d) => d.rough);
  return (
    <div className={`flex flex-col gap-4 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6 ${wx.smhi.length || wx.storms.length ? 'lg:grid-rows-[auto_auto_auto_1fr]' : 'lg:grid-rows-[auto_auto_1fr]'}`}>
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight lg:col-span-12">Väder{w.source ? ` · ${w.source}` : ''}</h1>
      <WeatherWarnings smhi={wx.smhi} storms={wx.storms} now={now} />
      <section aria-label="Kommande timmar" className={`${card} on-sky relative isolate overflow-hidden lg:col-span-7`}>
        <SkyScene condition={conditionOf(w.current.symbol)} sky={skyState(w.current)} el0={solarElevation(now, PLACE.lat, PLACE.lon)} lat={PLACE.lat} lon={PLACE.lon} />
        <h2 className={h2}><Icon name="thermo" size={22} />Timme för timme</h2>
        {/* Svep mellan timmarna; vald timme visas stort och kortets väderscen animeras till den timmens väder (som Yr). */}
        <HourStrip hours={w.hours.slice(0, 24)} lat={PLACE.lat} lon={PLACE.lon} warnings={wx.smhi} />
      </section>
      {w.days && w.days.length > 0 && (
        <section aria-label="Kommande dagar" className={`${card} lg:col-span-5 lg:row-span-2`}>
          <h2 className={h2}><Icon name="calendar" size={22} />Kommande dagar</h2>
          {/* Samma dagformat som kalendern: dag i versaler + datum, helg och röda dagar i varm ton, avdelare vid ny vecka. */}
          <ol className="flex flex-col gap-1">
            {w.days.map((d, i) => {
              const info = dayInfo(d.date, now);
              const from = dayStart(d.date);
              const warn = warningAt(wx.smhi, from, dayStart(d.date, 1));
              const prev = i > 0 ? dayInfo(w.days![i - 1].date, now) : null;
              return (
                <Fragment key={d.date}>
                {prev && prev.week !== info.week && (
                  <li aria-hidden="true" className="flex items-center gap-2 pt-2 pb-1 text-[0.875rem] font-bold text-dim">
                    <span>v. {info.week}</span><span className="h-px grow bg-line" />
                  </li>
                )}
                <li className={`flex min-h-14 items-center gap-3 text-[1.0625rem] ${info.free ? '-mx-2.5 rounded-[0.875rem] px-2.5' : ''}`} style={info.free ? { background: FREE_BG } : undefined}>
                  <span className="flex w-32 shrink-0 flex-col leading-tight big:w-auto big:min-w-0 big:shrink">
                    <span className="text-[0.9375rem] flex items-center gap-1.5 font-bold" style={info.free ? { color: FREE_FG } : undefined}>{info.main}{warn && <WarnMark level={warn.level} size={15} label={`${LEVEL_NAME[warn.level]}: ${warn.event.toLowerCase()}`} />}</span>
                    {info.holiday
                      ? <span className="w-fit rounded-full px-2 text-[0.875rem] whitespace-nowrap big:whitespace-normal font-bold" style={{ color: FREE_FG, background: FREE_CHIP }}>{info.holiday}</span>
                      : <span className="text-[0.875rem] text-dim">{info.sub}</span>}
                  </span>
                  <WeatherIcon kind={weatherKind(d.symbol)} size={34} label={symbolInfo(d.symbol).label} />
                  <span className="grow text-right text-[0.9375rem] text-dim big:max-sm:text-[0.8rem]">{d.precip >= 0.5 ? `${num(d.precip)} mm` : ''}</span>
                  <span className="font-semibold tabular-nums">{Math.round(d.max)}°</span>
                  <span className="w-10 text-right text-dim tabular-nums">{Math.round(d.min)}°</span>
                </li>
                </Fragment>
              );
            })}
          </ol>
          {rough && <p className="text-[0.875rem] text-dim">Från {dayInfo(rough.date, now).sub || dayInfo(rough.date, now).main.toLowerCase()} är högsta och lägsta ungefärliga (prognos var sjätte timme).</p>}
        </section>
      )}
      <Suspense fallback={null}><YearsAgo forecast={w.current.temp} /></Suspense>
    </div>
  );
}
