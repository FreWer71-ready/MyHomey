// Ikonerna på Larm (V2.3.0): glödande duotonikoner i mörka glasbrickor. Varje kategori har en egen färgtoning när allt är lugnt;
// vid larm (hot) blir alla bärnsten till orange, brickan glöder och ikonen rör sig. Bara transform/opacity animeras (.la-* i globals.css).
import { useId } from 'react';

export type AlarmKind = 'storm' | 'rain' | 'police' | 'works' | 'battery' | 'lamp' | 'sensor' | 'opening' | 'door' | 'window' | 'humidity' | 'network';

const HOT = ['#FFD166', '#FF7A45'] as const;
const CALM: Record<AlarmKind, readonly [string, string]> = {
  storm: ['#9BD3FF', '#5B7CFF'], rain: ['#9BE4FF', '#3E8BFF'], police: ['#7CC4FF', '#4C6BFF'], works: ['#FFD08A', '#F0803C'],
  battery: ['#8CF5C4', '#23B5A0'], lamp: ['#FFE59A', '#F2A93B'], sensor: ['#8DEBFF', '#2F9BD6'], opening: ['#A8F0E0', '#3BA7C9'],
  door: ['#A8F0E0', '#3BA7C9'], window: ['#A8F0E0', '#3BA7C9'], humidity: ['#8FE3FF', '#2B7FE8'], network: ['#7FF0E0', '#3C8DFF'],
};

/** Formerna: f = genomskinlig fyllning, vanliga linjer i toningen, w = ljus accent. */
function shape(kind: AlarmKind, hot: boolean, f: string, w: string) {
  const mv = (c: string) => (hot ? c : undefined);
  switch (kind) {
    case 'storm': return (
      <>
        <path d="M9.5 19.5a5 5 0 0 1-.6-9.96A7.2 7.2 0 0 1 22.6 9a5.3 5.3 0 0 1 .6 10.5" fill={f} />
        <path className={mv('la-flash')} d="M17.6 13.5 13 20.2h4.6L15 27" stroke={w} />
      </>
    );
    case 'rain': return (
      <>
        <path d="M9.5 18.5a5 5 0 0 1-.6-9.96A7.2 7.2 0 0 1 22.6 8a5.3 5.3 0 0 1 .4 10.5z" fill={f} />
        <path className={mv('la-pulse')} d="M11 22.5 9.8 26M16.6 22.5 15.4 26M22.2 22.5 21 26" stroke={w} />
      </>
    );
    // Sköld med blåljuspuls i mitten.
    case 'police': return (
      <>
        <path d="M16 3.8 26 7.4v7.8c0 6.4-4.2 10.9-10 13-5.8-2.1-10-6.6-10-13V7.4z" fill={f} />
        <path className={mv('la-l')} d="M12.4 11.4a5.2 5.2 0 0 0 0 7.4" stroke={w} />
        <path className={mv('la-r')} d="M19.6 11.4a5.2 5.2 0 0 1 0 7.4" stroke={w} />
        <circle className={mv('la-pulse')} cx={16} cy={15.1} r={1.9} fill={w} stroke="none" />
      </>
    );
    // Kon med ljusband.
    case 'works': return (
      <>
        <path d="M13.9 5.2h4.2l5.4 19h-15z" fill={f} />
        <path d="M5 26.6h22" />
        <path className={mv('la-pulse')} d="M12.3 12.2h7.4M10.8 18.2h10.4" stroke={w} />
      </>
    );
    case 'battery': return (
      <>
        <rect x={3.5} y={9.5} width={22} height={13} rx={4} fill={f} />
        <path d="M28.6 14.2v3.6" />
        {hot ? <path className="la-pulse" d="M8 13.6v4.8" stroke={w} strokeWidth={3} /> : <path d="M8 13.6v4.8M12.4 13.6v4.8M16.8 13.6v4.8M21.2 13.6v4.8" stroke={w} strokeWidth={2.6} />}
      </>
    );
    // Glödlampa med glödtråd; vid larm är kontakten bruten (snedstreck).
    case 'lamp': return (
      <>
        <path d="M12 21.4c-.3-2-1.3-3.1-2.3-4.4a7.9 7.9 0 1 1 12.6 0c-1 1.3-2 2.4-2.3 4.4z" fill={f} />
        <path d="M12.6 25h6.8M14.3 28.2h3.4" />
        {hot ? <path className="la-pulse" d="M6 5l20 21" stroke={w} /> : <path d="M13 13.4l1.6 2 1.4-2.6 1.4 2.6 1.6-2" stroke={w} strokeWidth={1.7} />}
      </>
    );
    // Sensorchip som sänder; vid larm bryts vågorna av ett kryss.
    case 'sensor': return (
      <>
        <rect x={10} y={15} width={12} height={12} rx={3.6} fill={f} />
        <circle className={mv('la-pulse')} cx={16} cy={21} r={1.9} fill={w} stroke="none" />
        {hot ? <path className="la-pulse" d="M13.4 5.4l5.2 5.2M18.6 5.4l-5.2 5.2" stroke={w} />
          : <><path d="M11.8 10.8a6 6 0 0 1 8.4 0" stroke={w} /><path d="M8.2 7a11 11 0 0 1 15.6 0" /></>}
      </>
    );
    case 'door':
    case 'opening': return (
      <>
        <path d="M7 27V7a2.5 2.5 0 0 1 2.5-2.5h13A2.5 2.5 0 0 1 25 7v20M4 27h24" fill={hot ? 'none' : f} />
        {hot ? <path d="M7.5 5.2 17.5 8.6V29.5L7.5 27z" fill={f} /> : null}
        <circle className={mv('la-pulse')} cx={hot ? 14.3 : 20.6} cy={hot ? 18.6 : 16.5} r={1.5} fill={w} stroke="none" />
      </>
    );
    case 'window': return (
      <>
        <rect x={5} y={4.5} width={22} height={23} rx={3} fill={f} />
        <path d="M16 4.5v23M5 16h22" />
        <path className={mv('la-pulse')} d="M8.8 11.8l3.4-3.6M19.8 23.4l3.4-3.6" stroke={w} strokeWidth={1.7} />
      </>
    );
    case 'humidity': return (
      <>
        <path d="M16 3.8c4.6 5.4 8.2 9.5 8.2 14.4a8.2 8.2 0 0 1-16.4 0C7.8 13.3 11.4 9.2 16 3.8z" fill={f} />
        <path className={mv('la-pulse')} d="M11.4 18.6c1.5-1.5 3.1-1.5 4.6 0s3.1 1.5 4.6 0" stroke={w} />
        <path className={mv('la-pulse')} d="M13 22.6c1-.9 2-.9 3 0s2 .9 3 0" stroke={w} strokeWidth={1.7} />
      </>
    );
    // Nät: glob med noder.
    case 'network': return (
      <>
        <circle cx={16} cy={16} r={11.5} fill={f} />
        <ellipse cx={16} cy={16} rx={4.8} ry={11.5} />
        <path d="M5 12.2h22M5 19.8h22" />
        <circle className={mv('la-l')} cx={11.7} cy={12.2} r={2} fill={w} stroke="none" />
        <circle className={mv('la-r')} cx={20.3} cy={19.8} r={2} fill={w} stroke="none" />
      </>
    );
  }
}

/** Bricka med ikon. `hot` = något kräver uppmärksamhet. `small` = i rader. */
export function AlarmIcon({ kind, hot = false, small = false }: { kind: AlarmKind; hot?: boolean; small?: boolean }) {
  const id = `la${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [a, b] = hot ? HOT : CALM[kind];
  return (
    <span className={`la ${hot ? 'la-hot' : ''} ${small ? 'la-small' : ''}`} style={{ '--la': hot ? '#FF9F3D' : b } as React.CSSProperties} aria-hidden="true">
      <svg viewBox="0 0 32 32" fill="none" stroke={`url(#${id})`} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
        <defs>
          <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={6} y1={3} x2={26} y2={29}><stop stopColor={a} /><stop offset={1} stopColor={b} /></linearGradient>
          <linearGradient id={`${id}f`} gradientUnits="userSpaceOnUse" x1={6} y1={3} x2={26} y2={29}><stop stopColor={a} stopOpacity={0.38} /><stop offset={1} stopColor={b} stopOpacity={0.08} /></linearGradient>
        </defs>
        {shape(kind, hot, `url(#${id}f)`, '#FFFFFF')}
      </svg>
    </span>
  );
}
