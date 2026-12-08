import Link from 'next/link';
import { TONE_COLOR, station } from '@/lib/commute';
import { hhmm } from '@/lib/prices';
import { CLAIM_MIN, DELAYED_MIN, MOVINGO_LABEL, OPERATORS, RULES_URL, SJ_MOVINGO_URL, claimAt, claimDone, claimText, claimable, compensation, isCommute, stats, type Ticket, type Trip } from '@/lib/trips';
import { ClaimChips, CopyClaim, DeleteTrip } from './TripButtons';

export const RANGES = { '30d': { label: '30 dagar', days: 30 }, '365d': { label: '1 år', days: 365 }, all: { label: 'Allt', days: Infinity } } as const;
export type RangeKey = keyof typeof RANGES;
export const isRange = (r: string | undefined): r is RangeKey => !!r && r in RANGES;

const date = (ms: number) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', weekday: 'short', day: 'numeric', month: 'short' }).format(ms);
const dur = (min: number) => (min >= 60 ? `${Math.floor(min / 60)} h ${Math.round(min % 60)} min` : `${Math.round(min)} min`);
/** Kort tid för smala rutor: "1:25". */
const hm = (min: number) => { const r = Math.round(min); return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`; };
const num = (v: number, d = 1) => v.toLocaleString('sv-SE', { maximumFractionDigits: d });
const chip = (on: boolean) => `pill ${on ? 'on' : ''}`;

/** Försening som kort text och färg: grön i tid, gul från 5 min, röd från 20 min, grå när den inte är känd. */
function delayBadge(t: Trip): { text: string; color: string | null } {
  if (t.canceled) return { text: 'Inställt', color: TONE_COLOR.bad };
  if (t.delayMin == null && t.live) {
    const d = t.live.delay;
    if (t.live.canceled) return { text: 'Inställt', color: TONE_COLOR.bad };
    return { text: d >= 1 ? `+${d} min` : 'I tid', color: d >= CLAIM_MIN ? TONE_COLOR.bad : d >= DELAYED_MIN ? TONE_COLOR.warn : TONE_COLOR.ok };
  }
  if (t.delayMin == null) return { text: t.settled ? 'Okänd' : 'Väntar', color: null };
  if (t.delayMin >= CLAIM_MIN) return { text: `+${t.delayMin} min`, color: TONE_COLOR.bad };
  if (t.delayMin >= DELAYED_MIN) return { text: `+${t.delayMin} min`, color: TONE_COLOR.warn };
  return { text: 'I tid', color: TONE_COLOR.ok };
}
const route = (t: Trip) => `${station(t.from)} → ${station(t.to)}`;

/** En statistikruta: etikett överst, värdet stort. `aria` ersätter värdet för skärmläsare (t.ex. "7/3/1"). */
export function Tile({ label, aria, toggle, children }: { label: string; aria?: string; toggle?: string; children: React.ReactNode }) {
  // `toggle`: rutan är en knapp (dold kryssruta) som visar/döljer extra rader i listan (CSS `:has`, ingen JS).
  const Box = toggle ? 'label' : 'div';
  return (
    <Box className={`flex min-w-0 flex-col rounded-[1.25rem] glass px-3 py-2 ${toggle ? 'cursor-pointer has-[:checked]:bg-white/10 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-sun' : ''}`}>
      {toggle && <input type="checkbox" className={`${toggle} sr-only`} aria-label={`Visa ${label.toLowerCase()} per resa`} />}
      <span className="truncate text-[0.875rem] font-bold text-dim">{label}</span>
      {aria ? <><span className="sr-only">{aria}</span><span aria-hidden className="truncate text-2xl leading-tight font-extrabold tabular-nums">{children}</span></> : <span className="truncate text-2xl leading-tight font-extrabold tabular-nums">{children}</span>}
    </Box>
  );
}

/** Historik för tågresor: statistik för vald period, resor att begära ersättning för (alla) och senaste resor. */
export function TrainHistory({ trips, range, ticket }: { trips: Trip[]; range: RangeKey; ticket: Ticket }) {
  const since = Date.now() - RANGES[range].days * 86400_000;
  const inRange = trips.filter((t) => t.dep >= since);
  const s = stats(inRange);
  // Utbetalda och avslagna döljs; de ligger kvar under "Avslutade" så att statusen kan ändras.
  const claims = trips.filter((t) => claimable(t) && !claimDone(t));
  const done = trips.filter((t) => claimable(t) && claimDone(t));
  const open = claims.filter((t) => t.claim === 'none').length;
  // Pendlingen (Eskilstuna C ↔ Stockholm C) och totalen (alla tåg) i var sin sektion, med samma rutor.
  const commute = inRange.filter(isCommute);
  const sections = [
    ...(commute.length > 0 ? [{ title: 'Pendling', s: stats(commute) }] : []),
    { title: 'Totalt', s },
  ];
  return (
    <>
      <nav aria-label="Period" className="scroll-x flex gap-1.5 max-md:-mx-3 max-md:overflow-x-auto max-md:px-3 md:flex-wrap">
        {(Object.keys(RANGES) as RangeKey[]).map((k) => (
          <Link key={k} href={`/historik?m=train&r=${k}`} aria-current={k === range ? 'page' : undefined} className={chip(k === range)}>{RANGES[k].label}</Link>
        ))}
      </nav>

      {trips.length === 0 && (
        <p className="rounded-[1.5rem] glass p-6 text-center text-lg font-bold text-dim">
          Inga tåg sparade än. Tryck &quot;Jag är på tåget&quot; på Pendling så sparas resan här.
        </p>
      )}

      {trips.length > 0 && sections.map(({ title, s: x }) => (
        <section key={title} aria-label={`Statistik, ${title.toLowerCase()}`} className="flex flex-col gap-2">
          <h2 className="text-[1.125rem] font-extrabold">{title}</h2>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
            <Tile label="Resor">{x.trips}</Tile>
            <Tile label="Resta mil">{num(x.mil)} mil</Tile>
            {/* I tid / sena / ersättning i en ruta, i statusfärgerna: "7/3/1". */}
            <Tile label={`I tid / ${DELAYED_MIN}–${CLAIM_MIN - 1} / ${CLAIM_MIN}+ min`}
              aria={`${x.onTime} i tid, ${x.late} försenade ${DELAYED_MIN} till ${CLAIM_MIN - 1} minuter, ${x.claimable} försenade ${CLAIM_MIN} minuter eller mer`}>
              <span style={{ color: TONE_COLOR.ok }}>{x.onTime}</span><span className="text-dim">/</span>
              <span style={{ color: TONE_COLOR.warn }}>{x.late}</span><span className="text-dim">/</span>
              <span style={{ color: TONE_COLOR.bad }}>{x.claimable}</span>
            </Tile>
            <Tile label="Medelförsening">{x.known ? `${num(x.avg)} min` : '–'}</Tile>
            <Tile label="Total försening">{x.known ? dur(x.total) : '–'}</Tile>
            <Tile label="Inställda">{x.canceled}</Tile>
            {/* Dörr till dörr: bara när det finns mätta pendlingsresor (snitt; till jobbet / hem när båda finns). Tryck visar tiden per resa i listan. */}
            {x.doorKnown > 0 && x.doorAvg != null && (
              <Tile toggle="visa-dorr" label={x.doorOut != null && x.doorHome != null ? 'Dörr till dörr · jobb / hem' : 'Dörr till dörr'}
                aria={`Dörr till dörr i snitt ${dur(x.doorAvg)}${x.doorOut != null && x.doorHome != null ? `, till jobbet ${dur(x.doorOut)}, hem ${dur(x.doorHome)}` : ''}`}>
                {x.doorOut != null && x.doorHome != null ? <>{hm(x.doorOut)}<span className="text-dim">/</span>{hm(x.doorHome)}</> : hm(x.doorAvg)}
              </Tile>
            )}
          </div>
        </section>
      ))}

      {(claims.length > 0 || done.length > 0) && <section aria-label="Ersättning" className="flex flex-col gap-2 rounded-[1.5rem] glass p-3">
        <h2 className="flex flex-wrap items-baseline justify-between gap-2 text-xl font-extrabold">
          Begär ersättning
          <span className="text-[0.875rem] font-bold text-dim">{open > 0 ? `${open} att begära` : 'inget att begära'} · försenad {CLAIM_MIN} min eller mer</span>
        </h2>
        {/* Reglerna (Mälardalstrafik, Movingo) – fälls ut. */}
        <details className="group rounded-2xl bg-glass-2 px-3 py-2">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between font-bold [&::-webkit-details-marker]:hidden">
            Så fungerar ersättningen ({MOVINGO_LABEL[ticket.type]})
            <span aria-hidden="true" className="transition-transform group-open:rotate-90">›</span>
          </summary>
          <ul className="flex list-disc flex-col gap-1 pb-2 pl-5 text-[0.9375rem]">
            <li>Försening vid ankomst <b>20–39 min: 50 %</b>, <b>40–59 min: 75 %</b>, <b>60 min eller mer: 100 %</b> av snittpriset per resa – oavsett tågets sträcka.</li>
            <li>Snittpris = periodpriset delat med resdagar: 5/30 → 10, 30 dagar → 30, 90 dagar → 90, år → 365 (köpt från 8 januari).{ticket.price == null && ' Ange priset (MOVINGO_PRICE) för att se belopp.'}</li>
            <li>Mälardalstrafik ersätter bara när ett <b>Mälartåg</b> är försenat. Med Movingo på <b>SJ:s avgångar</b> (SJ Regional, Snabbtåg) ansöker du hos <b>SJ Kundservice</b>; på <b>Tåg i Bergslagen</b> hos Länstrafiken Örebro eller VL, beroende på i vilket län resan startar. Beloppen för SJ-tåg är en uppskattning – SJ beslutar.</li>
            <li>Missad lokaltrafik ersätts inte, och inte heller missad anslutning när Mälartåget var mindre än 20 min sent.</li>
            <li>Total ersättning kan aldrig bli mer än biljettens pris.</li>
            <li>Utbetalning snabbast via Swish (numret kopplat till ditt personnummer), annars Swedbanks utbetalningssystem.</li>
          </ul>
          <span className="flex flex-wrap gap-x-4 gap-y-1">
            <a href={RULES_URL} target="_blank" rel="noopener noreferrer" className="text-[0.9375rem] font-bold underline">Hela reglerna hos Mälardalstrafik ↗</a>
            <a href={SJ_MOVINGO_URL} target="_blank" rel="noopener noreferrer" className="text-[0.9375rem] font-bold underline">Movingo och försening hos SJ ↗</a>
          </span>
        </details>
        <ul className="grid grid-cols-1 gap-2 lg:grid-cols-2">
          {claims.map((t) => (
            <li key={`${t.ident}-${t.dep}`} className="flex flex-col gap-2 rounded-2xl bg-glass-2 p-3">
              <div className="flex items-baseline gap-2">
                <span className="text-[1.0625rem] font-extrabold">{date(t.dep)}</span>
                <span className="min-w-0 grow truncate text-[0.9375rem] text-dim">{t.product ?? 'Tåg'} {t.ident} · {route(t)}{t.source === 'guess' ? ' · gissad' : t.source === 'gps' ? ' · via GPS' : ''}</span>
                <span className="shrink-0 text-[1.0625rem] font-extrabold" style={{ color: TONE_COLOR.bad }}>+{t.delayMin} min</span>
              </div>
              <p className="text-[0.9375rem] tabular-nums">
                Planerad ankomst {hhmm(t.arr)}{t.actualArr != null && <> · faktisk <b>{hhmm(t.actualArr)}</b></>}
              </p>
              {(() => {
                const c = compensation(t, ticket);
                return (
                  <p className="text-[0.9375rem]">
                    <b>{c.pct} % av snittpriset</b>{c.kr != null && <> · ca <b>{c.kr} kr</b></>}
                    {claimAt(t) !== 'mt' && <span className="text-dim"> · {OPERATORS[claimAt(t)].name}-tåg: ansök hos {OPERATORS[claimAt(t)].where}{claimAt(t) === 'sj' ? ' (uppskattat belopp)' : ''}</span>}
                  </p>
                );
              })()}
              <ClaimChips ident={t.ident} dep={t.dep} claim={t.claim} />
              <div className="flex flex-wrap items-center gap-2">
                <CopyClaim text={claimText(t, ticket)} />
                {t.claim === 'none' && OPERATORS[claimAt(t)].claimUrl && (
                  <a href={OPERATORS[claimAt(t)].claimUrl!} target="_blank" rel="noopener noreferrer" className="pill h-9 w-fit bg-sun px-3 text-[0.875rem] font-bold text-ink">Ansök hos {claimAt(t) === 'sj' ? 'SJ' : 'Mälardalstrafik'} ↗</a>
                )}
                <span className="ml-auto flex items-center gap-1.5 text-[0.875rem] text-dim">Fel tåg? <DeleteTrip ident={t.ident} dep={t.dep} /></span>
              </div>
            </li>
          ))}
        </ul>
        {done.length > 0 && (
          <details className="text-[0.9375rem]">
            <summary className="cursor-pointer font-bold text-dim">Avslutade ({done.length})</summary>
            <ul className="mt-2 flex flex-col gap-2">
              {done.map((t) => (
                <li key={`${t.ident}-${t.dep}`} className="flex flex-wrap items-center gap-2 rounded-2xl bg-glass-2 px-3 py-2">
                  <span className="min-w-0 grow truncate">{date(t.dep)} · {t.product ?? 'Tåg'} {t.ident} · +{t.delayMin} min</span>
                  <ClaimChips ident={t.ident} dep={t.dep} claim={t.claim} />
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>}

      {inRange.length > 0 && (
        <section aria-label="Resor" className="flex flex-col gap-1.5 rounded-[1.5rem] glass p-3">
          <h2 className="text-xl font-extrabold">Resor</h2>
          <ul className="flex flex-col gap-1">
            {inRange.slice(0, 40).map((t, i, list) => {
              const b = delayBadge(t);
              // Hårfin linje mellan dagarna, som i kalenderkorten (7 % vit).
              const firstOfDay = i === 0 || date(list[i - 1].dep) !== date(t.dep), newDay = i > 0 && firstOfDay;
              return (
                <li key={`${t.ident}-${t.dep}`} className={`flex min-w-0 items-center gap-2 py-0.5 ${newDay ? 'mt-1 border-t border-white/[0.07] pt-1.5' : ''}`}>
                  {/* Datumet bara på dagens första rad; tomt fält håller kolumnen. */}
                  <span className="w-[4.25rem] shrink-0 text-[0.9375rem] font-bold">{firstOfDay ? date(t.dep) : ''}</span>
                  {/* Avgång och tågnummer överst (syns alltid), sträckan under. */}
                  <span className="flex min-w-0 grow flex-col leading-tight">
                    <span className="text-[0.9375rem] font-semibold tabular-nums">{hhmm(t.dep)} · {t.product ?? 'Tåg'} {t.ident}</span>
                    <span className="truncate text-[0.875rem] text-dim">{route(t)}{t.source === 'guess' ? ' · gissad' : t.source === 'gps' ? ' · via GPS' : ''}{t.live && !t.live.canceled ? (t.live.arrEst > Date.now() ? ` · på väg, framme ca ${hhmm(t.live.arrEst)}` : ` · framme ca ${hhmm(t.live.arrEst)}, stäms av`) : ''}</span>
                    {t.doorMin != null && <span className="dorr-rad hidden text-[0.8125rem] text-mute tabular-nums">Dörr till dörr {hm(t.doorMin)}</span>}
                  </span>
                  <span className="shrink-0 text-[0.9375rem] font-bold tabular-nums" style={b.color ? { color: b.color } : undefined}>{b.text}</span>
                  <DeleteTrip ident={t.ident} dep={t.dep} />
                </li>
              );
            })}
          </ul>
          {inRange.length > 40 && <p className="text-[0.875rem] font-bold text-dim">Visar de 40 senaste av {inRange.length}.</p>}
        </section>
      )}
    </>
  );
}
