/** Vinkällarens flasklista (från Trandvine via wine-ingest): gruppering och text. Ren logik, testad. */
export const WINE_URL = 'https://wine.trand.se';
export type WineBottle = { id: string; name: string | null; producer: string | null; year: number | null; grapes: string[] | null; color: string; q: number; ready?: boolean; past?: boolean };

const COLORS: [string, string][] = [['red', 'Röda'], ['white', 'Vita'], ['sparkling', 'Bubbel'], ['rose', 'Rosé']];

/** Grupper i fast ordning (röda, vita, bubbel, rosé, övriga), sorterade på namn och årgång. Tomma grupper tas bort. */
export function wineGroups(bottles: WineBottle[]): { key: string; label: string; count: number; items: WineBottle[] }[] {
  const known = new Set(COLORS.map(([k]) => k));
  const groups = [...COLORS, ['other', 'Övriga'] as [string, string]].map(([key, label]) => {
    const items = bottles
      .filter((b) => (key === 'other' ? !known.has(b.color) : b.color === key))
      .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '', 'sv') || (a.year ?? 0) - (b.year ?? 0));
    return { key, label, count: items.reduce((n, b) => n + (b.q || 1), 0), items };
  });
  return groups.filter((g) => g.items.length > 0);
}

/** Andra raden: "2019 · Sangiovese, Merlot · Producent" (det som saknas hoppas över). */
export const wineLine = (b: WineBottle) => [b.year ? String(b.year) : null, b.grapes?.length ? b.grapes.join(', ') : null, b.producer].filter(Boolean).join(' · ');

export const wineLink = (id: string) => `${WINE_URL}/bottle/${encodeURIComponent(id)}`;
