import { SettingsForm } from '@/components/SettingsForm';
import { loadFlows, loadHome, loadLocate, loadVariables } from '@/lib/data';
import { loadSettings } from '@/lib/settings-source';
import { buildQuickList } from '@/lib/quick';
import { fixedPriceOre } from '@/lib/prices';

/** Inställningar per hushåll: snabbval, vad som visas på Hem, närvaro, hälsning, färgschema och elpris. */
export default async function SettingsPage() {
  const [st, h, flows, vars, locate] = await Promise.all([
    loadSettings(), loadHome(), loadFlows().catch(() => []), loadVariables().catch(() => ({} as Record<string, unknown>)),
    loadLocate().catch(() => ({ members: [], items: [] })),
  ]);
  const quick = buildQuickList(h, flows, vars).map((a) => a.name.trim());
  const first = (n: string) => n.trim().split(/\s+/)[0];
  const people = [...new Set([...h.people.map((p) => first(p.name)), ...locate.members.map((m) => first(m.first))].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'sv'));
  const me = (process.env.HOUSEHOLD ?? '').toLowerCase();
  return (
    <>
      <h1 className="text-2xl font-extrabold">Inställningar</h1>
      <p className="text-[0.9375rem] text-dim">Gäller hela hushållet, på alla enheter. Det du inte ändrar följer standardvalen.</p>
      <SettingsForm initial={st} quick={[...new Set(quick)]} people={people}
        defaults={{ greetName: me === 'ulrika' ? 'Svensson' : me === 'fredrik' ? 'Fredrik' : '', colors: process.env.HOME_COLORS === 'skymning' ? 'skymning' : 'neutral', fixedPriceOre: fixedPriceOre() ?? 0 }} />
    </>
  );
}
