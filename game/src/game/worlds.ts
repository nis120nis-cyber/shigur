// Worlds: same run-in-place game, different place. Each world sets the palette, light, sky,
// a painted backdrop, its own obstacles (jump / duck / switch lane) and roadside props.
// Everything is generated here; only the canyon also has the user's Canva painting.
import * as THREE from 'three';
import { CANYON_PALETTE, type Palette, logBarrier, boulder, agave, canyonWall } from './scenery';
import { paintBackdrop, rand, ridge } from './backdrop';

export type WorldId = 'canyon' | 'beach' | 'snow' | 'city';
type Obj = THREE.Object3D;
export interface World {
  id: WorldId;
  palette: Palette;
  fog: [number, number, number];          // colour, near, far
  sky: [number, number, number];          // top, mid, low (above the backdrop)
  hemi: [number, number, number];         // sky light, ground light, intensity
  sun: [number, number]; rim: [number, number];
  exposure: number;
  backdropUrl?: string;                   // optional painting; the painted canvas covers the wait
  paint: (W: number, H: number) => HTMLCanvasElement;
  wall: (len: number, side: 1 | -1, innerX: number) => Obj;
  jump: (r: () => number) => Obj;         // low: jump over it
  duck: (width: number) => Obj;           // high bar: duck under it
  block: (r: () => number) => Obj;        // big: switch lanes
  prop?: (r: () => number) => Obj;        // roadside decoration
}

const std = (color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra });
const shadows = <T extends Obj>(o: T) => { o.traverse(c => { if ((c as THREE.Mesh).isMesh) c.castShadow = true; }); return o; };
const canvas = (W: number, H: number) => { const c = document.createElement('canvas'); c.width = W; c.height = H; return [c, c.getContext('2d')!] as const; };
const grad = (g: CanvasRenderingContext2D, y0: number, y1: number, stops: [number, string][]) => { const l = g.createLinearGradient(0, y0, 0, y1); stops.forEach(([o, c]) => l.addColorStop(o, c)); return l; };
function grain(g: CanvasRenderingContext2D, W: number, H: number, r: () => number, amt = 12) {
  const img = g.getImageData(0, 0, W, H), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * amt; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(img, 0, 0);
}

/* =========================== BEACH =========================== */
function paintBeach(W: number, H: number) {
  const [cv, g] = canvas(W, H), r = rand(3), hz = H * 0.6;
  g.fillStyle = grad(g, 0, hz, [[0, '#2f4fa8'], [0.45, '#e47aa0'], [0.8, '#ffb37a'], [1, '#ffe0a6']]); g.fillRect(0, 0, W, H);
  const sx = W * 0.5, sy = hz - H * 0.05;
  const glow = g.createRadialGradient(sx, sy, 5, sx, sy, H * 0.5); glow.addColorStop(0, 'rgba(255,240,200,1)'); glow.addColorStop(0.2, 'rgba(255,190,120,.6)'); glow.addColorStop(1, 'rgba(255,150,120,0)');
  g.fillStyle = glow; g.fillRect(0, 0, W, H);
  g.beginPath(); g.arc(sx, sy, H * 0.07, 0, Math.PI * 2); g.fillStyle = '#fff1c9'; g.fill();
  for (let i = 0; i < 7; i++) { const cx = r() * W, cy = H * (0.1 + r() * 0.3), w = 140 + r() * 240; g.fillStyle = 'rgba(255,190,200,.35)'; g.beginPath(); g.ellipse(cx, cy, w, w * 0.18, 0, 0, Math.PI * 2); g.fill(); }
  // distant islands
  ridge(g, W, hz, 40, r, '#8a5a8f');
  // sea with a sun path
  g.fillStyle = grad(g, hz, H, [[0, '#5d78c4'], [0.5, '#2f5aa0'], [1, '#1f3f7a']]); g.fillRect(0, hz, W, H - hz);
  for (let i = 0; i < 260; i++) { const y = hz + r() * (H - hz), spread = (y - hz) * 0.6 + 20; const x = sx + (r() - 0.5) * spread; g.fillStyle = `rgba(255,220,160,${0.25 + r() * 0.4})`; g.fillRect(x, y, 10 + r() * 30, 2); }
  for (let i = 0; i < 400; i++) { const y = hz + r() * (H - hz); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(r() * W, y, 20 + r() * 40, 1.5); }
  grain(g, W, H, r);
  return cv;
}
const BEACH: Palette = {
  strata: ['#b9875a', '#d6a76f', '#e8c48f', '#f0d6a6', '#dcb27c', '#c99b67', '#f3e0b8', '#e2bf8b'], wallH: 9,
  dirt: ['#efd9aa', '200,160,100', '255,250,230'], side: 0xe3c78f, pebble: 0xd8c7a8, tuft: 0x8fae5a,
  wood: 0xd9b56f, woodDark: 0x8a6a3a, woodEnd: 0xf0d49a, rock: 0x7f7a72,
};
function sandcastle() {
  const g = new THREE.Group(), sand = std(0xe8c98f, { flatShading: true }), dark = std(0xc9a46a, { flatShading: true });
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.45, 0.9), sand); base.position.y = 0.22; g.add(base);
  for (const x of [-0.55, 0.55]) { const t = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.75, 8), sand); t.position.set(x, 0.6, 0); g.add(t);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.35, 8), dark); roof.position.set(x, 1.15, 0); g.add(roof); }
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.16), std(0xe0483a, { side: THREE.DoubleSide })); flag.position.set(0.68, 1.42, 0); g.add(flag);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.4), dark); pole.position.set(0.55, 1.35, 0); g.add(pole);
  return shadows(g);
}
function palm(r: () => number) {
  const g = new THREE.Group(), bark = std(0x8a6a44), leaf = std(0x3f8f4a, { side: THREE.DoubleSide, flatShading: true });
  const h = 4.5 + r() * 2.5, lean = (r() - 0.5) * 0.5;
  for (let i = 0; i < 8; i++) { const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.16 - i * 0.008, 0.2 - i * 0.008, h / 8, 7), bark); seg.position.set(Math.sin(lean) * i * h / 8 * 0.6, (i + 0.5) * h / 8, 0); seg.rotation.z = -lean * 0.6; g.add(seg); }
  const top = new THREE.Group(); top.position.set(Math.sin(lean) * h * 0.6, h, 0); g.add(top);
  for (let i = 0; i < 7; i++) { const f = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.5), leaf); f.position.x = 1.2; const arm = new THREE.Group(); arm.rotation.y = (i / 7) * Math.PI * 2; arm.rotation.z = -0.45; arm.add(f); top.add(arm); }
  return shadows(g);
}

/* =========================== SNOW =========================== */
function paintSnow(W: number, H: number) {
  const [cv, g] = canvas(W, H), r = rand(5), hz = H * 0.62;
  g.fillStyle = grad(g, 0, hz, [[0, '#0d1b3d'], [0.5, '#24407a'], [1, '#7fa6d6']]); g.fillRect(0, 0, W, H);
  for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(255,255,255,${r() * 0.8})`; g.fillRect(r() * W, r() * hz * 0.8, 1.6, 1.6); }
  // aurora ribbons
  g.save(); g.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 3; k++) {
    g.beginPath(); const y0 = H * (0.14 + k * 0.08);
    for (let x = 0; x <= W; x += 20) g.lineTo(x, y0 + Math.sin(x / 180 + k) * 40 + Math.sin(x / 63) * 10);
    g.lineWidth = 70 - k * 15; g.strokeStyle = k === 1 ? 'rgba(120,120,255,.22)' : 'rgba(80,255,170,.22)'; g.stroke();
  }
  g.restore();
  g.beginPath(); g.arc(W * 0.7, H * 0.18, H * 0.05, 0, Math.PI * 2); g.fillStyle = '#f2f6ff'; g.fill();
  // snowy peaks, far to near
  const peaks: [number, number, string][] = [[0.52, 220, '#9fb6d8'], [0.58, 170, '#c7d6ec'], [0.64, 120, '#e6eef8']];
  for (const [b, amp, col] of peaks) {
    g.beginPath(); g.moveTo(0, H); let x = 0;
    while (x < W) { const w = 120 + r() * 220; g.lineTo(x + w / 2, H * b - amp * (0.4 + r() * 0.6)); g.lineTo(x + w, H * b); x += w; }
    g.lineTo(W, H); g.closePath(); g.fillStyle = col; g.fill();
  }
  g.fillStyle = grad(g, hz, H, [[0, '#e6eef8'], [1, '#f6f9fd']]); g.fillRect(0, hz, W, H - hz);
  grain(g, W, H, r, 8);
  return cv;
}
const SNOW: Palette = {
  strata: ['#5f6f86', '#8195ad', '#a7b8cc', '#dde6f0', '#c4d2e2', '#f4f8fc', '#93a6bd', '#ffffff'], wallH: 20,
  dirt: ['#eef3f9', '140,165,195', '255,255,255'], side: 0xe2eaf3, pebble: 0x9aa8b8, tuft: null,
  wood: 0xbfe3f5, woodDark: 0x4d6a85, woodEnd: 0xe8f7ff, rock: 0x9fc3dd,
};
function snowman() {
  const g = new THREE.Group(), snow = std(0xf8fbff, { roughness: 0.6 });
  const b1 = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), snow); b1.position.y = 0.45;
  const b2 = new THREE.Mesh(new THREE.SphereGeometry(0.34, 16, 12), snow); b2.position.y = 1.05;
  const b3 = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), snow); b3.position.y = 1.5;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.25, 8), std(0xf07a1a)); nose.position.set(0, 1.5, 0.3); nose.rotation.x = Math.PI / 2;
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.06, 8, 16), std(0xd83a3a)); scarf.position.y = 1.3; scarf.rotation.x = Math.PI / 2;
  g.add(b1, b2, b3, nose, scarf); g.scale.setScalar(0.72);
  return shadows(g);
}
function pine(r: () => number) {
  const g = new THREE.Group(), needles = std(0x2d5a4a, { flatShading: true }), snow = std(0xf4f8fc, { flatShading: true });
  const h = 3 + r() * 3;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.8), std(0x5a4030)); trunk.position.y = 0.4; g.add(trunk);
  for (let i = 0; i < 4; i++) { const rad = (1.3 - i * 0.28) * h / 4.5, y = 0.8 + i * h * 0.2;
    const c = new THREE.Mesh(new THREE.ConeGeometry(rad, h * 0.32, 8), needles); c.position.y = y + h * 0.16; g.add(c);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(rad * 0.75, h * 0.14, 8), snow); cap.position.y = y + h * 0.27; g.add(cap); }
  return shadows(g);
}

/* =========================== CITY (night) =========================== */
function paintCity(W: number, H: number) {
  const [cv, g] = canvas(W, H), r = rand(9), hz = H * 0.62;
  g.fillStyle = grad(g, 0, hz, [[0, '#0b0820'], [0.6, '#3a1a5e'], [1, '#c2408a']]); g.fillRect(0, 0, W, H);
  for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(255,255,255,${r() * 0.6})`; g.fillRect(r() * W, r() * hz * 0.6, 1.4, 1.4); }
  g.beginPath(); g.arc(W * 0.3, H * 0.2, H * 0.06, 0, Math.PI * 2); g.fillStyle = '#ffe9c4'; g.fill();
  // skyline, far (dim) to near (lit windows)
  for (const [layer, col, lit] of [[0, '#2a1a48', 0.15], [1, '#1b1233', 0.35]] as const) {
    let x = -20;
    while (x < W) {
      const w = 60 + r() * 120, h = H * (0.12 + r() * (layer ? 0.3 : 0.22)) + (layer ? 0 : 60);
      g.fillStyle = col; g.fillRect(x, hz - h, w, h + 4);
      for (let wy = hz - h + 10; wy < hz - 8; wy += 14) for (let wx = x + 8; wx < x + w - 8; wx += 12) if (r() < lit) { g.fillStyle = r() < 0.2 ? '#7df9ff' : '#ffd77a'; g.fillRect(wx, wy, 5, 7); }
      if (layer && r() < 0.3) { g.fillStyle = r() < 0.5 ? '#ff4fd8' : '#3cf0ff'; g.fillRect(x + 6, hz - h + 16, w - 12, 6); }
      x += w + 4;
    }
  }
  g.fillStyle = grad(g, hz, H, [[0, '#2a1838'], [1, '#120c1c']]); g.fillRect(0, hz, W, H - hz);
  grain(g, W, H, r, 8);
  return cv;
}
const CITY: Palette = {
  strata: [], wallH: 0,
  dirt: ['#3b3a46', '20,20,28', '120,120,140'], side: 0x55536a, pebble: 0x4a4858, tuft: null,
  wood: 0xff3fb8, woodDark: 0x2c2c3a, woodEnd: 0x7df9ff, rock: 0x3a3f58,
};
let windowTex: THREE.CanvasTexture | undefined;
function windows() {
  if (windowTex) return windowTex;
  const [cv, g] = canvas(128, 256), r = rand(4);
  g.fillStyle = '#000'; g.fillRect(0, 0, 128, 256);
  for (let y = 6; y < 256; y += 16) for (let x = 6; x < 128; x += 14) if (r() < 0.45) { g.fillStyle = r() < 0.25 ? '#7df9ff' : '#ffcf6a'; g.fillRect(x, y, 7, 9); }
  windowTex = new THREE.CanvasTexture(cv); windowTex.colorSpace = THREE.SRGBColorSpace; windowTex.wrapS = windowTex.wrapT = THREE.RepeatWrapping;
  return windowTex;
}
function cityWall(len: number, side: 1 | -1, innerX: number) {
  const g = new THREE.Group(), r = rand(len * 13 + (side > 0 ? 7 : 3));
  const tones = [0x2b2840, 0x34304d, 0x231f36, 0x3c3756];
  let z = -len / 2;
  while (z < len / 2) {
    const d = 5 + r() * 6, h = 8 + r() * 22, w = 6 + r() * 4;
    const tex = windows().clone(); tex.needsUpdate = true; tex.repeat.set(w / 4, h / 8);
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: tones[Math.floor(r() * tones.length)], roughness: 0.8, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.9 }));
    m.position.set(side * (innerX + w / 2 + r() * 1.5), h / 2, z + d / 2); m.receiveShadow = true;
    g.add(m);
    if (r() < 0.35) { const sign = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1, d * 0.7), new THREE.MeshBasicMaterial({ color: r() < 0.5 ? 0xff4fd8 : 0x3cf0ff })); sign.position.set(side * (innerX - 0.1), 4 + r() * 6, z + d / 2); g.add(sign); }
    z += d + 0.6;
  }
  return g;
}
function roadBarrier() {
  const g = new THREE.Group(), white = std(0xf4f4f4), red = std(0xe0352b, { emissive: 0x400000 });
  for (const x of [-0.8, 0.8]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.8, 0.5), white); leg.position.set(x, 0.4, 0); g.add(leg); }
  for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.32, 0.12), i % 2 ? white : red); b.position.set(-0.68 + i * 0.45, 0.72, 0); g.add(b); }
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffb020 })); lamp.position.set(0.8, 0.95, 0); g.add(lamp);
  return shadows(g);
}
function car(r: () => number) {
  const g = new THREE.Group(), body = std([0x2f6fe0, 0xe8e8ee, 0xd23a3a, 0xf2c230][Math.floor(r() * 4)], { roughness: 0.4, metalness: 0.3 });
  const b = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.7, 3.6), body); b.position.y = 0.65;
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.6, 1.9), body); cab.position.set(0, 1.25, -0.2);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.42, 1.7), std(0x223344, { roughness: 0.1, metalness: 0.6 })); glass.position.set(0, 1.28, -0.2);
  for (const [x, z] of [[-0.85, 1.1], [0.85, 1.1], [-0.85, -1.1], [0.85, -1.1]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.25, 14), std(0x111111)); w.rotation.z = Math.PI / 2; w.position.set(x, 0.34, z); g.add(w); }
  for (const x of [-0.6, 0.6]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.15, 0.05), new THREE.MeshBasicMaterial({ color: 0xff3030 })); l.position.set(x, 0.8, 1.81); g.add(l); }
  g.add(b, cab, glass);
  return shadows(g);
}
function neonBar(width: number) {
  const g = new THREE.Group(), pole = std(0x2c2c3a);
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.3, 8), pole); p.position.set((s * width) / 2, 1.15, 0); g.add(p); }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(width + 0.6, 0.45, 0.25), new THREE.MeshBasicMaterial({ color: 0xff3fb8 }));
  bar.position.y = 1.95; g.add(bar);
  const edge = new THREE.Mesh(new THREE.BoxGeometry(width + 0.7, 0.08, 0.27), new THREE.MeshBasicMaterial({ color: 0x7df9ff })); edge.position.y = 1.7; g.add(edge);
  return shadows(g);
}
function streetLamp() {
  const g = new THREE.Group(), pole = std(0x3a3a48);
  const p = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 4.5, 8), pole); p.position.y = 2.25; g.add(p);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.08), pole); arm.position.set(0.4, 4.45, 0); g.add(arm);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffe2a0 })); bulb.position.set(0.8, 4.3, 0); g.add(bulb);
  return shadows(g);
}

/* =========================== the list =========================== */
const cactusOrAgave = (r: () => number) => agave();
export const WORLDS: Record<WorldId, World> = {
  canyon: {
    id: 'canyon', palette: CANYON_PALETTE,
    fog: [0xc99280, 40, 210], sky: [0x8f86a0, 0xa59baa, 0xc5a398], hemi: [0xffe2c4, 0x8a4a5a, 1.35],
    sun: [0xffe2b8, 2.4], rim: [0xff9a6a, 0.8], exposure: 1.15,
    backdropUrl: import.meta.env.BASE_URL + 'backdrop/canyon.jpg', paint: paintBackdrop,
    wall: canyonWall, jump: cactusOrAgave, duck: logBarrier, block: boulder,
  },
  beach: {
    id: 'beach', palette: BEACH,
    fog: [0xf0b49a, 45, 220], sky: [0x2f4fa8, 0x8f6fb8, 0xe47aa0], hemi: [0xffe6d0, 0x9a8a70, 1.45],
    sun: [0xfff0d0, 2.6], rim: [0xff9aa0, 0.7], exposure: 1.15,
    paint: paintBeach, wall: canyonWall, jump: () => sandcastle(), duck: logBarrier, block: boulder, prop: palm,
  },
  snow: {
    id: 'snow', palette: SNOW,
    fog: [0xb8cbe4, 35, 200], sky: [0x0d1b3d, 0x24407a, 0x7fa6d6], hemi: [0xdfeaff, 0x7a8aa8, 1.5],
    sun: [0xe6f0ff, 2.2], rim: [0x9ab8ff, 0.8], exposure: 1.05,
    paint: paintSnow, wall: canyonWall, jump: () => snowman(), duck: logBarrier, block: boulder, prop: pine,
  },
  city: {
    id: 'city', palette: CITY,
    fog: [0x2a1838, 30, 180], sky: [0x0b0820, 0x1b1233, 0x3a1a5e], hemi: [0x8a7ad8, 0x2a2238, 1.1],
    sun: [0xb0a0ff, 1.2], rim: [0xff4fd8, 1.2], exposure: 1.2,
    paint: paintCity, wall: cityWall, jump: () => roadBarrier(), duck: neonBar, block: car, prop: () => streetLamp(),
  },
};

/** A small painted preview for the home-screen card (cached data URL). */
const cardCache: Partial<Record<WorldId, string>> = {};
export function worldCard(id: WorldId): string {
  if (!cardCache[id]) {
    const full = WORLDS[id].paint(1024, 512);
    const [c, g] = canvas(360, 300);
    g.drawImage(full, 512 - 300, 512 * 0.6 - 230, 600, 500, 0, 0, 360, 300);
    cardCache[id] = c.toDataURL('image/jpeg', 0.85);
  }
  return cardCache[id]!;
}
