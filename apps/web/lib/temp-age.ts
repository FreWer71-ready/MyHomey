// Hur gammal en temperatur är i rumsrutorna på Styrning. Ren logik (testad).

/** Äldre än så här visas ingen temperatur i rutan. */
export const TILE_TEMP_MAX_H = 6;
/** Äldre än så här dämpas temperaturen och åldern visas ("· 3 h"). */
export const TILE_TEMP_DIM_H = 2;

export type TempAge = { show: boolean; dim: boolean; label: string | null };

/** `at` = när värdet senast ändrades (ISO). Saknas tidsstämpel visas värdet som färskt. */
export function tempAge(at: string | null | undefined, now: number): TempAge {
  const t = at ? Date.parse(at) : NaN;
  if (!Number.isFinite(t)) return { show: true, dim: false, label: null };
  const hours = Math.max(0, now - t) / 3_600_000;
  if (hours > TILE_TEMP_MAX_H) return { show: false, dim: false, label: null };
  const dim = hours >= TILE_TEMP_DIM_H;
  return { show: true, dim, label: dim ? `${Math.floor(hours)} h` : null };
}
