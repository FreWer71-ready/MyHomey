'use client';
import { useState, useTransition } from 'react';
import { saveSettings } from '@/app/actions/settings';
import { COLOR_SCHEMES, MAX_QUICK, type ColorScheme, type Settings } from '@/lib/settings';
import { Icon } from './Icon';
import { iconFor } from './ActionTiles';

type Defaults = { greetName: string; colors: ColorScheme; fixedPriceOre: number };

/** En rad med strömbrytare (44 px hög). */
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

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="flex flex-col gap-2 rounded-[1.25rem] bg-card p-4 lg:p-5">
    <h2 className="text-[1.125rem] font-bold">{title}</h2>
    {children}
  </section>
);

/** Formuläret på Inställningar. Allt sparas på en gång med Spara. */
export function SettingsForm({ initial, quick, people, defaults }: { initial: Settings; quick: string[]; people: string[]; defaults: Defaults }) {
  const [s, setS] = useState<Settings>(initial);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => { setMsg(null); setS((x) => ({ ...x, [k]: v })); };

  // Snabbval: valda i ordning; tom lista = automatiskt urval.
  const chosen = (s.quick ?? []).filter((n) => quick.includes(n));
  const toggleQuick = (n: string) => set('quick', chosen.includes(n) ? chosen.filter((x) => x !== n) : chosen.length < MAX_QUICK ? [...chosen, n] : chosen);
  const move = (i: number, d: -1 | 1) => { const q = [...chosen]; const j = i + d; if (j < 0 || j >= q.length) return; [q[i], q[j]] = [q[j], q[i]]; set('quick', q); };
  const shownPeople = s.people ?? people;
  const togglePerson = (n: string) => set('people', shownPeople.includes(n) ? shownPeople.filter((x) => x !== n) : [...shownPeople, n]);

  const save = () => start(async () => {
    const r = await saveSettings(s);
    setMsg(r.ok ? { ok: true, text: 'Sparat ✓' } : { ok: false, text: r.error ?? 'Kunde inte spara' });
  });

  return (
    <div className="grid items-start gap-4 pb-24 lg:grid-cols-2">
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
            <button key={n} type="button" onClick={() => toggleQuick(n)} disabled={chosen.length >= MAX_QUICK} className="pill min-h-11 disabled:opacity-40">+ {n}</button>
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
        <Switch label="Elpris" detail="Elpriskortet, eller raden med fast pris i Hemmet" on={s.elpris !== false} set={(v) => set('elpris', v)} />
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

      <Section title="Elpris">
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

      <div className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] z-10 flex items-center justify-end gap-3 rounded-2xl border border-white/10 bg-[#1D222A]/95 p-2 shadow-lg md:right-4 md:bottom-4 md:left-[5rem]">
        {msg && <span role="status" className={`text-[0.9375rem] font-semibold ${msg.ok ? 'text-ok' : 'text-danger'}`}>{msg.text}</span>}
        <button type="button" onClick={save} disabled={busy} className={`pill min-h-12 !bg-sun px-6 font-bold !text-ink ${busy ? 'animate-pulse' : ''}`}>{busy ? 'Sparar …' : 'Spara'}</button>
      </div>
    </div>
  );
}
