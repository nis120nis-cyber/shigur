// Look v2 scenery, after the Canva mockup: painted canyon strata, dirt path, log barrier,
// round boulder, spiky agave, distant stone arch, and an articulated human runner.
// Everything is generated here (no external models or textures).
import * as THREE from 'three';
import GAIT from './gait.json';

/* ---------- tiny value noise, periodic in x so segments tile seamlessly ---------- */
function hash(x: number, y: number) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function noise(x: number, y: number, px = 1e9) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const w = (a: number) => ((a % px) + px) % px;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(w(xi), yi), b = hash(w(xi + 1), yi), c = hash(w(xi), yi + 1), d = hash(w(xi + 1), yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x: number, y: number, p: number) => noise(x, y, p) * 0.6 + noise(x * 2.1, y * 2.1, p * 2) * 0.3 + noise(x * 4.3, y * 4.3, p * 4) * 0.1;

/* ---------- world palette: every world recolours the same builders ---------- */
export interface Palette {
  strata: string[]; wallH: number;               // cliff bands, bottom → top
  dirt: [string, string, string];                // path base, dark speckle (rgb), light speckle (rgb)
  side: number; pebble: number; tuft: number | null;
  wood: number; woodDark: number; woodEnd: number; rock: number;
}
export const CANYON_PALETTE: Palette = {
  strata: ['#7a2f1e', '#a8432a', '#c8642f', '#d9823f', '#e3a463', '#c8642f', '#b0502b', '#e9b77a', '#d78b4c', '#f0c58c'], wallH: 22,
  dirt: ['#d29a63', '120,70,35', '255,225,180'], side: 0xb8703f, pebble: 0x9a4a2a, tuft: 0xc9a25a,
  wood: 0x6b4226, woodDark: 0x4a2c17, woodEnd: 0xc9935a, rock: 0x8a5a3c,
};
let P: Palette = CANYON_PALETTE;
export function setPalette(p: Palette) { P = p; }

/* ---------- rock detail: a grey detail map + matching normal map, generated once ----------
   Multiplied over the wall's colour bands, so every world keeps its own palette. */
let rockMaps: { map: THREE.CanvasTexture; normal: THREE.CanvasTexture } | undefined;
function rockDetail() {
  if (rockMaps) return rockMaps;
  const N = 256, h = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N;
    // layered strata ridges + periodic noise + a few crack lines
    let z = fbm(u * 8, v * 8, 8) * 0.55 + fbm(u * 24, v * 24, 24) * 0.25 + Math.abs(Math.sin(v * Math.PI * 14 + fbm(u * 4, v * 4, 4) * 3)) * 0.2;
    const crack = Math.abs(fbm(u * 6 + 11, v * 6, 6) - 0.5); if (crack < 0.018) z -= 0.35 * (1 - crack / 0.018);
    h[y * N + x] = z;
  }
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = N; return c; };
  const cm = mk(), cn = mk(), gm = cm.getContext('2d')!, gn = cn.getContext('2d')!;
  const im = gm.createImageData(N, N), inn = gn.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4, z = h[y * N + x];
    const g = Math.max(150, Math.min(255, 170 + z * 110));
    im.data[i] = im.data[i + 1] = im.data[i + 2] = g; im.data[i + 3] = 255;
    const dx = h[y * N + ((x + 1) % N)] - h[y * N + ((x + N - 1) % N)], dy = h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x];
    const nx = -dx * 3, ny = -dy * 3, nz = 1, l = Math.hypot(nx, ny, nz);
    inn.data[i] = (nx / l * 0.5 + 0.5) * 255; inn.data[i + 1] = (ny / l * 0.5 + 0.5) * 255; inn.data[i + 2] = (nz / l * 0.5 + 0.5) * 255; inn.data[i + 3] = 255;
  }
  gm.putImageData(im, 0, 0); gn.putImageData(inn, 0, 0);
  const map = new THREE.CanvasTexture(cm), normal = new THREE.CanvasTexture(cn);
  for (const t of [map, normal]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; }
  map.colorSpace = THREE.SRGBColorSpace;
  return (rockMaps = { map, normal });
}

/* ---------- painted cliff wall (one side, one segment) ---------- */
export function canyonWall(len: number, side: 1 | -1, innerX: number) {
  const nz = 40, ny = 22, H = P.wallH, STRATA = P.strata;
  const uv: number[] = [];
  const geo = new THREE.BufferGeometry();
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const c = new THREE.Color();
  const period = 6; // noise period across the segment length → seamless tiling
  for (let j = 0; j <= ny; j++) {
    const t = j / ny, y = t * t * H; // denser rows near the ground
    for (let i = 0; i <= nz; i++) {
      const u = i / nz, z = -len / 2 + u * len;
      // stepped ledges: the wall leans back as it rises, with terraces
      const terrace = Math.floor(y / 3.2) * 1.1 + Math.pow((y % 3.2) / 3.2, 4) * 1.1;
      const n = fbm(u * period, y * 0.35, period) * 2.6 + fbm(u * period * 3, y * 1.2, period * 3) * 0.8;
      const x = side * (innerX + terrace + n + (y > H * 0.85 ? (y - H * 0.85) * 2 : 0));
      pos.push(x, y, z);
      uv.push(u * len / 9, y / 9); // ~9 m per detail tile
      const band = Math.floor((y + noise(u * period * 2, 3, period * 2) * 1.2) / 1.6) % STRATA.length;
      c.set(STRATA[band]);
      const shade = 0.9 + (n - 1.5) * 0.06 + (y % 3.2 < 0.18 ? -0.1 : 0); // darker ledge lines
      col.push(c.r * shade, c.g * shade, c.b * shade);
    }
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nz; i++) {
    const a = j * (nz + 1) + i, b = a + 1, d = a + nz + 1, e = d + 1;
    if (side > 0) idx.push(a, d, b, b, d, e); else idx.push(a, b, d, b, e, d);
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const rd = rockDetail();
  // smooth shading + detail and normal maps: rock with grain, strata and cracks instead of folded paper
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, map: rd.map, normalMap: rd.normal, normalScale: new THREE.Vector2(1.4, 1.4), roughness: 0.92, side: THREE.DoubleSide }));
  m.receiveShadow = true; m.castShadow = true;
  return m;
}

/* ---------- dirt path texture ---------- */
const dirtTex: Record<string, THREE.CanvasTexture> = {};
export function dirtTexture() {
  const key = P.dirt.join('|');
  if (dirtTex[key]) return dirtTex[key];
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 512;
  const g = cv.getContext('2d')!;
  g.fillStyle = P.dirt[0]; g.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 5000; i++) {
    const x = Math.random() * 256, y = Math.random() * 512, r = Math.random() * 2.2 + 0.3;
    g.fillStyle = Math.random() < 0.5 ? `rgba(${P.dirt[1]},${Math.random() * 0.25})` : `rgba(${P.dirt[2]},${Math.random() * 0.22})`;
    g.beginPath(); g.arc(x, y, r, 0, 6.3); g.fill();
  }
  // two worn tracks
  for (const x of [80, 176]) { const grd = g.createLinearGradient(x - 26, 0, x + 26, 0); grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(.5, 'rgba(110,60,30,.18)'); grd.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = grd; g.fillRect(x - 26, 0, 52, 512); }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return (dirtTex[key] = t);
}

export function ground(len: number, pathW: number, r: () => number) {
  const g = new THREE.Group();
  const tex = dirtTexture().clone(); tex.needsUpdate = true; tex.repeat.set(1, len / 12);
  const path = new THREE.Mesh(new THREE.PlaneGeometry(pathW, len), new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }));
  path.rotation.x = -Math.PI / 2; path.receiveShadow = true;
  const side = new THREE.Mesh(new THREE.PlaneGeometry(60, len), new THREE.MeshStandardMaterial({ color: P.side, roughness: 1 }));
  side.rotation.x = -Math.PI / 2; side.position.y = -0.03; side.receiveShadow = true;
  g.add(path, side);
  const rockMat = new THREE.MeshStandardMaterial({ color: P.pebble, roughness: 0.9, flatShading: true });
  for (let i = 0; i < 14; i++) {
    const s = 0.1 + r() * 0.5;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), rockMat);
    const sx = (r() < 0.5 ? -1 : 1) * (pathW / 2 + 0.4 + r() * 3);
    rock.position.set(sx, s * 0.5, (r() - 0.5) * len); rock.rotation.set(r() * 3, r() * 3, 0);
    rock.castShadow = true; g.add(rock);
  }
  // grass tufts at the path edges (none in worlds without grass)
  const grass = new THREE.MeshStandardMaterial({ color: P.tuft ?? 0, roughness: 1 });
  for (let i = 0; i < (P.tuft === null ? 0 : 10); i++) {
    const tuft = new THREE.Group();
    for (let k = 0; k < 6; k++) { const b = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.5 + r() * 0.3, 3), grass); b.rotation.z = (k - 2.5) * 0.18; b.position.y = 0.25; tuft.add(b); }
    tuft.position.set((r() < 0.5 ? -1 : 1) * (pathW / 2 + 0.2 + r() * 2), 0, (r() - 0.5) * len); g.add(tuft);
  }
  return g;
}

/* ---------- distant natural stone arch ---------- */
export function stoneArch() {
  const m = new THREE.Mesh(new THREE.TorusGeometry(14, 3.2, 8, 24, Math.PI), new THREE.MeshStandardMaterial({ color: 0xb2573a, roughness: 1, flatShading: true }));
  m.position.set(4, 0, -260); m.scale.set(1, 1.15, 0.6);
  return m;
}

/* ---------- obstacles ---------- */
export function logBarrier(width: number) {
  const wood = new THREE.MeshStandardMaterial({ color: P.wood, roughness: 0.9 });
  const woodDark = new THREE.MeshStandardMaterial({ color: P.woodDark, roughness: 0.95 });
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 2.2, 8), woodDark);
    post.position.set((s * width) / 2, 1.1, 0); g.add(post);
  }
  const log = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, width + 1.2, 12), wood);
  log.rotation.z = Math.PI / 2; log.position.y = 1.95;
  // bark rings
  for (const x of [-0.8, 0, 0.9]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.035, 6, 16), woodDark); ring.rotation.y = Math.PI / 2; ring.position.set(x, 1.95, 0); g.add(ring); }
  const end = new THREE.Mesh(new THREE.CircleGeometry(0.33, 16), new THREE.MeshStandardMaterial({ color: P.woodEnd }));
  end.position.set(-(width + 1.2) / 2 - 0.01, 1.95, 0); end.rotation.y = -Math.PI / 2;
  g.add(log, end);
  g.traverse(o => { (o as THREE.Mesh).castShadow = true; });
  return g;
}

export function boulder(r: () => number) {
  const geo = new THREE.IcosahedronGeometry(1.05, 3);
  const p = geo.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3();
  const seed = r() * 100;
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 1 + (noise(v.x * 1.7 + seed, v.y * 1.7 + v.z) - 0.5) * 0.28; v.multiplyScalar(k); p.setXYZ(i, v.x, v.y, v.z); }
  geo.computeVertexNormals();
  const rd = rockDetail();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: P.rock, map: rd.map, normalMap: rd.normal, roughness: 0.85 }));
  m.position.y = 0.95; m.castShadow = true; m.receiveShadow = true;
  const g = new THREE.Group(); g.add(m); return g;
}

export function agave() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x5a4a26, roughness: 0.8, flatShading: true });
  const dark = new THREE.MeshStandardMaterial({ color: 0x3e3219, roughness: 0.8, flatShading: true });
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2, tilt = 0.5 + (i % 3) * 0.25, len = 0.8 + (i % 4) * 0.12;
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.07, len, 4), i % 2 ? mat : dark);
    leaf.position.set(Math.cos(a) * Math.sin(tilt) * len * 0.5, Math.cos(tilt) * len * 0.5, Math.sin(a) * Math.sin(tilt) * len * 0.5);
    leaf.lookAt(leaf.position.clone().multiplyScalar(3)); leaf.rotateX(Math.PI / 2);
    g.add(leaf);
  }
  g.traverse(o => { (o as THREE.Mesh).castShadow = true; });
  return g;
}

/* ---------- captured gait: sample a joint curve at a phase (cycles, wraps) ---------- */
type GaitKey = 'thigh' | 'knee' | 'arm' | 'elbow';
const LEAN = 0.24;  // the capture is relative to the leaning torso; our pelvis stays upright
const KNEE = 1.25;  // the video runs slowly; game speed asks for a slightly deeper knee fold
function gait(k: GaitKey, p: number) {
  const a = GAIT[k] as number[], n = a.length, x = (((p % 1) + 1) % 1) * n, i = Math.floor(x), f = x - i;
  return a[i] * (1 - f) + a[(i + 1) % n] * f;
}

/* ---------- articulated human runner ---------- */
export interface Human {
  root: THREE.Group;
  animate(phase: number, air: boolean, duck: number, dt: number): void;
}
export function human(): Human {
  const skin = new THREE.MeshStandardMaterial({ color: 0xc58a66, roughness: 0.55 });
  const top = new THREE.MeshStandardMaterial({ color: 0x4b4e54, roughness: 0.85 }); // grey tee, as in the Canva turnaround
  const shorts = new THREE.MeshStandardMaterial({ color: 0x3e4045, roughness: 0.85 });
  const shoe = new THREE.MeshStandardMaterial({ color: 0x1b1c1f, roughness: 0.55 });
  const sole = new THREE.MeshStandardMaterial({ color: 0x2c2d31, roughness: 0.7 });
  const hair = new THREE.MeshStandardMaterial({ color: 0x2a1d16, roughness: 0.95 });

  // a tapered limb segment hanging down from its pivot
  const seg = (len: number, r1: number, r2: number, mat: THREE.Material) => {
    const pivot = new THREE.Group();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, len, 12), mat); m.position.y = -len / 2;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(r2, 12, 8), mat); cap.position.y = -len;
    pivot.add(m, cap);
    return pivot;
  };

  const root = new THREE.Group();
  const hips = new THREE.Group(); hips.position.y = 1.0; root.add(hips);
  // shorts: one smooth shape from the waist over the hips (no separate pelvis ball)
  const sProf = [[0.0, -0.16], [0.2, -0.16], [0.215, -0.06], [0.205, 0.04], [0.19, 0.1], [0.0, 0.1]].map(([x, y]) => new THREE.Vector2(x, y));
  const pelvis = new THREE.Mesh(new THREE.LatheGeometry(sProf, 20), shorts); pelvis.scale.z = 0.68; hips.add(pelvis);
  const spine = new THREE.Group(); spine.position.y = 0.05; hips.add(spine);
  // torso: lathe for a V-shaped athletic chest
  const prof = [[0.0, -0.02], [0.18, -0.02], [0.185, 0.1], [0.205, 0.25], [0.245, 0.4], [0.265, 0.5], [0.255, 0.57], [0.19, 0.62], [0.08, 0.66], [0.0, 0.66]].map(([x, y]) => new THREE.Vector2(x, y));
  const torso = new THREE.Mesh(new THREE.LatheGeometry(prof, 28), top); torso.scale.z = 0.58; spine.add(torso);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.08, 0.14, 14), skin); neck.position.y = 0.69; spine.add(neck);
  const head = new THREE.Group(); head.position.y = 0.84; spine.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.12, 24, 18), skin); skull.scale.set(0.88, 1.1, 1); head.add(skull);
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.126, 24, 14, 0, Math.PI * 2, 0, Math.PI / 1.75), hair); hairCap.scale.set(0.9, 1.08, 1.02); hairCap.position.y = 0.012; head.add(hairCap);
  const nape = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 10), hair); nape.scale.set(1, 0.55, 0.6); nape.position.set(0, -0.03, -0.07); head.add(nape);
  const ear = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), skin); ear.position.set(0.12, 0, 0); head.add(ear, ear.clone().translateX(-0.24));

  const limbs: Record<string, THREE.Group> = {};
  for (const s of [-1, 1]) {
    const k = s < 0 ? 'L' : 'R';
    // arm: shoulder → upper arm → elbow → forearm → hand
    const sh = new THREE.Group(); sh.position.set(s * 0.245, 0.54, 0); spine.add(sh);
    const delt = new THREE.Mesh(new THREE.SphereGeometry(0.072, 14, 10), top); delt.scale.set(1, 1.15, 1); delt.position.y = -0.01; sh.add(delt);
    const up = seg(0.28, 0.056, 0.045, skin); sh.add(up);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.068, 0.15, 14), top); sleeve.position.y = -0.06; up.add(sleeve);
    const el = new THREE.Group(); el.position.y = -0.28; up.add(el);
    const fo = seg(0.25, 0.05, 0.04, skin); el.add(fo);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), skin); hand.position.y = -0.28; hand.scale.set(0.8, 1.1, 0.7); fo.add(hand);
    limbs['sh' + k] = sh; limbs['el' + k] = el;
    // leg: hip → thigh → knee → shin → ankle → foot
    const hp = new THREE.Group(); hp.position.set(s * 0.11, -0.04, 0); hips.add(hp);
    const thigh = seg(0.44, 0.1, 0.07, skin); hp.add(thigh);
    const short = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.1, 0.3, 12), shorts); short.position.y = -0.13; thigh.add(short);
    const kn = new THREE.Group(); kn.position.y = -0.44; thigh.add(kn);
    const shin = seg(0.44, 0.068, 0.045, skin); kn.add(shin);
    const an = new THREE.Group(); an.position.y = -0.46; shin.add(an);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.26), shoe); foot.position.set(0, -0.02, 0.07); an.add(foot);
    const fs = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.035, 0.27), sole); fs.position.set(0, -0.065, 0.07); an.add(fs);
    limbs['hp' + k] = hp; limbs['kn' + k] = kn; limbs['an' + k] = an;
  }
  root.traverse(o => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; } });
  root.scale.setScalar(1.08);

  let duckBlend = 0;
  return {
    root,
    animate(ph: number, air: boolean, duck: number, dt: number) {
      duckBlend += (duck - duckBlend) * Math.min(1, dt * 16);
      const k = Math.min(1, dt * 18); // joints ease toward their targets instead of snapping
      const to = (o: THREE.Object3D, ax: 'x' | 'y' | 'z', v: number) => { o.rotation[ax] += (v - o.rotation[ax]) * k; };
      const s = Math.sin(ph), c = Math.cos(ph * 2);
      const L = limbs;
      let hipY = 1.03, lean = 0.22, twist = 0, sway = 0, drop = 0;
      if (air) {
        // tuck jump
        to(L.hpL, 'x', -1.1); to(L.knL, 'x', 1.6); to(L.hpR, 'x', -0.6); to(L.knR, 'x', 1.1);
        to(L.shL, 'x', -2.4); to(L.shR, 'x', -2.4); to(L.elL, 'x', -0.4); to(L.elR, 'x', -0.4);
        lean = 0.15; hipY = 1.0;
      } else {
        // run cycle captured from a real running video (see gait.json); right side = half a cycle later
        const cyc = ph / (Math.PI * 2);
        to(L.hpL, 'x', -(gait('thigh', cyc) - LEAN)); to(L.hpR, 'x', -(gait('thigh', cyc + 0.5) - LEAN));
        to(L.knL, 'x', gait('knee', cyc) * KNEE); to(L.knR, 'x', gait('knee', cyc + 0.5) * KNEE);
        to(L.anL, 'x', -0.25); to(L.anR, 'x', -0.25);
        to(L.shL, 'x', -gait('arm', cyc) * 1.2); to(L.shR, 'x', -gait('arm', cyc + 0.5) * 1.2);
        to(L.elL, 'x', -gait('elbow', cyc) * 1.15); to(L.elR, 'x', -gait('elbow', cyc + 0.5) * 1.15);
        hipY = 1.03 + c * 0.035;   // one bob per step
        twist = s;                 // pelvis turns with the swinging leg, shoulders turn the other way
        sway = s;                  // weight shifts over the standing foot
        drop = Math.sin(ph + 0.6); // the free side of the pelvis dips
      }
      // natural carriage: counter-rotation, side sway, pelvic drop, a head that stays level
      to(hips, 'y', -twist * 0.14);
      to(spine, 'y', twist * 0.28);
      to(hips, 'z', drop * 0.05);
      to(spine, 'z', -drop * 0.06);
      to(spine, 'x', lean);
      hips.position.x += (sway * 0.035 - hips.position.x) * k;
      head.rotation.y = -(hips.rotation.y + spine.rotation.y);
      head.rotation.z = -(hips.rotation.z + spine.rotation.z);
      head.rotation.x = -spine.rotation.x * 0.55;
      // arms swing slightly across the body and hang relaxed
      to(L.shL, 'z', 0.1 + Math.max(0, gait('arm', ph / (Math.PI * 2))) * 0.15);
      to(L.shR, 'z', -0.1 - Math.max(0, gait('arm', ph / (Math.PI * 2) + 0.5)) * 0.15);
      hips.position.y += (hipY - hips.position.y) * k;
      // duck: deep crouch with torso folded forward
      if (duckBlend > 0.01) {
        const d = duckBlend;
        hips.position.y = THREE.MathUtils.lerp(hips.position.y, 0.55, d);
        spine.rotation.x = THREE.MathUtils.lerp(spine.rotation.x, 0.95, d);
        for (const q of ['L', 'R']) { L['hp' + q].rotation.x = THREE.MathUtils.lerp(L['hp' + q].rotation.x, -1.3, d); L['kn' + q].rotation.x = THREE.MathUtils.lerp(L['kn' + q].rotation.x, 2.1, d); }
      }
    },
  };
}
