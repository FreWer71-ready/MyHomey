import { SECTIONS, type Section } from './briefing.ts';
// Inställningar per hushåll (sidan Inställningar, tabellen `settings`). Ren logik, klientsäker.
// Det som inte är satt här faller tillbaka på Vercel-variablerna, som förut.

export const COLOR_SCHEMES = { skymning: 'Nordisk natt (färgplattor)', lugn: 'Skymning, lugn (en grundfärg)', neutral: 'Neutral (grå kort)', neon: 'Neon (futuristisk)' } as const;
export type ColorScheme = keyof typeof COLOR_SCHEMES;

export type Settings = {
  /** Snabbval på Hem: knapparnas namn i ordning (tom/saknas = automatiskt urval). */
  quick?: string[];
  /** Namnsdag under klockan. */
  nameDays?: boolean;
  colors?: ColorScheme;
  /** Förnamn som visas i närvaron (saknas = alla). */
  people?: string[];
  /** Namnet i hälsningen ("Hej, …"); tom text = ingen hälsning. */
  greetName?: string;
  /** Elpris på Hem (kortet eller raden med fast pris). */
  elpris?: boolean;
  /** Fast elpris i öre/kWh inkl. moms för jämförelsen; 0 = ingen jämförelse. */
  fixedPriceOre?: number;
  /** "För ett år sedan" i Ute-kortet. */
  yearAgo?: boolean;
  /** Vägläget (väg 56/E18) på Hem och Pendling. Saknas: bara för hushåll som pendlar med bil (COMMUTE=road). */
  road?: boolean;
  /** Knappen Läs upp rapport. */
  briefing?: boolean;
  /** Vilka delar rapporten läser upp (saknas = automatiskt: alla utom hälsa; tom = inga). Går före BRIEFING. */
  briefingSections?: Section[];
  /** Knapparna Ringa mobilen. */
  ping?: boolean;
  /** Födelsedagar att fira (går före BIRTHDAYS): förnamn, "MM-DD" och valfritt födelseår. */
  birthdays?: { name: string; date: string; year?: number }[];
  /** Vilka som har en Ringa-knapp (förnamn; saknas = alla med mobil kopplad). */
  pingPeople?: string[];
  /** Mobiler tillagda här (förnamn + hemlig ntfy-kanal), utöver NTFY_TOPICS i Vercel. */
  phones?: { name: string; topic: string }[];
  /** Mobiler i NTFY_TOPICS som tagits bort på Inställningar (förnamn); variabeln i Vercel rörs inte. */
  hiddenPhones?: string[];
  /** Knapparna på rumskorten på Styrning (zon-id → högst tre). Saknas = Ljust, Mys, Släck. */
  roomButtons?: Record<string, RoomButton[]>;
  /** Spotify-kortet på Styrning. */
  spotify?: boolean;
  /** Vatten- och fettfyllningen i kroppen på Hälsa (saknas = på). */
  bodyFill?: boolean;
  /** Sidor som är avstängda i menyn (adresser, t.ex. "/energi"). Saknas = alla sidor på. */
  hiddenPages?: string[];
};

/** Sidorna i menyn. Låsta sidor kan inte stängas av (Styrning behövs för att nå Inställningar på mobilen). */
export const PAGES: { href: string; label: string; locked?: string }[] = [
  { href: '/', label: 'Hem', locked: 'Startsidan är alltid på.' },
  { href: '/favoriter', label: 'Styrning', locked: 'Alltid på: på mobilen når du Inställningar härifrån.' },
  { href: '/energi', label: 'Energi' },
  { href: '/pendling', label: 'Pendling' },
  { href: '/kalender', label: 'Kalender' },
  { href: '/historik', label: 'Historik' },
  { href: '/halsa', label: 'Hälsa' },
  { href: '/larm', label: 'Larm' },
];
const HIDEABLE = new Set(PAGES.filter((p) => !p.locked).map((p) => p.href));
/** Sant om sidan är på i menyn. */
export const pageOn = (hidden: string[] | undefined, href: string) => !hidden?.includes(href);

export const TOPIC_RE = /^[\w-]{12,64}$/;

/** Rumsscener (samma som Ljust/Mys/Släck och hela huset-knapparna). */
export const ROOM_SCENES = { ljust: 'Ljust', mys: 'Mys', slack: 'Släck', stad: 'Städ', varmt: 'Varmt ljus' } as const;
/** En knapp på rumskortet: en rumsscen, eller ett mood, flöde eller Hue-scen. */
export type RoomButton =
  | { kind: 'scene'; scene: keyof typeof ROOM_SCENES }
  | { kind: 'mood' | 'flow' | 'hue'; id: string; name: string; advanced?: boolean; dynamic?: boolean };
export const ROOM_BUTTONS = 3;
export const DEFAULT_ROOM_BUTTONS: RoomButton[] = [{ kind: 'scene', scene: 'ljust' }, { kind: 'scene', scene: 'mys' }, { kind: 'scene', scene: 'slack' }];
export const roomButtonKey = (b: RoomButton) => (b.kind === 'scene' ? `scene:${b.scene}` : `${b.kind}:${b.id}`);
export const roomButtonName = (b: RoomButton) => (b.kind === 'scene' ? ROOM_SCENES[b.scene] : b.name);

function roomButton(v: unknown): RoomButton | null {
  const o = v as Record<string, unknown>;
  if (!o || typeof o !== 'object') return null;
  if (o.kind === 'scene') return typeof o.scene === 'string' && o.scene in ROOM_SCENES ? { kind: 'scene', scene: o.scene as keyof typeof ROOM_SCENES } : null;
  if ((o.kind === 'mood' || o.kind === 'flow' || o.kind === 'hue') && typeof o.id === 'string' && /^[\w-]{1,64}$/.test(o.id)) {
    const name = str(o.name, 40);
    return name ? { kind: o.kind, id: o.id, name, ...(o.advanced === true ? { advanced: true } : {}), ...(o.dynamic === true ? { dynamic: true } : {}) } : null;
  }
  return null;
}

export const MAX_QUICK = 8;
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined);
const bool = (v: unknown) => (typeof v === 'boolean' ? v : undefined);
const names = (v: unknown, max: number) => (Array.isArray(v)
  ? [...new Set(v.flatMap((x) => (typeof x === 'string' && x.trim() ? [x.trim().slice(0, 60)] : [])))].slice(0, max)
  : undefined);

/** Bara giltiga fält (okända och felaktiga värden tas bort). */
export function parseSettings(raw: unknown): Settings {
  const x = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const fixed = typeof x.fixedPriceOre === 'number' && Number.isFinite(x.fixedPriceOre) ? Math.min(1000, Math.max(0, Math.round(x.fixedPriceOre))) : undefined;
  const s: Settings = {
    quick: names(x.quick, MAX_QUICK),
    nameDays: bool(x.nameDays),
    colors: typeof x.colors === 'string' && x.colors in COLOR_SCHEMES ? (x.colors as ColorScheme) : undefined,
    people: names(x.people, 30),
    greetName: str(x.greetName, 30),
    elpris: bool(x.elpris),
    fixedPriceOre: fixed,
    yearAgo: bool(x.yearAgo),
    road: bool(x.road),
    briefing: bool(x.briefing),
    briefingSections: Array.isArray(x.briefingSections) ? SECTIONS.filter((k) => (x.briefingSections as unknown[]).includes(k)) : undefined,
    ping: bool(x.ping),
    birthdays: Array.isArray(x.birthdays) ? x.birthdays.flatMap((b) => {
      const o = b as Record<string, unknown>;
      const name = str(o?.name, 30), date = typeof o?.date === 'string' && /^\d{2}-\d{2}$/.test(o.date) ? o.date : null;
      const year = typeof o?.year === 'number' && Number.isInteger(o.year) && o.year > 1900 && o.year < 2200 ? o.year : undefined;
      return name && date ? [{ name, date, ...(year ? { year } : {}) }] : [];
    }).slice(0, 40) : undefined,
    pingPeople: names(x.pingPeople, 20),
    phones: Array.isArray(x.phones) ? x.phones.flatMap((p) => {
      const o = p as Record<string, unknown>;
      const name = str(o?.name, 30), topic = typeof o?.topic === 'string' && TOPIC_RE.test(o.topic) ? o.topic : null;
      return name && topic ? [{ name, topic }] : [];
    }).slice(0, 10) : undefined,
    hiddenPhones: names(x.hiddenPhones, 20),
    roomButtons: x.roomButtons && typeof x.roomButtons === 'object' && !Array.isArray(x.roomButtons)
      ? Object.fromEntries(Object.entries(x.roomButtons as Record<string, unknown>).slice(0, 60).flatMap(([zone, list]) =>
        (/^[\w-]{1,64}$/.test(zone) && Array.isArray(list) ? [[zone, list.map(roomButton).filter((b): b is RoomButton => !!b).slice(0, ROOM_BUTTONS)]] : [])))
      : undefined,
    spotify: bool(x.spotify),
    bodyFill: bool(x.bodyFill),
    hiddenPages: Array.isArray(x.hiddenPages) ? (() => { const h = [...new Set(x.hiddenPages.filter((v): v is string => typeof v === 'string' && HIDEABLE.has(v)))]; return h.length ? h : undefined; })() : undefined,
  };
  return Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined)) as Settings;
}

/** Valda snabbval i vald ordning bland de knappar som finns (namn som inte längre finns hoppas över). */
export function pickQuick<T extends { name: string }>(all: T[], chosen: string[] | undefined): T[] | null {
  if (!chosen?.length) return null;
  const by = new Map(all.map((a) => [a.name.trim().toLowerCase(), a]));
  return chosen.flatMap((n) => by.get(n.trim().toLowerCase()) ?? []);
}

/** Visa personen i närvaron? (förnamn, skiftlägesokänsligt; saknas listan visas alla). */
export const showPerson = (name: string, people: string[] | undefined) =>
  !people || people.map((p) => p.toLowerCase()).includes(name.split(/\s+/)[0].toLowerCase());
