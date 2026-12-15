// Rumsreglage på Styrning (Homey): räknar ut läge och mål ur lamporna. Ren logik (testad), används av RoomDimTile.

export type DimLight = { id: string; on: boolean; dim: number | null; canDim: boolean };

export type RoomDimState = {
  /** Minst en lampa är tänd. */
  on: boolean;
  /** Ljusstyrka 1–100: snittet av tända lampor med dimmer, annars 100. */
  level: number;
  lit: number;
  total: number;
};

export function roomDimState(lights: DimLight[]): RoomDimState {
  const lit = lights.filter((l) => l.on);
  const dims = lit.filter((l) => l.canDim && l.dim != null).map((l) => l.dim as number);
  const avg = dims.length ? dims.reduce((a, b) => a + b, 0) / dims.length : 100;
  return { on: lit.length > 0, level: Math.min(100, Math.max(1, Math.round(avg))), lit: lit.length, total: lights.length };
}

/**
 * Vilka lampor ett ljusstyrkekommando ska skickas till: bara lampor med dimmer, och bara de som är tända
 * (en släckt lampa ska inte tändas av reglaget), såvida inte rummet nyss tänts från reglaget (`allOn`).
 */
export function dimTargets(lights: DimLight[], allOn = false): string[] {
  return lights.filter((l) => l.canDim && (allOn || l.on)).map((l) => l.id);
}

/** Text vid reglaget: "Av", "72 %" eller "2/5 · 72 %" när bara en del av lamporna är tända (`short`: alltid bara procent). */
export function dimLabel(s: RoomDimState, short = false): string {
  if (!s.on) return 'Av';
  return s.lit < s.total && !short ? `${s.lit}/${s.total} · ${s.level} %` : `${s.level} %`;
}
