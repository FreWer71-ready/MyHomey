import { useId } from 'react';
import type { WeatherKind } from '@/lib/weather';

// Egna vädersymboler med ljus och djup (toningar), animerade med bara transform/opacity (se .wx-* i globals.css).
// CSS-transform ersätter SVG-attributet transform: animera därför alltid en egen, inre <g>.
const cloudPath = 'M18 48h28a11 11 0 0 0 1.5-21.9A15 15 0 0 0 18.6 24 12 12 0 0 0 18 48z';

/** Toningarnas id måste vara unika per symbol på sidan. */
type Paint = (name: string) => string;

function Defs({ id }: { id: string }) {
  const stops = (list: [number, string, number?][]) => list.map(([o, c, a], i) => <stop key={i} offset={o} stopColor={c} stopOpacity={a} />);
  return (
    <defs>
      <radialGradient id={`${id}sun`} cx="0.36" cy="0.32" r="0.75">{stops([[0, '#FFF3B0'], [0.45, '#FFCB3D'], [1, '#F79A1E']])}</radialGradient>
      <radialGradient id={`${id}halo`}>{stops([[0.35, '#FFD35C', 0.55], [1, '#FFB000', 0]])}</radialGradient>
      <radialGradient id={`${id}mhalo`}>{stops([[0.3, '#DCE6FF', 0.4], [1, '#AFC4FF', 0]])}</radialGradient>
      <linearGradient id={`${id}moon`} x1="0" y1="0" x2="1" y2="1">{stops([[0, '#FFFBE6'], [1, '#E9C770']])}</linearGradient>
      <linearGradient id={`${id}cloud`} x1="0" y1="0" x2="0" y2="1">{stops([[0, '#FFFFFF'], [0.55, '#E9EFF8'], [1, '#B4C2D8']])}</linearGradient>
      <linearGradient id={`${id}back`} x1="0" y1="0" x2="0" y2="1">{stops([[0, '#C3CFE0'], [1, '#8494AF']])}</linearGradient>
      <linearGradient id={`${id}dark`} x1="0" y1="0" x2="0" y2="1">{stops([[0, '#A9B5CA'], [1, '#56637D']])}</linearGradient>
      <linearGradient id={`${id}drop`} x1="0" y1="0" x2="0" y2="1">{stops([[0, '#A8D8FF'], [1, '#2F8BFF']])}</linearGradient>
      <linearGradient id={`${id}bolt`} x1="0" y1="0" x2="0" y2="1">{stops([[0, '#FFF0A0'], [1, '#FFA81E']])}</linearGradient>
    </defs>
  );
}

function Sun({ p, x = 32, y = 32, r = 12 }: { p: Paint; x?: number; y?: number; r?: number }) {
  const o = { transformOrigin: `${x}px ${y}px` };
  return (
    <g>
      <circle className="wx-halo" cx={x} cy={y} r={r * 2.3} fill={p('halo')} />
      {/* Strålkransen vrids sakta medan varannan stråle pulserar i otakt. */}
      <g className="wx-spin" style={o}>
        {Array.from({ length: 12 }, (_, i) => (
          <g key={i} transform={`rotate(${i * 30} ${x} ${y})`}>
            <line className={`wx-beam${i % 2 ? ' wx-beam-alt' : ''}`} style={o} x1={x} y1={y - r - 3.5} x2={x} y2={y - r - (i % 2 ? 6 : 8.5)}
              stroke="#FFC23A" strokeWidth={2.6} strokeLinecap="round" />
          </g>
        ))}
      </g>
      <circle cx={x} cy={y} r={r} fill={p('sun')} />
    </g>
  );
}

const Star = ({ x, y, s, delay }: { x: number; y: number; s: number; delay?: string }) => (
  <path className="wx-twinkle" style={{ animationDelay: delay }} fill="#FFF6D6"
    d={`M${x} ${y - s}Q${x} ${y} ${x + s} ${y}Q${x} ${y} ${x} ${y + s}Q${x} ${y} ${x - s} ${y}Q${x} ${y} ${x} ${y - s}z`} />
);

function Moon({ p, x = 30, y = 32 }: { p: Paint; x?: number; y?: number }) {
  return (
    <g>
      <circle className="wx-halo" cx={x + 2} cy={y} r={27} fill={p('mhalo')} />
      <path d={`M${x + 5} ${y - 16}a16.5 16.5 0 1 0 12 25.5A14 14 0 0 1 ${x + 5} ${y - 16}z`} fill={p('moon')} />
      <circle cx={x - 5} cy={y + 2} r={2.2} fill="#D9B560" opacity={0.45} />
      <circle cx={x + 1} cy={y + 9} r={1.5} fill="#D9B560" opacity={0.4} />
      <Star x={x + 20} y={y - 13} s={4} />
      <Star x={x + 13} y={y - 2} s={2.6} delay="1.2s" />
      <Star x={x + 26} y={y + 3} s={2.2} delay="2s" />
    </g>
  );
}

function Cloud({ p, fill = 'cloud', back, dx = 0, dy = 0, scale = 1 }: { p: Paint; fill?: 'cloud' | 'back' | 'dark'; back?: boolean; dx?: number; dy?: number; scale?: number }) {
  return (
    <g transform={`translate(${dx} ${dy}) scale(${scale})`}>
      <g className={back ? 'wx-drift-back' : 'wx-drift'}>
        <path d={cloudPath} fill={p(fill)} />
        {/* Ljuskant upptill ger volym. */}
        <path d="M20.5 25.5A13 13 0 0 1 45 27.5" fill="none" stroke="#fff" strokeOpacity={fill === 'cloud' ? 0.9 : 0.35} strokeWidth={1.6} strokeLinecap="round" />
      </g>
    </g>
  );
}

const Rain = ({ p, xs }: { p: Paint; xs: number[] }) => xs.map((x, i) => (
  <path key={x} className="wx-streak" style={{ animationDelay: `${-((i * 0.37) % 0.95)}s` }} fill={p('drop')}
    d={`M${x + 2} 44c-3 4.4-4.4 6.6-4.4 8.4a2.7 2.7 0 0 0 5.4 0c0-1.8-.4-4.6-1-8.4z`} />
));

const Snow = ({ xs }: { xs: number[] }) => xs.map((x, i) => (
  <g key={x} className="wx-crystal" style={{ animationDelay: `${-i * 1.25}s` }} stroke="#fff" strokeWidth={1.5} strokeLinecap="round">
    {[0, 60, 120].map((a) => <line key={a} transform={`rotate(${a} ${x} 50)`} x1={x} y1={46} x2={x} y2={54} />)}
  </g>
));

export function WeatherIcon({ kind, size = 64, label }: { kind: WeatherKind; size?: number; label: string }) {
  const id = `wx${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const p: Paint = (name) => `url(#${id}${name})`;
  return (
    <svg viewBox="0 0 64 64" width={`${size / 16}rem`} height={`${size / 16}rem`} role="img" aria-label={label} className="shrink-0 overflow-visible">
      <Defs id={id} />
      {kind === 'sun' && <Sun p={p} />}
      {kind === 'moon' && <Moon p={p} />}
      {kind === 'partly-day' && (<><Sun p={p} x={24} y={23} r={10} /><Cloud p={p} dx={11} dy={11} scale={0.84} /></>)}
      {kind === 'partly-night' && (<><Moon p={p} x={22} y={24} /><Cloud p={p} dx={11} dy={13} scale={0.82} /></>)}
      {kind === 'cloud' && (<><Cloud p={p} fill="back" back dx={18} dy={-6} scale={0.72} /><Cloud p={p} dx={-1} dy={7} scale={0.95} /></>)}
      {kind === 'rain' && (<><Rain p={p} xs={[19, 28, 37, 45]} /><Cloud p={p} fill="back" back dx={16} dy={-10} scale={0.72} /><Cloud p={p} dy={-7} /></>)}
      {kind === 'snow' && (<><Snow xs={[20, 32, 44]} /><Cloud p={p} fill="back" back dx={16} dy={-10} scale={0.72} /><Cloud p={p} dy={-7} /></>)}
      {kind === 'sleet' && (<><Rain p={p} xs={[19, 43]} /><Snow xs={[31]} /><Cloud p={p} fill="back" back dx={16} dy={-10} scale={0.72} /><Cloud p={p} dy={-7} /></>)}
      {kind === 'thunder' && (
        <>
          <Rain p={p} xs={[18, 45]} />
          <Cloud p={p} fill="dark" dy={-8} />
          <path className="wx-flash" d="M35 34l-10 14h6.5l-3.5 12 12.5-16.5H34l3.5-9.5z" fill={p('bolt')} />
        </>
      )}
      {kind === 'fog' && (
        <>
          <Cloud p={p} dy={-9} />
          {[45, 51.5, 58].map((y, i) => (
            <line key={y} className="wx-slide" style={{ animationDelay: `${-i * 1.6}s` }} x1={12 + i * 4} y1={y} x2={52 - i * 3} y2={y} stroke="#D5DEEA" strokeOpacity={0.9 - i * 0.2} strokeWidth={3.2} strokeLinecap="round" />
          ))}
        </>
      )}
    </svg>
  );
}
