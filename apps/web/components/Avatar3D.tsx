'use client';
import { useEffect, useRef } from 'react';
import type { BufferGeometry, NormalBufferAttributes } from 'three';
import { BASE_PATH } from '@/lib/paths';

// 3D-kroppen på Hälsa: en gråbeige modell byggd av enkla former (three.js), orange kantljus och en ring under fötterna.
// Roterar långsamt (ett varv på ~28 s). Reglaget under kroppen vrider den för hand (auto-rotationen pausar en stund).
// Laddas först i webbläsaren; saknas WebGL visas SVG-kroppen i BodyHud som förut. Stannar när den inte syns.
const SPEED = (Math.PI * 2) / 28; // rad/s
const HOLD_MS = 4000;

/** Ankare på kroppen (meter, modellens rum, framsida = +z) som en linje från ett nyckeltal på sidan följer medan kroppen roterar. */
export type Anchor = { key: string; side: 'l' | 'r'; y: number; p: [number, number, number] };
const EDGE = { l: 114, r: 306 }; // var tallet slutar i SVG-rutan 420 × 520

export default function Avatar3D({ anchors = [] }: { anchors?: Anchor[] }) {
  const box = useRef<HTMLDivElement>(null);
  const range = useRef<HTMLInputElement>(null);
  const angle = useRef(0.5);
  const hold = useRef(0);
  const svg = useRef<SVGSVGElement>(null);
  const A = useRef(anchors);
  useEffect(() => { A.current = anchors; });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let dead = false;
    let cleanup = () => {};
    (async () => {
      const THREE = await import('three');
      if (dead) return;
      let renderer: InstanceType<typeof THREE.WebGLRenderer>;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
      } catch {
        return; // inget WebGL: SVG-kroppen blir kvar
      }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setClearColor(0x000000, 0);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.domElement.style.cssText = 'width:100%;height:100%;display:block';
      renderer.domElement.setAttribute('aria-hidden', 'true');
      el.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(26, 420 / 520, 0.1, 50);
      camera.position.set(0, 1.25, 4.75);
      camera.lookAt(0, 0.82, 0);

      // Ljus: varmt huvudljus framifrån, orange kantljus bakifrån (ger konturen), svagt fyllnadsljus.
      scene.add(new THREE.HemisphereLight(0xb89a86, 0x120905, 0.9));
      const key = new THREE.DirectionalLight(0xffe6d0, 2.6); key.position.set(2.2, 3.2, 4); scene.add(key);
      const rimL = new THREE.DirectionalLight(0xff7a1a, 5); rimL.position.set(-3, 1.8, -3); scene.add(rimL);
      const rimR = new THREE.DirectionalLight(0xff9a40, 3.5); rimR.position.set(3, 1.2, -3); scene.add(rimR);

      const skin = new THREE.MeshStandardMaterial({ color: 0xcdc3b9, roughness: 0.6, metalness: 0.02 });
      const shorts = new THREE.MeshStandardMaterial({ color: 0x1b1b1f, roughness: 0.85, side: THREE.DoubleSide });
      const rig = new THREE.Group();
      scene.add(rig);
      const proc = new THREE.Group(); // modellen av enkla former; döljs om en egen modell (avatar.glb) finns
      rig.add(proc);
      const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
      const add = (g: BufferGeometry<NormalBufferAttributes>, m: InstanceType<typeof THREE.Material>, p: [number, number, number], s?: [number, number, number]) => {
        const mesh = new THREE.Mesh(g, m); mesh.position.set(...p); if (s) mesh.scale.set(...s); proc.add(mesh); return mesh;
      };
      /** Avsmalnande rör mellan två leder, med rundade ändar. */
      const tube = (a: InstanceType<typeof THREE.Vector3>, b: InstanceType<typeof THREE.Vector3>, r0: number, r1: number, m = skin) => {
        const dir = b.clone().sub(a); const len = dir.length();
        const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, 28, 1, true), m);
        mesh.position.copy(a).add(b).multiplyScalar(0.5);
        mesh.quaternion.setFromUnitVectors(V(0, 1, 0), dir.normalize());
        proc.add(mesh);
        for (const [p, r] of [[a, r0], [b, r1]] as const) add(new THREE.SphereGeometry(r, 24, 16), m, [p.x, p.y, p.z]);
      };
      /** Rotationskropp ur en jämn kurva (radie, höjd); z tryckt ihop så tvärsnittet blir ovalt. */
      const lathe = (pts: [number, number][], zs: number, m: InstanceType<typeof THREE.Material>) => {
        const curve = new THREE.CatmullRomCurve3(pts.map(([r, y]) => V(r, y, 0)));
        const g = new THREE.LatheGeometry(curve.getPoints(64).map((p) => new THREE.Vector2(Math.max(p.x, 0.001), p.y)), 48);
        add(g, m, [0, 0, 0], [1, 1, zs]);
      };

      // Huvud, hals, bål
      add(new THREE.SphereGeometry(1, 40, 28), skin, [0, 1.665, 0.004], [0.092, 0.117, 0.102]);
      tube(V(0, 1.5, 0), V(0, 1.6, 0), 0.056, 0.05);
      lathe([[0.001, 0.9], [0.158, 0.92], [0.172, 1.0], [0.166, 1.1], [0.18, 1.2], [0.2, 1.3], [0.212, 1.38], [0.15, 1.47], [0.064, 1.52], [0.001, 1.53]], 0.7, skin);
      // Shorts: höfter och övre låret
      lathe([[0.194, 0.76], [0.204, 0.88], [0.2, 1.0], [0.194, 1.065]], 0.74, shorts);
      // Armar och händer (båda sidor)
      for (const s of [-1, 1]) {
        tube(V(s * 0.222, 1.4, 0), V(s * 0.265, 1.13, 0), 0.058, 0.046);
        tube(V(s * 0.265, 1.13, 0), V(s * 0.293, 0.885, 0.03), 0.046, 0.033);
        add(new THREE.SphereGeometry(1, 20, 14), skin, [s * 0.297, 0.815, 0.035], [0.04, 0.075, 0.028]);
        // Ben
        tube(V(s * 0.1, 0.93, 0), V(s * 0.106, 0.5, 0.012), 0.1, 0.066);
        tube(V(s * 0.106, 0.5, 0.012), V(s * 0.098, 0.085, 0), 0.064, 0.038);
        add(new THREE.SphereGeometry(1, 20, 14), skin, [s * 0.098, 0.04, 0.05], [0.048, 0.04, 0.125]);
        // Shortsens ben
        const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.094, 0.106, 0.24, 28, 1, true), shorts);
        sh.position.set(s * 0.103, 0.775, 0.002); proc.add(sh);
      }

      // Egen modell: lägg filen som public/avatar.glb. Skalas till 1,77 m, centreras och ställs med fötterna på golvet.
      void (async () => {
        try {
          const url = `${BASE_PATH}/avatar.glb`;
          if (!(await fetch(url, { method: 'HEAD' })).ok) return;
          const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
          const gltf = await new GLTFLoader().loadAsync(url);
          if (dead) return;
          const model = gltf.scene;
          const bb = new THREE.Box3().setFromObject(model);
          model.scale.setScalar(1.77 / Math.max(bb.getSize(V(0, 0, 0)).y, 0.01));
          bb.setFromObject(model);
          const ctr = bb.getCenter(V(0, 0, 0));
          model.position.set(-ctr.x, -bb.min.y, -ctr.z);
          proc.visible = false;
          rig.add(model);
        } catch { /* ingen eller trasig modell: enkla kroppen blir kvar */ }
      })();

      // Ring och sken under fötterna (roterar inte)
      const ring = (r0: number, r1: number, op: number) => {
        const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 96), new THREE.MeshBasicMaterial({ color: 0xff8a2b, transparent: true, opacity: op, side: THREE.DoubleSide }));
        m.rotation.x = -Math.PI / 2; m.position.y = 0.004; scene.add(m);
      };
      ring(0.66, 0.672, 0.95); ring(0.5, 0.504, 0.4);
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const g2 = c.getContext('2d')!; const gr = g2.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, 'rgba(255,122,26,0.45)'); gr.addColorStop(1, 'rgba(255,122,26,0)'); g2.fillStyle = gr; g2.fillRect(0, 0, 128, 128);
      const glow = new THREE.Mesh(new THREE.CircleGeometry(0.85, 48), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
      glow.rotation.x = -Math.PI / 2; glow.position.y = 0.002; scene.add(glow);

      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const fit = () => {
        const w = el.clientWidth, h = el.clientHeight;
        if (w > 0 && h > 0) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
      };
      fit();
      const ro = new ResizeObserver(fit); ro.observe(el);

      let raf = 0, last = performance.now(), shown = -1, ready = false;
      const tick = (now: number) => {
        raf = requestAnimationFrame(tick);
        const dt = Math.min(0.05, (now - last) / 1000); last = now;
        if (!reduced && now > hold.current) angle.current += dt * SPEED;
        rig.rotation.y = angle.current;
        renderer.render(scene, camera);
        const sv = svg.current;
        if (sv) {
          const tmp = V(0, 0, 0), axis = V(0, 0, 0);
          for (const g of Array.from(sv.children) as SVGGElement[]) {
            const a = A.current.find((x) => x.key === g.dataset.k);
            if (!a) continue;
            tmp.set(...a.p).applyMatrix4(rig.matrixWorld);
            axis.set(0, a.p[1], 0).applyMatrix4(rig.matrixWorld);
            const behind = tmp.clone().applyMatrix4(camera.matrixWorldInverse).z < axis.applyMatrix4(camera.matrixWorldInverse).z - 0.03;
            tmp.project(camera);
            const x = ((tmp.x + 1) / 2) * 420, y = ((1 - tmp.y) / 2) * 520;
            g.children[0].setAttribute('d', `M${EDGE[a.side]} ${a.y} L${x.toFixed(1)} ${y.toFixed(1)}`);
            for (const c of [g.children[1], g.children[2]]) { c.setAttribute('cx', x.toFixed(1)); c.setAttribute('cy', y.toFixed(1)); }
            g.setAttribute('opacity', behind ? '0.3' : '1');
          }
        }
        const deg = Math.round(((((angle.current * 180) / Math.PI) % 360) + 360) % 360);
        if (deg !== shown && range.current) { range.current.value = String(deg); shown = deg; }
        if (!ready) { ready = true; el.closest('.h-hud-wrap')?.setAttribute('data-3d', '1'); }
      };
      const io = new IntersectionObserver(([e]) => {
        cancelAnimationFrame(raf);
        if (e.isIntersecting) { last = performance.now(); raf = requestAnimationFrame(tick); }
      });
      io.observe(el);

      cleanup = () => {
        cancelAnimationFrame(raf); io.disconnect(); ro.disconnect();
        el.closest('.h-hud-wrap')?.removeAttribute('data-3d');
        scene.traverse((o) => {
          const m = o as InstanceType<typeof THREE.Mesh>;
          m.geometry?.dispose();
          const mats = ([] as InstanceType<typeof THREE.Material>[]).concat((m.material as InstanceType<typeof THREE.Material> | InstanceType<typeof THREE.Material>[] | undefined) ?? []);
          for (const mat of mats) { (mat as InstanceType<typeof THREE.MeshBasicMaterial>).map?.dispose(); mat.dispose(); }
        });
        renderer.dispose(); renderer.domElement.remove();
      };
    })();
    return () => { dead = true; cleanup(); };
  }, []);

  return (
    <>
      <div className="h-3d" aria-hidden="true">
        <div ref={box} className="absolute inset-0" />
        <svg ref={svg} viewBox="0 0 420 520" className="absolute inset-0 size-full overflow-visible">
          {anchors.map((a) => (
            <g key={a.key} data-k={a.key} opacity="0">
              <path d={`M${EDGE[a.side]} ${a.y} L210 260`} className="h-flow" fill="none" stroke="#FF8A2B" strokeOpacity="0.7" strokeWidth="1.2" strokeDasharray="3 4" />
              <circle cx="210" cy="260" r="4" fill="#FF8A2B" className="h-ping" />
              <circle cx="210" cy="260" r="4" fill="#FFE3C7" stroke="#FF7A1A" strokeWidth="2" />
            </g>
          ))}
        </svg>
      </div>
      <label className="h-rot">
        <span className="h-label">Rotation</span>
        <input ref={range} type="range" min={0} max={359} step={1} defaultValue={29} aria-label="Vrid kroppen"
          onInput={(e) => { angle.current = (Number(e.currentTarget.value) * Math.PI) / 180; hold.current = performance.now() + HOLD_MS; }} />
      </label>
    </>
  );
}
