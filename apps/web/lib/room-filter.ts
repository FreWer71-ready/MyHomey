// Filter och sök för rumskorten på Styrning. Ren logik (testad), används av StyrningRooms.

export type RoomMode = 'alla' | 'tanda' | 'slackta';

export type RoomMeta = { id: string; name: string; lit: number; total: number };

/** Gemener (svenska regler); å, ä och ö hålls isär från a och o. */
const norm = (s: string) => s.toLocaleLowerCase('sv').trim();

/** Rum med minst en tänd lampa. */
export const isLit = (r: RoomMeta) => r.lit > 0;

/** Antal per läge, för siffrorna på filterknapparna. Rum utan lampor räknas bara under "alla". */
export function modeCounts(rooms: RoomMeta[]): Record<RoomMode, number> {
  return {
    alla: rooms.length,
    tanda: rooms.filter(isLit).length,
    slackta: rooms.filter((r) => r.total > 0 && !isLit(r)).length,
  };
}

/** Ordningen behålls; tända rum först när `litFirst`. Returnerar id:n i visningsordning. */
export function filterRooms(rooms: RoomMeta[], opts: { query?: string; mode?: RoomMode; litFirst?: boolean }): string[] {
  const q = norm(opts.query ?? '');
  const mode = opts.mode ?? 'alla';
  const hits = rooms.filter((r) => {
    if (q && !norm(r.name).includes(q)) return false;
    if (mode === 'tanda') return isLit(r);
    if (mode === 'slackta') return r.total > 0 && !isLit(r);
    return true;
  });
  const ordered = opts.litFirst ? [...hits.filter(isLit), ...hits.filter((r) => !isLit(r))] : hits;
  return ordered.map((r) => r.id);
}
