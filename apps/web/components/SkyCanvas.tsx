'use client';
import { useEffect, useRef } from 'react';
import type { SkyState } from '@/lib/sky';

type Cloud = { x: number; y: number; w: number; h: number; s: number; img: HTMLCanvasElement; phase: string; /** synlighet 0–1 och om molnet tonar bort */ o: number; out?: boolean };
type Drop = { x: number; y: number; l: number; v: number };
type Flake = { x: number; y: number; r: number; v: number; p: number };
type Star = { x: number; y: number; r: number; f: number; p: number };

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const FPS = 30;
const MAX_RAIN = 420, MAX_SNOW = 320, MAX_STARS = 120;

/**
 * Rörligt väderlager ovanpå väderbilden i kortet (storleken följer kortet): moln som driver med vinden, regn/snö efter mängd,
 * stjärnor en klar natt, dimma och blixtar. Vädret läses i varje bildruta och nivåerna glider mot det nya värdet (V2.27.2), så att
 * himlen aldrig hoppar när timmarna spelas upp. Lätt för plattan: ~30 bilder/s, pausar när sidan eller kortet inte syns,
 * ritar en stillbild vid "minska rörelse".
 */
export function SkyCanvas({ sky, el }: { sky: SkyState; el: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const cur = useRef({ sky, el });
  const still = useRef<(() => void) | null>(null);
  useEffect(() => { cur.current = { sky, el }; still.current?.(); }, [sky, el]);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    let W = 1, H = 1, area = 1;
    const resize = () => {
      W = canvas.clientWidth || 1; H = canvas.clientHeight || 1;
      // Antal efter kortets yta (1 = ett kort på mobilen, cirka 366 × 330 px), så att det blir lika tätt på stor skärm.
      area = clamp((W * H) / 120_000, 0.6, 2.5);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    /** Vad vädret just nu ska ge (antal per ytenhet, styrka 0–1). */
    const goal = () => {
      const { sky: s, el: e } = cur.current;
      const night = clamp((-e - 3) / 6, 0, 1); // stjärnorna tänds gradvis mellan −3° och −9°
      const east = Math.sin(((s.windFrom + 180) % 360) * (Math.PI / 180)); // på skärmen används vindens öst–västkomponent
      return {
        rain: s.condition === 'rain' || s.condition === 'storm' ? clamp(s.precip * 160, 90, MAX_RAIN) : 0,
        snow: s.condition === 'snow' ? clamp(s.precip * 220, 90, MAX_SNOW) : 0,
        stars: s.clouds < 0.65 ? night * (1 - s.clouds) : 0,
        fog: s.condition === 'fog' ? 1 : 0,
        vx: (Math.abs(east) < 0.2 ? 1 : Math.sign(east)) * (8 + clamp(s.wind, 0, 15) * 5), // px/s
        clouds: Math.round(2 + s.clouds * 9),
        phase: e < -6 ? 'night' : e < 6 ? 'dusk' : 'day',
      };
    };
    const lv = goal();

    // Varje moln ritas en gång till en egen liten bild (billigt att flytta varje bildruta).
    const makeCloud = (phase: string, o: number, x?: number): Cloud => {
      const rgb = phase === 'night' ? '150 160 195' : phase === 'dusk' ? '255 214 196' : '255 255 255';
      const w = rand(0.3, 0.6) * W, h = rand(0.12, 0.22) * H;
      const a = rand(0.14, 0.3) * (phase === 'night' ? 0.75 : 1) * (0.6 + cur.current.sky.clouds * 0.6);
      const img = document.createElement('canvas');
      img.width = Math.ceil(w * 1.6); img.height = Math.ceil(h * 3.2);
      const c = img.getContext('2d')!;
      for (let i = 0; i < 6; i++) {
        const cx = img.width / 2 + rand(-0.5, 0.5) * w, cy = img.height / 2 + rand(-0.3, 0.3) * h, r = rand(0.35, 0.6) * w * 0.5;
        const g = c.createRadialGradient(cx, cy, 0, cx, cy, r);
        g.addColorStop(0, `rgb(${rgb} / ${a})`);
        g.addColorStop(1, `rgb(${rgb} / 0)`);
        c.fillStyle = g;
        c.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
      return { x: x ?? rand(-0.2, 1) * W, y: rand(0.02, 0.5) * H, w, h, s: rand(0.6, 1.3), img, phase, o };
    };
    let clouds: Cloud[] = Array.from({ length: lv.clouds }, () => makeCloud(lv.phase, 1));
    // Läget som andel av kortet (0–1), så att allt följer med när kortet ändrar storlek.
    const drops: Drop[] = Array.from({ length: MAX_RAIN * 2.5 }, () => ({ x: rand(-0.1, 1.1), y: Math.random(), l: rand(10, 20), v: rand(380, 620) }));
    const flakes: Flake[] = Array.from({ length: MAX_SNOW * 2.5 }, () => ({ x: Math.random(), y: Math.random(), r: rand(1.2, 3.4), v: rand(22, 60), p: rand(0, 6.28) }));
    const stars: Star[] = Array.from({ length: MAX_STARS * 2.5 }, () => ({ x: Math.random(), y: rand(0, 0.6), r: rand(0.8, 2.2), f: rand(0.5, 2), p: rand(0, 6.28) }));
    let flash = 0, nextFlash = performance.now() + rand(4000, 9000);

    const draw = (t: number, dt: number, snap = false) => {
      const g = goal();
      // Nivåerna glider mot målet på ungefär 1,5–2 s.
      const k = snap ? 1 : 1 - Math.exp(-dt / 0.7);
      for (const key of ['rain', 'snow', 'stars', 'fog', 'vx'] as const) lv[key] += (g[key] - lv[key]) * k;
      const vx = lv.vx, slant = clamp(vx / 260, -0.4, 0.4);

      // Moln: fel antal eller fel ljus tonas bort och ersätts, ett i taget och mjukt.
      const stay = clouds.filter((c) => !c.out);
      const wrong = stay.find((c) => c.phase !== g.phase) ?? (stay.length > g.clouds ? stay[stay.length - 1] : undefined);
      if (snap) clouds = Array.from({ length: g.clouds }, () => makeCloud(g.phase, 1));
      else {
        if (wrong && !clouds.some((c) => c.out && c.o > 0.75)) wrong.out = true;
        if (stay.length < g.clouds && !stay.some((c) => c.o < 0.25)) clouds.push(makeCloud(g.phase, 0));
        clouds = clouds.filter((c) => !c.out || c.o > 0);
      }

      ctx.clearRect(0, 0, W, H);
      if (lv.stars > 0.01) {
        ctx.fillStyle = '#fff';
        const n = Math.round(MAX_STARS * area);
        for (let i = 0; i < n; i++) {
          const s = stars[i];
          // Stjärnorna tänds en efter en när det mörknar.
          const on = clamp(lv.stars * 1.3 * n - i, 0, 1);
          if (!on) break;
          ctx.globalAlpha = on * (0.5 + 0.5 * (0.5 + 0.5 * Math.sin((t / 1000) * s.f + s.p)));
          ctx.beginPath(); ctx.arc(s.x * W, s.y * H, s.r, 0, 6.283); ctx.fill();
        }
      }

      for (let i = 0; i < clouds.length; i++) {
        const c = clouds[i];
        c.x += vx * c.s * dt;
        c.o = clamp(c.o + (c.out ? -dt : dt) / 2, 0, 1);
        if (vx > 0 && c.x - c.w > W) Object.assign(c, makeCloud(c.phase, c.o, -c.w));
        if (vx < 0 && c.x + c.w < 0) Object.assign(c, makeCloud(c.phase, c.o, W + c.w));
        ctx.globalAlpha = c.o;
        ctx.drawImage(c.img, c.x - c.img.width / 2, c.y - c.img.height / 2);
      }
      ctx.globalAlpha = 1;

      if (lv.fog > 0.01) {
        for (let i = 0; i < 4; i++) {
          const y = H * (0.55 + i * 0.11), x = ((t / 1000) * 6 * (i % 2 ? 1 : -1) + i * 300) % (W * 2) - W * 0.5;
          const f = ctx.createRadialGradient(x, y, 0, x, y, W * 0.7);
          f.addColorStop(0, `rgb(220 228 240 / ${0.24 * lv.fog})`); f.addColorStop(1, 'rgb(220 228 240 / 0)');
          ctx.fillStyle = f; ctx.fillRect(0, y - H * 0.3, W, H * 0.6);
        }
      }

      const nRain = Math.round(lv.rain * area);
      if (nRain > 0) {
        ctx.strokeStyle = `rgb(205 222 248 / ${0.6 * clamp(lv.rain / 90, 0, 1)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        for (let i = 0; i < nRain; i++) {
          const d = drops[i];
          d.y += (d.v * dt) / H; d.x += (d.v * slant * dt) / W;
          if (d.y > 1) { d.y = -d.l / H; d.x = rand(-0.1, 1.1); }
          const x = d.x * W, y = d.y * H;
          ctx.moveTo(x, y); ctx.lineTo(x - d.l * slant, y - d.l);
        }
        ctx.stroke();
      }

      const nSnow = Math.round(lv.snow * area);
      if (nSnow > 0) {
        ctx.fillStyle = `rgb(255 255 255 / ${0.9 * clamp(lv.snow / 90, 0, 1)})`;
        for (let i = 0; i < nSnow; i++) {
          const f = flakes[i];
          f.y += (f.v * dt) / H; f.x += ((vx * 0.3 + Math.sin(t / 900 + f.p) * 12) * dt) / W;
          if (f.y > 1) { f.y = -4 / H; f.x = Math.random(); }
          if (f.x > 1.02) f.x = -0.02; else if (f.x < -0.02) f.x = 1.02;
          ctx.beginPath(); ctx.arc(f.x * W, f.y * H, f.r, 0, 6.283); ctx.fill();
        }
      }

      const thunder = cur.current.sky.thunder;
      if (thunder >= 0.3 && t > nextFlash) { flash = 1; nextFlash = t + rand(5000, 14000) / thunder; }
      if (flash > 0) {
        ctx.fillStyle = `rgb(235 240 255 / ${0.28 * flash})`;
        ctx.fillRect(0, 0, W, H);
        flash = flash > 0.5 && flash - dt * 6 <= 0.5 ? 0.9 : flash - dt * 4; // dubbelblixt
      }
    };

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      still.current = () => draw(0, 0, true);
      const ro = new ResizeObserver(() => { resize(); draw(0, 0, true); });
      ro.observe(canvas);
      return () => { still.current = null; ro.disconnect(); };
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
  }, []);

  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" />;
}
