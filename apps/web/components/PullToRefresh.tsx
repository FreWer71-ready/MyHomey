'use client';
import { useEffect, useRef, useState } from 'react';
import { useRefresh } from './RefreshButton';
import { Icon } from './Icon';

const TRIGGER = 70; // px att dra innan uppdateringen startar
const MAX = 110;

/**
 * Dra ned för att uppdatera (pekskärm, alla vyer): börjar bara när sidan är skrollad högst upp och draget är mer lodrätt än
 * vågrätt (så att Snabbvals svepbara rad och andra sidledes rader inte påverkas). Samma uppdatering som Uppdatera-knappen.
 */
export function PullToRefresh() {
  const { refresh, spin } = useRefresh();
  const [pull, setPull] = useState(0);
  const st = useRef<{ x: number; y: number; on: boolean } | null>(null);
  const cur = useRef(0);
  const run = useRef(refresh);
  useEffect(() => { run.current = refresh; });

  useEffect(() => {
    const start = (e: TouchEvent) => {
      if (window.scrollY > 0 || e.touches.length !== 1) { st.current = null; return; }
      st.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, on: false };
    };
    const move = (e: TouchEvent) => {
      const s = st.current;
      if (!s) return;
      const dx = e.touches[0].clientX - s.x, dy = e.touches[0].clientY - s.y;
      if (!s.on) {
        if (Math.abs(dx) > Math.abs(dy) || dy < 8) { if (Math.abs(dx) > 8 || dy < -8) st.current = null; return; }
        s.on = true;
      }
      cur.current = Math.min(MAX, Math.max(0, (dy - 8) * 0.55));
      setPull(cur.current);
    };
    const end = () => {
      if (st.current?.on && cur.current >= TRIGGER) run.current();
      st.current = null; cur.current = 0; setPull(0);
    };
    window.addEventListener('touchstart', start, { passive: true });
    window.addEventListener('touchmove', move, { passive: true });
    window.addEventListener('touchend', end);
    window.addEventListener('touchcancel', end);
    return () => {
      window.removeEventListener('touchstart', start); window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', end); window.removeEventListener('touchcancel', end);
    };
  }, []);

  const shown = pull > 0 || spin;
  const ready = pull >= TRIGGER;
  return (
    <div aria-hidden={!spin} role="status" aria-label={spin ? 'Uppdaterar' : undefined}
      className={`pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center transition-opacity ${shown ? 'opacity-100' : 'opacity-0'}`}
      style={{ transform: `translateY(calc(env(safe-area-inset-top, 0px) + ${spin && pull === 0 ? 16 : pull * 0.6}px))` }}>
      <span className={`flex size-10 items-center justify-center rounded-full border border-white/15 bg-[#1D222A] shadow-lg ${ready || spin ? 'text-sun' : 'text-dim'}`}>
        <Icon name="refresh" size={22} className={spin ? 'animate-spin' : ''} />
      </span>
    </div>
  );
}
