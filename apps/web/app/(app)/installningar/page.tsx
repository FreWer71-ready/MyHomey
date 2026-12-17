import { SettingsForm } from '@/components/SettingsForm';
import { loadFlows, loadHome, loadLocate, loadVariables } from '@/lib/data';
import { loadSettings } from '@/lib/settings-source';
import { buildQuickList } from '@/lib/quick';
import { fixedPriceOre } from '@/lib/prices';
import { parseBirthdays } from '@/lib/birthday';
import { phoneNames } from '@/app/actions/ping';
import { adminSources, mySources } from '@/lib/sources-source';
import { encryptionConfigured } from '@/lib/crypto';

/** Inställningar per hushåll: snabbval, vad som visas på Hem, närvaro, hälsning, färgschema och elpris. */
export default async function SettingsPage() {
  const [st, h, flows, vars, locate, phones, garmin, admin] = await Promise.all([
    loadSettings(), loadHome(), loadFlows().catch(() => []), loadVariables().catch(() => ({} as Record<string, unknown>)),
    loadLocate().catch(() => ({ members: [], items: [] })), phoneNames(),
    mySources().then((l) => l.find((x) => x.provider === 'garmin') ?? null), adminSources(),
  ]);
  // Födelsedagar i Vercel (BIRTHDAYS) visas som utgångsläge tills listan sparats här.
  const envBirthdays = parseBirthdays(process.env.BIRTHDAYS).map((b) => ({ name: b.name, date: `${String(b.month).padStart(2, '0')}-${String(b.day).padStart(2, '0')}` }));
  // Mobiler i Vercel (NTFY_TOPICS): bara namnen, kanalerna är hemliga.
  const own = new Set((st.phones ?? []).map((p) => p.name.toLowerCase()));
  const envPhones = phones.filter((n) => !own.has(n)).map((n) => n.charAt(0).toUpperCase() + n.slice(1));
  const quick = buildQuickList(h, flows, vars).map((a) => a.name.trim());
  const first = (n: string) => n.trim().split(/\s+/)[0];
  const people = [...new Set([...h.people.map((p) => first(p.name)), ...locate.members.map((m) => first(m.first))].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'sv'));
  const me = (process.env.HOUSEHOLD ?? '').toLowerCase();
  return (
    <>
      <h1 className="text-2xl font-extrabold">Inställningar</h1>
      <p className="text-[0.9375rem] text-dim">Gäller hela hushållet, på alla enheter. Det du inte ändrar följer standardvalen.</p>
      <SettingsForm initial={st} garmin={{ mine: garmin, configured: encryptionConfigured(), admin }} quick={[...new Set(quick)]} people={people}
        envBirthdays={envBirthdays} envPhones={envPhones} ntfyServer={process.env.NTFY_SERVER || 'https://ntfy.sh'}
        defaults={{ greetName: me === 'ulrika' ? 'Svensson' : me === 'fredrik' ? 'Fredrik' : '', colors: process.env.HOME_COLORS === 'skymning' ? 'skymning' : 'neutral', fixedPriceOre: fixedPriceOre() ?? 0, road: process.env.COMMUTE === 'road' }} />
    </>
  );
}
