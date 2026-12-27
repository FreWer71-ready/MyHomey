import { LEVEL_COLOR, LEVEL_NAME, type Level } from '@/lib/warnings';

/** Varningstriangel i SMHI-nivåns färg (gul, orange, röd). Formen bär betydelsen, inte bara färgen. */
export function WarnMark({ level, size = 16, label }: { level: Level; size?: number; label?: string }) {
  return (
    <svg viewBox="0 0 16 16" width={`${size / 16}rem`} height={`${size / 16}rem`} role="img" aria-label={label ?? LEVEL_NAME[level]} className="shrink-0">
      <path d="M8 1.6 15.2 14a.7.7 0 0 1-.6 1H1.4a.7.7 0 0 1-.6-1z" fill={LEVEL_COLOR[level]} />
      <path d="M8 5.6v4.2" stroke="#1A1408" strokeWidth={1.7} strokeLinecap="round" /><circle cx={8} cy={12.3} r={1} fill="#1A1408" />
    </svg>
  );
}
