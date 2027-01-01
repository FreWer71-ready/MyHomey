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

/** Dygnet som skrivhuvudet senast har passerat vid andelen `p` (0–1) av svepet. */
export function headDay(p: number, r: { t0: number; t1: number }): number {
  const day = 86_400_000;
  return r.t0 + Math.floor((ekgT(p * EKG_W, r) - r.t0) / day + 0.05) * day;
}

/** Senast uppmätta värdet vid en tidpunkt, som en monitor som håller kvar siffran. `old` = mätt mer än 1,5 dygn tidigare. */
export function heldAt(pts: Pt[], t: number): { v: number; old: boolean } | null {
  let best: Pt | null = null;
  for (const p of pts) if (p.t <= t + 12 * 3_600_000 - 1 && (best === null || p.t > best.t)) best = p;
  return best ? { v: best.v, old: t - best.t > 1.5 * 86_400_000 } : null;
}

// ---------- Monitorläget (V2.21.0): kanaler, mjuka kurvor och EKG-slag ----------

/** Skala 0–1 mellan måttets eget lägsta och högsta värde; platt mått ger 0,5. */
export function norm(pts: Pt[]): (v: number) => number {
  let lo = Infinity, hi = -Infinity;
  for (const p of pts) { if (p.v < lo) lo = p.v; if (p.v > hi) hi = p.v; }
  return (v: number) => (hi === lo ? 0.5 : (v - lo) / (hi - lo));
}

/** Mjuk kurva (Catmull–Rom som kubiska Bézier-kurvor) för ett mått i en kanal med höjden h och marginalen m. */
export function smoothPath(pts: Pt[], r: { t0: number; t1: number }, h: number, m: number): string {
  if (pts.length === 0) return '';
  const n = norm(pts);
  const P = pts.map((p) => [ekgX(p.t, r), m + (1 - n(p.v)) * (h - 2 * m)] as const);
  if (P.length === 1) return `M${P[0][0].toFixed(1)} ${P[0][1].toFixed(1)}`;
  let d = `M${P[0][0].toFixed(1)} ${P[0][1].toFixed(1)}`;
  for (let i = 0; i < P.length - 1; i++) {
    const [p0, p1, p2, p3] = [P[Math.max(0, i - 1)], P[i], P[i + 1], P[Math.min(P.length - 1, i + 2)]];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

/**
 * EKG-slag (P-våg, QRS, T-våg) per dygnsvärde på en gemensam baslinje: R-toppens höjd är värdet (eget min/max, minst 20 %),
 * så kurvan ser ut som en riktig EKG men är fortfarande data. Slagen blir smalare när värdena ligger tätt.
 */
export function ecgPath(pts: Pt[], r: { t0: number; t1: number }, h: number): { d: string; base: number; peaks: number[] } {
  const base = h * 0.7, ampMax = h * 0.62;
  if (pts.length === 0) return { d: '', base, peaks: [] };
  const n = norm(pts);
  const xs = pts.map((p) => ekgX(p.t, r));
  const gap = xs.length > 1 ? Math.min(...xs.slice(1).map((x, i) => x - xs[i])) : EKG_W;
  const w = Math.max(4, Math.min(30, gap * 0.3)); // smalt slag: baslinjen syns mellan slagen
  const f = (v: number) => v.toFixed(1);
  let d = `M${f(EKG_PAD / 2)} ${f(base)}`;
  const peaks: number[] = [];
  pts.forEach((p, i) => {
    const x = xs[i], A = ampMax * (0.2 + 0.8 * n(p.v));
    peaks.push(base - A);
    d += `L${f(x - w)} ${f(base)}Q${f(x - 0.75 * w)} ${f(base - 0.14 * A)} ${f(x - 0.5 * w)} ${f(base)}L${f(x - 0.14 * w)} ${f(base)}`
      + `L${f(x - 0.07 * w)} ${f(base + 0.1 * A)}L${f(x)} ${f(base - A)}L${f(x + 0.09 * w)} ${f(base + 0.26 * A)}L${f(x + 0.18 * w)} ${f(base)}`
      + `Q${f(x + 0.55 * w)} ${f(base - 0.24 * A)} ${f(x + w)} ${f(base)}`;
  });
  d += `L${f(EKG_W - EKG_PAD / 2)} ${f(base)}`;
  return { d, base, peaks };
}

/** Sekunder per hjärtslag för en puls (35–180 slag/min, 60 om pulsen saknas). */
export const beatSec = (bpm: number | null | undefined) => 60 / Math.min(180, Math.max(35, bpm ?? 60));

/** Pulsmått som ritas som EKG-slag; övriga mått som mjuka kurvor. */
export const HEART_KEYS = ['hr_avg', 'resting_hr', 'hr_max', 'walking_hr'];

/** Högsta antalet kanaler samtidigt. */
export const MAX_LANES = 5;

/** Slår på/av ett mått i kanalerna: högst `max` åt gången (det äldsta valet släpps), minst ett. */
export function toggleLane(on: string[], key: string, max = MAX_LANES): string[] {
  if (on.includes(key)) return on.length > 1 ? on.filter((k) => k !== key) : on;
  const next = [...on, key];
  return next.length > max ? next.slice(next.length - max) : next;
}
