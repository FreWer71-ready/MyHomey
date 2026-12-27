'use client';
import { useEffect, useRef, useState } from 'react';
import { phaseWeights, skyTint, solarElevation, type Condition, type Phase, type SkyState } from '@/lib/sky';
import { SkyCanvas } from './SkyCanvas';
import { BASE_PATH } from '@/lib/paths';

const ORDER: Phase[] = ['night', 'dusk', 'day'];

/** Dev: ?sky=villkor,solhöjd,mm,vind,moln (t.ex. rain,-10,2,8,0.9) för att se alla lägen. */
function devOverride(sky: SkyState): { sky: SkyState; el: number } | null {
  if (process.env.NODE_ENV !== 'development' || typeof window === 'undefined') return null;
  const q = new URLSearchParams(window.location.search).get('sky');
  if (!q) return null;
  const [c, el, mm, wind, clouds] = q.split(',');
  return {
    el: Number(el ?? 20),
    sky: { ...sky, condition: c as Condition, precip: Number(mm ?? 1), wind: Number(wind ?? 4), clouds: Number(clouds ?? 0.6), thunder: c === 'storm' ? 0.8 : 0 },
  };
}

/**
 * Väderscen inne i ett kort (Ute på Hem, Timme för timme på Väder; V2.26.0, tidigare hela appens bakgrund):
 * 1) väderbilder för natt/skymning/dag som tonar mjukt efter solens höjd,
 * 2) färgton för gyllene och blå timme, 3) rörligt väderlager (moln, regn, snö, stjärnor, blixtar),
 * 4) slöja för textens kontrast. Byte av väder tonas in över cirka 1 s. Kortet måste ha `isolate`.
 */
export function SkyScene({ condition, sky, el0, lat, lon }: { condition: Condition; sky: SkyState; el0: number; lat: number; lon: number }) {
  const [el, setEl] = useState(el0);
  const [override, setOverride] = useState<{ sky: SkyState; el: number } | null>(null);
  const [layers, setLayers] = useState([{ condition, key: 0 }]);

  const live = useRef(false);
  // Timprognosen (HourStrip) kan visa en annan timmes väder och ljus: 'wx-preview' med { sky, el }, eller null = nu.
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ sky: SkyState; el: number } | null>).detail;
      live.current = !!d;
      setOverride(d ?? devOverride(sky));
    };
    window.addEventListener('wx-preview', on);
    return () => window.removeEventListener('wx-preview', on);
  }, [sky]);

  useEffect(() => {
    if (!live.current) setOverride(devOverride(sky)); // en omhämtad sida ska inte avbryta uppspelningen
    const tick = () => setEl(solarElevation(Date.now(), lat, lon));
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, [lat, lon, sky]);

  const cond = override?.sky.condition ?? condition;
  useEffect(() => {
    setLayers((ls) => {
      const top = ls[ls.length - 1];
      return top.condition === cond ? ls : [top, { condition: cond, key: top.key + 1 }];
    });
  }, [cond]);
  useEffect(() => {
    if (layers.length < 2) return;
    const t = setTimeout(() => setLayers((ls) => ls.slice(-1)), 1300);
    return () => clearTimeout(t);
  }, [layers]);

  // Snabb övergång (1,2 s) när timprognosen byter timme, annars långsam efter dygnet (60 s).
  const [fast, setFast] = useState(false);
  useEffect(() => {
    setFast(true);
    const t = setTimeout(() => setFast(false), 2500);
    return () => clearTimeout(t);
  }, [override]);
  const dur = fast ? '1.2s ease-out' : '60s linear';

  const e = override?.el ?? el;
  const w = phaseWeights(e);
  // Rätt blandning: första synliga bilden täcker helt, nästa läggs på med sin andel av summan hittills.
  let acc = 0;
  const shown = ORDER.filter((p) => w[p] > 0.001).map((p, i) => {
    acc += w[p];
    return { phase: p, opacity: i === 0 ? 1 : w[p] / acc };
  });

  return (
    <div aria-hidden="true" className="sky-scene absolute inset-0 -z-10 overflow-hidden">
      {layers.map((l, i) => (
        <div key={l.key} className={i > 0 ? 'backdrop-fadein absolute inset-0' : 'absolute inset-0'}>
          {shown.map((s) => (
            // eslint-disable-next-line @next/next/no-img-element -- lokala bilder, tonas i lager
            <img key={s.phase}
              src={`${BASE_PATH}/bg/${l.condition}-${s.phase}.jpg`}
              alt="" decoding="async" className="backdrop-img"
              style={{ opacity: s.opacity, transition: `opacity ${dur}` }}
            />
          ))}
        </div>
      ))}
      <div className="absolute inset-0" style={{ background: skyTint(e), transition: `background ${dur}` }} />
      <SkyCanvas sky={override?.sky ?? sky} el={e} />
      <div className="sky-veil" />
    </div>
  );
}
