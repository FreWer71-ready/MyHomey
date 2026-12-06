/**
 * Färg på temperaturer i nyckeltalen (V1.32.0): kallt blått, normalt neutralt, varmt rött.
 * Ute: minusgrader blått, från 20° rött. Inne: under 19° blått, från 25° rött.
 */
export const TEMP_COLD = '#6CB4F0';
export const TEMP_WARM = '#F0705A';

export function tempTone(t: number, where: 'ute' | 'inne'): 'cold' | 'warm' | null {
  if (where === 'ute') return t < 0 ? 'cold' : t >= 20 ? 'warm' : null;
  return t < 19 ? 'cold' : t >= 25 ? 'warm' : null;
}

export const tempColor = (t: number, where: 'ute' | 'inne') => {
  const k = tempTone(t, where);
  return k === 'cold' ? TEMP_COLD : k === 'warm' ? TEMP_WARM : undefined;
};

/** Larm (V1.35.0): temperaturer som kräver åtgärd. Ute under −15° eller från 30°, inne under 10° (frostrisk) eller från 32°. */
export const tempAlarm = (t: number, where: 'ute' | 'inne') => (where === 'ute' ? t < -15 || t >= 30 : t < 10 || t >= 32);
