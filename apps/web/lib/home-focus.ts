/**
 * Vilket kort Hem lyfter fram, efter läget (position och klocka). Prioritet: resa → jobbet → hemma → inget (som vanligt).
 * - resa: på tåget, Dagens resa (kollektivt eller bil, från valet till ankomsten; sidan räknar det som `travelling`), på väg
 *   (positionen har klarat av en sträcka), kör bil, eller en vald avgång (`picked`, gäller tills tåget är framme).
 *   `leaveInMin` (högst LEAVE_SOON_MIN min kvar, högst 15 min sen) finns kvar för den som vill använda det.
 * - jobb: positionen vid jobbet → kalendern. - hemma: positionen hemma → Hemmet-kortet.
 */
export type HomeFocus = 'resa' | 'jobb' | 'hemma' | null;
export const LEAVE_SOON_MIN = 20;

export function homeFocus(i: { travelling: boolean; picked?: boolean; leaveInMin: number | null; atWork: boolean; atHome: boolean }): HomeFocus {
  if (i.travelling || i.picked) return 'resa';
  if (i.leaveInMin != null && i.leaveInMin <= LEAVE_SOON_MIN && i.leaveInMin >= -15) return 'resa';
  if (i.atWork) return 'jobb';
  if (i.atHome) return 'hemma';
  return null;
}

/**
 * Tröghet: ett nytt läge måste ha gällt minst FOCUS_HOLD_MIN minuter innan fokus byts, så att sidan inte hoppar när
 * positionen pendlar kring gränsen (t.ex. 400 m från hemmet). Resa byts in direkt (bråttom). Minnet ligger i en kaka
 * som går ut efter FOCUS_MEMO_S sekunder, så en gammal sida (t.ex. igår) aldrig håller kvar fel läge.
 */
export const FOCUS_HOLD_MIN = 3;
export const FOCUS_MEMO_S = 600;
export const FOCUS_MEMO_COOKIE = 'hem_fokus';
export type FocusMemo = { shown: HomeFocus; cand: HomeFocus; since: number };

export function holdFocus(raw: HomeFocus, prev: FocusMemo | null, now: number): FocusMemo {
  if (!prev || raw === prev.shown || raw === 'resa') return { shown: raw, cand: raw, since: now };
  if (raw !== prev.cand) return { shown: prev.shown, cand: raw, since: now };
  if (now - prev.since >= FOCUS_HOLD_MIN * 60_000) return { shown: raw, cand: raw, since: now };
  return prev;
}

const MODES: HomeFocus[] = ['resa', 'jobb', 'hemma', null];
const mode = (s: string | undefined): HomeFocus | undefined => MODES.find((m) => (m ?? '') === s);

export function parseFocusMemo(s: string | undefined): FocusMemo | null {
  const [a, b, c] = (s ?? '').split('~');
  const shown = mode(a), cand = mode(b), since = Number(c);
  if (shown === undefined || cand === undefined || !Number.isFinite(since) || since <= 0) return null;
  return { shown, cand, since };
}

export const focusMemoValue = (m: FocusMemo) => `${m.shown ?? ''}~${m.cand ?? ''}~${m.since}`;
