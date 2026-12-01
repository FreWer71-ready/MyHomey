// Födelsedagar: BIRTHDAYS="Ulrika=11-23,Fredrik=03-14" (förnamn=MM-DD, kommaseparerade). Upprepas varje år.
export type Birthday = { name: string; month: number; day: number; /** Födelseår (valfritt): ger åldern i grattisrutan. */ year?: number };

const DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** Tolkar BIRTHDAYS. Ogiltiga poster hoppas över. */
export function parseBirthdays(raw: string | undefined): Birthday[] {
  return (raw ?? '').split(',').flatMap((e): Birthday[] => {
    const m = e.match(/^\s*([^=]+?)\s*=\s*(\d{1,2})-(\d{1,2})\s*$/);
    if (!m) return [];
    const month = Number(m[2]), day = Number(m[3]);
    return month >= 1 && month <= 12 && day >= 1 && day <= DAYS[month - 1] ? [{ name: m[1], month, day }] : [];
  });
}

/** Dagens födelsedagsbarn (flera kan fira samma dag) i tidszonen, standard Stockholm. 29 februari firas 28 februari under icke-skottår. */
export function birthdaysToday(list: Birthday[], now: Date = new Date(), tz = 'Europe/Stockholm'): Birthday[] {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(now).map((x) => [x.type, Number(x.value)]));
  return list.filter((b) => (b.month === p.month && b.day === p.day)
    || (b.month === 2 && b.day === 29 && !leap(p.year) && p.month === 2 && p.day === 28));
}

/** Namnen som en rad: "Ulrika", "Ulrika & Fredrik", "Ulrika, Fredrik & Molly". */
export function joinNames(names: string[]): string {
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}` : (names[0] ?? '');
}

/** Ålder som fylls i år (null utan födelseår eller orimligt år). */
export function ageThisYear(b: Birthday, now: Date = new Date(), tz = 'Europe/Stockholm'): number | null {
  const y = Number(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric' }).format(now));
  const age = b.year ? y - b.year : NaN;
  return Number.isFinite(age) && age > 0 && age < 130 ? age : null;
}

/** Inställningarnas födelsedagar ({ name, date: "MM-DD", year? }) som Birthday; ogiltiga hoppas över. */
export function fromSettings(list: { name: string; date: string; year?: number }[]): Birthday[] {
  return list.flatMap((b) => parseBirthdays(`${b.name}=${b.date}`).map((x) => (b.year ? { ...x, year: b.year } : x)));
}
