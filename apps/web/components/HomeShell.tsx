'use client';
import { useEffect, useState } from 'react';
import { Clock } from './Clock';

/** Små förskjutningar (px) som vyn växlar mellan varje timme, mot inbränning på skärm som alltid är på. */
const SHIFTS = [[0, 0], [3, 0], [3, 3], [0, 3], [-2, 2], [-2, -2]];
const TZ = 'Europe/Stockholm';
const hourNow = () => Number(new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).format(Date.now()));
/** Nattläge 22–06: bara klocka, temperatur och larm, dämpat och varmare. Bara på större skärmar (surfplatta som alltid är på). */
const isNight = (h: number) => h >= 22 || h < 6;
/** Mobilen (under 768 px) får inget nattläge: telefonen släcker själv, och en svart ruta ser ut som ett fel. */
const BIG = 768;
/** Så länge skärmen hålls vaken efter ett tryck, skroll eller en tangent. */
const WAKE_MS = 5 * 60_000;

/** `footer`: läggs utanför den förskjutna ramen, så att `position: fixed` gäller skärmen (transform bryter fixed). */
export function HomeShell({ temp, alarms, footer, children }: { temp: string | null; alarms: number; footer?: React.ReactNode; children: React.ReactNode }) {
  const [hour, setHour] = useState<number | null>(null);
  const [wakeUntil, setWakeUntil] = useState(0);
  const [now, setNow] = useState(0);
  const [big, setBig] = useState(false);

  useEffect(() => {
    const tick = () => { setHour(hourNow()); setNow(Date.now()); setBig(window.innerWidth >= BIG); };
    tick();
    const id = setInterval(tick, 30_000);
    // All aktivitet håller skärmen vaken en stund, så att nattläget inte slår till mitt i användningen.
    const wake = () => setWakeUntil(Date.now() + WAKE_MS);
    const opts = { passive: true } as const;
    for (const ev of ['pointerdown', 'keydown', 'scroll'] as const) window.addEventListener(ev, wake, opts);
    return () => { clearInterval(id); for (const ev of ['pointerdown', 'keydown', 'scroll'] as const) window.removeEventListener(ev, wake); };
  }, []);

  const [x, y] = SHIFTS[(hour ?? 0) % SHIFTS.length];
  const night = big && hour != null && isNight(hour) && now > wakeUntil;

  return (
    <>
      <div style={{ transform: `translate(${x}px, ${y}px)` }} className="transition-transform duration-1000">{children}</div>
      {footer}
      {night && (
        <button
          type="button" aria-label="Väck skärmen"
          onClick={() => { setWakeUntil(Date.now() + WAKE_MS); setNow(Date.now()); }}
          className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-4 bg-[#0B0F14]"
        >
          <span className="flex flex-col items-center gap-3 opacity-30" style={{ transform: `translate(${x * 4}px, ${y * 4}px)` }}>
            <Clock show="time" className="text-[10rem] leading-none font-bold tracking-tight text-[#D8A13A] tabular-nums" />
            {temp && <span className="text-[3.5rem] font-semibold text-[#F0D9B5] tabular-nums">Ute {temp}</span>}
            {alarms > 0 && <span className="rounded-full bg-[#F85149] px-5 py-1 text-[1.5rem] font-semibold text-white">{alarms} {alarms === 1 ? 'varning' : 'varningar'}</span>}
          </span>
          <span className="absolute bottom-6 text-[1rem] text-[#8B98A5] opacity-80">Tryck för att visa allt</span>
        </button>
      )}
    </>
  );
}
