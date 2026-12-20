'use client';
import { useEffect, useRef } from 'react';
import type { BufferGeometry, Group, Material, NormalBufferAttributes } from 'three';
import { BASE_PATH } from '@/lib/paths';

// Kroppsfil per dashboard (env AVATAR, t.ex. avatar-ulrika); hår och glasögon i <AVATAR>-hair.glb / -glasses.glb. Bakhuvudets stubb bara på standardkroppen (Fredrik).
const KROPP = process.env.NEXT_PUBLIC_AVATAR || 'avatar';
const EGEN_HAR = KROPP === 'avatar';

// 3D-kroppen på Hälsa (three.js, laddas först i webbläsaren): en glaskropp byggd av enkla former som står på en våg som visar
// vikten. Inuti fylls kroppsvatten (blå vätska, nivå = % av längden) och fett (bärnsten, nivå = %), med vågor och glödande yta.
// Roterar långsamt (28 s/varv); dra i sidled för att vrida den själv. Linjerna från måtten på sidorna följer ankarpunkter i 3D.
// Saknas WebGL visas SVG-kroppen i BodyHud som förut. Stannar när den inte syns.
const SPEED = (Math.PI * 2) / 28; // rad/s
const HOLD_MS = 4000;
/** Armarna vrids från modellens A-pose till rakt ned: vinkel (rad) och hur långt ut från kroppen de hänger (andel av längden). */
const ARM_TILT = 0.62, ARM_OUT = 0.04;
const BASE = 0.055; // vågens höjd; kroppen står ovanpå
const H = 1.77; // kroppens längd (m)

/** Ankare på kroppen (meter, modellens rum, framsida = +z); en linje från måttet på sidan följer punkten medan kroppen roterar. */
export type Anchor = { key: string; side: 'l' | 'r'; y: number; p: [number, number, number]; c?: string; lv?: 'water' | 'fat' };
const EDGE = { l: 114, r: 306 }; // var måttet slutar i SVG-rutan 420 × 520

/**
 * Kumulativ volym under höjden h (andel 0–1) för en kropp. Nivån för "x % vatten/fett" är den höjd där x % av kroppens volym ligger under.
 * Standardtabell (ungefär en vuxen människa: ben ≈ 35 % av volymen upp till höften, bål och huvud resten) används tills modellens egen profil är beräknad.
 */
const DEFAULT_PROFILE: [number, number][] = [[0, 0], [0.04, 0.03], [0.25, 0.14], [0.47, 0.34], [0.55, 0.43], [0.63, 0.54], [0.72, 0.67], [0.82, 0.83], [0.87, 0.89], [0.92, 0.94], [1, 1]];
/** Höjd (0–H, meter) där andelen `f` av volymen ligger under, ur en profil av (höjd/H, kumulativ andel). */
export function levelFromProfile(profile: [number, number][], f: number): number {
  const t = Math.min(1, Math.max(0, f));
  for (let i = 1; i < profile.length; i++) {
    const [h0, v0] = profile[i - 1], [h1, v1] = profile[i];
    if (t <= v1) return (v1 === v0 ? h1 : h0 + ((t - v0) / (v1 - v0)) * (h1 - h0)) * H;
  }
  return H;
}

/** Volymprofil ur ett bakat nät (y 0–H): tvärsnittsarea per höjd via triangel–plan-skärning, summerad till kumulativ andel. */
function volumeProfile(geo: BufferGeometry<NormalBufferAttributes>): [number, number][] {
  const pos = geo.attributes.position, idx = geo.index;
  const N = 160, area = new Float64Array(N);
  const n = idx ? idx.count : pos.count;
  const vx = (i: number) => (idx ? idx.getX(i) : i);
  const px = new Float64Array(3), py = new Float64Array(3), pz = new Float64Array(3);
  for (let t = 0; t + 2 < n; t += 3) {
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < 3; k++) { const v = vx(t + k); px[k] = pos.getX(v); py[k] = pos.getY(v); pz[k] = pos.getZ(v); lo = Math.min(lo, py[k]); hi = Math.max(hi, py[k]); }
    if (hi <= lo) continue;
    for (let s = Math.max(0, Math.ceil((lo / H) * N - 0.5)); s < N && ((s + 0.5) / N) * H <= hi; s++) {
      const y = ((s + 0.5) / N) * H;
      let sx = 0, sz = 0, ex = 0, ez = 0, got = 0;
      for (let k = 0; k < 3; k++) {
        const a = k, b = (k + 1) % 3;
        const da = py[a] - y, db = py[b] - y;
        if ((da < 0) === (db < 0)) continue;
        const f = da / (da - db), x = px[a] + (px[b] - px[a]) * f, z = pz[a] + (pz[b] - pz[a]) * f;
        if (db > da) { sx = x; sz = z; got |= 1; } else { ex = x; ez = z; got |= 2; } // in: nedifrån och upp, ut: uppifrån och ned
      }
      if (got === 3) area[s] += (sx * ez - ex * sz) / 2;
    }
  }
  let tot = 0; for (let s = 0; s < N; s++) tot += Math.abs(area[s]);
  if (!(tot > 0)) return DEFAULT_PROFILE;
  const out: [number, number][] = [[0, 0]];
  let acc = 0;
  for (let s = 0; s < N; s++) { acc += Math.abs(area[s]); out.push([(s + 1) / N, acc / tot]); }
  return out;
}

export default function Avatar3D({ anchors = [], weight = null, weightTrend = null, waterPct = null, fatPct = null, bpm = null, fill = true }: {
  fill?: boolean;
  anchors?: Anchor[]; weight?: string | null; weightTrend?: 'up' | 'down' | 'flat' | null; waterPct?: number | null; fatPct?: number | null; bpm?: number | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const angle = useRef(0.5);
  const hold = useRef(0);
  const live = useRef({ anchors, weight, weightTrend, waterPct, fatPct, bpm, fill });
  useEffect(() => { live.current = { anchors, weight, weightTrend, waterPct, fatPct, bpm, fill }; });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let dead = false;
    let cleanup = () => {};
    (async () => {
      const THREE = await import('three');
      const { RoundedBoxGeometry } = await import('three/examples/jsm/geometries/RoundedBoxGeometry.js');
      if (dead) return;
      let renderer: InstanceType<typeof THREE.WebGLRenderer>;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, stencil: true, powerPreference: 'low-power' });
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
      const camera = new THREE.PerspectiveCamera(24, 420 / 520, 0.1, 50);
      camera.position.set(0, 1.3, 4.8);
      camera.lookAt(0, 0.9, 0);

      // Ljus: varmt huvudljus framifrån, orange kantljus bakifrån (ger konturen), svagt fyllnadsljus.
      scene.add(new THREE.HemisphereLight(0xb89a86, 0x120905, 0.9));
      const key = new THREE.DirectionalLight(0xffe6d0, 2.6); key.position.set(2.2, 3.2, 4); scene.add(key);
      const rimL = new THREE.DirectionalLight(0xff7a1a, 5); rimL.position.set(-3, 1.8, -3); scene.add(rimL);
      const rimR = new THREE.DirectionalLight(0xff9a40, 3.5); rimR.position.set(3, 1.2, -3); scene.add(rimR);

      const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
      const rig = new THREE.Group(); // allt som roterar
      rig.position.y = BASE;
      scene.add(rig);
      const proc = new THREE.Group(); // kroppen av enkla former; döljs om en egen modell (avatar.glb) finns
      rig.add(proc);

      // ----- Kropp: samma former tre gånger (skal, vatten, fett), med olika radiefaktor k -----
      const build = (parent: Group, k: number, mat: Material, shorts: Material | null) => {
        const add = (g: BufferGeometry<NormalBufferAttributes>, m: Material, p: [number, number, number], s?: [number, number, number]) => {
          const mesh = new THREE.Mesh(g, m); mesh.position.set(...p); if (s) mesh.scale.set(...s); parent.add(mesh);
        };
        const ball = (p: [number, number, number], s: [number, number, number], seg: [number, number] = [20, 14]) =>
          add(new THREE.SphereGeometry(1, seg[0], seg[1]), mat, p, [s[0] * k, s[1] * k, s[2] * k]);
        /** Avsmalnande rör mellan två leder, med rundade ändar. */
        const tube = (a: InstanceType<typeof THREE.Vector3>, b: InstanceType<typeof THREE.Vector3>, r0: number, r1: number) => {
          const dir = b.clone().sub(a); const len = dir.length();
          const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r1 * k, r0 * k, len, 28, 1, true), mat);
          mesh.position.copy(a).add(b).multiplyScalar(0.5);
          mesh.quaternion.setFromUnitVectors(V(0, 1, 0), dir.normalize());
          parent.add(mesh);
          for (const [p, r] of [[a, r0], [b, r1]] as const) add(new THREE.SphereGeometry(r * k, 24, 16), mat, [p.x, p.y, p.z]);
        };
        /** Rotationskropp ur en jämn kurva (radie, höjd); z tryckt ihop så tvärsnittet blir ovalt. */
        const lathe = (pts: [number, number][], zs: number, m: Material, kk = k) => {
          const curve = new THREE.CatmullRomCurve3(pts.map(([r, y]) => V(r * kk, y, 0)));
          add(new THREE.LatheGeometry(curve.getPoints(64).map((p) => new THREE.Vector2(Math.max(p.x, 0.001), p.y)), 48), m, [0, 0, 0], [1, 1, zs]);
        };
        ball([0, 1.665, 0.004], [0.092, 0.117, 0.102], [40, 28]);
        tube(V(0, 1.5, 0), V(0, 1.6, 0), 0.056, 0.05);
        lathe([[0.001, 0.9], [0.158, 0.92], [0.172, 1.0], [0.166, 1.1], [0.18, 1.2], [0.2, 1.3], [0.212, 1.38], [0.15, 1.47], [0.064, 1.52], [0.001, 1.53]], 0.7, mat);
        if (shorts) lathe([[0.194, 0.76], [0.204, 0.88], [0.2, 1.0], [0.194, 1.065]], 0.74, shorts, 1);
        for (const s of [-1, 1]) {
          tube(V(s * 0.222, 1.4, 0), V(s * 0.265, 1.13, 0), 0.058, 0.046);
          tube(V(s * 0.265, 1.13, 0), V(s * 0.293, 0.885, 0.03), 0.046, 0.033);
          ball([s * 0.297, 0.815, 0.035], [0.04, 0.075, 0.028]);
          tube(V(s * 0.1, 0.93, 0), V(s * 0.106, 0.5, 0.012), 0.1, 0.066);
          tube(V(s * 0.106, 0.5, 0.012), V(s * 0.098, 0.085, 0), 0.064, 0.038);
          ball([s * 0.098, 0.04, 0.05], [0.048, 0.04, 0.125]);
          if (shorts) {
            const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.094, 0.106, 0.24, 28, 1, true), shorts);
            sh.position.set(s * 0.103, 0.775, 0.002); parent.add(sh);
          }
        }
      };

      // Skal: halvgenomskinligt glas. Stencil gör att överlappande delar (leder, bål) bara färgar varje pixel en gång.
      const shell = new THREE.MeshStandardMaterial({ color: 0xd8cfc6, roughness: 0.45, metalness: 0.02, transparent: true, opacity: 0.3, depthWrite: false });
      const once = (m: InstanceType<typeof THREE.MeshStandardMaterial>, ref: number) => {
        m.stencilWrite = true; m.stencilRef = ref; m.stencilFunc = THREE.NotEqualStencilFunc; m.stencilZPass = THREE.ReplaceStencilOp;
        return m;
      };
      once(shell, 1);
      // Vätskor: kapas på en höjd (världens y) med små vågor; en ljus rand vid ytan. Nivåerna animeras upp när sidan laddas.
      const time = { value: 0 };
      let profile = DEFAULT_PROFILE; // volymprofil (byts mot modellens egen när GLB laddats)
      // Ankarpunkterna fästs på modellen: en stråle in mot kroppens axel på punktens höjd ger hudytan, och punkten läggs strax innanför.
      // Då följer varje prick kroppen hela varvet (även armar) i stället för att hänga fritt i luften vid sidan om.
      let snapMesh: InstanceType<typeof THREE.Mesh> | null = null;
      const snapped = new Map<string, [number, number, number]>();
      const rc = new THREE.Raycaster();
      const snapPoint = (a: Anchor, y: number): [number, number, number] => {
        if (!snapMesh) return a.p;
        const ck = `${a.key}|${a.p[0]},${a.p[2]}|${Math.round(y * 50)}`, hit0 = snapped.get(ck);
        if (hit0) return hit0;
        const [x, , z] = a.p, len = Math.hypot(x, z) || 1, dx = len > 0.02 ? x / len : 0, dz = len > 0.02 ? z / len : 1;
        rc.set(V(dx * 1.6, y, dz * 1.6), V(-dx, 0, -dz));
        const hit = rc.intersectObject(snapMesh, false)[0];
        const r: [number, number, number] = hit ? [hit.point.x - dx * 0.02, y, hit.point.z - dz * 0.02] : a.p;
        snapped.set(ck, r); return r;
      };
      const fillOn = live.current.fill !== false; // vatten och fett i kroppen (Inställningar → Utseende → Hälsa)
      const layers: { g: Group; k: number; m: Material; order: number }[] = [];
      const liquid = (color: number, glow: number, k: number, order: number, ref: number) => {
        const level = { value: 0 }, slosh = { value: 0 };
        const m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6, roughness: 0.25, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false });
        once(m, ref);
        m.onBeforeCompile = (sh: { uniforms: Record<string, { value: unknown }>; vertexShader: string; fragmentShader: string }) => {
          sh.uniforms.uLevel = level; sh.uniforms.uSlosh = slosh; sh.uniforms.uTime = time; sh.uniforms.uGlow = { value: new THREE.Color(glow) };
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;\nuniform float uLevel;\nuniform float uSlosh;\nuniform float uTime;\nuniform vec3 uGlow;')
            .replace('void main() {', 'void main() {\nfloat wv = sin(vW.x * 16.0 + uTime * 1.7) * 0.007 + sin(vW.z * 12.0 - uTime * 1.3) * 0.006 + uSlosh * vW.x + sin(vW.x * 5.0 + vW.z * 3.0 + uTime * 2.1) * 0.5 * abs(uSlosh);\nfloat dd = vW.y - (uLevel + wv);\nif (dd > 0.0) discard;')
            .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb += uGlow * smoothstep(-0.035, 0.0, dd) * 0.9;');
        };
        const g = new THREE.Group(); proc.add(g);
        build(g, k, m, null);
        g.traverse((o) => { o.renderOrder = order; });
        g.visible = fillOn;
        layers.push({ g, k, m, order });
        return { level, slosh };
      };
      const water = liquid(0x3fb4ff, 0x9fe0ff, 0.9, 1, 2);
      const fat = liquid(0xffb347, 0xffe0a0, 0.78, 2, 3);
      const outer = new THREE.Group(); proc.add(outer);
      build(outer, 1, shell, null);
      outer.traverse((o) => { o.renderOrder = 3; });
      layers.push({ g: outer, k: 1, m: shell, order: 3 });

      // ----- Våg: platta med glasyta och en display som visar vikten (roterar inte) -----
      const slab = new THREE.Mesh(new RoundedBoxGeometry(0.92, BASE, 0.72, 5, 0.026), new THREE.MeshStandardMaterial({ color: 0x17171b, metalness: 0.55, roughness: 0.32 }));
      slab.position.y = BASE / 2; scene.add(slab);
      const top = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.64), new THREE.MeshStandardMaterial({ color: 0x0b0b0e, metalness: 0.7, roughness: 0.18 }));
      top.rotation.x = -Math.PI / 2; top.position.y = BASE + 0.0006; scene.add(top);
      // Displayen sitter på en låg kil framför vågen, så att fötterna på plattan aldrig skyms
      const wedge = new THREE.Mesh(new RoundedBoxGeometry(0.8, 0.04, 0.22, 4, 0.016), new THREE.MeshStandardMaterial({ color: 0x17171b, metalness: 0.55, roughness: 0.32 }));
      wedge.position.set(0, 0.02, 0.45); scene.add(wedge);
      const dc = document.createElement('canvas'); dc.width = 768; dc.height = 216;
      const dtex = new THREE.CanvasTexture(dc); dtex.colorSpace = THREE.SRGBColorSpace;
      const display = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.2025), new THREE.MeshBasicMaterial({ map: dtex, toneMapped: false }));
      display.rotation.x = -Math.PI / 2 + 0.45; display.position.set(0, 0.04 + 0.046, 0.46); scene.add(display);
      let shownWeight: string | undefined;
      const drawDisplay = (w: string | null, tr: 'up' | 'down' | 'flat' | null) => {
        const g = dc.getContext('2d')!;
        g.fillStyle = '#07070a'; g.fillRect(0, 0, 768, 216);
        g.strokeStyle = 'rgba(255,138,43,0.45)'; g.lineWidth = 4; g.strokeRect(5, 5, 758, 206);
        if (w) {
          const ff = getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif';
          g.textBaseline = 'alphabetic'; g.textAlign = 'left';
          g.font = `300 150px ${ff}`; g.fillStyle = '#FFF3E6';
          (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '-6px';
          const tw = g.measureText(w).width;
          g.font = `500 52px ${ff}`; (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px';
          const uw = g.measureText('kg').width, gap = 22, aw = tr ? 44 + 26 : 0, x0 = (768 - (tw + gap + uw + aw)) / 2;
          g.font = `300 150px ${ff}`; (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '-6px';
          g.fillText(w, x0, 150);
          g.font = `500 52px ${ff}`; (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px';
          g.fillStyle = '#FF8A2B'; g.fillText('kg', x0 + tw + gap, 150);
          if (tr) {
            // Trendpil efter enheten: triangel upp/ned eller ett streck vid oförändrat
            const ax = x0 + tw + gap + uw + 26, ay = 112;
            g.beginPath();
            if (tr === 'up') { g.moveTo(ax + 22, ay - 36); g.lineTo(ax + 44, ay + 4); g.lineTo(ax, ay + 4); }
            else if (tr === 'down') { g.moveTo(ax, ay - 32); g.lineTo(ax + 44, ay - 32); g.lineTo(ax + 22, ay + 8); }
            else { g.rect(ax, ay - 20, 44, 10); }
            g.closePath(); g.fill();
          }
        }
        dtex.needsUpdate = true;
      };
      // Sken under vågen (roterar inte)
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const g2 = c.getContext('2d')!; const gr = g2.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, 'rgba(255,122,26,0.5)'); gr.addColorStop(1, 'rgba(255,122,26,0)'); g2.fillStyle = gr; g2.fillRect(0, 0, 128, 128);
      const glow = new THREE.Mesh(new THREE.CircleGeometry(0.95, 48), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
      glow.rotation.x = -Math.PI / 2; glow.position.y = 0.002; scene.add(glow);

      // Egen modell: lägg filen som public/avatar.glb. Skalas till 1,77 m, centreras och ställs med fötterna på vågen.
      void (async () => {
        try {
          const url = `${BASE_PATH}/${KROPP}.glb`;
          if (!(await fetch(url, { method: 'HEAD' })).ok) return;
          const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
          const gltf = await new GLTFLoader().loadAsync(url);
          if (dead) return;
          // Största nätet är kroppen (småsaker som ögon hoppas över). Geometrin bakas: världsmatris, armarna sänks (T-pose → armar ned),
          // skalas till 1,77 m, centreras och ställs med fötterna på vågen. Sedan används samma nät i alla tre lagren (skal, vatten, fett).
          gltf.scene.updateMatrixWorld(true);
          let src: InstanceType<typeof THREE.Mesh> | null = null;
          const parts: InstanceType<typeof THREE.Mesh>[] = [];
          gltf.scene.traverse((o) => {
            const m = o as InstanceType<typeof THREE.Mesh>;
            if (m.isMesh) parts.push(m);
            if (m.isMesh && (!src || m.geometry.attributes.position.count > src.geometry.attributes.position.count)) src = m;
          });
          const found = src as InstanceType<typeof THREE.Mesh> | null;
          if (!found) return;
          // Kropp med skelett (Avaturn): samma ben som i vilopositionen (public/avatar-pose.json, armarna nedåt) sätts på, och nätet bakas i den
          // ställningen (UV-koordinaterna behålls för hudtexturen). Utan skelett (Base Human) gäller armsänkningen längre ned.
          const skinned = parts.find((m) => (m as InstanceType<typeof THREE.SkinnedMesh>).isSkinnedMesh) as InstanceType<typeof THREE.SkinnedMesh> | undefined;
          let geo: InstanceType<typeof THREE.BufferGeometry<import("three").NormalBufferAttributes>>;
          // Sätter vilopositionen på modellens skelett och bakar nätet i den (för kroppen och håret).
          let pose: { r: Record<string, number[]>; t?: Record<string, number[]> } | null = null;
          const bake = (scene: InstanceType<typeof THREE.Object3D>, sk: InstanceType<typeof THREE.SkinnedMesh>) => {
            scene.traverse((o) => {
              const bone = o as InstanceType<typeof THREE.Bone>;
              if (!bone.isBone || !pose) return;
              if (pose.r[bone.name]) bone.quaternion.fromArray(pose.r[bone.name]);
              if (pose.t?.[bone.name]) bone.position.fromArray(pose.t[bone.name]);
            });
            scene.updateMatrixWorld(true);
            sk.skeleton.update();
            const g = sk.geometry.clone() as InstanceType<typeof THREE.BufferGeometry<import("three").NormalBufferAttributes>>;
            const pos = g.attributes.position as InstanceType<typeof THREE.BufferAttribute>, tmp = V(0, 0, 0);
            for (let i = 0; i < pos.count; i++) { sk.getVertexPosition(i, tmp); tmp.applyMatrix4(sk.matrixWorld); pos.setXYZ(i, tmp.x, tmp.y, tmp.z); }
            g.deleteAttribute('skinIndex'); g.deleteAttribute('skinWeight');
            g.computeVertexNormals();
            return g;
          };
          if (skinned) {
            pose = (await (await fetch(`${BASE_PATH}/avatar-pose.json`)).json()) as NonNullable<typeof pose>;
            geo = bake(gltf.scene, skinned);
            // Skalet får hudens färg och struktur ur modellen (halvgenomskinligt, så att vätskorna syns genom huden).
            const sm = skinned.material as InstanceType<typeof THREE.MeshStandardMaterial>;
            // Kroppen är glas där vätskorna fyller den (lågt täckande), ansiktet och halsen är nästan täta så att likheten syns.
            if (sm.map) { shell.map = sm.map; shell.emissiveMap = sm.map; shell.emissive.set(0xffffff); shell.emissiveIntensity = fillOn ? 1.5 : 0.5; shell.color.set(0xffffff); shell.opacity = fillOn ? 0.42 : 0.97; shell.roughness = 0.8; }
            shell.onBeforeCompile = (sh: { vertexShader: string; fragmentShader: string }) => {
              sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vSY; varying vec2 vSP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSP = transformed.yz; vSY = (modelMatrix * vec4(transformed, 1.0)).y;');
              sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSY; varying vec2 vSP;').replace('#include <map_fragment>', '#include <map_fragment>\nfloat sb = ' + (EGEN_HAR ? '1.0' : '0.0') + ' * (1.0 - smoothstep(-0.07, -0.02, vSP.y)) * smoothstep(1.57, 1.61, vSP.x) * (1.0 - smoothstep(1.72, 1.76, vSP.x));\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.47, 0.43), sb);\ndiffuseColor.a *= mix(1.0, 2.1, smoothstep(1.50, 1.60, vSY));').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= mix(1.0, 0.5, smoothstep(1.50, 1.60, vSY)) * (1.0 - 0.85 * smoothstep(1.69, 1.73, vSY)) * (1.0 - 0.97 * sb);');
            };
            if (sm.normalMap) shell.normalMap = sm.normalMap;
            shell.needsUpdate = true;
          } else {
            geo = found.geometry.clone();
            geo.applyMatrix4(found.matrixWorld);
          }
          geo.computeBoundingBox();
          const b0 = geo.boundingBox!, h0 = Math.max(b0.max.y - b0.min.y, 0.01);
          // Modellen står i A-pose (armarna ca 30° ut från kroppen). Armarna vrids ARM_TILT rad kring axelleden så de hänger rakt ned.
          // Armens insida avgränsas av en linje från armhålan (kroppens sida går rakt ned, armen lutar ut); vikten mjukas upp i en smal zon.
          if (!skinned) {
            const pos = geo.attributes.position as InstanceType<typeof THREE.BufferAttribute>;
            const nor = geo.attributes.normal as InstanceType<typeof THREE.BufferAttribute> | undefined;
            const px = h0 * 0.10, py = b0.min.y + h0 * 0.78, ax0 = h0 * 0.095, ay0 = b0.min.y + h0 * 0.72, slope = Math.tan(0.55), soft = h0 * 0.025, off = h0 * ARM_OUT;
            const ss = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
            for (let i = 0; i < pos.count; i++) {
              const x = pos.getX(i), y = pos.getY(i), ax = Math.abs(x);
              const edge = ax0 + Math.max(0, ay0 - y) * slope;
              const w = ss(edge, edge + soft, ax) * ss(b0.min.y + h0 * 0.46, b0.min.y + h0 * 0.54, y) * (1 - ss(b0.min.y + h0 * 0.80, b0.min.y + h0 * 0.86, y));
              if (w <= 0) continue;
              const dir = Math.sign(x), dx = ax - px, dy = y - py, t = ARM_TILT * w, c = Math.cos(t), sn = Math.sin(t);
              pos.setXYZ(i, dir * (px + dx * c + dy * sn + off * w), py - dx * sn + dy * c, pos.getZ(i));
              if (nor) { const nx = dir * nor.getX(i), ny = nor.getY(i); nor.setXYZ(i, dir * (nx * c + ny * sn), -nx * sn + ny * c, nor.getZ(i)); }
            }
            pos.needsUpdate = true; if (nor) nor.needsUpdate = true; else geo.computeVertexNormals();
          }
          geo.computeBoundingBox();
          const b1 = geo.boundingBox!, sc = H / Math.max(b1.max.y - b1.min.y, 0.01), c1 = b1.getCenter(V(0, 0, 0));
          geo.translate(-c1.x, -b1.min.y, -c1.z); geo.scale(sc, sc, sc);
          // Hår och glasögon (avatar-hair.glb, avatar-glasses.glb: samma skelett som kroppen) bakas i samma ställning och mått som kroppen.
          const extras: InstanceType<typeof THREE.Mesh>[] = [];
          if (skinned) {
            for (const f of [`${KROPP}-hair.glb`, `${KROPP}-glasses.glb`, `${KROPP}-look.glb`]) { // saknas filen hoppas den över
              try {
                const eg = await new GLTFLoader().loadAsync(`${BASE_PATH}/${f}`);
                const sms: InstanceType<typeof THREE.SkinnedMesh>[] = [];
                eg.scene.traverse((o) => { if ((o as InstanceType<typeof THREE.SkinnedMesh>).isSkinnedMesh) sms.push(o as InstanceType<typeof THREE.SkinnedMesh>); });
                if (dead) return;
                for (const sk of sms) {
                  const g = bake(eg.scene, sk);
                  g.translate(-c1.x, -b1.min.y, -c1.z); g.scale(sc, sc, sc);
                  const look = f.endsWith('-look.glb'); // kläder: halvgenomskinliga så att vatten och fett syns
                  // Hår och kläder som ligger tätt mot kroppen döljs annars av kroppens djupförpass (håret syntes inte på hjässan,
                  // klänningen fick hål): skjut ut dem längs normalen (kläder 10 mm, hår 7 mm; uppmätt 0–4 mm resp. upp till 6 mm in i huvudet). Standardkroppens hår är oförändrat.
                  const ut = look ? 0.01 : EGEN_HAR ? 0 : 0.007;
                  if (ut) {
                    if (!g.attributes.normal) g.computeVertexNormals();
                    const pa = g.attributes.position, na = g.attributes.normal;
                    for (let i = 0; i < pa.count; i++) pa.setXYZ(i, pa.getX(i) + na.getX(i) * ut, pa.getY(i) + na.getY(i) * ut, pa.getZ(i) + na.getZ(i) * ut);
                    pa.needsUpdate = true;
                  }
                  const mt = sk.material as InstanceType<typeof THREE.MeshStandardMaterial>;
                  const glass = look || (mt.transparent && !mt.map); // glasögonens glas: genomskinligt, skriver inte djup
                  if (look) { mt.transparent = true; mt.opacity = fillOn ? 0.6 : 0.97; }
                  if (ut) { mt.polygonOffset = true; mt.polygonOffsetFactor = -2; mt.polygonOffsetUnits = -2; }
                  // Andra kroppar (Avaturn-export): hårets yttre slingor (BLEND) blandas mjukt som i Avaturn i stället för att klippas,
                  // täckhåret (MASK) behåller sin egen gräns. Standardkroppens hår som förut.
                  const soft = !EGEN_HAR && !look && mt.transparent && !!mt.map;
                  if (soft) { mt.alphaTest = 0.08; mt.depthWrite = false; }
                  else if (!glass) { mt.transparent = false; mt.alphaTest = mt.map ? (EGEN_HAR ? 0.45 : mt.alphaTest || 0.5) : 0; mt.depthWrite = true; }
                  else mt.depthWrite = false;
                  mt.side = look ? THREE.FrontSide : THREE.DoubleSide; if (mt.map) { mt.roughness = 0.9; mt.metalness = 0; }
                  const em = new THREE.Mesh(g, mt); em.userData.glass = glass || soft; extras.push(em);
                }
              } catch { /* ingen fil: utan hår/glasögon */ }
            }
          }
          snapMesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial()); snapMesh.updateMatrixWorld(true); snapped.clear();
          profile = volumeProfile(geo);
          el.closest('.h-hud-wrap')?.setAttribute('data-profile', [0.25, 0.5, 0.75].map((f) => levelFromProfile(profile, f).toFixed(2)).join(','));
          for (const l of layers) {
            l.g.clear();
            el.closest('.h-hud-wrap')?.setAttribute('data-glb', '1');
            // Skalet får en djupförpass (ingen färg, bara djup) så att bara den främsta ytan färgas: utan den kunde inre ytor (mun, öron, ögonhålor)
            // ritas före ytan framför och skimra igenom som en ihålig haka.
            if (l.m === shell) {
              const pre = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true, transparent: true }));
              pre.scale.set(l.k, 1, l.k); pre.renderOrder = l.order; l.g.add(pre);
            }
            const me = new THREE.Mesh(geo, l.m); me.scale.set(l.k, 1, l.k); me.renderOrder = l.m === shell ? l.order + 1 : l.order; l.g.add(me);
            if (l.m === shell) for (const em of extras) { em.renderOrder = l.order + (em.userData.glass ? 3 : 2); l.g.add(em); }
          }
        } catch { /* ingen eller trasig modell: enkla kroppen blir kvar */ }
      })();

      // Dra i sidled för att vrida (autorotationen pausar en stund efteråt)
      let drag: { x: number; a: number } | null = null;
      const down = (e: PointerEvent) => { drag = { x: e.clientX, a: angle.current }; hold.current = Infinity; el.setPointerCapture(e.pointerId); };
      const move = (e: PointerEvent) => { if (drag) angle.current = drag.a + ((e.clientX - drag.x) / Math.max(el.clientWidth, 1)) * Math.PI * 2; };
      const up = () => { if (drag) { drag = null; hold.current = performance.now() + HOLD_MS; } };
      el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);

      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const fit = () => {
        const w = el.clientWidth, h = el.clientHeight;
        if (w > 0 && h > 0) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
      };
      fit();
      const ro = new ResizeObserver(fit); ro.observe(el);

      const born = performance.now();
      const frac = (pct: number | null) => (pct == null ? 0 : Math.min(1, Math.max(0, pct / 100)));
      const lvl = (pct: number | null, e: number) => levelFromProfile(profile, frac(pct)) * e;
      const tmp = V(0, 0, 0), axis = V(0, 0, 0);
      let raf = 0, last = performance.now(), ready = false;
      const sw = { x: 0, v: 0 }, sf = { x: 0, v: 0 };
      let prevAngle = angle.current, prevOmega = 0;
      const tick = (now: number) => {
        raf = requestAnimationFrame(tick);
        const dt = Math.min(0.05, (now - last) / 1000); last = now;
        const L = live.current;
        if (!reduced && now > hold.current) angle.current += dt * SPEED;
        rig.rotation.y = angle.current;
        time.value = reduced ? 0 : now / 1000;
        // Nivåerna stiger upp (lätt "ease-out") första sekunderna
        const e = reduced ? 1 : 1 - Math.pow(1 - Math.min(1, (now - born) / 2200), 3);
        water.level.value = BASE + lvl(L.waterPct, e);
        fat.level.value = BASE + lvl(L.fatPct, e);
        // Skvalp: fjäder som drivs av rotationens acceleration (drag, start/stopp) plus ett stilla självsvaj
        const omega = (angle.current - prevAngle) / Math.max(dt, 1e-3); prevAngle = angle.current;
        const acc = Math.max(-40, Math.min(40, (omega - prevOmega) / Math.max(dt, 1e-3))); prevOmega = omega;
        const ts = now / 1000;
        for (const [sl, st, amp, ph] of [[water.slosh, sw, 1, 0], [fat.slosh, sf, 0.55, 1.3]] as const) {
          st.v += (-16 * st.x - 2.2 * st.v - 0.01 * acc * amp) * dt; st.x += st.v * dt; st.x = Math.max(-0.16, Math.min(0.16, st.x));
          sl.value = reduced ? 0 : st.x + 0.022 * amp * Math.sin(ts * 1.9 + ph);
        }
        const wk = `${L.weight ?? ''}|${L.weightTrend ?? ''}`;
        if (shownWeight !== wk) { shownWeight = wk; drawDisplay(L.weight, L.weightTrend); }
        display.visible = !!L.weight;
        renderer.render(scene, camera);

        const sv = svg.current;
        if (sv) {
          for (const g of Array.from(sv.children) as SVGGElement[]) {
            const a = L.anchors.find((x) => x.key === g.dataset.k);
            if (!a) continue;
            const py = a.lv ? lvl(a.lv === 'water' ? L.waterPct : L.fatPct, e) : a.p[1];
            const sp = snapPoint(a, py);
            tmp.set(sp[0], py, sp[2]).applyMatrix4(rig.matrixWorld);
            axis.set(0, py + BASE, 0);
            const behind = tmp.clone().applyMatrix4(camera.matrixWorldInverse).z < axis.applyMatrix4(camera.matrixWorldInverse).z - 0.03;
            tmp.project(camera);
            const x = ((tmp.x + 1) / 2) * 420, y = ((1 - tmp.y) / 2) * 520;
            g.children[0].setAttribute('d', `M${EDGE[a.side]} ${a.y} L${x.toFixed(1)} ${y.toFixed(1)}`);
            for (const ch of [g.children[1], g.children[2]]) { ch.setAttribute('cx', x.toFixed(1)); ch.setAttribute('cy', y.toFixed(1)); }
            if (a.key === 'rhr' && L.bpm && !reduced) {
              // Hjärtslag: dubbelslag ("lub-dub") i takt med vilopulsen
              const per = 60 / L.bpm, p = (ts % per) / per;
              const env = Math.exp(-(((p) / 0.06) ** 2)) + 0.6 * Math.exp(-(((p - 0.3) / 0.07) ** 2));
              (g.children[2] as SVGElement).setAttribute('r', (4 + 3.2 * env).toFixed(2));
              const ring = g.children[1] as SVGElement; ring.style.animation = 'none';
              ring.setAttribute('r', (5 + 11 * env).toFixed(2)); ring.setAttribute('opacity', (0.15 + 0.55 * Math.min(1, env)).toFixed(2));
            }
            g.setAttribute('opacity', behind ? '0.45' : '1');
          }
        }
        if (!ready) { ready = true; el.closest('.h-hud-wrap')?.setAttribute('data-3d', '1'); }
      };
      const io = new IntersectionObserver(([en]) => {
        cancelAnimationFrame(raf);
        if (en.isIntersecting) { last = performance.now(); raf = requestAnimationFrame(tick); }
      });
      io.observe(el);

      cleanup = () => {
        cancelAnimationFrame(raf); io.disconnect(); ro.disconnect();
        el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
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
    <div className="h-3d" aria-hidden="true">
      <div ref={box} className="absolute inset-0" />
      <svg ref={svg} viewBox="0 0 420 520" className="pointer-events-none absolute inset-0 size-full overflow-visible">
        {anchors.map((a) => (
          <g key={a.key} data-k={a.key} opacity="0">
            <path d={`M${EDGE[a.side]} ${a.y} L210 260`} className="h-flow" fill="none" stroke={a.c ?? '#FF8A2B'} strokeOpacity="0.7" strokeWidth="1.2" strokeDasharray="3 4" />
            <circle cx="210" cy="260" r="4" fill={a.c ?? '#FF8A2B'} className="h-ping" />
            <circle cx="210" cy="260" r="4" fill="#FFF3E6" stroke={a.c ?? '#FF7A1A'} strokeWidth="2" />
          </g>
        ))}
      </svg>
    </div>
  );
}
