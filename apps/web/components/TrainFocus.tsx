'use client';
import { shortStop } from '@/lib/home-kpi';
import { useEffect, useState } from 'react';
import { TONE_COLOR, countdownTone, departsAt, focusTrain, trainStatus, trainTone, type Train } from '@/lib/commute';
import { TrainProgress, TrainRoute, TrainStops } from '@/components/TrainProgress';
import { TripFromHere } from '@/components/TripFromHere';
import { savePick } from '@/app/actions/pick';
import { OnTrainButton, SkipButton } from './OnTrainButton';
import { TrainJourney } from '@/components/TrainJourney';
import { hhmm } from '@/lib/prices';
import { dayOf } from '@/lib/calendar-view';
import { tint } from '@/lib/scale';

/** "framme 16:56" när tåget slutar vid målet, annars var ankomsten gäller ("Eskilstuna 17:00" för ett Örebro-tåg). */
const arrLabel = (t: Train) => (!t.arrAt || t.arrAt === t.dest ? 'framme' : shortStop(t.arrAt).replace(/ C$/, ''));

// Hem: man väljer eller bekräftar en avgång; den valda visas i fokus (lugnt, "om N min", ingen sekundnedräkning)
// med avgången före och efter dämpade. Nedräkningen räknas här i webbläsaren.

const MUTE = '#8B98A5';

/** Klockan just nu, var 15:e sekund (minutvisning räcker). Startar på serverns tid. */
function useNow(serverNow: number) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** "om 12 min" / "nu" / "imorgon". */
function untilText(at: number, now: number) {
  if (dayOf(at) !== dayOf(now)) return 'imorgon';
  const min = Math.round((at - now) / 60_000);
  return min <= 0 ? 'nu' : min < 60 ? `om ${min} min` : `om ${Math.floor(min / 60)} h ${min % 60} min`;
}

/**
 * Den valda avgången. Med resplan: sekventiellt, först nästa steg ("Gå om 11 min", sedan "Nästa …") och sträckorna,
 * därefter tåget kompakt (tid, om N min, spår, status, var det är). Utan resplan: tåget först och "Dörr till dörr" vid tryck.
 */
function Focus({ t, now, journey, plan }: { t: Train; now: number; journey?: 'out' | 'home'; plan?: React.ReactNode }) {
  const kvar = departsAt(t) - now;
  const tone = countdownTone(kvar);
  const s = trainStatus(t);
  const ton = trainTone(t);
  const route = <><TrainRoute ident={t.ident} />{kvar <= 10 * 60_000 && <OnTrainButton ident={t.ident} dep={t.dep} arr={t.arr} />}<SkipButton ident={t.ident} dep={t.dep} time={hhmm(departsAt(t))} compact /></>;
  if (plan) {
    return (
      <div className="flex flex-col gap-2.5 rounded-2xl px-3 py-2.5" style={{ background: tint(TONE_COLOR[ton], 0.32) }}>
        {plan}
        <div className="flex flex-col gap-1.5 border-t border-white/10 pt-2">
          <p className="flex flex-wrap items-baseline gap-x-2 text-[0.9375rem]">
            <span className="font-bold tabular-nums">Tåg {hhmm(departsAt(t))}</span>
            <span className="text-dim" suppressHydrationWarning>{untilText(departsAt(t), now)}{t.track ? ` · spår ${t.track}` : ''}</span>
            <span className="ml-auto font-bold" style={{ color: ton === 'ok' ? MUTE : TONE_COLOR[ton] }}>{s.text}</span>
          </p>
          <TrainProgress ident={t.ident} />
          <div className="flex flex-wrap gap-2">{route}</div>
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1.5 rounded-2xl px-3 py-2.5" style={{ background: tint(TONE_COLOR[ton], 0.32) }}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <span className="text-[2rem] font-extrabold leading-none tabular-nums">{hhmm(departsAt(t))}</span>
        <span className="text-[1.125rem] font-bold tabular-nums" style={{ color: tone === 'ok' ? 'var(--color-fg)' : TONE_COLOR[tone] }} suppressHydrationWarning>{untilText(departsAt(t), now)}</span>
        <span className="ml-auto text-[0.9375rem] font-bold" style={{ color: ton === 'ok' ? MUTE : TONE_COLOR[ton] }}>{s.text}</span>
      </div>
      <span className="truncate text-[0.9375rem] font-semibold text-dim">
        {[t.track && `spår ${t.track}`, shortStop(t.dest), t.arr ? `${arrLabel(t)} ${hhmm(t.arr)}${t.homeAt ? ` · hemma ${hhmm(t.homeAt)}` : ''}` : null, t.delay >= 3 ? `ord. ${hhmm(t.dep)}` : null].filter(Boolean).join(' · ')}
      </span>
      {/* Var tåget är nu (stationer och driftplatser), tryck för hela sträckan. */}
      <TrainProgress ident={t.ident} />
      {journey ? <TrainJourney ident={t.ident} toWork={journey === 'out'} before={route} /> : <div className="flex flex-wrap gap-2">{route}</div>}
    </div>
  );
}

type Pick = { ident: string; dep: number };

/**
 * Avgången hushållet valt (tabellen commute_pick, samma på alla enheter). Startar på serverns värde (`initial`) och följer det
 * när sidan hämtas om; ett nytt val visas direkt och sparas i bakgrunden (`savePick`).
 */
export function usePick(initial: Pick | null = null): [Pick | null, (p: Pick | null) => void] {
  const [pick, setPick] = useState<Pick | null>(initial);
  const key = initial ? `${initial.ident}@${initial.dep}` : '';
  useEffect(() => { setPick(initial); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p: Pick | null) => {
    setPick(p);
    savePick(p).catch(() => { /* valet gäller ändå på den här enheten tills sidan hämtas om */ });
  };
  return [pick, set];
}

/** En lugn avgångsrad: tid, "om N min · spår", status och en knapp (Välj, Bekräfta eller Byt). */
function Row({ t, now, label, strong, hint, onPick, dim }: { t: Train; now: number; label: string; strong?: boolean; hint?: string; onPick: (p: Pick) => void; dim?: boolean }) {
  const tone = trainTone(t);
  return (
    <li className={`flex min-w-0 items-center gap-2 ${dim ? 'opacity-75' : ''}`}>
      <TrainRoute ident={t.ident} className="flex min-w-0 grow flex-col leading-tight">
        <span className="flex items-baseline gap-2">
          <span className={`text-[1.125rem] font-bold tabular-nums ${t.canceled ? 'line-through opacity-60' : ''}`}>{hhmm(t.canceled ? t.dep : departsAt(t))}</span>
          <span className="whitespace-nowrap text-[0.9375rem] font-semibold" suppressHydrationWarning>{t.canceled ? '' : untilText(departsAt(t), now)}</span>
          <span className="ml-auto shrink-0 text-[0.875rem] font-semibold" style={{ color: tone === 'ok' ? MUTE : TONE_COLOR[tone] }}>{trainStatus(t).text}</span>
        </span>
        <span className="truncate text-[0.875rem] text-dim">
          {[hint, t.track && `spår ${t.track}`, shortStop(t.dest)].filter(Boolean).join(' · ')}
        </span>
      </TrainRoute>
      {!t.canceled && (
        <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); onPick({ ident: t.ident, dep: t.dep }); }}
          aria-label={`${label} tåget ${hhmm(departsAt(t))}`} className={`btn-row shrink-0 ${strong ? 'btn-row-light' : 'btn-row-quiet'}`}>
          {label}
        </button>
      )}
    </li>
  );
}

/**
 * Pendlingskortet på Hem. Utan val: ett lugnt förslag (tåget som resplanen gäller, annars nästa) att bekräfta och
 * några alternativ att välja, utan nedräkning. Med val: den valda avgången i fokus med resplanen (`plan`, om den gäller
 * just det tåget) och avgången före och efter dämpade, med "Byt". Valet sparas för hushållet (`commute_pick`).
 */
export function HomeTrains({ trains, serverNow, journey, plan, initialPick = null }: { trains: Train[]; serverNow: number; journey?: 'out' | 'home'; plan?: { ident: string; node: React.ReactNode }; initialPick?: Pick | null }) {
  const now = useNow(serverNow);
  const [pick, setPick] = usePick(initialPick);
  const [all, setAll] = useState(false);
  const kommande = trains.filter((t) => departsAt(t) >= now - 30_000);
  const picked = pick ? kommande.find((t) => t.ident === pick.ident && t.dep === pick.dep) ?? null : null;
  const choose = (p: Pick | null) => { setPick(p); setAll(false); };
  // Med vald avgång döljs brus runt kortet (vägen, "Sitter du på …?"): CSS html[data-pendling-val] .dolj-vid-val.
  const active = !!picked;
  useEffect(() => {
    const el = document.documentElement;
    if (active) el.dataset.pendlingVal = '1'; else delete el.dataset.pendlingVal;
    return () => { delete el.dataset.pendlingVal; };
  }, [active]);
  if (kommande.length === 0) return null;

  if (picked) {
    const i = kommande.indexOf(picked);
    const near = all ? kommande.filter((t) => t !== picked) : [kommande[i - 1], kommande[i + 1]].filter((t): t is Train => !!t);
    const planHere = plan && plan.ident === picked.ident ? plan.node : undefined;
    return (
      <div className="flex flex-col gap-2">
        <Focus t={picked} now={now} journey={planHere ? undefined : journey} plan={planHere} />
        {near.length > 0 && (
          <ul className="flex flex-col gap-1">
            {near.map((t) => <Row key={t.id} t={t} now={now} label="Byt" onPick={choose} dim
              hint={all ? undefined : departsAt(t) < departsAt(picked) ? 'Före' : 'Efter'} />)}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {kommande.length > near.length + 1 && (
            <button type="button" aria-expanded={all} onClick={() => setAll((o) => !o)} className="btn-row btn-row-quiet">
              {all ? 'Visa färre' : `Alla avgångar (${kommande.length})`}
            </button>
          )}
          <button type="button" onClick={() => choose(null)} className="btn-row btn-row-quiet">Släpp valet</button>
        </div>
      </div>
    );
  }

  // Förslaget: tåget som resplanen gäller, annars första som inte är inställt.
  const forslag = kommande.find((t) => plan && t.ident === plan.ident && !t.canceled) ?? kommande.find((t) => !t.canceled);
  const list = kommande.slice(0, 4);
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-[0.9375rem] font-semibold text-dim">Välj avgång så visas resplanen för den.</p>
      <ul className="flex flex-col gap-1">
        {list.map((t) => t === forslag
          ? <Row key={t.id} t={t} now={now} label="Bekräfta" strong hint="Förslag" onPick={choose} />
          : <Row key={t.id} t={t} now={now} label="Välj" onPick={choose} />)}
      </ul>
    </div>
  );
}

/** Den valda avgången på Pendling-sidan med all info: tider, spår, tåg, ankomst, var tåget är, alla stationer och resplanen. */
function PickedTrain({ t, now, journey, onRelease }: { t: Train; now: number; journey?: 'out' | 'home'; onRelease: () => void }) {
  const kvar = departsAt(t) - now;
  const tone = countdownTone(kvar);
  const s = trainStatus(t);
  const facts: [string, string][] = [
    ['Till', t.dest],
    ...(t.track ? [['Spår', t.track] as [string, string]] : []),
    ['Tåg', [t.product, t.ident].filter(Boolean).join(' ')],
    ...(t.arr && !t.canceled ? [[arrLabel(t) === 'framme' ? 'Framme' : `Ankomst ${arrLabel(t)}`, hhmm(t.arr + t.delay * 60_000)] as [string, string]] : []),
    ...(t.homeAt ? [['Hemma', hhmm(t.homeAt)] as [string, string]] : []),
    ...(t.delay >= 3 ? [['Ordinarie', hhmm(t.dep)] as [string, string]] : []),
  ];
  return (
    <section aria-label="Vald avgång" className="flex flex-col gap-3 rounded-[1.5rem] glass p-4 ring-2 ring-sun/60">
      <h2 className="flex items-center justify-between gap-3 text-[1.125rem] font-bold">
        Vald avgång
        <button type="button" onClick={onRelease} className="btn-row btn-row-quiet">Släpp valet</button>
      </h2>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className={`text-[2.75rem] font-extrabold leading-none tabular-nums ${t.canceled ? 'line-through opacity-70' : ''}`}>{hhmm(departsAt(t))}</span>
        {!t.canceled && <span className="text-[1.375rem] font-bold tabular-nums" style={{ color: tone === 'ok' ? 'var(--color-fg)' : TONE_COLOR[tone] }} suppressHydrationWarning>{untilText(departsAt(t), now)}</span>}
        <span className={`ml-auto shrink-0 rounded-full px-2.5 py-0.5 text-[0.9375rem] font-extrabold ${s.cls}`}>{s.text}</span>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
        {facts.map(([k, v]) => (
          <div key={k} className="min-w-0"><dt className="text-[0.875rem] text-dim">{k}</dt><dd className="truncate text-[1.0625rem] font-bold tabular-nums">{v}</dd></div>
        ))}
      </dl>
      {t.notes.length > 0 && <p className="text-[0.9375rem] font-semibold text-warn">{t.notes.join(' · ')}</p>}
      <TrainProgress ident={t.ident} />
      <TrainStops ident={t.ident} />
      {(() => {
        const buttons = <>{kvar <= 10 * 60_000 && !t.canceled && <OnTrainButton ident={t.ident} dep={t.dep} arr={t.arr} />}<SkipButton ident={t.ident} dep={t.dep} time={hhmm(departsAt(t))} compact /></>;
        return journey && !t.canceled ? <TrainJourney ident={t.ident} toWork={journey === 'out'} before={buttons} /> : <div className="flex flex-wrap gap-2">{buttons}</div>;
      })()}
    </section>
  );
}

/**
 * Överst på Pendling: resan i fokus (Dagens resa, annars avgången som valts på Hem, `commute_pick`) längst upp till vänster
 * med all info, och Sök resa bredvid, hopfälld så länge en resa är i fokus. Utan fokus: bara Sök resa.
 */
export function PendlingTop({ trains, journeys, serverNow, focusTrip, planner, initialPick = null }: {
  trains: Train[]; journeys: Record<string, 'out' | 'home'>; serverNow: number; focusTrip?: React.ReactNode; initialPick?: Pick | null;
  planner: { defaultTo: 'home' | 'work'; workLabel: string; transit: boolean; car: boolean } | null;
}) {
  const now = useNow(serverNow);
  const [pick, setPick] = usePick(initialPick);
  const picked = !focusTrip && pick ? trains.find((t) => t.ident === pick.ident && t.dep === pick.dep && departsAt(t) >= now - 30_000) ?? null : null;
  const left = focusTrip ?? (picked ? <PickedTrain t={picked} now={now} journey={journeys[picked.id]} onRelease={() => setPick(null)} /> : null);
  const search = planner ? <TripFromHere {...planner} collapsed={!!left} /> : null;
  if (!left && !search) return null;
  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
      {left && <div className="flex min-w-0 flex-col gap-4">{left}</div>}
      {search && <div className="min-w-0">{search}</div>}
    </div>
  );
}

/** Avgångslistan på Pendling-sidan: alla avgångar som likvärdiga rader med mer info; nästa tåg bara diskret markerat. */
export function PageTrainList({ trains, serverNow, journey }: { trains: Train[]; serverNow: number; journey?: 'out' | 'home' }) {
  const now = useNow(serverNow);
  const fokus = focusTrain(trains, now);
  return (
    <ol className="flex flex-col gap-1.5">
      {trains.map((t) => {
        const s = trainStatus(t);
        return (
          <li key={t.id} className={`flex flex-col gap-2 rounded-2xl px-3 py-2 ${t === fokus ? 'sel' : ''}`} style={{ background: tint(TONE_COLOR[trainTone(t)], 0.4) }}>
            {/* Tryck på raden: hela sträckan med alla mellanliggande punkter. */}
            <TrainRoute ident={t.ident} className="flex items-center gap-3">
            <span className="flex min-w-[4rem] shrink-0 flex-col leading-tight">
              <span className={`text-xl font-extrabold tabular-nums ${t.canceled || t.delay >= 3 ? 'line-through decoration-2 opacity-70' : ''}`}>{hhmm(t.dep)}</span>
              {!t.canceled && <span className="whitespace-nowrap text-[0.875rem] font-semibold text-dim" suppressHydrationWarning>{untilText(departsAt(t), now)}</span>}
              {!t.canceled && t.delay >= 3 && t.est && <span className="text-lg font-extrabold tabular-nums">{hhmm(t.est)}</span>}
            </span>
            <span className="flex min-w-0 grow flex-col leading-tight">
              <span className="truncate font-extrabold">
                {shortStop(t.dest)}{t.arr && !t.canceled ? <span className="font-bold opacity-85"> · {arrLabel(t)} {hhmm(t.arr)}{t.homeAt ? ` · hemma ${hhmm(t.homeAt)}` : ''}</span> : null}
              </span>
              <span className="truncate text-[0.875rem] font-bold opacity-85">
                {[t.product, `tåg ${t.ident}`, t.track && `spår ${t.track}`, ...t.notes].filter(Boolean).join(' · ')}
              </span>
            </span>
            <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[0.875rem] font-extrabold ${s.cls}`}>{s.text}</span>
            </TrainRoute>
            {journey && !t.canceled
              ? <TrainJourney ident={t.ident} toWork={journey === 'out'} before={<SkipButton ident={t.ident} dep={t.dep} time={hhmm(t.dep)} />} />
              : <div><SkipButton ident={t.ident} dep={t.dep} time={hhmm(t.dep)} /></div>}
          </li>
        );
      })}
    </ol>
  );
}

/** Tåget man sitter på (tågläget): slutstation och beräknad ankomst, var tåget är nu och hela sträckan. */
export function RiddenTrain({ t, guessed, confirmed }: { t: Train; guessed?: boolean; confirmed?: boolean }) {
  const ton = trainTone(t);
  const arr = t.arr != null ? t.arr + (t.delay ?? 0) * 60_000 : null;
  return (
    <div className="flex flex-col gap-1.5 rounded-2xl px-3 py-2" style={{ background: tint(TONE_COLOR[ton], 0.32) }}>
      <span className="text-[1.25rem] font-extrabold">{t.product ?? 'Tåg'} {t.ident} → {t.dest}</span>
      <span className="text-[1rem] font-semibold">
        {arr ? <>Framme ca <span className="text-[1.5rem] font-extrabold tabular-nums">{hhmm(arr)}</span></> : null}
        <span style={{ color: ton === 'ok' ? MUTE : TONE_COLOR[ton] }}> · {trainStatus(t).text}</span>
        {confirmed ? <span className="text-dim"> · bekräftat</span> : guessed && <span className="text-dim"> · enligt senaste position vid stationen</span>}
      </span>
      <TrainProgress ident={t.ident} />
      <div className="flex flex-wrap gap-2"><TrainRoute ident={t.ident} /><OnTrainButton ident={t.ident} dep={t.dep} arr={t.arr} confirmed={confirmed} label={confirmed ? undefined : 'Stämmer'} /></div>
    </div>
  );
}
