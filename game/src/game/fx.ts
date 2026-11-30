// Game feel: shiny floating coins, sparkle bursts, speed lines, footstep dust.
// Small fixed pools of cheap sprites, so effects cost almost nothing on phones.
import * as THREE from 'three';

function radial(stops: [number, string][], size = 64) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d')!, gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, col]) => gr.addColorStop(o, col)); g.fillStyle = gr; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const glowTex = radial([[0, 'rgba(255,240,170,1)'], [0.25, 'rgba(255,200,60,.55)'], [1, 'rgba(255,180,40,0)']]);
const sparkTex = radial([[0, 'rgba(255,255,255,1)'], [0.3, 'rgba(255,230,120,.9)'], [1, 'rgba(255,200,60,0)']], 32);
const dustTex = radial([[0, 'rgba(255,255,255,.55)'], [1, 'rgba(255,255,255,0)']], 32);

/* ---------- coins: smaller, rimmed, glowing, bobbing ---------- */
const face = new THREE.MeshStandardMaterial({ color: 0xffc83d, metalness: 0.7, roughness: 0.25, emissive: 0xff9a00, emissiveIntensity: 0.35 });
const rim = new THREE.MeshStandardMaterial({ color: 0xc88a10, metalness: 0.8, roughness: 0.3, emissive: 0x7a4a00, emissiveIntensity: 0.3 });
const discGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.07, 24).rotateX(Math.PI / 2);
const rimGeo = new THREE.TorusGeometry(0.3, 0.045, 8, 24);
const starGeo = (() => { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 0.07 : 0.16; i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r); } return new THREE.ShapeGeometry(s); })();
const starMat = new THREE.MeshStandardMaterial({ color: 0xfff0b0, metalness: 0.5, roughness: 0.3, emissive: 0xffc040, emissiveIntensity: 0.5, side: THREE.DoubleSide });
const glowMat = new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.7 });

export function makeCoin(): THREE.Group {
  const g = new THREE.Group();
  const disc = new THREE.Mesh(discGeo, face), ring = new THREE.Mesh(rimGeo, rim);
  const star = new THREE.Mesh(starGeo, starMat); star.position.z = 0.04;
  const back = star.clone(); back.position.z = -0.04; back.rotation.y = Math.PI;
  const glow = new THREE.Sprite(glowMat); glow.scale.setScalar(1.3);
  g.add(glow, disc, ring, star, back);
  disc.castShadow = true;
  return g;
}

/* ---------- sparkle burst when a coin is taken ---------- */
export class Sparkles {
  private pool: { s: THREE.Sprite; v: THREE.Vector3; life: number }[] = [];
  constructor(scene: THREE.Scene, n = 48) {
    const mat = new THREE.SpriteMaterial({ map: sparkTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    for (let i = 0; i < n; i++) { const s = new THREE.Sprite(mat.clone()); s.visible = false; s.scale.setScalar(0.25); scene.add(s); this.pool.push({ s, v: new THREE.Vector3(), life: 0 }); }
  }
  burst(at: THREE.Vector3, count = 10) {
    let made = 0;
    for (const p of this.pool) {
      if (p.life > 0) continue;
      const a = Math.random() * Math.PI * 2, up = 1.5 + Math.random() * 2.5;
      p.v.set(Math.cos(a) * 2.2, up, Math.sin(a) * 1.2 + 2);
      p.s.position.copy(at); p.life = 0.45; p.s.visible = true;
      if (++made >= count) break;
    }
  }
  update(dt: number) {
    for (const p of this.pool) {
      if (p.life <= 0) continue;
      p.life -= dt; p.v.y -= 6 * dt;
      p.s.position.addScaledVector(p.v, dt);
      const k = Math.max(0, p.life / 0.45);
      (p.s.material as THREE.SpriteMaterial).opacity = k; p.s.scale.setScalar(0.12 + 0.25 * k);
      if (p.life <= 0) p.s.visible = false;
    }
  }
}

/* ---------- speed lines: thin streaks flying past at the screen edges ---------- */
export class SpeedLines {
  private lines: THREE.Mesh[] = [];
  private mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  constructor(scene: THREE.Scene, n = 26) {
    const geo = new THREE.PlaneGeometry(0.03, 3.5).rotateX(-Math.PI / 2);
    for (let i = 0; i < n; i++) { const m = new THREE.Mesh(geo, this.mat); this.place(m, true); scene.add(m); this.lines.push(m); }
  }
  private place(m: THREE.Mesh, anywhere = false) {
    const side = Math.random() < 0.5 ? -1 : 1;
    m.position.set(side * (3.5 + Math.random() * 5), 0.8 + Math.random() * 5, anywhere ? -Math.random() * 60 : -45 - Math.random() * 20);
  }
  /** strength 0..1 (how fast you are going) */
  update(dz: number, strength: number, camX: number) {
    this.mat.opacity = Math.max(0, strength - 0.35) * 0.55;
    for (const m of this.lines) {
      m.position.z += dz * 2.2;
      if (m.position.z > 6) { this.place(m); m.position.x += camX; }
    }
  }
}

/* ---------- footstep dust ---------- */
export class Dust {
  private pool: { s: THREE.Sprite; life: number }[] = [];
  constructor(scene: THREE.Scene, private color: number, n = 16) {
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dustTex, color, transparent: true, depthWrite: false, opacity: 0 }));
      s.visible = false; scene.add(s); this.pool.push({ s, life: 0 });
    }
  }
  puff(x: number, z: number) {
    const p = this.pool.find(q => q.life <= 0); if (!p) return;
    p.life = 0.6; p.s.visible = true; p.s.position.set(x + (Math.random() - 0.5) * 0.3, 0.15, z + 0.2);
  }
  update(dt: number, dz: number) {
    for (const p of this.pool) {
      if (p.life <= 0) continue;
      p.life -= dt; p.s.position.z += dz; p.s.position.y += dt * 0.5;
      const k = Math.max(0, p.life / 0.6);
      (p.s.material as THREE.SpriteMaterial).opacity = 0.5 * k; p.s.scale.setScalar(0.4 + (1 - k) * 0.9);
      if (p.life <= 0) p.s.visible = false;
    }
  }
}
