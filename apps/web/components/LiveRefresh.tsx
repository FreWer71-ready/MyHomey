'use client';
import { useCallback, useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { CACHE_MS, FAST_MS, isLive, refreshDelay, refreshOnArrival } from '@/lib/live';

type Row = { device_id?: string; capability_id?: string; value_num?: number | null; value_bool?: boolean | null; value_text?: string | null };
const FALLBACK_MS = 5 * 60_000;

/**
 * Hämtar om sidan när synliga värden ändras i Supabase (V2.29.0: lampor, dörrar m.m. inom 3 s, mätvärden högst en gång i minuten,
 * regler i lib/live.ts). Varje omhämtning tömmer klientens sidcache, så sidor som inte visar hemmets värden (Väder, Kalender …)
 * hämtas inte om, inte heller en dold flik; ändringen noteras och sidan uppdateras när man kommer till den.
 */
export function LiveRefresh() {
  const router = useRouter();
  const path = usePathname();
  const here = useRef(path);
  const changed = useRef(0);
  /** När sidorna i klientens minne hämtades. En omhämtning tömmer hela minnet, även för sidan som visas. */
  const fetched = useRef(new Map<string, number>());
  /** När innehållet på sidan som visas hämtades. */
  const loaded = useRef(0);

  const refresh = useCallback(() => {
    fetched.current.clear();
    loaded.current = Date.now();
    router.refresh();
  }, [router]);

  useEffect(() => {
    here.current = path;
    const now = Date.now(), at = fetched.current.get(path) ?? null;
    if (refreshOnArrival(path, at, changed.current, now)) return refresh();
    if (at === null || now - at >= CACHE_MS) fetched.current.set(path, now);
    loaded.current = fetched.current.get(path) ?? now;
  }, [path, refresh]);

  useEffect(() => {
    const sb = createClient();
    const seen = new Map<string, string>();
    let timer: ReturnType<typeof setTimeout> | undefined, due = Infinity;
    const run = () => {
      clearTimeout(timer);
      timer = undefined; due = Infinity;
      if (!document.hidden && isLive(here.current)) refresh();
    };
    const onChange = (e: { new?: Row }) => {
      const r = e?.new ?? {};
      const delay = refreshDelay(r.capability_id ?? '');
      if (delay === null) return;
      // Samma värde igen (bara ny tidsstämpel): inget att visa.
      if (r.device_id && r.capability_id) {
        const key = `${r.device_id}|${r.capability_id}`, v = JSON.stringify([r.value_num, r.value_bool, r.value_text]);
        if (seen.get(key) === v) return;
        seen.set(key, v);
      }
      if (delay === FAST_MS) changed.current = Date.now();
      const at = Date.now() + delay;
      if (at >= due) return;
      clearTimeout(timer);
      due = at;
      timer = setTimeout(run, delay);
    };
    const channel = sb
      .channel('capability_state')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'capability_state' }, onChange as (e: unknown) => void)
      .subscribe();
    const stale = () => Date.now() - loaded.current;
    // Reserv om Realtime tappar anslutningen, för alla sidor.
    const fallback = setInterval(() => { if (!document.hidden && stale() >= FALLBACK_MS - 5_000) refresh(); }, 60_000);
    // Tillbaka till fliken eller appen: visa det som hänt under tiden.
    const onVis = () => {
      if (document.hidden) return;
      if (stale() >= FALLBACK_MS || (isLive(here.current) && changed.current > loaded.current)) refresh();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      sb.removeChannel(channel);
      clearInterval(fallback);
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [refresh]);
  return null;
}
