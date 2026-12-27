'use client';
import { useEffect, useRef } from 'react';
import type { SkyState } from '@/lib/sky';

type Cloud = { x: number; y: number; w: number; h: number; s: number; img: HTMLCanvasElement; /** synlighet 0–1 och om molnet tonar bort */ o: number; out?: boolean };
type Drop = { x: number; y: number; l: number; v: number };
type Flake = { x: number; y: number; r: number; v: number; p: number };
type Star = { x: number; y: number; r: number; f: number; p: number };

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const FPS = 30;

/**
 * Rörligt väderlager ovanpå väderbilden i kortet (storleken följer kortet): moln som driver med vinden, regn/snö efter mängd,
 * stjärnor en klar natt, dimma och blixtar. Lätt för plattan: ~30 bilder/s, pausar när sidan
 * eller kortet inte syns, ritar en stillbild vid "minska rörelse".
 */
export function SkyCanvas({ sky, el }: { sky: SkyState; el: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  // Moln, regn och snö följer med när vädret byts (timmarna spelas upp), så att himlen inte hoppar.
  const keep = useRef<{ phase: string; clouds: Cloud[]; drops: Drop[]; flakes: Flake[]; stars: Star[] }>({ phase: '', clouds: [], drops: [], flakes: [], stars: [] });

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    let W = 0, H = 0;
    const resize = () => {
      W = canvas.clientWidth || 1; H = canvas.clientHeight || 1;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const night = el < -6, dusk = !night && el < 6;
    const wet = sky.condition === 'rain' || sky.condition === 'storm';
    const snowy = sky.condition === 'snow';
    // Vinden blåser mot (från + 180°); på skärmen används öst–västkomponenten.
    const toward = ((sky.windFrom + 180) % 360) * (Math.PI / 180);
    const east = Math.sin(toward);
    const dir = Math.abs(east) < 0.2 ? 1 : Math.sign(east);
    const vx = dir * (8 + clamp(sky.wind, 0, 15) * 5); // px/s
    const cloudRGB = night ? '150 160 195' : dusk ? '255 214 196' : '255 255 255';

    // Varje moln ritas en gång till en egen liten bild (billigt att flytta varje bildruta).
    const makeCloud = (x?: number): Cloud => {
      const w = rand(0.3, 0.6) * W, h = rand(0.12, 0.22) * H;
      const a = rand(0.14, 0.3) * (night ? 0.75 : 1) * (0.6 + sky.clouds * 0.6);
      const img = document.createElement('canvas');
      img.width = Math.ceil(w * 1.6); img.height = Math.ceil(h * 3.2);
      const c = img.getContext('2d')!;
      for (let i = 0; i < 6; i++) {
        const cx = img.width / 2 + rand(-0.5, 0.5) * w, cy = img.height / 2 + rand(-0.3, 0.3) * h, r = rand(0.35, 0.6) * w * 0.5;
        const g = c.createRadialGradient(cx, cy, 0, cx, cy, r);
        g.addColorStop(0, `rgb(${cloudRGB} / ${a})`);
        g.addColorStop(1, `rgb(${cloudRGB} / 0)`);
        c.fillStyle = g;
        c.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
      return { x: x ?? rand(-0.2, 1) * W, y: rand(0.02, 0.5) * H, w, h, s: rand(0.6, 1.3), img, o: 1 };
    };
    // Antal efter kortets yta (1 = ett kort på mobilen, cirka 366 × 330 px), så att det blir lika tätt på stor skärm.
    const area = clamp((W * H) / 120_000, 0.6, 2.5);
    const phase = night ? 'night' : dusk ? 'dusk' : 'day';
    const old = keep.current;
    /** Behåller de som finns och fyller på till `n`. */
    const fit = <T,>(prev: T[], n: number, make: () => T): T[] => [...prev.slice(0, n), ...Array.from({ length: Math.max(0, n - prev.length) }, make)];
    const nClouds = Math.round(2 + sky.clouds * 9);
    const stay = old.phase === phase ? old.clouds.filter((c) => !c.out) : [];
    const first = old.phase === '';
    let clouds: Cloud[] = [
      ...old.clouds.filter((c) => !stay.includes(c)).map((c) => ({ ...c, out: true })),
      ...stay.map((c, i) => (i < nClouds ? c : { ...c, out: true })),
      ...Array.from({ length: Math.max(0, nClouds - stay.length) }, () => ({ ...makeCloud(), o: first ? 1 : 0 })),
    ];
    const nRain = wet ? Math.round(clamp(sky.precip * 160, 90, 420) * area) : 0;
    const drops: Drop[] = fit(old.drops, nRain, () => ({ x: rand(0, W), y: rand(0, H), l: rand(10, 20), v: rand(380, 620) }));
    const nSnow = snowy ? Math.round(clamp(sky.precip * 220, 90, 320) * area) : 0;
    const flakes: Flake[] = fit(old.flakes, nSnow, () => ({ x: rand(0, W), y: rand(0, H), r: rand(1.2, 3.4), v: rand(22, 60), p: rand(0, 6.28) }));
    const nStars = night && sky.clouds < 0.65 ? Math.round(120 * (1 - sky.clouds) * area) : 0;
    const stars: Star[] = fit(old.stars, nStars, () => ({ x: rand(0, W), y: rand(0, H * 0.6), r: rand(0.8, 2.2), f: rand(0.5, 2), p: rand(0, 6.28) }));
    const slant = clamp(vx / 260, -0.4, 0.4);
    keep.current = { phase, clouds, drops, flakes, stars };
    let flash = 0, nextFlash = performance.now() + rand(4000, 9000);

    const draw = (t: number, dt: number) => {
      ctx.clearRect(0, 0, W, H);

      for (const s of stars) {
        ctx.globalAlpha = 0.5 + 0.5 * (0.5 + 0.5 * Math.sin(t / 1000 * s.f + s.p));
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.283); ctx.fill();
      }
      ctx.globalAlpha = 1;

      for (const c of clouds) {
        c.x += vx * c.s * dt;
        c.o = c.out ? c.o - dt / 1.2 : Math.min(1, c.o + dt / 1.2);
        ctx.globalAlpha = clamp(c.o, 0, 1);
        if (dir > 0 && c.x - c.w > W) Object.assign(c, makeCloud(-c.w));
        if (dir < 0 && c.x + c.w < 0) Object.assign(c, makeCloud(W + c.w));
        ctx.drawImage(c.img, c.x - c.img.width / 2, c.y - c.img.height / 2);
      }
      ctx.globalAlpha = 1;
      if (clouds.some((c) => c.out && c.o <= 0)) {
        clouds = clouds.filter((c) => !c.out || c.o > 0);
        keep.current.clouds = clouds;
      }

      if (sky.condition === 'fog') {
        for (let i = 0; i < 4; i++) {
          const y = H * (0.55 + i * 0.11), x = ((t / 1000) * 6 * (i % 2 ? 1 : -1) + i * 300) % (W * 2) - W * 0.5;
          const g = ctx.createRadialGradient(x, y, 0, x, y, W * 0.7);
          g.addColorStop(0, 'rgb(220 228 240 / 0.24)'); g.addColorStop(1, 'rgb(220 228 240 / 0)');
          ctx.fillStyle = g; ctx.fillRect(0, y - H * 0.3, W, H * 0.6);
        }
      }

      if (drops.length) {
        ctx.strokeStyle = 'rgb(205 222 248 / 0.6)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        for (const d of drops) {
          d.y += d.v * dt; d.x += d.v * slant * dt;
          if (d.y > H) { d.y = -d.l; d.x = rand(-0.1, 1.1) * W; }
          ctx.moveTo(d.x, d.y); ctx.lineTo(d.x - d.l * slant, d.y - d.l);
        }
        ctx.stroke();
      }

      if (flakes.length) {
        ctx.fillStyle = 'rgb(255 255 255 / 0.9)';
        for (const f of flakes) {
          f.y += f.v * dt; f.x += (vx * 0.3 + Math.sin(t / 900 + f.p) * 12) * dt;
          if (f.y > H) { f.y = -4; f.x = rand(0, W); }
          if (f.x > W + 5) f.x = -5; else if (f.x < -5) f.x = W + 5;
          ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.283); ctx.fill();
        }
      }

      if (sky.thunder >= 0.3) {
        if (t > nextFlash) { flash = 1; nextFlash = t + rand(5000, 14000) / sky.thunder; }
        if (flash > 0) {
          ctx.fillStyle = `rgb(235 240 255 / ${0.28 * flash})`;
          ctx.fillRect(0, 0, W, H);
          flash = flash > 0.5 && flash - dt * 6 <= 0.5 ? 0.9 : flash - dt * 4; // dubbelblixt
        }
      }
    };

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      clouds = clouds.filter((c) => !c.out).map((c) => ({ ...c, o: 1 }));
      keep.current.clouds = clouds;
      draw(0, 0);
      const ro = new ResizeObserver(() => { resize(); draw(0, 0); });
      ro.observe(canvas);
      return () => ro.disconnect();
    }

    let raf = 0, seen = true, last = performance.now(), acc = 0;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      acc += t - last; last = t;
      if (acc < 1000 / FPS) return;
      draw(t, Math.min(acc, 100) / 1000);
      acc = 0;
    };
    const start = () => { cancelAnimationFrame(raf); if (document.hidden || !seen) return; last = performance.now(); raf = requestAnimationFrame(loop); };
    const onVis = () => (document.hidden ? cancelAnimationFrame(raf) : start());
    start();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const io = new IntersectionObserver(([x]) => { seen = x.isIntersecting; start(); });
    io.observe(canvas);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
    };
    // Starta om bara när vädret eller dygnsfasen faktiskt ändras (inte vid varje uppdatering).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(sky), el < -6 ? 'night' : el < 6 ? 'dusk' : 'day']);

  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" />;
}
