'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { runLights } from '@/app/actions/scene';
import { dimLabel, dimTargets, roomDimState, type DimLight } from '@/lib/room-dim';
import { Icon, type IconName } from './Icon';

/**
 * Av/på och ljusstyrka för en grupp lampor (ett rum eller hela huset), Homey. Tryck på ikonen tänder/släcker,
 * reglaget ställer ljusstyrkan (skickas först när man slutat dra). Släckt: "Av", grått och låst reglage.
 */
function useDim(lights: DimLight[], short = false) {
  const router = useRouter();
  const server = roomDimState(lights);
  const [on, setOn] = useState(server.on);
  const [level, setLevel] = useState(server.level);
  const [allOn, setAllOn] = useState(false); // rummet tändes här: då gäller reglaget alla lampor med dimmer
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pending = useRef(false);

  // Nya värden från Homey tar över när inget väntar på att skickas.
  useEffect(() => {
    if (pending.current) return;
    setOn(server.on);
    setLevel(server.level);
    setAllOn(false);
  }, [server.on, server.level]);

  const send = async (ids: string[], c: { on?: boolean; dim?: number }) => {
    if (!ids.length) return;
    setBusy(true);
    const r = await runLights(ids, c);
    setBusy(false);
    pending.current = false;
    setError(r.ok ? undefined : r.error ?? 'Det gick inte');
    if (r.ok) { setTimeout(() => router.refresh(), 3500); setTimeout(() => router.refresh(), 9000); }
  };

  const toggle = () => {
    const next = !on;
    setOn(next);
    setAllOn(next);
    pending.current = true;
    clearTimeout(timer.current);
    void send(lights.map((l) => l.id), { on: next });
  };
  const change = (v: number) => {
    setLevel(v);
    pending.current = true;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void send(dimTargets(lights, allOn), { dim: v / 100 }), 450);
  };

  const canDim = lights.some((l) => l.canDim);
  return { on, level, busy, error, toggle, change, canDim, label: dimLabel({ ...server, on, level }, short) };
}

function Slider({ d, name }: { d: ReturnType<typeof useDim>; name: string }) {
  return (
    <input type="range" min={1} max={100} value={d.level} disabled={!d.on} onChange={(e) => d.change(Number(e.target.value))}
      aria-label={`Ljusstyrka ${name}`} aria-valuetext={d.label}
      className={`h-11 min-w-0 grow transition-opacity ${d.on ? 'accent-[var(--color-sun)]' : 'accent-[var(--color-dim)] opacity-40'}`} />
  );
}

const iconBtn = (on: boolean, busy: boolean) =>
  `flex size-11 shrink-0 items-center justify-center rounded-[0.875rem] transition ${on ? 'bg-sun/20 text-sun' : 'bg-white/[0.06] text-dim'} ${busy ? 'animate-pulse' : ''}`;

/** Liten ruta för ett rum: ikon (av/på), namn och temperatur (öppnar detaljerna), reglage. */
export function RoomDimTile({ id, name, icon, meta, lights, children }: {
  id: string; name: string; icon: IconName; meta?: React.ReactNode; lights: DimLight[]; children?: React.ReactNode;
}) {
  const d = useDim(lights, true);
  const hasLights = lights.length > 0;
  const sheet = `rum-blad-${id}`;
  return (
    <div className="flex flex-col rounded-[1.25rem] bg-card p-2.5">
      <div className="flex items-center gap-2">
        {hasLights ? (
          <button type="button" onClick={d.toggle} aria-pressed={d.on} aria-label={`${name}: ${d.on ? 'släck' : 'tänd'} lamporna`} className={iconBtn(d.on, d.busy)}>
            <Icon name={icon} size={24} />
          </button>
        ) : (
          <span className={iconBtn(false, false)} aria-hidden="true"><Icon name={icon} size={24} /></span>
        )}
        <button type="button" popoverTarget={sheet} aria-label={`Visa detaljer för ${name}`} className="flex min-h-11 min-w-0 grow flex-col justify-center text-left leading-tight">
          <span className="truncate text-[1rem] font-bold">{name}</span>
          <span className="flex items-center gap-1.5 truncate text-[0.875rem] text-dim">{meta}{hasLights && <span className={d.on ? 'text-sun' : ''}>{d.label}</span>}</span>
        </button>
      </div>
      {hasLights && d.canDim && <Slider d={d} name={name} />}
      {d.error && <p role="alert" className="text-[0.875rem] font-semibold text-danger">{d.error}</p>}
      {/* Detaljer i ett blad nedifrån: scener, TV och enskilda lampor. */}
      <div id={sheet} popover="auto"
        className="m-0 mt-auto max-h-[88dvh] w-full max-w-none overflow-hidden rounded-t-[1.25rem] bg-ground p-0 text-fg shadow-2xl backdrop:bg-black/60 md:m-auto md:w-[min(94vw,40rem)] md:rounded-[1.25rem]">
        <div className="bg-card">
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <h2 className="truncate text-[1.25rem] font-semibold">{name}</h2>
          <button type="button" popoverTarget={sheet} popoverTargetAction="hide" className="pill min-h-11">Stäng</button>
        </div>
        <div className="max-h-[calc(88dvh-4.5rem)] overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{children}</div>
        </div>
      </div>
    </div>
  );
}

/** Ett reglage för alla rum överst på sidan. */
export function HouseDim({ lights }: { lights: DimLight[] }) {
  const d = useDim(lights);
  if (!lights.length) return null;
  return (
    <div className="flex flex-col rounded-[1.25rem] bg-card p-2.5">
      <div className="flex items-center gap-2">
        <button type="button" onClick={d.toggle} aria-pressed={d.on} aria-label={`Hela huset: ${d.on ? 'släck' : 'tänd'} alla lampor`} className={iconBtn(d.on, d.busy)}>
          <Icon name="bulb" size={24} />
        </button>
        <span className="min-w-0 grow truncate text-[1.0625rem] font-bold">Hela huset</span>
        <span className={`shrink-0 text-[0.9375rem] font-semibold whitespace-nowrap tabular-nums ${d.on ? 'text-sun' : 'text-dim'}`}>{d.label}</span>
      </div>
      {d.canDim && <Slider d={d} name="hela huset" />}
      {d.error && <p role="alert" className="text-[0.875rem] font-semibold text-danger">{d.error}</p>}
    </div>
  );
}
