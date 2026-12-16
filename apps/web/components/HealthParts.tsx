import { fmtDay, fmtDelta, sv, spark, trend, type Pt } from '@/lib/health';

// Byggstenar för hälsosidan (/halsa): kurva, förändringsbricka och nyckeltalsruta. Serverkomponenter, rena SVG/HTML.

/** Kurva med tonad yta. `color` är CSS-färg; `dom` = gemensam skala när flera kurvor ligger i samma ruta. */
export function Curve({ pts, color, id, w = 600, h = 200, thin = false, dot = true, dom }: {
  pts: Pt[]; color: string; id: string; w?: number; h?: number; thin?: boolean; dot?: boolean; dom?: Parameters<typeof spark>[4];
}) {
  const s = spark(pts, w, h, 8, dom);
  if (!s) return null;
  return (
    <div className="relative w-full" style={{ aspectRatio: `${w} / ${h}` }}>
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.28} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        {!thin && <path d={s.area} fill={`url(#${id})`} />}
        <path d={s.line} fill="none" stroke={color} strokeWidth={thin ? 2.5 : 4} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {dot && <span aria-hidden="true" className="absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white"
        style={{ left: `${(s.last.x / w) * 100}%`, top: `${(s.last.y / h) * 100}%`, background: color }} />}
    </div>
  );
}

/** Förändring över perioden som en bricka: "↓ −1,2 kg". Neutral färg, ingen värdering. */
export function Delta({ pts, d = 1, unit = '', eps = 0, label }: { pts: Pt[]; d?: number; unit?: string; eps?: number; label?: string }) {
  const t = trend(pts, eps);
  if (!t) return null;
  const arrow = t.dir === 'up' ? '↑' : t.dir === 'down' ? '↓' : '→';
  return (
    <span className={`h-chip ${t.dir === 'flat' ? 'flat' : ''}`}>
      <span aria-hidden="true">{arrow}</span>
      {t.dir === 'flat' ? 'Oförändrat' : fmtDelta(t.delta, d, unit)}
      {label && <span className="h-muted font-semibold"> {label}</span>}
    </span>
  );
}

/** Nyckeltalsruta: etikett, stort tal med enhet, förändring och liten kurva. */
export function Kpi({ label, value, unit, pts, color, id, d = 1, eps = 0, note }: {
  label: string; value: string | null; unit: string; pts: Pt[]; color: string; id: string; d?: number; eps?: number; note?: string;
}) {
  if (value === null) return null;
  return (
    <section className="h-card flex flex-col gap-3" aria-label={label}>
      <h3 className="h-label">{label}</h3>
      <p className="h-num h-big">{value}<span className="h-unit">{unit}</span></p>
      <div className="flex flex-wrap items-center gap-2"><Delta pts={pts} d={d} unit={unit} eps={eps} />{note && <span className="h-muted text-[0.8125rem] font-semibold">{note}</span>}</div>
      <Curve pts={pts} color={color} id={id} w={240} h={72} thin />
    </section>
  );
}

export const lastDay = (pts: Pt[]) => (pts.length ? fmtDay(pts[pts.length - 1].t) : '');
export const fmt1 = (v: number | null | undefined, d = 1) => (v == null ? null : sv(v, d));
