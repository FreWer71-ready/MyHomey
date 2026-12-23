'use client';
import { useEffect, useState, useTransition } from 'react';
import { BASE_PATH } from '@/lib/paths';
import { HealthLinkSettings } from '@/components/HealthLinkSettings';
import { saveSettings } from '@/app/actions/settings';
import { COLOR_SCHEMES, MAX_QUICK, PAGES, pageOn, type ColorScheme, type Settings } from '@/lib/settings';
import { DEFAULT_SECTIONS, HEALTH_SECTIONS, SECTIONS, type Section } from '@/lib/briefing';
import { SOUND_DEVICE_KEY } from '@/lib/sound';
import { Icon } from './Icon';
import { iconFor } from './ActionTiles';
import { GarminSettings } from './GarminSettings';
import type { AdminSourceRow, MySource } from '@/lib/sources/types';

type Defaults = { greetName: string; colors: ColorScheme; fixedPriceOre: number; road: boolean };

/** Spotify-inloggning för hushållet: läget hämtas från /api/spotify, inloggningen sker hos Spotify. */
function SpotifyConnect() {
  const [st, setSt] = useState<{ configured?: boolean; connected?: boolean } | null>(null);
  useEffect(() => { fetch(`${BASE_PATH}/api/spotify`, { cache: 'no-store' }).then((r) => r.json()).then(setSt).catch(() => setSt({})); }, []);
  if (!st) return <p className="animate-pulse text-[0.875rem] text-dim">Kollar Spotify …</p>;
  if (st.configured === false) return <p className="text-[0.875rem] text-dim">Spotify-appen är inte inställd.</p>;
  return (
    <div className="flex min-h-12 flex-wrap items-center justify-between gap-2">
      <span className={`font-semibold ${st.connected ? 'text-ok' : 'text-dim'}`}>{st.connected ? 'Ansluten ✓' : 'Inte ansluten'}</span>
      <a href={`${BASE_PATH}/api/spotify/login`} className="pill min-h-11">{st.connected ? 'Byt Spotify-konto' : 'Anslut Spotify'}</a>
    </div>
  );
}

/** En rad med strömbrytare (44 px hög). */
/** Ljudnivå (dB): gäller bara den här enheten (sparas i webbläsaren), så att t.ex. surfplattan mäter men inte mobilen. */
function SoundSwitch() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    setOn(localStorage.getItem(SOUND_DEVICE_KEY) === '1');
  }, []);
  return <Switch label="Mät ljudnivå (dB) på den här enheten" detail="Gäller bara den här enheten och sparas direkt. Inget spelas in eller skickas." on={on}
    set={(v) => { setOn(v); if (v) localStorage.setItem(SOUND_DEVICE_KEY, '1'); else localStorage.removeItem(SOUND_DEVICE_KEY); }} />;
}

function Switch({ label, detail, on, set }: { label: string; detail?: string; on: boolean; set: (v: boolean) => void }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center justify-between gap-4 border-b border-line py-2 last:border-b-0">
      <span className="flex min-w-0 flex-col"><span className="font-semibold">{label}</span>{detail && <span className="text-[0.875rem] text-dim">{detail}</span>}</span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => set(e.target.checked)} className="peer sr-only" />
      <span aria-hidden="true" className={`relative h-8 w-14 shrink-0 rounded-full transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-sun ${on ? 'bg-sun' : 'bg-white/15'}`}>
        <span className={`absolute top-1 size-6 rounded-full bg-white shadow transition-[left] ${on ? 'left-7' : 'left-1'}`} />
      </span>
    </label>
  );
}

/** Dialogruta: bottenark på mobilen, mitt på skärmen på större. Esc eller tryck utanför stänger. */
function Dialog({ title, onClose, footer, children }: { title: string; onClose: () => void; footer: React.ReactNode; children: React.ReactNode }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('keydown', key); document.body.style.overflow = prev; };
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-4" onClick={onClose}>
      <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col rounded-t-[1.5rem] bg-ground sm:rounded-[1.5rem]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <h2 className="text-[1.25rem] font-bold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Stäng" className="btn !min-h-11 !w-11 !p-0">✕</button>
        </div>
        <div className="flex min-h-0 grow flex-col gap-3 overflow-y-auto overscroll-contain p-4">{children}</div>
        <div className="flex items-center justify-end gap-3 border-t border-line p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>
      </div>
    </div>
  );
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="flex min-w-0 flex-col gap-2 rounded-[1.25rem] bg-card p-4 lg:p-5">
    <h3 className="text-[1.0625rem] font-bold">{title}</h3>
    {children}
  </section>
);

/** Formuläret på Inställningar. Allt sparas på en gång med Spara. */
const REPORT_LABELS: Record<Section, [string, string]> = {
  vader: ['Väder', 'Nu, och imorgon från klockan 20'], namnsdag: ['Namnsdag', 'Dagens namnsdagar'], tag: ['Tåget', 'Avgång och när du ska gå'],
  forsta: ['Första/nästa händelse', 'Ur kalendern'], hemresa: ['Hemresan', 'Efter sista mötet'], bil: ['Bilresan', 'Restid och vägvarningar'],
  skola: ['Skolan', 'Barnens start och slut'], hemma: ['Hemmet', 'Lampor, temperatur, vem som är hemma, internet, fukt och batterier'],
  kvall: ['Kvällens händelser', 'Efter klockan 16'], avslut: ['Avslut', 'Ha en trevlig dag'],
  somn: ['Sömn', 'Hur länge du sov i natt'], steg: ['Steg', 'Igår'], puls: ['Vilopuls och HRV', 'Senaste värdet'], traning: ['Träning', 'Antal pass senaste veckan'], vikt: ['Vikt', 'Senaste vägningen'],
};

export function SettingsForm({ initial, quick, people, defaults, envBirthdays, envPhones, ntfyServer, garmin }: {
  initial: Settings; garmin: { mine: MySource | null; configured: boolean; admin: AdminSourceRow[] | null }; quick: string[]; people: string[]; defaults: Defaults;
  envBirthdays: { name: string; date: string }[]; envPhones: string[]; ntfyServer: string;
}) {
  const [s, setS] = useState<Settings>(initial);
  const [saved, setSaved] = useState(JSON.stringify(initial));
  const [open, setOpen] = useState<string | null>(null);
  const dirty = JSON.stringify(s) !== saved;
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const repOn: readonly Section[] = s.briefingSections ?? DEFAULT_SECTIONS;
  const toggleRep = (k: Section) => set('briefingSections', SECTIONS.filter((x) => (x === k ? !repOn.includes(k) : repOn.includes(x))));
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => { setMsg(null); setS((x) => ({ ...x, [k]: v })); };

  // Snabbval: valda i ordning; tom lista = automatiskt urval.
  const chosen = (s.quick ?? []).filter((n) => quick.includes(n));
  const toggleQuick = (n: string) => set('quick', chosen.includes(n) ? chosen.filter((x) => x !== n) : chosen.length < MAX_QUICK ? [...chosen, n] : chosen);
  const move = (i: number, d: -1 | 1) => { const q = [...chosen]; const j = i + d; if (j < 0 || j >= q.length) return; [q[i], q[j]] = [q[j], q[i]]; set('quick', q); };
  const shownPeople = s.people ?? people;
  const togglePerson = (n: string) => set('people', shownPeople.includes(n) ? shownPeople.filter((x) => x !== n) : [...shownPeople, n]);

  // Födelsedagar: utgår från Vercel (BIRTHDAYS) tills listan ändrats här.
  const bdays = s.birthdays ?? envBirthdays;
  const [bName, setBName] = useState('');
  const [bDate, setBDate] = useState('');
  const [withAge, setWithAge] = useState(true);
  const addBirthday = () => {
    const m = bDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!bName.trim() || !m) return;
    const year = withAge ? Number(m[1]) : undefined;
    set('birthdays', [...bdays, { name: bName.trim(), date: `${m[2]}-${m[3]}`, ...(year ? { year } : {}) }]);
    setBName(''); setBDate('');
  };
  // Ringa mobilen: mobiler i Vercel (bara namn) och tillagda här (namn + kanal).
  const phones = s.phones ?? [];
  const vercelPhones = envPhones.filter((n) => !s.hiddenPhones?.includes(n) && !phones.some((p) => p.name.toLowerCase() === n.toLowerCase()));
  const allPhones = [...vercelPhones, ...phones.map((p) => p.name)];
  /** Tillagda mobiler tas bort helt; de i Vercel döljs (hiddenPhones). */
  const removePhone = (n: string) => {
    if (phones.some((p) => p.name === n)) set('phones', phones.filter((p) => p.name !== n));
    else set('hiddenPhones', [...(s.hiddenPhones ?? []), n]);
    if (s.pingPeople) set('pingPeople', pingOn.filter((x) => x !== n));
  };
  const pingOn = s.pingPeople ?? allPhones;
  const togglePing = (n: string) => set('pingPeople', pingOn.includes(n) ? pingOn.filter((x) => x !== n) : [...pingOn, n]);
  const [pName, setPName] = useState('');
  const [help, setHelp] = useState<{ name: string; topic?: string } | null>(null);
  const addPhone = () => {
    if (!pName.trim()) return;
    const topic = `myhomey-${Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('')}`;
    const p = { name: pName.trim(), topic };
    set('phones', [...phones, p]);
    if (s.pingPeople) set('pingPeople', [...pingOn, p.name]);
    setPName(''); setHelp(p);
  };

  const save = (close = false) => start(async () => {
    const r = await saveSettings(s);
    if (r.ok) setSaved(JSON.stringify(s));
    setMsg(r.ok ? { ok: true, text: 'Sparat ✓' } : { ok: false, text: r.error ?? 'Kunde inte spara' });
    if (r.ok && close) setOpen(null);
  });

  const togglePage = (href: string) => {
    const h = s.hiddenPages ?? [];
    set('hiddenPages', pageOn(h, href) ? [...h, href] : h.filter((x) => x !== href));
  };
  // Vilka sidor som har egna inställningar (resten visas utan knapp).
  const HAS: Record<string, string> = { '/': 'hem', '/favoriter': 'favoriter', '/energi': 'energi', '/pendling': 'pendling' };
  const tiles = [
    ...PAGES.filter((p) => pageOn(s.hiddenPages, p.href) && HAS[p.href]).map((p) => ({ id: HAS[p.href], label: p.label })),
    { id: 'rapport', label: 'Talrapport' },
    { id: 'garmin', label: 'Garmin' },
    { id: 'telefon', label: 'Hälsodata från telefonen' },
    { id: 'allmant', label: 'Utseende' },
  ];
  const NO_SAVE = new Set(['garmin', 'telefon']); // egna knappar, ingen Spara
  const titles: Record<string, string> = { hem: 'Hem', favoriter: 'Styrning', energi: 'Energi', pendling: 'Pendling', rapport: 'Talrapport', garmin: 'Garmin', telefon: 'Hälsodata från telefonen', allmant: 'Utseende' };

  return (
    <div className="flex flex-col gap-5 pb-28">
      <section aria-labelledby="h-pages" className="flex flex-col gap-2">
        <h2 id="h-pages" className="text-[1.125rem] font-bold">1. Aktiva sidor</h2>
        <p className="text-[0.875rem] text-dim">Välj vilka sidor som finns i menyn.</p>
        <div className="rounded-[1.25rem] bg-card px-4 py-1 lg:px-5">
          {PAGES.map((p) => p.locked
            ? <div key={p.href} className="flex min-h-12 items-center justify-between gap-4 border-b border-line py-2 last:border-b-0"><span className="flex min-w-0 flex-col"><span className="font-semibold">{p.label}</span><span className="text-[0.875rem] text-dim">{p.locked}</span></span><span aria-hidden="true" className="text-dim">🔒</span></div>
            : <Switch key={p.href} label={p.label} on={pageOn(s.hiddenPages, p.href)} set={() => togglePage(p.href)} />)}
        </div>
      </section>

      <section aria-labelledby="h-set" className="flex flex-col gap-2">
        <h2 id="h-set" className="text-[1.125rem] font-bold">2. Inställningar per sida</h2>
        <p className="text-[0.875rem] text-dim">Tryck på en sida för dess inställningar.</p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {tiles.map((t) => (
            <button key={t.id} type="button" onClick={() => setOpen(t.id)} className="flex min-h-14 items-center justify-between gap-3 rounded-[1.25rem] bg-card px-4 text-left font-semibold">
              {t.label}<span aria-hidden="true" className="text-dim">›</span>
            </button>
          ))}
        </div>
        <p className="text-[0.875rem] text-dim">Övriga aktiva sidor har inga egna inställningar.</p>
      </section>

      {open && (
        <Dialog title={titles[open] ?? 'Inställningar'} onClose={() => setOpen(null)} footer={<>
          {msg && !NO_SAVE.has(open) && <span role="status" className={`mr-auto text-[0.9375rem] font-semibold ${msg.ok ? 'text-ok' : 'text-danger'}`}>{msg.text}</span>}
          <button type="button" onClick={() => setOpen(null)} className="pill min-h-12 px-5">Stäng</button>
          {!NO_SAVE.has(open) && <button type="button" onClick={() => save(true)} disabled={busy || !dirty} className={`pill min-h-12 !bg-sun px-6 font-bold !text-ink disabled:opacity-40 ${busy ? 'animate-pulse' : ''}`}>{busy ? 'Sparar …' : 'Spara'}</button>}
        </>}>
          {open === 'hem' && (<>
      <Section title="Ljud">
        <SoundSwitch />
      </Section>
      <Section title="Snabbval på Hem">
        <p className="text-[0.875rem] text-dim">{chosen.length ? `Valda i den här ordningen (högst ${MAX_QUICK}).` : 'Inga valda: Hem väljer automatiskt (Kväll, Släck, Städ, Chill).'}</p>
        {chosen.length > 0 && (
          <ol className="flex flex-col gap-1.5">
            {chosen.map((n, i) => (
              <li key={n} className="flex min-h-12 items-center gap-2 rounded-xl bg-white/[0.05] px-3">
                <Icon name={iconFor(n)} size={22} />
                <span className="min-w-0 grow truncate font-semibold">{n}</span>
                <button type="button" aria-label={`Flytta ${n} upp`} onClick={() => move(i, -1)} disabled={i === 0} className="btn !min-h-11 !w-11 !p-0 disabled:opacity-30">↑</button>
                <button type="button" aria-label={`Flytta ${n} ned`} onClick={() => move(i, 1)} disabled={i === chosen.length - 1} className="btn !min-h-11 !w-11 !p-0 disabled:opacity-30">↓</button>
                <button type="button" aria-label={`Ta bort ${n}`} onClick={() => toggleQuick(n)} className="btn !min-h-11 !w-11 !p-0">✕</button>
              </li>
            ))}
          </ol>
        )}
        <div className="flex flex-wrap gap-1.5 pt-1">
          {quick.filter((n) => !chosen.includes(n)).map((n) => (
            <button key={n} type="button" onClick={() => toggleQuick(n)} disabled={chosen.length >= MAX_QUICK} className="pill min-h-11 max-w-full !whitespace-normal text-left disabled:opacity-40">+ {n}</button>
          ))}
        </div>
        {chosen.length > 0 && <button type="button" onClick={() => set('quick', [])} className="self-start text-[0.875rem] text-dim underline">Återställ till automatiskt</button>}
      </Section>

      <Section title="Hem">
        <label className="flex flex-col gap-1 border-b border-line pb-3">
          <span className="font-semibold">Namn i hälsningen</span>
          <input type="text" value={s.greetName ?? defaults.greetName} maxLength={30} onChange={(e) => set('greetName', e.target.value)}
            placeholder="Tomt = ingen hälsning" className="min-h-11 rounded-xl border border-line bg-black/20 px-3 text-[1rem]" />
          <span className="text-[0.875rem] text-dim">Visas som &quot;Hej, …&quot; i rutan Nästa händelse.</span>
        </label>
        <Switch label="Namnsdag" detail="Under klockan" on={s.nameDays !== false} set={(v) => set('nameDays', v)} />
        <Switch label="För ett år sedan" detail="Vädret samma dag i fjol, i Ute-kortet" on={s.yearAgo !== false} set={(v) => set('yearAgo', v)} />
        <Switch label="Läs upp rapport" detail="Knappen i varningsraden" on={s.briefing !== false} set={(v) => set('briefing', v)} />
        <Switch label="Ringa mobilen" detail="Knapparna i varningsraden" on={s.ping !== false} set={(v) => set('ping', v)} />
      </Section>

      {people.length > 0 && (
        <Section title="Närvaro på Hem">
          <p className="text-[0.875rem] text-dim">Vilka som visas.</p>
          <div className="flex flex-wrap gap-1.5">
            {people.map((n) => (
              <button key={n} type="button" aria-pressed={shownPeople.includes(n)} onClick={() => togglePerson(n)} className={`pill min-h-11 ${shownPeople.includes(n) ? 'on' : ''}`}>
                {shownPeople.includes(n) ? '✓ ' : ''}{n}
              </button>
            ))}
          </div>
        </Section>
      )}

      <Section title="Fira födelsedagar">
        <p className="text-[0.875rem] text-dim">Grattisrutan visas när sidan laddas på dagen. Med födelseår står även åldern.</p>
        {bdays.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {bdays.map((b, i) => (
              <li key={`${b.name}-${i}`} className="flex min-h-12 items-center gap-2 rounded-xl bg-white/[0.05] px-3">
                <span className="min-w-0 grow truncate font-semibold">{b.name}</span>
                <span className="text-dim tabular-nums">{Number(b.date.slice(3))}/{Number(b.date.slice(0, 2))}{'year' in b && b.year ? ` ${b.year}` : ''}</span>
                <button type="button" aria-label={`Ta bort ${b.name}`} onClick={() => set('birthdays', bdays.filter((_, j) => j !== i))} className="btn !min-h-11 !w-11 !p-0">✕</button>
              </li>
            ))}
          </ul>
        )}
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto]">
          <input type="text" value={bName} onChange={(e) => setBName(e.target.value)} placeholder="Namn" maxLength={30} aria-label="Namn"
            className="col-span-2 min-h-11 rounded-xl border border-line bg-black/20 px-3 text-[1rem] sm:col-span-1" />
          <input type="date" value={bDate} onChange={(e) => setBDate(e.target.value)} aria-label="Födelsedatum" className="min-h-11 rounded-xl border border-line bg-black/20 px-3 text-[1rem]" />
          <button type="button" onClick={addBirthday} disabled={!bName.trim() || !bDate} className="pill min-h-11 disabled:opacity-40">Lägg till</button>
        </div>
        <label className="flex min-h-11 items-center gap-2 text-[0.9375rem]">
          <input type="checkbox" checked={withAge} onChange={(e) => setWithAge(e.target.checked)} className="size-5 accent-[var(--color-sun)]" />
          Visa åldern (födelseåret sparas)
        </label>
      </Section>

      <Section title="Ringa mobilen">
        <p className="text-[0.875rem] text-dim">Vilka som får en Ringa-knapp på Hem. Mobilen larmar via appen ntfy.</p>
        {allPhones.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {allPhones.map((n) => {
              const own = phones.find((p) => p.name === n);
              return (
                <li key={n} className="flex min-h-12 items-center gap-2 rounded-xl bg-white/[0.05] px-3">
                  <button type="button" aria-pressed={pingOn.includes(n)} onClick={() => togglePing(n)} className={`pill min-h-11 ${pingOn.includes(n) ? 'on' : ''}`}>{pingOn.includes(n) ? '✓ ' : ''}{n}</button>
                  <span className="grow" />
                  <button type="button" onClick={() => setHelp({ name: n, topic: own?.topic })} className="btn !min-h-11 px-3 text-[0.9375rem]">Så kopplar du</button>
                  <button type="button" aria-label={`Ta bort ${n}`} onClick={() => removePhone(n)} className="btn !min-h-11 !w-11 !p-0">✕</button>
                </li>
              );
            })}
          </ul>
        )}
        <div className="flex gap-2">
          <input type="text" value={pName} onChange={(e) => setPName(e.target.value)} placeholder="Förnamn" maxLength={30} aria-label="Förnamn för ny mobil"
            className="min-h-11 min-w-0 grow rounded-xl border border-line bg-black/20 px-3 text-[1rem]" />
          <button type="button" onClick={addPhone} disabled={!pName.trim()} className="pill min-h-11 disabled:opacity-40">Lägg till mobil</button>
        </div>
      </Section>

          </>)}
          {open === 'favoriter' && (<>
      <Section title="Spotify">
        <Switch label="Spotify-spelaren" detail="Kortet på Styrning" on={s.spotify !== false} set={(v) => set('spotify', v)} />
        <SpotifyConnect />
      </Section>

          </>)}
          {open === 'energi' && (<>
      <Section title="Elpris">
        <Switch label="Elpris" detail="Elpriskortet, eller raden med fast pris i Hemmet" on={s.elpris !== false} set={(v) => set('elpris', v)} />
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Fast pris att jämföra med</span>
          <span className="flex items-center gap-2">
            <input type="number" inputMode="numeric" min={0} max={1000} value={s.fixedPriceOre ?? defaults.fixedPriceOre}
              onChange={(e) => set('fixedPriceOre', Number(e.target.value) || 0)} className="min-h-11 w-28 rounded-xl border border-line bg-black/20 px-3 text-[1rem] tabular-nums" />
            <span className="text-dim">öre/kWh inkl. moms</span>
          </span>
          <span className="text-[0.875rem] text-dim">0 = ingen jämförelse (då visas elpriskortet).</span>
        </label>
      </Section>

          </>)}
          {open === 'pendling' && (<>
      <Section title="Vägläget">
        <Switch label="Vägläget" detail="Väg 56/E18 på Hem och Pendling (bilresor finns alltid i Sök resa)" on={s.road ?? defaults.road} set={(v) => set('road', v)} />
      </Section>

          </>)}
          {open === 'rapport' && (<>
      <Section title="Vad rapporten läser upp">
        <p className="text-[0.875rem] text-dim">Delar utan data hoppas över. Hälsodata läses bara upp med knappen i appen, aldrig via genvägsadressen.</p>
        {SECTIONS.filter((k) => !(HEALTH_SECTIONS as readonly string[]).includes(k)).map((k) => <Switch key={k} label={REPORT_LABELS[k][0]} detail={REPORT_LABELS[k][1]} on={repOn.includes(k)} set={() => toggleRep(k)} />)}
      </Section>
      <Section title="Hälsa">
        {HEALTH_SECTIONS.map((k) => <Switch key={k} label={REPORT_LABELS[k][0]} detail={REPORT_LABELS[k][1]} on={repOn.includes(k)} set={() => toggleRep(k)} />)}
        {s.briefingSections !== undefined && <button type="button" onClick={() => set('briefingSections', undefined)} className="self-start text-[0.875rem] text-dim underline">Återställ till automatiskt</button>}
      </Section>
          </>)}
          {open === 'telefon' && <HealthLinkSettings />}
          {open === 'garmin' && <GarminSettings initial={garmin.mine} configured={garmin.configured} admin={garmin.admin} />}
          {open === 'allmant' && (<>
      <Section title="Hälsa">
        <Switch label="Vatten och fett i kroppen" detail="Blå och gul fyllning i avataren (kroppsvatten, fettprocent)" on={s.bodyFill !== false} set={(v) => set('bodyFill', v)} />
      </Section>
      <Section title="Färgschema">
        <div className="flex flex-col gap-1.5" role="radiogroup" aria-label="Färgschema">
          {(Object.keys(COLOR_SCHEMES) as ColorScheme[]).map((k) => (
            <label key={k} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl bg-white/[0.04] px-3">
              <input type="radio" name="colors" checked={(s.colors ?? defaults.colors) === k} onChange={() => set('colors', k)} className="size-5 accent-[var(--color-sun)]" />
              <span className="font-semibold">{COLOR_SCHEMES[k]}</span>
            </label>
          ))}
        </div>
      </Section>

          </>)}
        </Dialog>
      )}

      {help && (
        <div role="dialog" aria-modal="true" aria-label={`Koppla ${help.name}s mobil`} className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 p-3 sm:items-center" onClick={() => setHelp(null)}>
          <div className="max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-[1.25rem] bg-card p-5 text-[0.9375rem]" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-[1.25rem] font-bold">Koppla {help.name}s mobil</h2>
              <button type="button" onClick={() => setHelp(null)} className="pill min-h-11">Stäng</button>
            </div>
            <p className="mb-3">Mobilen behöver appen <b>ntfy</b> och prenumerera på en hemlig kanal.{help.topic ? ' Kanalen nedan gäller bara den här mobilen; dela den inte.' : ' Kanalen för den här mobilen finns i Vercel (NTFY_TOPICS); den visas inte här.'}</p>
            {help.topic && (
              <p className="mb-3 rounded-xl bg-black/30 p-3"><span className="text-dim">Server:</span> {ntfyServer}<br /><span className="text-dim">Kanal:</span> <b className="break-all">{help.topic}</b></p>
            )}
            <h3 className="mt-2 font-bold">Android</h3>
            <ol className="mb-3 list-decimal pl-5">
              <li>Installera <b>ntfy</b> från Google Play.</li>
              <li>Tryck <b>+</b> och prenumerera på kanalen ovan (server {ntfyServer.replace(/^https:\/\//, '')}).</li>
              <li>I appens inställningar: slå på <b>Keep alerting for highest priority</b> (larmar tills du stänger).</li>
              <li>Tillåt notiser och stäng av batterioptimering för ntfy.</li>
            </ol>
            <h3 className="font-bold">iPhone</h3>
            <ol className="mb-3 list-decimal pl-5">
              <li>Installera <b>ntfy</b> från App Store.</li>
              <li>Tryck <b>+</b> och prenumerera på samma kanal.</li>
              <li>Tillåt notiser med ljud, och lägg ntfy som undantag i <b>Fokus</b>/Stör ej.</li>
            </ol>
            <p className="text-[0.875rem] text-dim">iPhone larmar en gång med ljud men inte om och om igen, och inte i ljudlöst läge. Ligger mobilen på ljudlöst: använd Hitta (Find My) för att spela ljud. Tryck Spara efter att du lagt till en mobil.</p>
          </div>
        </div>
      )}


      {dirty && !open && (
        <div className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] z-10 flex items-center justify-end gap-3 rounded-2xl border border-white/10 bg-[#1D222A]/95 p-2 shadow-lg md:right-4 md:bottom-4 md:left-[5rem]">
          {msg && <span role="status" className={`text-[0.9375rem] font-semibold ${msg.ok ? 'text-ok' : 'text-danger'}`}>{msg.text}</span>}
          <button type="button" onClick={() => save()} disabled={busy} className={`pill min-h-12 !bg-sun px-6 font-bold !text-ink ${busy ? 'animate-pulse' : ''}`}>{busy ? 'Sparar …' : 'Spara'}</button>
        </div>
      )}
      {!dirty && !open && msg?.ok && <p role="status" className="text-[0.9375rem] font-semibold text-ok">{msg.text}</p>}
    </div>
  );
}
