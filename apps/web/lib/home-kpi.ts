import type { Train } from './commute.ts';

/**
 * Rutorna överst på Hem (HOME_KPI=1) efter läget (lib/home-focus.ts). Klockan står alltid först, utetemperaturen tvåa:
 * - resa: ute, nedräkning (nästa steg, annars till ankomsten), framme/hemma.
 * - jobb: ute, nästa möte, förslag på tåg hem.
 * - hemma och inget läge: ute, inne (snitt), ljudnivå (dB).
 * Rutor utan data visas inte.
 */
export type KpiKey = 'ute' | 'inne' | 'ljud' | 'nedrakning' | 'eta' | 'mote' | 'tag';
export function kpiKeys(mode: 'resa' | 'jobb' | 'hemma' | null): KpiKey[] {
  if (mode === 'resa') return ['ute', 'nedrakning', 'eta'];
  if (mode === 'jobb') return ['ute', 'mote', 'tag'];
  return ['ute', 'inne', 'ljud'];
}

/** Uppskattad ankomst för ett tåg: hemma (med promenaden) för hemtåg, annars ankomsten med förseningen. */
export function trainArrival(t: Train): number {
  return t.homeAt ?? (t.arr ?? t.dep + 90 * 60_000) + Math.max(0, t.delay) * 60_000;
}

/**
 * Hushållets valda avgång så länge den gäller: tåget finns, är inte inställt och är inte framme. Valet gör att Hem byter till
 * läget resa, även medan man sitter på tåget utan att positionen hittat det.
 */
export function activePick(pick: { ident: string; dep: number } | null, trains: Train[], now: number): Train | null {
  if (!pick) return null;
  const t = trains.find((x) => x.ident === pick.ident && x.dep === pick.dep);
  return t && !t.canceled && trainArrival(t) > now ? t : null;
}

/** Förslaget på tåg (som i pendlingskortet): första tåget som inte är inställt och inte gått. */
export function suggestTrain(trains: Train[], now: number): Train | null {
  return trains.find((t) => !t.canceled && (t.est ?? t.dep) > now) ?? null;
}

/** Nedräkningens text: "12" min, "1:05" h, "Nu" (inom en minut) eller sen ("−3" min). */
export function countdownText(min: number): { num: string; unit: string; late: boolean } {
  if (min < -1) return { num: `−${-min}`, unit: 'min', late: true };
  if (min <= 0) return { num: 'Nu', unit: '', late: false };
  if (min < 60) return { num: String(min), unit: 'min', late: false };
  return { num: `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`, unit: 'h', late: false };
}

/** Kortare ortnamn så att de ryms i en ruta: "Stockholm C" → "Sthlm C", "Eskilstuna C" → "Eskilst. C", utan "(Danmark)". */
const PLACE_ABBR: [RegExp, string][] = [
  [/\s*\([^)]*\)\s*$/, ''], [/\s+(centralstation|central)$/i, ' C'], [/\s+(tågstation|station)$/i, ''],
  [/^Stockholms?\b/, 'Sthlm'], [/^Göteborgs?\b/, 'Gbg'], [/^Eskilstuna\b/, 'Eskilst.'],
  [/^Norrköping\b/, 'Norrk.'], [/^Linköping\b/, 'Linkp.'], [/^Södertälje\b/, 'S-tälje'],
];
export function shortStop(name: string): string {
  return PLACE_ABBR.reduce((s, [re, to]) => s.replace(re, to), name.trim());
}

/** Kortare linjenamn: "Regionaltåg 914" → "Tåg 914", "Tunnelbana 17" → "T-bana 17". */
export function shortLine(label: string): string {
  return label.replace(/^(Regionaltåg|Snabbtåg|Intercitytåg|Fjärrtåg|Nattåg|InterCity)\s*/i, 'Tåg ').replace(/^Tunnelbana/i, 'T-bana').replace(/^Spårvagn/i, 'Spårv');
}

type Leg = { kind: string; to: string; label: string | null; dep: number; arr: number };
/** Ledet som kort text: "Gå till Eskilst. C", "Åk till Västerås" (bil) eller "Tåg 914 → Sthlm C". */
export const legText = (l: Leg) => {
  const to = shortStop(l.to);
  return l.kind === 'walk' ? `Gå till ${to}` : l.kind === 'car' ? `Åk till ${to}` : `${shortLine(l.label ?? 'Resa')} → ${to}`;
};

/**
 * Nedräkningens mål i resplanen: nästa sträckas avgång, eller ankomsten för en sträcka som pågår. Första sträckan räknas som
 * pågående när positionen visar att man lämnat (`pos`), och alltid för bil. `late`: första steget har passerat utan att man gått.
 */
export function legCountdown(legs: Leg[], idx: number, now: number, pos?: { known: boolean; waiting: boolean }): { at: number; label: string; late: boolean } | null {
  const l = legs[idx];
  if (!l) return null;
  const passed = l.dep < now - 60_000;
  const left = idx > 0 || l.kind === 'car' || (!!pos?.known && !pos.waiting);
  if (passed && left) return { at: l.arr, label: `Framme ${shortStop(l.to)}`, late: false };
  return { at: l.dep, label: legText(l), late: passed && idx === 0 };
}
