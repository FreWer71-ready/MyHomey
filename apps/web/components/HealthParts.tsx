import Avatar3D from '@/components/Avatar3D';
import { arcPoint, fmtDay, fmtDelta, gaugeFraction, sv, spark, trend, type Pt } from '@/lib/health';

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
      {dot && <span aria-hidden="true" className="absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full h-dot"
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
    <section className="h-card flex flex-col gap-2.5" aria-label={label}>
      <h3 className="h-label">{label}</h3>
      <p className="h-num h-mid">{value}<span className="h-unit">{unit}</span></p>
      <div className="flex flex-wrap items-center gap-2"><Delta pts={pts} d={d} unit={unit} eps={eps} />{note && <span className="h-muted text-[0.8125rem] font-semibold">{note}</span>}</div>
      <Curve pts={pts} color={color} id={id} w={240} h={72} thin />
    </section>
  );
}

export const lastDay = (pts: Pt[]) => (pts.length ? fmtDay(pts[pts.length - 1].t) : '');
export const fmt1 = (v: number | null | undefined, d = 1) => (v == null ? null : sv(v, d));

/** Mätare: halvcirkel som visar var värdet ligger mellan periodens lägsta och högsta. Innehållet hamnar i mitten. */
export function Gauge({ value, min, max, id, children, lo, hi }: { value: number; min: number; max: number; id: string; children: React.ReactNode; lo: string; hi: string }) {
  const f = gaugeFraction(value, min, max);
  const k = arcPoint(f, 120, 120, 100);
  const arc = 'M20 120 A100 100 0 0 1 220 120';
  const ticks = Array.from({ length: 31 }, (_, i) => {
    const a = arcPoint(i / 30, 120, 120, 82), b = arcPoint(i / 30, 120, 120, i % 5 === 0 ? 74 : 78);
    return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="rgb(255 255 255 / 0.22)" strokeWidth={1} />;
  });
  return (
    <div className="relative mx-auto w-full max-w-[17rem]" style={{ aspectRatio: '240 / 150' }}>
      <svg viewBox="0 0 240 150" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
        <defs>
          <linearGradient id={`${id}-g`} gradientUnits="userSpaceOnUse" x1="20" y1="0" x2="220" y2="0">
            <stop offset="0%" stopColor="#FFB060" /><stop offset="100%" stopColor="#FF5A1F" />
          </linearGradient>
          <filter id={`${id}-b`} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="5" /></filter>
        </defs>
        {ticks}
        <path d={arc} fill="none" stroke="rgb(255 255 255 / 0.1)" strokeWidth={10} strokeLinecap="round" />
        <path d={arc} pathLength={1} strokeDasharray={`${Math.max(f, 0.001)} 2`} fill="none" stroke="#FF7A1A" strokeWidth={12} strokeLinecap="round" opacity={0.55} filter={`url(#${id}-b)`} />
        <path d={arc} pathLength={1} strokeDasharray={`${Math.max(f, 0.001)} 2`} fill="none" stroke={`url(#${id}-g)`} strokeWidth={10} strokeLinecap="round" />
        <circle cx={k.x} cy={k.y} r={9} fill="#FFF3E6" stroke="#FF7A1A" strokeWidth={4} />
        <text x="20" y="144" fontSize="11" fontWeight="600" fill="#A99D91" textAnchor="middle">{lo}</text>
        <text x="220" y="144" fontSize="11" fontWeight="600" fill="#A99D91" textAnchor="middle">{hi}</text>
      </svg>
      <div className="absolute inset-x-0 bottom-[16%] flex flex-col items-center">{children}</div>
    </div>
  );
}

export type HudItem = { key: string; label: string; value: string; unit: string; sub?: string; side: 'l' | 'r'; y: number; hx: number; hy: number };

// Kroppen byggs av enkla former. Armar och ben är tjocka linjer med runda ändar. Samma former ritas två gånger:
// först som kontur (något tjockare), sedan som fyllning, så att armar och bål smälter ihop till en silhuett.
const LIMBS: { d: string; w: number }[] = [
  { d: 'M148 114 L128 192', w: 26 }, { d: 'M128 192 L118 268', w: 20 },
  { d: 'M272 114 L292 192', w: 26 }, { d: 'M292 192 L302 268', w: 20 },
  { d: 'M182 262 L178 370', w: 40 }, { d: 'M178 370 L176 478', w: 28 },
  { d: 'M238 262 L242 370', w: 40 }, { d: 'M242 370 L244 478', w: 28 },
];
const TORSO = 'M152 106 C170 98 250 98 268 106 C274 130 266 170 256 200 C252 216 252 236 258 262 L162 262 C168 236 168 216 164 200 C154 170 146 130 152 106 Z';
function Shapes({ paint, grow = 0 }: { paint: string; grow?: number }) {
  return (
    <g stroke={paint} fill={paint} strokeLinecap="round" strokeLinejoin="round">
      <ellipse cx="210" cy="52" rx={24 + grow / 2} ry={30 + grow / 2} stroke="none" />
      <rect x={198 - grow / 2} y="78" width={24 + grow} height="34" rx="6" stroke="none" />
      <path d={TORSO} strokeWidth={grow} />
      {LIMBS.map((l, i) => <path key={i} d={l.d} fill="none" strokeWidth={l.w + grow} />)}
      <ellipse cx="172" cy="494" rx={17 + grow / 2} ry={9 + grow / 2} stroke="none" />
      <ellipse cx="248" cy="494" rx={17 + grow / 2} ry={9 + grow / 2} stroke="none" />
    </g>
  );
}

/** Kroppen i mitten med pulserande mätpunkter, streck ut till nyckeltalen på sidorna. Rutor utan data utelämnas av anroparen. */
export function BodyHud({ items }: { items: HudItem[] }) {
  return (
    <div className="h-hud-wrap">
    <div className="h-hud" role="group" aria-label="Kroppen">
      <svg viewBox="0 0 420 520" className="absolute inset-0 size-full" aria-hidden="true">
        <defs>
          <linearGradient id="hb-fill" gradientUnits="userSpaceOnUse" x1="0" y1="20" x2="0" y2="510">
            <stop offset="0%" stopColor="#3A1D0A" /><stop offset="100%" stopColor="#130A05" />
          </linearGradient>
          <pattern id="hb-scan" width="8" height="6" patternUnits="userSpaceOnUse"><rect width="8" height="1" fill="#FF8A2B" opacity="0.22" /></pattern>
          <radialGradient id="hb-glow" cx="50%" cy="50%" r="50%"><stop offset="0%" stopColor="#FF7A1A" stopOpacity="0.28" /><stop offset="100%" stopColor="#FF7A1A" stopOpacity="0" /></radialGradient>
          <linearGradient id="hb-shine" gradientUnits="userSpaceOnUse" x1="0" y1="20" x2="0" y2="300">
            <stop offset="0%" stopColor="#FFB878" stopOpacity="0.35" /><stop offset="100%" stopColor="#FFB878" stopOpacity="0" />
          </linearGradient>
          <mask id="hb-mask"><Shapes paint="#fff" /></mask>
          <filter id="hb-blur" x="-20%" y="-10%" width="140%" height="120%"><feGaussianBlur stdDeviation="9" /></filter>
        </defs>
        <ellipse cx="210" cy="270" rx="200" ry="250" fill="url(#hb-glow)" />
        <g className="h-flat">
        {/* Plattan under fötterna */}
        <ellipse cx="210" cy="506" rx="124" ry="13" fill="none" stroke="#FF8A2B" strokeOpacity="0.5" />
        <ellipse cx="210" cy="506" rx="90" ry="9" fill="none" stroke="#FF8A2B" strokeOpacity="0.3" strokeDasharray="3 5" />
        {/* Sken runt kroppen */}
        <g filter="url(#hb-blur)" opacity="0.7"><Shapes paint="#FF7A1A" grow={4} /></g>
        <Shapes paint="#FF8A2B" grow={3} />
        <Shapes paint="url(#hb-fill)" />
        <g mask="url(#hb-mask)">
          <rect width="420" height="520" fill="url(#hb-scan)" />
          <rect width="420" height="300" fill="url(#hb-shine)" />
        </g>
        {items.map((it) => {
          const ex = it.side === 'l' ? 114 : 306;
          return (
            <g key={it.key}>
              <path d={`M${ex} ${it.y} L${it.hx} ${it.hy}`} stroke="#FF8A2B" strokeOpacity="0.55" strokeDasharray="3 4" fill="none" />
              <circle cx={it.hx} cy={it.hy} r="4" fill="#FF8A2B" className="h-ping" />
              <circle cx={it.hx} cy={it.hy} r="4" fill="#FFE3C7" stroke="#FF7A1A" strokeWidth="2" />
            </g>
          );
        })}
        </g>
      </svg>
      {items.map((it) => (
        <div key={it.key} className={`h-hud-chip ${it.side === 'r' ? 'r' : ''}`}
          style={{ top: `${(it.y / 520) * 100}%`, ...(it.side === 'l' ? { left: 0 } : {}) }}>
          <p className="h-label" style={{ fontSize: '0.6875rem', letterSpacing: '0.08em' }}>{it.label}</p>
          <p className="h-num">{it.value}<span className="h-unit">{it.unit}</span></p>
          {it.sub && <p className="h-muted text-[0.75rem] font-semibold leading-tight">{it.sub}</p>}
        </div>
      ))}
    </div>
    <Avatar3D />
    </div>
  );
}
