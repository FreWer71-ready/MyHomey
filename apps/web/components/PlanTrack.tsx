import type { Track } from '@/lib/transit';

/**
 * Positionen jämförd med planen (`onPlan`): "I tid enligt planen", "N min före planen · hinner tåg 15:23, spår 16a" (grönt,
 * bekräftat av positionen) eller "Ca N min efter planen".
 */
export function PlanTrack({ track, earlier, className = '' }: { track?: Track | null; earlier?: string | null; className?: string }) {
  if (!track) return null;
  if (track.status === 'early') {
    return (
      <p className={`text-[0.9375rem] font-semibold text-ok ${className}`}>
        {track.minutes} min före planen{earlier ? <span className="text-fg"> · hinner {earlier}</span> : ''}
      </p>
    );
  }
  return track.status === 'ok'
    ? <p className={`text-[0.9375rem] font-semibold text-ok ${className}`}>I tid enligt planen{track.minutes > 0 ? ` · ${track.minutes} min marginal` : ''}</p>
    : <p className={`text-[0.9375rem] font-semibold text-warn ${className}`}>Ca {track.minutes} min efter planen</p>;
}
