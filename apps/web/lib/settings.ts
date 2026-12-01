// Inställningar per hushåll (sidan Inställningar, tabellen `settings`). Ren logik, klientsäker.
// Det som inte är satt här faller tillbaka på Vercel-variablerna, som förut.

export const COLOR_SCHEMES = { skymning: 'Nordisk natt (färgplattor)', neutral: 'Neutral (grå kort)' } as const;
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
  /** Knappen Läs upp rapport. */
  briefing?: boolean;
  /** Knapparna Ringa mobilen. */
  ping?: boolean;
  /** Födelsedagar att fira (går före BIRTHDAYS): förnamn, "MM-DD" och valfritt födelseår. */
  birthdays?: { name: string; date: string; year?: number }[];
  /** Vilka som har en Ringa-knapp (förnamn; saknas = alla med mobil kopplad). */
  pingPeople?: string[];
  /** Mobiler tillagda här (förnamn + hemlig ntfy-kanal), utöver NTFY_TOPICS i Vercel. */
  phones?: { name: string; topic: string }[];
};

export const TOPIC_RE = /^[\w-]{12,64}$/;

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
    briefing: bool(x.briefing),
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
