// Snabbvalens alla knappar (Hem och Inställningar): Homeys favoritflöden och favoritmoods, förvalen (QUICK_SCENES) och i
// Hue-hushåll hela huset-knapparna och hemmets scener. QUICK_HIDE döljer namn. Ren logik ur redan hämtad data.
import type { Action } from '@/components/ActionTiles';
import { houseActions } from './house-actions';
import type { Home } from './home';

type Flow = { id: string; name: string; advanced: boolean };

export function buildQuickList(h: Home, flows: Flow[], vars: Record<string, unknown>): Action[] {
  // Av/på-flöden visar läget från en Homey-variabel: QUICK_TOGGLES="Flöde=Variabel;…" (standard Auto On/Off=Auto På).
  const toggles = new Map((process.env.QUICK_TOGGLES ?? 'Auto On/Off=Auto På').split(';').flatMap((e) => {
    const [f, v] = e.split('=').map((x) => x.trim());
    return f && v ? [[f.toLowerCase(), v] as const] : [];
  }));
  const toggleOf = (name: string) => {
    const v = toggles.get(name.toLowerCase());
    return v && v in vars ? { toggle: true, active: vars[v] === true || vars[v] === 'Ja' } : {};
  };
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'sv');
  const quick: Action[] = [
    ...flows.map((f) => ({ id: f.id, name: f.name.trim(), kind: 'flow' as const, advanced: f.advanced, ...toggleOf(f.name.trim()) })),
    ...h.favoriteMoods.map((m) => ({ id: m.id, name: m.name.trim(), kind: 'mood' as const })),
  ].sort(byName);
  // Förval först (QUICK_SCENES), t.ex. "Släck alla lampor=*:slack;Mys vardagsrum=Vardagsrum:mys".
  // Rum anges med namn, * = alla rum. Scen: ljust, mys eller slack.
  quick.unshift(...(process.env.QUICK_SCENES ?? '').split(';').flatMap((entry, i): Action[] => {
    const m = entry.match(/^\s*([^=]+?)\s*=\s*([^:]+?)\s*:\s*(ljust|mys|slack)\s*$/);
    if (!m) return [];
    const zones = m[2] === '*' ? h.rooms.map((r) => r.id) : h.rooms.filter((r) => r.name.toLowerCase() === m[2].toLowerCase()).map((r) => r.id);
    return zones.length ? [{ id: `preset-${i}`, name: m[1], kind: 'room', zones, scene: m[3] }] : [];
  }));
  // Hue-hushåll (Ulrika): Snabbval ligger under Till jobbet och fylls med hela huset (Ljust, Mys, Släck), förvalen,
  // favoriterna och hemmets scener. Dubbletter på namn tas bort, hela-huset-knapparna först.
  const hueMode = process.env.CONTROL === 'hue';
  const quickAll: Action[] = hueMode ? (() => {
    const seen = new Set<string>();
    return [...houseActions(h.rooms, ['varmt', 'mys', 'slack', 'stad']), ...quick, ...h.homeMoods.map((m) => ({ id: m.id, name: m.name.trim(), kind: 'mood' as const }))]
      .filter((a) => { const k = a.name.trim().toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
  })() : quick;
  // QUICK_HIDE="Ljust;Namn": namn som inte ska visas i Snabbval (t.ex. en Hue-scen som dubblerar en hela-huset-knapp).
  const hide = new Set((process.env.QUICK_HIDE ?? '').split(';').map((x) => x.trim().toLowerCase()).filter(Boolean));
  const quickList = quickAll.filter((a) => !hide.has(a.name.trim().toLowerCase()));
  return quickList;
}
