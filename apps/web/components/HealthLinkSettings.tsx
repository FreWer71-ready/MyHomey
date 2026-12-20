'use client';
import { useState, useTransition } from 'react';
import { createHealthKey } from '@/app/actions/health-key';
import { BASE_PATH } from '@/lib/paths';

// Inställningar → Hälsodata från telefonen: skapar en nyckel (visas en gång) och visar adressen och stegen för
// Android (HC Webhook, Health Connect) och iPhone (Health Auto Export). Nyckeln går aldrig via något annat än den här skärmen.
function Copy({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[0.875rem] text-dim">{label}</span>
      <div className="flex items-stretch gap-2">
        <code className="min-w-0 flex-1 break-all rounded-xl bg-black/30 px-3 py-2 text-[0.875rem]">{value}</code>
        <button type="button" className="pill min-h-11 shrink-0 px-4" onClick={() => { void navigator.clipboard?.writeText(value).then(() => { setDone(true); setTimeout(() => setDone(false), 2000); }); }}>
          {done ? 'Kopierat ✓' : 'Kopiera'}
        </button>
      </div>
    </div>
  );
}

export function HealthLinkSettings() {
  const [key, setKey] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const url = typeof window === 'undefined' ? '' : `${window.location.origin}${BASE_PATH}/api/health/ingest`;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[0.9375rem] text-dim">Telefonen skickar hälsodata (steg, sömn, puls, vikt, träning) hit med en egen nyckel. Data hamnar på Hälsa för det här hushållet.</p>
      {!key ? (
        <button type="button" disabled={busy} className={`pill min-h-12 self-start !bg-sun px-6 font-bold !text-ink disabled:opacity-40 ${busy ? 'animate-pulse' : ''}`}
          onClick={() => start(async () => { setErr(null); const r = await createHealthKey(); if (r.ok && r.key) setKey(r.key); else setErr(r.error ?? 'Kunde inte skapa nyckeln'); })}>
          {busy ? 'Skapar …' : 'Skapa nyckel'}
        </button>
      ) : (
        <div className="flex flex-col gap-3 rounded-[1.25rem] bg-card p-4">
          <p role="status" className="font-semibold text-ok">Nyckeln visas bara nu. Kopiera den till appen innan du stänger.</p>
          <Copy label="Adress (URL)" value={url} />
          <Copy label="Rubrik (header): namn Authorization, värde" value={`Bearer ${key}`} />
        </div>
      )}
      {err && <p role="alert" className="font-semibold text-danger">{err}</p>}
      <details className="rounded-[1.25rem] bg-card p-4" open>
        <summary className="min-h-11 cursor-pointer font-semibold">Android (HC Webhook)</summary>
        <ol className="mt-2 flex list-decimal flex-col gap-1.5 pl-5 text-[0.9375rem]">
          <li>Låt hälsoappen (Samsung Health, Fitbit, Garmin …) dela med Health Connect.</li>
          <li>Installera HC Webhook (Naveen MC) och ge läsrätt för steg, sömn, puls, vilopuls, HRV, vikt, kroppsfett, träning, distans, aktiva kalorier och syremättnad.</li>
          <li>Tryck Skapa nyckel. Lägg till en webhook i appen med adressen, metod POST, JSON, och en rubrik Authorization med värdet som visas.</li>
          <li>Första gången: synka manuellt med start 30 dagar bakåt. Sedan automatiskt (t.ex. varje timme).</li>
        </ol>
      </details>
      <details className="rounded-[1.25rem] bg-card p-4">
        <summary className="min-h-11 cursor-pointer font-semibold">iPhone (Health Auto Export)</summary>
        <p className="mt-2 text-[0.9375rem]">Automation → REST API, format JSON, samma adress och rubrik. Datatyper: Hälsomått och Träning.</p>
      </details>
      <p className="text-[0.875rem] text-dim">En ny nyckel ersätter inte den gamla; båda fungerar.</p>
    </div>
  );
}
