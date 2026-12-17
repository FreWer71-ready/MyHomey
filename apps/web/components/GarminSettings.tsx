'use client';
import { useState, useTransition } from 'react';
import { removeGarmin, saveGarminKey, saveGarminPrefs, testGarmin } from '@/app/actions/sources';
import { GARMIN_METRICS, pickMetrics, type GarminMetric } from '@/lib/sources/garmin';
import { sourceName, type AdminSourceRow, type MySource } from '@/lib/sources/types';

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('sv-SE', { timeZone: 'Europe/Stockholm', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null);
const STATUS = { ok: ['Kopplad', 'text-ok'], error: ['Fel, försöker igen', 'text-danger'], invalid: ['Ogiltig nyckel', 'text-danger'], new: ['Ej testad', 'text-dim'] } as const;

/** Garmin-koppling för den inloggade: nyckel, status, test, val av mätvärden. Nyckeln skickas bara en väg (till servern) och visas aldrig igen. */
export function GarminSettings({ initial, configured, admin }: { initial: MySource | null; configured: boolean; admin: AdminSourceRow[] | null }) {
  const [src, setSrc] = useState<MySource | null>(initial);
  const [key, setKey] = useState('');
  const [enabled, setEnabled] = useState(initial?.enabled ?? true);
  const [metrics, setMetrics] = useState<GarminMetric[]>(pickMetrics(initial?.metrics));
  const [label, setLabel] = useState(initial?.label ?? '');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, run] = useTransition();
  const say = (ok: boolean, text: string) => setMsg({ ok, text });
  const mark = (status: MySource['status'], error?: string) => setSrc((s) => ({ ...(s ?? { provider: 'garmin', enabled, label: label || null, metrics, hasKey: true, lastSync: null, lastAttempt: null, nextRetry: null }), hasKey: true, status, error: error ?? null, lastSync: status === 'ok' ? new Date().toISOString() : s?.lastSync ?? null }));

  const saveKey = () => run(async () => {
    const r = await saveGarminKey(key);
    if (r.status) mark(r.status, r.error);
    if (r.ok) { setKey(''); say(true, 'Nyckeln sparad och testad ✓'); }
    else if (r.status) { setKey(''); say(false, `Nyckeln sparad, men testet misslyckades: ${r.error ?? 'okänt fel'}`); }
    else say(false, r.error ?? 'Kunde inte spara');
  });
  const test = () => run(async () => {
    const r = await testGarmin();
    if (r.status) mark(r.status, r.error);
    say(r.ok, r.ok ? 'Anslutningen fungerar ✓' : r.error ?? 'Testet misslyckades');
  });
  const savePrefs = () => run(async () => {
    const r = await saveGarminPrefs({ enabled, metrics, label });
    say(r.ok, r.ok ? 'Sparat ✓' : r.error ?? 'Kunde inte spara');
  });
  const remove = () => run(async () => {
    const r = await removeGarmin();
    if (r.ok) { setSrc(null); setConfirm(false); setLabel(''); say(true, 'Kopplingen är borttagen'); } else say(false, r.error ?? 'Kunde inte ta bort');
  });

  const [stText, stCls] = src?.hasKey ? STATUS[src.status] : (['Inte kopplad', 'text-dim'] as const);
  const input = 'min-h-11 w-full rounded-xl border border-line bg-black/20 px-3 text-[1rem]';

  return (
    <div className="flex flex-col gap-4">
      {!configured && <p className="rounded-xl bg-white/[0.06] p-3 text-[0.9375rem]">Garmin är inte påslaget på servern ännu: administratören behöver sätta <b>SOURCES_ENC_KEY</b> i Vercel.</p>}

      <section className="flex flex-col gap-1 rounded-[1.25rem] bg-card p-4" aria-label="Status">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[1.0625rem] font-bold">Status</span>
          <span className={`font-semibold ${stCls}`}>{stText}</span>
        </div>
        {src?.hasKey && (
          <p className="text-[0.9375rem] text-dim">
            {src.lastSync ? `Senast synkad ${when(src.lastSync)}` : 'Ännu inte synkad'}
            {src.status === 'error' && src.nextRetry ? ` · nästa försök ${when(src.nextRetry)}` : ''}
          </p>
        )}
        {src?.error && src.status !== 'ok' && <p className="text-[0.9375rem] text-danger">{src.error}</p>}
        {!src?.hasKey && <p className="text-[0.9375rem] text-dim">Dina Garmin-värden hämtas en gång i timmen och visas på Hem.</p>}
      </section>

      <section className="flex flex-col gap-2 rounded-[1.25rem] bg-card p-4" aria-label="API-nyckel">
        <h3 className="text-[1.0625rem] font-bold">{src?.hasKey ? 'Byt API-nyckel' : 'Lägg till API-nyckel'}</h3>
        <p className="text-[0.875rem] text-dim">Skapa nyckeln i Garmin Connect på webben (Inställningar, Personal API Key). Den visas bara en gång hos Garmin. Här sparas den krypterad och visas aldrig igen.</p>
        <input type="password" autoComplete="off" autoCapitalize="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} placeholder="Klistra in nyckeln" aria-label="Garmin API-nyckel" className={input} />
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={saveKey} disabled={busy || key.trim().length < 16 || !configured} className="pill min-h-11 !bg-sun px-5 font-bold !text-ink disabled:opacity-40">{busy ? 'Sparar …' : src?.hasKey ? 'Byt nyckel' : 'Spara och testa'}</button>
          {src?.hasKey && <button type="button" onClick={test} disabled={busy || !configured} className="pill min-h-11 px-5 disabled:opacity-40">Testa anslutningen</button>}
        </div>
      </section>

      {src?.hasKey && (
        <section className="flex flex-col gap-3 rounded-[1.25rem] bg-card p-4" aria-label="Visning">
          <h3 className="text-[1.0625rem] font-bold">Visning på Hem</h3>
          <label className="flex min-h-12 cursor-pointer items-center justify-between gap-4 border-b border-line pb-2">
            <span className="font-semibold">Garmin på</span>
            <input type="checkbox" role="switch" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="peer sr-only" />
            <span aria-hidden="true" className={`relative h-8 w-14 shrink-0 rounded-full transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-sun ${enabled ? 'bg-sun' : 'bg-white/15'}`}><span className={`absolute top-1 size-6 rounded-full bg-white shadow transition-[left] ${enabled ? 'left-7' : 'left-1'}`} /></span>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Namn på kortet</span>
            <input type="text" value={label} maxLength={30} onChange={(e) => setLabel(e.target.value)} placeholder="Tomt = förnamnet i e-postadressen" className={input} />
          </label>
          <div>
            <p className="mb-1.5 font-semibold">Mätvärden</p>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(GARMIN_METRICS) as GarminMetric[]).map((m) => {
                const on = metrics.includes(m);
                return <button key={m} type="button" aria-pressed={on} onClick={() => setMetrics(on ? metrics.filter((x) => x !== m) : [...metrics, m])} className={`pill min-h-11 ${on ? 'on' : ''}`}>{on ? '✓ ' : ''}{GARMIN_METRICS[m]}</button>;
              })}
            </div>
            {metrics.length === 0 && <p className="mt-1 text-[0.875rem] text-dim">Inget valt: alla mätvärden visas.</p>}
          </div>
          <button type="button" onClick={savePrefs} disabled={busy} className="pill min-h-11 self-start !bg-sun px-5 font-bold !text-ink">{busy ? 'Sparar …' : 'Spara val'}</button>
        </section>
      )}

      {msg && <p role="status" className={`text-[0.9375rem] font-semibold ${msg.ok ? 'text-ok' : 'text-danger'}`}>{msg.text}</p>}

      {src?.hasKey && (
        <div className="flex flex-wrap items-center gap-2">
          {confirm
            ? <><span className="text-[0.9375rem]">Ta bort nyckeln och sparad data?</span><button type="button" onClick={remove} disabled={busy} className="pill min-h-11 !text-danger">Ja, ta bort</button><button type="button" onClick={() => setConfirm(false)} className="pill min-h-11">Avbryt</button></>
            : <button type="button" onClick={() => setConfirm(true)} className="pill min-h-11 !text-danger">Ta bort koppling</button>}
        </div>
      )}

      {admin && (
        <section className="flex flex-col gap-2 rounded-[1.25rem] bg-card p-4" aria-label="Admin">
          <h3 className="text-[1.0625rem] font-bold">Admin: kopplade användare</h3>
          {admin.length === 0 ? <p className="text-[0.9375rem] text-dim">Ingen har kopplat något ännu.</p> : (
            <ul className="flex flex-col gap-1.5">
              {admin.map((r) => (
                <li key={`${r.email}|${r.provider}`} className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 rounded-xl bg-white/[0.05] px-3 py-2">
                  <span className="min-w-0"><span className="block truncate font-semibold">{sourceName(null, r.email)} · {r.provider}</span><span className="block truncate text-[0.8125rem] text-dim">{r.email}{r.household ? ` · ${r.household}` : ''}</span></span>
                  <span className={`text-[0.9375rem] font-semibold ${r.enabled ? STATUS[r.status][1] : 'text-dim'}`}>{r.enabled ? STATUS[r.status][0] : 'Av'}{r.lastSync ? ` · ${when(r.lastSync)}` : ''}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-[0.8125rem] text-dim">Nycklar och tokens visas aldrig.</p>
        </section>
      )}
    </div>
  );
}
