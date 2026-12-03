/**
 * Vilket kort Hem lyfter fram, efter läget (position och klocka). Prioritet: resa → jobbet → hemma → inget (som vanligt).
 * - resa: på tåget, Dagens resa pågår, på väg (positionen har klarat av en sträcka), kör bil, eller högst LEAVE_SOON_MIN
 *   minuter tills man ska gå (och högst 15 min sen).
 * - jobb: positionen vid jobbet → kalendern. - hemma: positionen hemma → Hemmet-kortet.
 */
export type HomeFocus = 'resa' | 'jobb' | 'hemma' | null;
export const LEAVE_SOON_MIN = 20;

export function homeFocus(i: { travelling: boolean; leaveInMin: number | null; atWork: boolean; atHome: boolean }): HomeFocus {
  if (i.travelling) return 'resa';
  if (i.leaveInMin != null && i.leaveInMin <= LEAVE_SOON_MIN && i.leaveInMin >= -15) return 'resa';
  if (i.atWork) return 'jobb';
  if (i.atHome) return 'hemma';
  return null;
}
