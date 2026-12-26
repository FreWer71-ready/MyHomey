'use client';

import { useEffect, useRef, useState } from 'react';
import Avatar3D, { type Anchor } from '@/components/Avatar3D';
import { FRESH_LEGEND, fmtDay, fmtDelta, mean, scaleTicks, spark, trend, trendLine, type Fresh, type Pt } from '@/lib/health';

// Byggstenar för hälsosidan (/halsa): kurva, förändringsbricka och kroppen med nyckeltal. Trycker/håller man över ett tal visas dess diagram.

/** Kurva med tonad yta. `trendTo` = trendlinje (trendLine) som ritas rak och vit ovanpå. `color` är CSS-färg; `dom` = gemensam skala när flera kurvor ligger i samma ruta. */
export function Curve({ pts, color, id, w = 600, h = 200, thin = false, dot = true, dom, trendTo }: {
  trendTo?: Pt[] | null; pts: Pt[]; color: string; id: string; w?: number; h?: number; thin?: boolean; dot?: boolean; dom?: Parameters<typeof spark>[4];
}) {
  const s = spark(pts, w, h, 8, dom);
  if (!s) return null;
  const tl = trendTo ? spark(trendTo, w, h, 8, dom) : null;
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
        {tl && <path d={tl.line} fill="none" stroke="rgb(255 255 255 / 0.85)" strokeWidth={thin ? 1.5 : 2} strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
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

/** Diagram som visas när man pekar på ett tal: kurva (pts, ev. jämnad smooth) eller staplar (bars). */
export type HudChart = { title: string; unit: string; d: number; eps: number; color: string; hm?: boolean; pts?: Pt[]; smooth?: Pt[]; bars?: { label: string; v: number }[]; note?: string };
export type HudItem = { key: string; label: string; value: string; unit: string; sub?: string; side: 'l' | 'r'; y: number; hx: number; hy: number; a?: Anchor['p']; lv?: Anchor['lv']; beat?: number; chart?: HudChart; tint?: string; flat?: boolean; fresh?: Fresh; note?: string; trend?: { dir: 'up' | 'down' | 'flat'; text: string } };

/** Trendpil som fylld ikon (skalar med texten): upp, ned eller oförändrat (åt höger). */
function TrendIcon({ dir, label }: { dir: 'up' | 'down' | 'flat'; label: string }) {
  const d = dir === 'up' ? 'M6 0.8L11.4 7H7.4V11.4H4.6V7H0.6Z' : dir === 'down' ? 'M6 11.2L0.6 5H4.6V0.6H7.4V5H11.4Z' : 'M0.8 4.6H7V1L11.6 6L7 11V7.4H0.8Z';
  return <svg className="h-trend" viewBox="0 0 12 12" role="img" aria-label={label} fill="currentColor"><path d={d} /></svg>;
}

/** Timmar som HH:MM, t.ex. 6:36. */
const hmFmt = (h: number) => `${Math.floor(h)}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`.replace(/^(\d+):60$/, (_, a) => `${Number(a) + 1}:00`);
const fmtNum = (v: number, d: number) => (d === 0 ? String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : v.toFixed(d).replace('.', ','));

function ChartPop({ id, it, style }: { id: string; it: HudItem; style: React.CSSProperties }) {
  const c = it.chart!;
  const series = c.pts ?? [];
  const tl = trendLine(series);
  const all = [...series, ...(c.smooth ?? []), ...(tl ?? [])]; // trendlinjens ändar ska rymmas i rutan
  const vs = series.map((p) => p.v);
  const dom = all.length >= 2 && series.length >= 2
    ? { min: Math.min(...all.map((p) => p.v)), max: Math.max(...all.map((p) => p.v)), t0: series[0].t, t1: series[series.length - 1].t }
    : undefined;
  const max = Math.max(...(c.bars ?? []).map((b) => b.v), 0.01);
  const f = (v: number) => (c.hm ? hmFmt(v) : fmtNum(v, c.d));
  const avg = mean(series);
  const top = (v: number) => ((180 - 8 - ((v - dom!.min) / (dom!.max - dom!.min)) * (180 - 16)) / 180) * 100;
  const avgTop = dom && avg !== null && dom.max > dom.min ? top(avg) : null;
  // Diskret skala: jämna värden till vänster med tunna linjer. Decimaler bara när steget kräver det.
  const ticks = dom ? scaleTicks(dom.min, dom.max, c.hm) : [];
  const tickD = [0, 1, 2].find((n) => ticks.every((v) => Math.abs(v * 10 ** n - Math.round(v * 10 ** n)) < 1e-6)) ?? 2;
  const tick = (v: number) => (c.hm ? hmFmt(v) : fmtNum(v, tickD));
  return (
    <div id={id} role="tooltip" className="h-pop" style={style}>
      <div className="flex items-start justify-between gap-2">
        <p className="h-label">{c.title}</p>
        {series.length >= 2 && <Delta pts={tl ?? series} d={c.d} unit={c.unit} eps={c.eps} label={tl ? 'trend' : undefined} />}
      </div>
      {dom ? (
        <>
          <div className="flex gap-2 pt-2">
          {ticks.length > 0 && <div aria-hidden className="h-scale">
            <span className="invisible">{ticks.map(tick).reduce((x, y) => (y.length > x.length ? y : x))}</span>
            {ticks.map((v) => <span key={v} className="absolute right-0 -translate-y-1/2" style={{ top: `${top(v)}%` }}>{tick(v)}</span>)}
          </div>}
          <div className="relative grid min-w-0 grow">
            {ticks.map((v) => <i key={v} aria-hidden className="h-gridline" style={{ top: `${top(v)}%` }} />)}
            {c.smooth && c.smooth.length > 0 && <div style={{ gridArea: '1 / 1' }}><Curve pts={series} color="rgb(255 255 255 / 0.28)" id={`${id}-r`} w={600} h={180} thin dot={false} dom={dom} /></div>}
            <div style={{ gridArea: '1 / 1' }}><Curve pts={c.smooth && c.smooth.length > 0 ? c.smooth : series} color={c.color} id={id} w={600} h={180} dom={dom} trendTo={tl} /></div>
            {avgTop !== null && <div aria-hidden className="h-avg" style={{ gridArea: '1 / 1', top: `${avgTop}%` }}><span>Snitt {f(avg!)}</span></div>}
          </div>
          </div>
          <div className="h-muted flex justify-between gap-2 pt-1 text-[0.6875rem] font-semibold">
            <span>{fmtDay(series[0].t)}</span>
            <span>{fmtDay((series[0].t + series[series.length - 1].t) / 2)}</span>
            <span>{fmtDay(series[series.length - 1].t)}</span>
          </div>
          <p className="h-muted pt-1 text-center text-[0.75rem] font-semibold">Lägst {f(Math.min(...vs))} · Snitt {f(avg ?? dom.min)} · Högst {f(Math.max(...vs))}</p>
          {tl && <p className="h-muted flex items-center justify-center gap-2 pt-1 text-[0.75rem] font-semibold"><span aria-hidden className="h-0.5 w-5 rounded-full bg-white/85" />Trendlinje</p>}
        </>
      ) : c.bars ? (
        <>
          <div className="flex h-24 items-end gap-1.5 pt-2" role="img" aria-label={c.title}>
            {c.bars.map((b, i) => (
              <div key={b.label} className="flex h-full flex-1 items-end"><div className={`h-bar w-full ${i === c.bars!.length - 1 ? 'now' : ''}`} style={{ height: `${Math.max(4, (b.v / max) * 100)}%` }} /></div>
            ))}
          </div>
          <div className="h-muted flex gap-1.5 pt-1 text-[0.625rem] font-semibold">{c.bars.map((b) => <span key={b.label} className="flex-1 text-center">{b.label}</span>)}</div>
        </>
      ) : null}
      {c.note && <p className="h-muted pt-1.5 text-[0.75rem] font-medium">{c.note}</p>}
    </div>
  );
}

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
/** Överkant huvud och figurens mitt i HUD:ens koordinater (viewBox 420×520), för längdmarkeringen. */

export function BodyHud({ items, scale, waterPct, fatPct, heightCm, updated, idle, daylight, fill }: {
  fill?: boolean; idle?: React.ReactNode; daylight?: { value: string; unit: string; sub: string } | null; items: HudItem[]; scale?: { text: string; key?: string; trend?: 'up' | 'down' | 'flat' }; waterPct?: number | null; fatPct?: number | null; heightCm?: number | null; updated?: string;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const ptr = useRef('touch');
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!(e.target as Element).closest?.('[data-chip]')) setOpen(null); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); };
    document.addEventListener('pointerdown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key); };
  }, [open]);
  const ev = (k: string) => ({
    'data-chip': true,
    'aria-expanded': open === k,
    'aria-describedby': open === k ? `pop-${k}` : undefined,
    onPointerDown: (e: React.PointerEvent) => { ptr.current = e.pointerType; },
    onPointerEnter: (e: React.PointerEvent) => { if (e.pointerType === 'mouse') setOpen(k); },
    onPointerLeave: (e: React.PointerEvent) => { if (e.pointerType === 'mouse') setOpen((o) => (o === k ? null : o)); },
    onClick: () => setOpen((o) => (ptr.current === 'mouse' ? k : o === k ? null : k)),
  });
  const shown = items.find((it) => it.key === open && it.chart);
  return (
    <div className="h-hud-root">
    {(heightCm || daylight) && (
      // Längd och dagsljus ovanför figuren, med samma typsnitt och storlekar som måtten runt den
      <div className="h-hud-top">
        {heightCm ? <div className="h-hud-chip h-top-chip"><p className="h-label">Längd</p><p className="h-num">{heightCm}<span className="h-unit">cm</span></p></div> : <span />}
        {daylight ? (
          <div className="h-hud-chip r h-top-chip h-sun" role="group" aria-label={`Dagsljus ${daylight.value} ${daylight.unit}, ${daylight.sub}`}>
            <svg viewBox="-16 -16 32 32" className="h-sun-ico" aria-hidden="true">
              <circle r="13" fill="url(#hb-sun)" />
              <circle r="5.6" fill="#FFD27A" stroke="#FF8A2B" strokeWidth="1.4" />
              <path d={Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4; return `M${(8.6 * Math.cos(a)).toFixed(1)} ${(8.6 * Math.sin(a)).toFixed(1)} L${(12.4 * Math.cos(a)).toFixed(1)} ${(12.4 * Math.sin(a)).toFixed(1)}`; }).join(' ')} stroke="#FFB060" strokeWidth="1.6" strokeLinecap="round" fill="none" />
              <defs><radialGradient id="hb-sun"><stop offset="0%" stopColor="#FFB347" stopOpacity="0.55" /><stop offset="100%" stopColor="#FF8A2B" stopOpacity="0" /></radialGradient></defs>
            </svg>
            <div>
              <p className="h-label">Dagsljus</p>
              <p className="h-num">{daylight.value}{daylight.unit && <span className="h-unit">{daylight.unit}</span>}</p>
              <p className="h-muted text-[0.75rem] font-semibold leading-tight">{daylight.sub}</p>
            </div>
          </div>
        ) : null}
      </div>
    )}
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
      {items.map((it) => {
        const inner = (
          <>
            <p className="h-label">{it.label}{it.fresh && <span className="sr-only"> ({it.fresh.text})</span>}</p>
            <p className={`h-num ${it.beat ? 'h-beat' : ''}`} style={{ ...(it.fresh && it.fresh.hours >= 168 ? { opacity: 0.5 } : {}), ...(it.tint ? { color: it.tint } : {}), ...(it.beat ? { ['--beat' as string]: `${(60 / it.beat).toFixed(3)}s` } : {}) }}>{it.value}<span className="h-unit">{it.unit}</span>{it.trend && <TrendIcon dir={it.trend.dir} label={it.trend.text} />}{it.fresh && <i aria-hidden className="h-fresh !ml-1.5 !mr-0" style={{ background: it.fresh.color }} />}</p>
            {it.sub && <p className="h-muted text-[0.75rem] font-semibold leading-tight">{it.sub}</p>}
            {it.note && <p className="text-[0.75rem] font-semibold leading-tight" style={{ color: it.fresh?.color }}>{it.note}</p>}
          </>
        );
        const cls = `h-hud-chip ${it.side === 'r' ? 'r' : ''} ${open === it.key ? 'on' : ''} ${it.flat ? 'h-flat-chip' : ''}`;
        const style = { top: `${(it.y / 520) * 100}%`, ...(it.side === 'l' ? { left: 0 } : {}) };
        return it.chart
          ? <button key={it.key} type="button" {...ev(it.key)} className={cls} style={style}>{inner}</button>
          : <div key={it.key} className={cls} style={style}>{inner}</div>;
      })}
    </div>
    {scale && (scale.key
        ? <button type="button" {...ev(scale.key)} className="h-scale-link" aria-label={`Vikt ${scale.text} kg, visa diagram`} />
        : <span className="sr-only">Vikt {scale.text} kg</span>)}
    {items.some((it) => it.fresh) && (
      <p className="h-fresh-legend" aria-label="Färgerna visar hur gammalt värdet är">
        {FRESH_LEGEND.map((l) => <span key={l.text}><i className="h-fresh" style={{ background: l.color }} />{l.text}</span>)}
        {updated && <span className="basis-full text-center">{updated}</span>}
      </p>
    )}
    <p className="h-credit">Kroppsmodell: Avaturn</p>
    {shown && <div className="h-pop-m"><ChartPop id={`pop-${shown.key}`} it={shown} style={{ ['--pop-top' as string]: shown.y < 260 ? '50%' : '5%' }} /></div>}
    <Avatar3D
      anchors={items.filter((it) => it.a && !it.flat).map((it) => ({ key: it.key, side: it.side, y: it.y, p: it.a!, c: it.tint, lv: it.lv }))}
      weight={scale?.text ?? null} weightTrend={scale?.trend ?? null} waterPct={waterPct ?? null} fatPct={fatPct ?? null} fill={fill} bpm={items.find((it) => it.key === 'rhr')?.beat ?? null} />
    </div>
    {/* Under figuren, hela kortets bredd: EKG-remsan, och på stor skärm läggs ett pekat värdes diagram över den. */}
    <div className={`h-pop-slot ${idle ? 'has-idle' : ''}`} data-pop={shown ? '' : undefined}>
      {idle && <div className="h-idle">{idle}</div>}
      {shown
        ? <div className="h-pop-w"><ChartPop id={`popw-${shown.key}`} it={shown} style={{}} /></div>
        : !idle && items.some((it) => it.chart) ? <p className="h-pop-hint">Håll muspekaren över ett värde för att se diagrammet</p> : null}
    </div>
    </div>
  );
}
