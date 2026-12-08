'use client';
import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { hideFlight } from '@/app/actions/flights';

/** Tar bort ett felaktigt hittat flyg ur historiken. */
export function HideFlight({ id, label }: { id: string; label: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  return (
    <button type="button" disabled={busy} aria-label={`Ta bort flyget ${label}`}
      onClick={() => { if (confirm('Ta bort flyget?')) start(async () => { const r = await hideFlight(id); if (r.ok) router.refresh(); }); }}
      className={`pill size-11 shrink-0 justify-center !px-0 text-[0.875rem] ${busy ? 'animate-pulse' : ''}`}>✕</button>
  );
}
