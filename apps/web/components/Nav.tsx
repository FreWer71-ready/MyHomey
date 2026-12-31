'use client';
import Link, { useLinkStatus } from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { FullscreenButton } from './FullscreenButton';
import { ModeButton } from './ModeButton';
import { LegendButton } from './LegendButton';
import { RefreshButton } from './RefreshButton';
import { Icon, type IconName } from './Icon';
import { APP_VERSION } from '@/lib/version';
import { pageOn } from '@/lib/settings';

const ITEMS: { href: string; label: string; icon: IconName; ready: boolean }[] = [
  { href: '/', label: 'Hem', icon: 'home', ready: true },
  { href: '/favoriter', label: 'Styrning', icon: 'star', ready: true },
  { href: '/energi', label: 'Energi', icon: 'bolt', ready: true },
  { href: '/pendling', label: 'Pendling', icon: 'train', ready: true },
  { href: '/kalender', label: 'Kalender', icon: 'calendar', ready: true },
  { href: '/historik', label: 'Historik', icon: 'chart', ready: true },
  { href: '/halsa', label: 'Hälsa', icon: 'heart', ready: true },
  { href: '/larm', label: 'Larm', icon: 'bell', ready: true },
];

/** Fliken man tryckt på markeras direkt, medan sidan hämtas (V2.29.0). */
function Pressed() {
  const { pending } = useLinkStatus();
  return pending ? <span aria-hidden="true" className="nav-pending pointer-events-none absolute inset-0 rounded-[0.875rem] bg-white/[0.14]" /> : null;
}

const SEEN = 'seenAlarms';

/** Sant om något larm inte setts; besök på Larm markerar allt som sett. */
function useNewAlarms(alarms: string[], onLarm: boolean) {
  const [fresh, setFresh] = useState(false);
  const key = alarms.join('|');
  useEffect(() => {
    try {
      if (onLarm) {
        localStorage.setItem(SEEN, JSON.stringify(alarms));
        setFresh(false);
      } else {
        const seen = new Set<string>(JSON.parse(localStorage.getItem(SEEN) ?? '[]'));
        setFresh(alarms.some((a) => !seen.has(a)));
      }
    } catch {
      setFresh(alarms.length > 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, onLarm]);
  return fresh;
}

export function Nav({ alarms = [], calendar = false, health = false, hidden }: { alarms?: string[]; calendar?: boolean; health?: boolean; hidden?: string[] }) {
  const path = usePathname();
  // Sidan börjar hämtas när fingret nuddar fliken eller muspekaren är över den, inte först när trycket släpps.
  const [intent, setIntent] = useState<string | null>(null);
  const fresh = useNewAlarms(alarms, path.startsWith('/larm'));
  const active = (href: string) => (href === '/' ? path === '/' : path.startsWith(href) || (href === '/favoriter' && path.startsWith('/rum')));
  return (
    <nav
      aria-label="Huvudmeny"
      className={`fixed inset-x-0 bottom-0 z-20 flex gap-1 border-t border-line bg-ground p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:sticky md:top-0 md:h-dvh md:w-16 md:shrink-0 md:flex-col md:gap-1 md:overflow-y-auto md:border-t-0 md:border-r md:bg-transparent md:px-2 md:py-4`}
    >
      {/* Mobil: versionsnumret smått under menyraden, centrerat (i hörnet klipptes det av iPhonens rundade skärm). */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 text-center text-[0.5625rem] leading-none font-semibold tracking-wide text-mute md:hidden"
        style={{ bottom: 'max(1px, calc(env(safe-area-inset-bottom) - 13px))' }}>{APP_VERSION}</span>
      {/* Versionsnummer, diskret ovanför huset i sidomenyn. */}
      <span title={`Version ${APP_VERSION.replace(/^V/, '')}`} className="hidden pt-1 pb-0.5 text-center text-[0.625rem] leading-tight font-semibold tracking-wide text-mute md:block">
        {APP_VERSION}
      </span>
      {ITEMS.filter((it) => pageOn(hidden, it.href) || path.startsWith(it.href)) // sidor som stängts av på Inställningar (öppen sida visas ändå)
        .filter((it) => it.href !== '/pendling' || process.env.NEXT_PUBLIC_COMMUTE !== 'off')
        .filter((it) => it.href !== '/kalender' || calendar) // bara när en kalender är kopplad
        .filter((it) => it.href !== '/halsa' || health || path.startsWith('/halsa')) // bara när det finns hälsodata
        // Bara väg (utan tåg): sidan heter Trafik.
        .map((it) => (it.href === '/pendling' && process.env.NEXT_PUBLIC_COMMUTE === 'road' ? { ...it, label: 'Trafik', icon: 'road' as IconName } : it))
        .map((it) =>
        it.ready ? (
          <Link
            key={it.href}
            href={it.href}
            aria-current={active(it.href) ? 'page' : undefined}
            title={it.label}
            prefetch={intent === it.href && !active(it.href) ? true : null}
            onPointerDown={() => setIntent(it.href)}
            onPointerEnter={(e) => { if (e.pointerType === 'mouse') setIntent(it.href); }}
            className={`relative flex min-w-0 flex-1 flex-col items-center gap-1 rounded-[0.875rem] py-2.5 text-[0.625rem] min-[420px]:text-[0.75rem] md:flex-none ${
 active(it.href) ? 'bg-card font-bold text-fg' : 'text-dim'
 }`}
          >
            <Pressed />
            {it.href === '/larm' && fresh ? (
              <span className="relative">
                <Icon name="bellAlert" size={24} />
                <span className="absolute -top-0.5 -right-1 size-2.5 animate-ping rounded-full bg-danger" />
                <span className="absolute -top-0.5 -right-1 size-2.5 rounded-full bg-danger" />
              </span>
            ) : (
              <Icon name={it.icon} size={24} />
            )}
            <span className={`md:sr-only big:max-md:sr-only ${it.href === '/larm' && fresh ? 'text-danger' : ''}`}>{it.label}</span>
            {it.href === '/larm' && fresh && <span className="sr-only">, nya larm</span>}
          </Link>
        ) : (
          <span
            key={it.href}
            title="Kommer snart"
            className="flex flex-1 flex-col items-center gap-1 rounded-[1.125rem] py-2.5 text-[0.75rem] font-bold text-mute md:flex-none"
          >
            <Icon name={it.icon} size={24} />
            {it.label}
          </span>
        ),
      )}
      {/* Bara på dator (sidomenyn); på mobilen tog den annars plats till höger så att bottenraden inte var centrerad. */}
      <div className="hidden md:mt-auto md:flex md:flex-col md:gap-1">
        <span className="hidden md:block">
          <LegendButton />
        </span>
        {/* Inställningar (på mobilen nås de från Styrning). */}
        <Link href="/installningar" aria-label="Inställningar" title="Inställningar" className="hidden flex-col items-center gap-1 rounded-[1.125rem] py-2.5 text-dim md:flex">
          <Icon name="gear" size={24} />
        </Link>
        {/* Mobil: ingen Uppdatera-knapp i bottenmenyn, dra ned överst på sidan i stället (PullToRefresh). */}
        <span className="hidden md:contents"><RefreshButton /></span>
        <span className="hidden md:block">
          <ModeButton />
          <FullscreenButton />
        </span>
      </div>
    </nav>
  );
}
