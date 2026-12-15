'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { runFlow, runHueScene, runMood, runScene } from '@/app/actions/scene';
import { saveRoomButtons } from '@/app/actions/settings';
import { ROOM_BUTTONS, roomButtonKey, roomButtonName, type RoomButton } from '@/lib/settings';
import { Icon, type IconName } from './Icon';
import { iconFor } from './ActionTiles';

const SCENE_ICON: Record<string, IconName> = { ljust: 'sun', mys: 'moon', slack: 'power', stad: 'robot', varmt: 'bulb' };
const iconOf = (b: RoomButton): IconName => (b.kind === 'scene' ? SCENE_ICON[b.scene] : iconFor(b.name));

/**
 * Rumskortets knapprad (Styrning): tre ikonknappar utan text (fullt namn i aria-label/title) och pilen till detaljerna på
 * samma rad. Knapparna väljs per rum under "Ändra knappar" (rumsscener, rummets moods/Hue-scener och favoritflöden).
 */
export function RoomCard({ zoneId, room, buttons, options, children, alwaysOpen }: {
  zoneId: string; room: string; buttons: RoomButton[]; options: RoomButton[]; children?: React.ReactNode;
  /** Detaljerna alltid synliga, utan pilen (används i rumsbladet på Styrning). */
  alwaysOpen?: boolean;
}) {
  const router = useRouter();
  const [openState, setOpen] = useState(false);
  const open = alwaysOpen || openState;
  const [edit, setEdit] = useState<RoomButton[] | null>(null);
  const [state, setState] = useState<{ key: string; status: 'busy' | 'ok' | 'error'; msg?: string } | null>(null);
  const [busy, start] = useTransition();

  const run = (b: RoomButton) => {
    const key = roomButtonKey(b);
    setState({ key, status: 'busy' });
    start(async () => {
      const r = b.kind === 'scene' ? await runScene(zoneId, b.scene)
        : b.kind === 'mood' ? await runMood(b.id)
        : b.kind === 'flow' ? await runFlow(b.id, !!b.advanced)
        : await runHueScene(b.id, !!b.dynamic);
      setState({ key, status: r.ok ? 'ok' : 'error', msg: r.error });
      if (r.ok) { setTimeout(() => router.refresh(), 4000); setTimeout(() => router.refresh(), 10000); }
      setTimeout(() => setState(null), r.ok ? 2500 : 6000);
    });
  };
  const ring = (b: RoomButton) => {
    if (state?.key !== roomButtonKey(b)) return '';
    return state.status === 'busy' ? 'animate-pulse shadow-[0_0_0_3px_var(--color-fg)]' : state.status === 'ok' ? 'shadow-[0_0_0_3px_var(--color-ok)]' : 'shadow-[0_0_0_3px_var(--color-danger)]';
  };

  const chosen = edit ?? buttons;
  const toggle = (b: RoomButton) => {
    const k = roomButtonKey(b);
    setEdit((e) => { const cur = e ?? buttons; return cur.some((x) => roomButtonKey(x) === k) ? cur.filter((x) => roomButtonKey(x) !== k) : cur.length < ROOM_BUTTONS ? [...cur, b] : cur; });
  };
  const save = (list: RoomButton[]) => start(async () => {
    const r = await saveRoomButtons(zoneId, list);
    if (r.ok) { setEdit(null); router.refresh(); } else setState({ key: 'edit', status: 'error', msg: r.error });
  });

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-1.5">
        {buttons.map((b) => (
          <button key={roomButtonKey(b)} type="button" onClick={() => run(b)} disabled={state?.status === 'busy'}
            aria-label={`${roomButtonName(b)} i ${room}`} title={roomButtonName(b)}
            className={`flex size-12 shrink-0 items-center justify-center rounded-[0.875rem] border border-line bg-white/[0.05] transition-shadow hover:bg-white/[0.1] ${ring(b)}`}>
            <Icon name={iconOf(b)} size={24} />
          </button>
        ))}
        <span className="grow" />
        {!alwaysOpen && <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={`${open ? 'Dölj' : 'Visa'} detaljer för ${room}`}
          className="flex size-12 shrink-0 items-center justify-center rounded-[0.875rem] text-dim hover:bg-white/[0.06]">
          <span aria-hidden="true" className={`text-[1.5rem] leading-none transition-transform ${open ? 'rotate-90' : ''}`}>›</span>
        </button>}
      </div>
      {state?.status === 'error' && <p role="alert" className="text-[0.875rem] font-semibold text-danger">{state.msg ?? 'Det gick inte'}</p>}
      {open && (
        <div className="flex flex-col gap-3 border-t border-line pt-2">
          {edit ? (
            <div className="flex flex-col gap-2">
              <p className="text-[0.875rem] text-dim">Välj upp till {ROOM_BUTTONS} knappar ({chosen.length} valda), i den ordning du trycker.</p>
              <div className="flex flex-wrap gap-1.5">
                {options.map((b) => {
                  const i = chosen.findIndex((x) => roomButtonKey(x) === roomButtonKey(b));
                  return (
                    <button key={roomButtonKey(b)} type="button" aria-pressed={i >= 0} onClick={() => toggle(b)}
                      className={`pill min-h-11 max-w-full !whitespace-normal text-left ${i >= 0 ? 'on' : ''}`}>
                      <Icon name={iconOf(b)} size={18} />{i >= 0 ? `${i + 1}. ` : ''}{roomButtonName(b)}
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => save(chosen)} disabled={busy || chosen.length === 0} className="pill min-h-11 !bg-sun font-bold !text-ink disabled:opacity-40">Spara</button>
                <button type="button" onClick={() => save([])} disabled={busy} className="pill min-h-11">Standard</button>
                <button type="button" onClick={() => setEdit(null)} className="pill min-h-11">Avbryt</button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setEdit(buttons)} className="self-start text-[0.9375rem] font-semibold text-dim underline">Ändra knappar</button>
          )}
          {children}
        </div>
      )}
    </div>
  );
}
