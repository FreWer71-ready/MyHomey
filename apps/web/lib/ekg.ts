import type { Pt } from './health.ts';

// EKG-remsan på /halsa: flera dygnsmått i ett gemensamt diagram. Varje mått skalas för sig (0–1 mellan eget min och max).

/** Bredden i diagrammets enheter (viewBox) och marginalen i varje ände (luckan mellan två varv). */
export const EKG_W = 1000;
export const EKG_PAD = 36;

/** Tidsintervall som alla mått delar. */
export function ekgRange(all: Pt[][]): { t0: number; t1: number } | null {
  let t0 = Infinity, t1 = -Infinity;
  for (const pts of all) for (const p of pts) { if (p.t < t0) t0 = p.t; if (p.t > t1) t1 = p.t; }
  return t1 > t0 ? { t0, t1 } : null;
}

/** x i diagrammets enheter för en tidpunkt. */
export const ekgX = (t: number, r: { t0: number; t1: number }) => EKG_PAD + ((t - r.t0) / (r.t1 - r.t0)) * (EKG_W - 2 * EKG_PAD);
/** Tidpunkt för ett x (begränsat till diagrammet). */
export function ekgT(x: number, r: { t0: number; t1: number }) {
  const f = Math.min(1, Math.max(0, (x - EKG_PAD) / (EKG_W - 2 * EKG_PAD)));
  return r.t0 + f * (r.t1 - r.t0);
}

/** Linje (SVG-path) för ett mått, skalat 0–1 mellan eget min och max; h = höjd, m = marginal upp/ned. Platt mått läggs mitt i. */
export function ekgPath(pts: Pt[], r: { t0: number; t1: number }, h: number, m: number): string {
  if (pts.length === 0) return '';
  let lo = Infinity, hi = -Infinity;
  for (const p of pts) { if (p.v < lo) lo = p.v; if (p.v > hi) hi = p.v; }
  const y = (v: number) => (hi === lo ? h / 2 : m + (1 - (v - lo) / (hi - lo)) * (h - 2 * m));
  return pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${ekgX(p.t, r).toFixed(1)} ${y(p.v).toFixed(1)}`).join('');
}

/** Värdet närmast en tidpunkt, men högst `maxGap` ms bort (annars saknas värde den dagen). */
export function valueAt(pts: Pt[], t: number, maxGap = 1.5 * 86_400_000): number | null {
  let best: Pt | null = null;
  for (const p of pts) if (best === null || Math.abs(p.t - t) < Math.abs(best.t - t)) best = p;
  return best && Math.abs(best.t - t) <= maxGap ? best.v : null;
}
