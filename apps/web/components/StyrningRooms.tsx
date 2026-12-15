'use client';
import { useMemo, useState } from 'react';
import { Icon } from './Icon';
import { filterRooms, modeCounts, type RoomMeta, type RoomMode } from '@/lib/room-filter';

/**
 * Rumskorten på Styrning med sök och filter (Alla / Tända / Släckta), "Tända först" och en rad med rum att hoppa till.
 * Korten är färdigrenderade på servern (`node`); här väljs bara vilka som visas och i vilken ordning.
 * Sökfältet och filterraden ligger fast överst när man skrollar (mobil först: 44 px höga knappar, raden sveps i sidled).
 */
export type StyrningRoom = RoomMeta & { node: React.ReactNode };

const MODES: { id: RoomMode; label: string }[] = [
  { id: 'alla', label: 'Alla' },
  { id: 'tanda', label: 'Tända' },
  { id: 'slackta', label: 'Släckta' },
];

/** `kort` = som förut (Hue); `ruta` = små rutor två i bredd med sök och filter på en rad (Homey). */
export function StyrningRooms({ rooms, variant = 'kort' }: { rooms: StyrningRoom[]; variant?: 'kort' | 'ruta' }) {
  const ruta = variant === 'ruta';
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<RoomMode>('alla');
  const [litFirst, setLitFirst] = useState(false);

  const counts = useMemo(() => modeCounts(rooms), [rooms]);
  const shown = useMemo(() => {
    const byId = new Map(rooms.map((r) => [r.id, r]));
    return filterRooms(rooms, { query, mode, litFirst }).map((id) => byId.get(id)!);
  }, [rooms, query, mode, litFirst]);

  // Filter behövs först när det finns något att välja mellan.
  const filterable = rooms.length > 3;

  const jump = (id: string) => {
    // Visa rummet även om ett filter döljer det, och skrolla dit.
    setQuery('');
    setMode('alla');
    requestAnimationFrame(() => document.getElementById(`rum-kort-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  return (
    <div className="flex flex-col gap-3">
      {filterable && ruta && (
        <div>
          <div role="group" aria-label="Sök och visa rum" className="scroll-x flex items-center gap-2 overflow-x-auto">
            <label className="shrink-0">
              <span className="sr-only">Sök rum</span>
              <input type="search" inputMode="search" enterKeyHint="search" autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Sök"
                className="min-h-11 w-28 rounded-full border border-line bg-card px-4 text-[1rem] text-fg placeholder:text-mute" />
            </label>
            {MODES.map((m) => (
              <button key={m.id} type="button" aria-pressed={mode === m.id} onClick={() => setMode(m.id)} className={`pill min-h-11 shrink-0 ${mode === m.id ? 'on' : ''}`}>
                {m.label} ({counts[m.id]})
              </button>
            ))}
          </div>
        </div>
      )}
      {filterable && !ruta && (
        <div className="sticky top-0 z-10 -mx-1 flex flex-col gap-2 bg-ground/90 px-1 py-2 backdrop-blur">
          <label className="relative block">
            <span className="sr-only">Sök rum</span>
            <input
              type="search" inputMode="search" enterKeyHint="search" autoComplete="off"
              value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Sök rum"
              className="min-h-11 w-full rounded-[0.875rem] border border-line bg-card px-4 text-[1rem] text-fg placeholder:text-mute"
            />
          </label>
          <div role="group" aria-label="Visa rum" className="scroll-x flex gap-2 overflow-x-auto">
            {MODES.map((m) => (
              <button key={m.id} type="button" aria-pressed={mode === m.id} onClick={() => setMode(m.id)}
                className={`pill min-h-11 shrink-0 ${mode === m.id ? 'on' : ''}`}>
                {m.label} ({counts[m.id]})
              </button>
            ))}
            <button type="button" aria-pressed={litFirst} onClick={() => setLitFirst((v) => !v)}
              className={`pill min-h-11 shrink-0 ${litFirst ? 'on' : ''}`}>
              <Icon name="bulb" size={18} />Tända först
            </button>
          </div>
          {/* Hoppa direkt till ett rum; en prick visar att lampor är tända. */}
          <nav aria-label="Hoppa till rum" className="scroll-x flex gap-2 overflow-x-auto">
            {rooms.map((r) => (
              <button key={r.id} type="button" onClick={() => jump(r.id)}
                className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-[0.9375rem] font-semibold text-dim hover:bg-white/[0.06]">
                {r.lit > 0 && <span aria-hidden="true" className="size-2 rounded-full bg-sun" />}
                {r.name}{r.lit > 0 && <span className="sr-only"> (lampor tända)</span>}
              </button>
            ))}
          </nav>
        </div>
      )}

      {shown.length > 0 ? (
        <section aria-label="Rum" className={ruta ? 'grid grid-cols-2 items-start gap-2 md:grid-cols-3 xl:grid-cols-4' : 'grid items-start gap-4 md:grid-cols-2 lg:gap-6 xl:grid-cols-3'}>
          {shown.map((r) => <div key={r.id} id={`rum-kort-${r.id}`} className="scroll-mt-[9.5rem]">{r.node}</div>)}
        </section>
      ) : (
        <p role="status" className="rounded-[1.25rem] bg-card p-5 text-[1.0625rem] text-dim">Inga rum matchar.</p>
      )}
    </div>
  );
}
