'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { runFlow, runHueScene, runMood, runScenes } from '@/app/actions/scene';
import { Icon, type IconName } from './Icon';

export type Action = {
  id: string; name: string; kind: 'mood' | 'flow' | 'hue' | 'room';
  /** kind 'room': Ljust/Mys/Släck i de här rummen. */
  zones?: string[]; scene?: string;
  advanced?: boolean; dynamic?: boolean; active?: boolean; colors?: string[];
  /** Av/på-knapp (t.ex. Auto On/Off): `active` = läget (Homey-variabel). Fylld när på, tom när av. */
  toggle?: boolean;
};

/** Släck-scen ("Släck alla lampor", "Lampor av", "Lights off"). */
const isOff = (n: string) => /släck/i.test(n) || (/lamp|ljus|light/i.test(n) && /\b(av|off)\b/i.test(n));

/**
 * Ett ord som etikett på mobilens ikonknappar ("Släck alla lampor" → "Släck"); fullt namn i aria-label/title.
 * Släck-scener heter alltid "Släck" (annars blev "Lampor av" bara "Lampor", som läses som "tänd").
 */
/** Automatisk belysning ("Lampor auto"): annars blev kortnamnet "Lampor" med tänd lampa, som såg ut som "tänd". */
const isLightAuto = (n: string) => /lamp|ljus|light/i.test(n) && /\bauto/i.test(n);

export const shortLabel = (name: string) => (isOff(name) ? 'Släck' : isLightAuto(name) ? 'Auto' : name.trim().split(/[\s/·-]+/)[0] || name.trim());

/** Mobil (under 600 px): Snabbval som fyrkantiga ikonknappar 60×60 med ett ord under, i en rad som sveps med snäpp. */
const SQ = 'max-[599px]:!size-[60px] max-[599px]:!min-h-0 max-[599px]:flex-col max-[599px]:!gap-1 max-[599px]:!px-1 max-[599px]:!py-1.5';

const KIND: Record<Action['kind'], string> = { mood: 'Mood', flow: 'Flow', hue: 'Hue-scen', room: 'Rum' };

/** Ikon efter namnet, så att knapparna går att skilja åt med en blick. */
export function iconFor(name: string): IconName {
  const n = name.toLowerCase();
  if (/bajen|hammarby/.test(n)) return 'bajen';
  if (/sverige|svensk/.test(n)) return 'sweden';
  if (/villa/.test(n)) return 'villa';
  if (/visningsläge|husförsäljning/.test(n)) return 'forsale';
  if (/override/.test(n)) return /\b(off|av)\b/.test(n) ? 'toggleOff' : 'toggle';
  if (/städ/.test(n)) return 'robot';
  if (/chill/.test(n)) return 'evening';
  if (/\bkväll\b/.test(n)) return 'tvsofa';
  if (isOff(n)) return 'bulbOff';
  if (isLightAuto(n)) return 'bulbAuto';
  if (/lampor/.test(n)) return 'bulb';
  if (/natt|sov|godnatt/.test(n)) return 'moon';
  if (/mys/.test(n)) return 'sofa';
  if (/morgon|dag|ljust|vakna/.test(n)) return 'sun';
  if (/lämna|borta|går|semester/.test(n)) return 'door';
  if (/film|tv|bio|visning/.test(n)) return 'tv';
  if (/läs|lamp|ljus/.test(n)) return 'bulb';
  if (/fest|party|musik|dans/.test(n)) return 'music';
  if (/middag|mat|vin|jul/.test(n)) return 'wine';
  if (/kommer|hemma|välkommen|gäst/.test(n)) return 'home';
  if (/bil|tesla|ladd/.test(n)) return 'bolt';
  return 'star';
}

/**
 * Knappar för moods, flows och Hue-scener i samma stil: ikon (eller Hue-färger), namn och typ.
 * layout="grid" för Rutiner (rutor), "list" för rummens kort (rader). Status visas direkt på knappen.
 */
export function ActionTiles({ items, layout = 'list', cols = 1 }: { items: Action[]; layout?: 'grid' | 'list' | 'compact' | 'tiles' | 'bar'; cols?: 1 | 2 }) {
  const router = useRouter();
  const [, start] = useTransition();
  const [state, setState] = useState<{ id: string; status: 'busy' | 'ok' | 'error'; msg?: string } | null>(null);
  // Av/på-knappar byter läge direkt vid tryck; Homey skickar det riktiga värdet inom någon minut.
  const [flip, setFlip] = useState<Record<string, boolean>>({});
  const on = (a: Action) => flip[a.id] ?? !!a.active;

  const run = (a: Action) => {
    setState({ id: a.id, status: 'busy' });
    start(async () => {
      const r = a.kind === 'flow' ? await runFlow(a.id, !!a.advanced) : a.kind === 'hue' ? await runHueScene(a.id, !!a.dynamic)
        : a.kind === 'room' ? await runScenes(a.zones ?? [], a.scene ?? '') : await runMood(a.id);
      setState({ id: a.id, status: r.ok ? 'ok' : 'error', msg: r.error });
      if (r.ok && a.toggle) {
        setFlip((f) => ({ ...f, [a.id]: !on(a) }));
        setTimeout(() => setFlip((f) => { const n = { ...f }; delete n[a.id]; return n; }), 90_000);
      }
      if (r.ok) setTimeout(() => router.refresh(), 4000);
      setTimeout(() => setState(null), r.ok ? 2500 : 6000);
    });
  };

  return (
    <div className="flex flex-col gap-2">
      <ul className={layout === 'grid' ? 'grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4' : layout === 'compact' ? 'grid grid-cols-2 gap-2' : layout === 'tiles' ? 'grid grid-cols-4 gap-2' : layout === 'bar' ? 'scroll-x flex gap-2 max-lg:overflow-x-auto lg:flex-wrap max-[599px]:snap-x max-[599px]:snap-mandatory' : cols === 2 ? 'grid grid-cols-1 gap-x-8 md:grid-cols-2' : 'flex flex-col'}>
        {items.map((a) => {
          const st = state?.id === a.id ? state.status : null;
          return (
            <li key={`${a.kind}-${a.id}`} className={layout === 'bar' ? `min-w-0 max-lg:shrink-0 lg:flex-1 snap-start` : layout === 'list' ? `border-b border-line last:border-b-0 ${cols === 2 ? 'md:[&:nth-last-child(2):nth-child(odd)]:border-b-0' : ''}` : ''}>
              <button
                type="button" onClick={() => run(a)} disabled={state?.status === 'busy'} aria-pressed={a.toggle ? on(a) : undefined}
                aria-label={layout === 'bar' ? a.name : undefined} title={layout === 'bar' ? a.name : undefined}
                className={`relative flex w-full min-w-0 ${layout === 'tiles' ? 'text-center' : 'text-left'} ${layout === 'compact' ? 'gap-2' : layout === 'tiles' ? 'gap-1' : 'gap-3'} transition-colors ${
 layout === 'bar'
 ? `btn h-full min-h-12 w-full justify-center px-3 lg:min-h-14 ${SQ}`
 : layout === 'grid'
 ? 'h-[6.75rem] flex-col items-start justify-center overflow-hidden rounded-[1rem] border border-line bg-white/[0.04] p-3 hover:bg-white/[0.08] sm:h-[4.75rem] sm:flex-row sm:items-center sm:px-4'
 : layout === 'tiles'
 ? 'h-full min-h-[4.75rem] flex-col items-center justify-center rounded-[0.875rem] border border-line bg-white/[0.04] px-1 py-2 hover:bg-white/[0.08]'
 : layout === 'compact'
 ? 'h-full min-h-12 items-center rounded-[0.875rem] border border-line bg-white/[0.04] px-2.5 py-2 hover:bg-white/[0.08]'
 : 'h-14 items-center'
 } ${a.toggle && layout !== 'bar' ? (on(a) ? 'sel !border-transparent' : '!bg-transparent') : ''} ${st === 'busy' ? 'animate-pulse' : ''}`}
              >
                <span className={`flex shrink-0 items-center justify-center ${layout === 'compact' || layout === 'tiles' || layout === 'bar' ? `h-6 min-w-6 ${a.toggle && on(a) ? '' : 'text-dim'}` : 'size-10 rounded-[0.75rem] bg-white/[0.06]'}`}>
                  {a.kind === 'hue' && a.colors?.length ? (
                    <span className="flex -space-x-1.5">
                      {a.colors.slice(0, 3).map((c, i) => <span key={i} className="size-3.5 rounded-full ring-2 ring-[#131A22]" style={{ background: c }} />)}
                    </span>
                  ) : <Icon name={a.toggle ? (on(a) ? 'toggle' : 'toggleOff') : iconFor(a.name)} size={layout === 'compact' ? 20 : 24} className={layout === 'bar' ? 'max-[599px]:size-[26px]' : undefined} />}
                </span>
                <span className={`flex min-w-0 grow flex-col leading-tight ${layout === 'tiles' ? 'w-full grow-0 items-center' : layout === 'bar' ? 'max-[599px]:grow-0 max-[599px]:items-center' : ''}`}>
                  {layout === 'bar' ? <>
                    <span aria-hidden="true" className="text-[1rem] font-semibold line-clamp-1 max-[599px]:hidden">{a.name}</span>
                    <span aria-hidden="true" className="hidden max-w-[52px] truncate text-center text-[11px] font-semibold max-[599px]:block">{shortLabel(a.name)}</span>
                  </> : <span className={`font-semibold ${layout === 'grid' ? 'text-[1.0625rem] line-clamp-1 sm:line-clamp-2' : layout === 'compact' ? 'text-[0.9375rem] break-words hyphens-auto' : layout === 'tiles' ? 'text-[0.8125rem] leading-tight break-words hyphens-auto line-clamp-2' : 'text-[1.0625rem] truncate'}`}>{a.name}</span>}
                  <span className={`truncate text-[0.9375rem] text-dim ${layout === 'compact' || layout === 'tiles' || layout === 'bar' ? 'hidden' : ''}`}>
                    {KIND[a.kind]}{a.dynamic ? ' · dynamisk' : ''}{a.active ? ' · på' : ''}
                  </span>
                </span>
                {layout === 'bar' && a.toggle && <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full max-[599px]:absolute max-[599px]:top-1.5 max-[599px]:right-1.5" style={{ background: on(a) ? '#3FB950' : 'transparent', boxShadow: on(a) ? undefined : 'inset 0 0 0 2px #77818F' }} />}
                {st && st !== 'busy' && (
                  <span className={`text-[1.25rem] font-bold ${layout === 'grid' ? 'absolute top-2 right-3' : layout === 'tiles' ? 'absolute top-0.5 right-1.5 text-[1rem]' : 'shrink-0'}`} aria-live="polite">
                    {st === 'ok' ? <span className="text-ok">✓</span> : <span className="text-danger">!</span>}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {state?.status === 'error' && <p role="alert" className="text-[1rem] font-semibold text-danger">{state.msg ?? 'Det gick inte att starta.'}</p>}
    </div>
  );
}
