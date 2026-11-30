// Canyon run: a 3-lane runner in Three.js. All models are built in code (low-poly, flat-shaded).
// Controls go through `act()`, so keyboard, swipes and (later) body pose all drive the same thing.
import * as THREE from 'three';
import { canyonWall, ground, logBarrier, boulder, agave, human } from './scenery';
import { backdropMesh } from './backdrop';
import { makeCoin, Sparkles, SpeedLines, Dust } from './fx';
import { WORLDS, type World, type WorldId } from './worlds';
import { setPalette } from './scenery';
import { loadRunner } from './model';

export type Action = 'left' | 'right' | 'jump' | 'duck';
// A workout never ends in failure: hits cost a little speed and points, only the timer ends a round.
export interface RunState { score: number; coins: number; hits: number; distance: number; speed: number; over: boolean }
const HIT_PENALTY = 25;   // points lost per hit
const STUMBLE_S = 1.0;    // seconds of slowed running after a hit
export interface RunnerOptions { world?: WorldId; /** third person shows the runner; default is first person, like the original */ thirdPerson?: boolean; autopilot?: boolean; onState?: (s: RunState) => void; onHit?: () => void; onCoin?: () => void }

const LANE_W = 2.6;
const SEG_LEN = 36;
const SEGMENTS = 7;
const C = {
  sand: 0xe9b27a, sandDark: 0xd99a5e, rock: 0xd9773f, rockLight: 0xf0a46a, rockDark: 0xa84a2e, rockTop: 0xf6c48a, rockPurple: 0xa65a86,
  cactus: 0x3f8a4e, cactusDark: 0x2e6b3b, gold: 0xffc23d, shirt: 0xc2410c, band: 0x6d3fb8, skin: 0xf2b58c,
  shorts: 0x2a1a14, shoe: 0xffffff, fog: 0xf6a46f,
};

const flat = (color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9, metalness: 0, ...extra });

function rng(seed: number) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; }

function shadowed<T extends THREE.Object3D>(o: T, cast = true, receive = true): T {
  o.traverse(c => { if ((c as THREE.Mesh).isMesh) { c.castShadow = cast; c.receiveShadow = receive; } });
  return o;
}

/* ---------- sky ---------- */
function makeSky(w: World) {
  const geo = new THREE.SphereGeometry(400, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(w.sky[0]) }, mid: { value: new THREE.Color(w.sky[1]) }, low: { value: new THREE.Color(w.sky[2]) } }, // matched to the world's backdrop
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 low; varying vec3 vP;
      void main(){ float h = clamp(vP.y, -0.1, 1.0);
        vec3 c = mix(low, mid, smoothstep(0.0, 0.18, h)); c = mix(c, top, smoothstep(0.18, 0.6, h));
        gl_FragColor = vec4(c, 1.0); }`,
  });
  const sky = new THREE.Mesh(geo, mat);
  sky.renderOrder = -2; // behind the painted backdrop
  return sky;
}

function makeSun() {
  const g = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CircleGeometry(16, 48), new THREE.MeshBasicMaterial({ color: 0xffe7a8, fog: false }));
  const halo = new THREE.Mesh(new THREE.CircleGeometry(30, 48), new THREE.MeshBasicMaterial({ color: 0xffd08a, transparent: true, opacity: 0.35, fog: false }));
  halo.position.z = -0.5;
  g.add(halo, disc);
  g.position.set(0, 22, -330);
  return g;
}

/* ---------- scenery ---------- */
function wallChunk(r: () => number, side: 1 | -1) {
  const g = new THREE.Group();
  const bands = [C.rockDark, C.rock, C.rockLight, C.rockTop];
  let z = -SEG_LEN / 2;
  while (z < SEG_LEN / 2) {
    const len = 5 + r() * 6;
    let y = 0;
    const baseX = side * (LANE_W * 1.5 + 5.5 + r() * 2);
    const layers = 2 + Math.floor(r() * 3);
    for (let i = 0; i < layers; i++) {
      const h = 1.6 + r() * 2.2;
      const w = 5 + r() * 3 - i * 0.6;
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, len), flat(i === layers - 1 ? C.rockTop : bands[Math.min(i, 2)]));
      m.position.set(baseX + side * (i * 1.4 + r() * 0.8), y + h / 2, z + len / 2);
      m.rotation.y = (r() - 0.5) * 0.12;
      g.add(m);
      y += h * 0.92;
    }
    // boulders at the foot of the wall
    if (r() > 0.4) {
      const b = new THREE.Mesh(new THREE.DodecahedronGeometry(0.6 + r() * 0.8, 0), flat(C.rockDark));
      b.position.set(side * (LANE_W * 1.5 + 2.2 + r()), 0.3, z + r() * len);
      g.add(b);
    }
    z += len;
  }
  return shadowed(g);
}

function makeMesas(r: () => number) {
  const g = new THREE.Group();
  for (let i = 0; i < 14; i++) {
    const rad = 8 + r() * 16, h = 10 + r() * 22;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.8, rad, h, 6), flat(i % 2 ? C.rockPurple : 0xb35a5a));
    const side = i % 2 ? 1 : -1;
    m.position.set(side * (40 + r() * 80), h / 2 - 1, -120 - r() * 160);
    g.add(m);
  }
  return g;
}

function groundSegment(r: () => number) {
  const g = new THREE.Group();
  const path = new THREE.Mesh(new THREE.PlaneGeometry(LANE_W * 3 + 1.2, SEG_LEN), flat(C.sand));
  path.rotation.x = -Math.PI / 2;
  path.receiveShadow = true;
  g.add(path);
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(40, SEG_LEN), flat(C.sandDark));
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = -0.02;
  outer.receiveShadow = true;
  g.add(outer);
  // lane dividers: rows of small flat stones
  for (const x of [-LANE_W / 2, LANE_W / 2])
    for (let z = -SEG_LEN / 2; z < SEG_LEN / 2; z += 1.5) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.7), flat(C.sandDark));
      s.position.set(x, 0.03, z);
      s.receiveShadow = true;
      g.add(s);
    }
  // pebbles and tufts
  for (let i = 0; i < 10; i++) {
    const p = new THREE.Mesh(new THREE.DodecahedronGeometry(0.12 + r() * 0.15, 0), flat(C.rockLight));
    p.position.set((r() - 0.5) * LANE_W * 3.6, 0.08, (r() - 0.5) * SEG_LEN);
    g.add(p);
  }
  return g;
}

/* ---------- obstacles and coins ---------- */
type Kind = 'cactus' | 'arch' | 'boulder';
interface Obstacle { kind: Kind; lane: number; mesh: THREE.Object3D; z: number; hit: boolean }
interface Coin { lane: number; mesh: THREE.Object3D; z: number; y: number; taken: boolean }

function makeCactus() {
  const g = new THREE.Group();
  const m = flat(C.cactus), d = flat(C.cactusDark);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 1.6, 7), m); trunk.position.y = 0.8;
  const top = new THREE.Mesh(new THREE.SphereGeometry(0.32, 7, 5), m); top.position.y = 1.6;
  const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.7, 6), d); armL.position.set(-0.55, 1.05, 0);
  const elbowL = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.4, 6), d); elbowL.rotation.z = Math.PI / 2; elbowL.position.set(-0.4, 0.72, 0);
  const armR = armL.clone(); armR.position.set(0.55, 1.2, 0);
  const elbowR = elbowL.clone(); elbowR.position.set(0.4, 0.9, 0);
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.7, 0.18, 8), flat(C.sandDark)); pot.position.y = 0.09;
  g.add(trunk, top, armL, elbowL, armR, elbowR, pot);
  g.scale.setScalar(0.85);
  return shadowed(g);
}

function makeArch() {
  const g = new THREE.Group();
  const m = flat(C.rockDark), l = flat(C.rock);
  const w = LANE_W * 0.95;
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.5, 2.6, 0.9), m);
    p.position.set((s * w) / 2, 1.3, 0);
    g.add(p);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 1.0, 1.0), l);
  beam.position.y = 2.1;
  const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 1.1, 0.3, 1.2), m);
  cap.position.y = 2.7;
  // warning stripe so "duck" reads from far away
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(w - 0.1, 0.22, 1.02), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x6d3fb8, emissiveIntensity: 0.6 }));
  stripe.position.y = 1.72;
  g.add(beam, cap, stripe);
  return shadowed(g);
}

function makeBoulder() {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15, 0), flat(C.rock));
  b.position.y = 1.0; b.rotation.set(0.4, 0.7, 0.2);
  const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.6, 0), flat(C.rockDark));
  s.position.set(0.7, 0.45, 0.4);
  g.add(b, s);
  return shadowed(g);
}

const coinGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.12, 20).rotateX(Math.PI / 2);
const coinMat = new THREE.MeshStandardMaterial({ color: C.gold, metalness: 0.15, roughness: 0.35, emissive: 0xffa000, emissiveIntensity: 0.45 });

/* ---------- the runner (our own character) ---------- */
function makeRunner() {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const skin = flat(C.skin), shirt = flat(C.shirt), shorts = flat(C.shorts), shoe = flat(C.shoe), band = flat(C.band);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.55, 4, 10), shirt); torso.position.y = 1.35;
  const hips = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.1, 4, 10), shorts); hips.position.y = 0.95;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 10), skin); head.position.y = 2.05;
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.31, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2.1), flat(0x3a2418)); hair.position.y = 2.08;
  const headband = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.06, 6, 20), band); headband.position.y = 2.12; headband.rotation.x = Math.PI / 2;
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.35), band); tail.position.set(0.12, 2.12, 0.38); tail.rotation.y = 0.4;
  body.add(torso, hips, head, hair, headband, tail);
  const limb = (len: number, rad: number, mat: THREE.Material, foot?: THREE.Material) => {
    const pivot = new THREE.Group();
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(rad, len, 4, 8), mat); m.position.y = -len / 2 - rad;
    pivot.add(m);
    if (foot) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.4), foot); f.position.set(0, -len - rad * 2, -0.08); pivot.add(f); }
    return pivot;
  };
  const armL = limb(0.5, 0.1, skin), armR = limb(0.5, 0.1, skin);
  armL.position.set(-0.45, 1.65, 0); armR.position.set(0.45, 1.65, 0);
  const legL = limb(0.55, 0.13, skin, shoe), legR = limb(0.55, 0.13, skin, shoe);
  legL.position.set(-0.17, 0.9, 0); legR.position.set(0.17, 0.9, 0);
  body.add(armL, armR, legL, legR);
  shadowed(root, true, false);
  root.rotation.y = Math.PI; // faces away from the camera
  return { root, body, armL, armR, legL, legR };
}

/* ---------- the game ---------- */
export class Runner {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(58, 1, 0.1, 800);
  private sun = new THREE.DirectionalLight(0xffe2b8, 2.4);
  private world!: World;
  private segments: THREE.Group[] = [];
  private obstacles: Obstacle[] = [];
  private coins: Coin[] = [];
  private runner: ReturnType<typeof human> = human();
  private r = rng(7);
  private raf = 0;
  private last = 0;
  private lane = 0; private x = 0; private y = 0; private vy = 0; private duckT = 0; private hurtT = 0; private t = 0;
  private nextSpawn = 30;
  private ro: ResizeObserver;
  state: RunState = { score: 0, coins: 0, hits: 0, distance: 0, speed: 12, over: false };

  constructor(private host: HTMLElement, private opts: RunnerOptions = {}) {
    // phones: render at a capped resolution and skip MSAA, so the pose model gets the GPU time it needs
    const phone = matchMedia('(pointer: coarse)').matches;
    this.renderer = new THREE.WebGLRenderer({ antialias: !phone, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(this.pixelRatio = Math.min(devicePixelRatio, phone ? 1 : 2));
    // phones skip real-time shadows (the most expensive part); a soft blob under the runner stands in
    this.renderer.shadowMap.enabled = !phone;
    this.phone = phone;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const W = this.world = WORLDS[this.opts.world ?? 'canyon'];
    setPalette(W.palette);
    this.renderer.toneMappingExposure = W.exposure;
    host.appendChild(this.renderer.domElement);
    Object.assign(this.renderer.domElement.style, { display: 'block', width: '100%', height: '100%' });

    const s = this.scene;
    s.fog = new THREE.Fog(W.fog[0], W.fog[1], W.fog[2]); // blends the 3D world into its backdrop haze
    s.add(makeSky(W), backdropMesh(W.paint, W.backdropUrl, this.opts.thirdPerson ? 3.3 : 1.65));
    s.add(new THREE.HemisphereLight(W.hemi[0], W.hemi[1], W.hemi[2]));
    this.sun.color.set(W.sun[0]); this.sun.intensity = W.sun[1];
    this.sun.position.set(-6, 14, -10);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(phone ? 1024 : 2048, phone ? 1024 : 2048);
    Object.assign(this.sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 60 });
    this.sun.shadow.bias = -0.0005;
    s.add(this.sun, this.sun.target);
    const rim = new THREE.DirectionalLight(W.rim[0], W.rim[1]); rim.position.set(5, 6, 10); s.add(rim);

    for (let i = 0; i < SEGMENTS; i++) {
      const g = new THREE.Group();
      g.add(ground(SEG_LEN, LANE_W * 3 + 1.6, this.r), W.wall(SEG_LEN, 1, LANE_W * 1.5 + 3.2), W.wall(SEG_LEN, -1, LANE_W * 1.5 + 3.2));
      // roadside props (palms, pines, street lamps) between the path and the walls
      if (W.prop) for (let k = 0; k < 3; k++) for (const sd of [-1, 1]) { const p = W.prop(this.r); p.position.set(sd * (LANE_W * 1.5 + 1.6 + this.r() * 1.2), 0, -SEG_LEN / 2 + (k + this.r() * 0.8) * SEG_LEN / 3); if (sd > 0) p.rotation.y = Math.PI; g.add(p); }
      g.position.z = -i * SEG_LEN + SEG_LEN / 2;
      this.segments.push(g); s.add(g);
    }
    s.add(this.runner.root);
    this.sparkles = new Sparkles(s);
    this.lines = new SpeedLines(s);
    this.dust = new Dust(s, new THREE.Color(W.palette.dirt[0]).getHex());
    if (this.phone) {
      // soft round shadow under the runner (instead of real-time shadows on phones)
      const cv = document.createElement('canvas'); cv.width = cv.height = 64;
      const g = cv.getContext('2d')!, gr = g.createRadialGradient(32, 32, 2, 32, 32, 32);
      gr.addColorStop(0, 'rgba(0,0,0,.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      this.blob = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.9), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false }));
      this.blob.rotation.x = -Math.PI / 2; s.add(this.blob);
    }
    this.runner.root.rotation.y = Math.PI;
    // swap in the real character once it has loaded; the procedural runner covers the wait (and any failure)
    if (this.opts.thirdPerson) loadRunner().then(h => {
      if (this.disposed) return;
      h.root.rotation.y = Math.PI;
      h.root.position.copy(this.runner.root.position);
      s.remove(this.runner.root); s.add(h.root);
      this.runner = h;
    }).catch(e => console.warn('runner model not loaded, keeping the built-in runner', e));
    this.fp = !this.opts.thirdPerson;
    if (this.fp) { this.runner.root.visible = false; } // first person: you are the runner
    this.camera.position.set(0, this.fp ? 1.65 : 3.3, this.fp ? 0.4 : 5.8);

    // pre-fill the track so the first frame already has something to dodge
    for (let z = -18; z > -150; z -= 18) this.spawnRow(z);
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host); this.resize();
    this.last = performance.now();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  act(a: Action) {
    if (this.state.over) return;
    if (a === 'left') this.lane = Math.max(-1, this.lane - 1);
    if (a === 'right') this.lane = Math.min(1, this.lane + 1);
    if (a === 'jump' && this.y <= 0.001) { this.vy = 11; this.duckT = 0; }
    if (a === 'duck') { this.duckT = 0.75; if (this.y > 0) this.vy = -16; }
  }

  /** Running in place drives the speed: 0 = standing (the runner slows to a walk), 1 = running hard. */
  private effort = 1; private effortS = 1; private stride = 0;
  setEffort(e: number) { this.effort = Math.min(1, Math.max(0, e)); }

  /** Pose mode: the lane follows where the body is (-1, 0, 1). */
  setLane(l: -1 | 0 | 1) { if (!this.state.over) this.lane = l; }
  paused = false;
  /** Seconds actually played (pauses don't count). */
  get elapsed() { return this.t; }
  /** End the round now (timer ran out). */
  finish() { if (!this.state.over) { this.state.over = true; this.opts.onState?.({ ...this.state }); } }

  private disposed = false;
  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf); this.ro.disconnect();
    this.renderer.dispose(); this.renderer.domElement.remove();
  }

  private resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // narrow phone screens need a wider view to see all three lanes
    this.baseFov = this.camera.fov = this.fp ? (w / h < 0.8 ? 78 : 66) : (w / h < 0.8 ? 72 : 58);
    this.camera.updateProjectionMatrix();
  }

  private spawnRow(z: number) {
    const r = this.r;
    const kinds: Kind[] = ['cactus', 'arch', 'boulder'];
    const blocked = new Set<number>();
    const n = r() < 0.35 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      let lane = Math.floor(r() * 3) - 1;
      while (blocked.has(lane)) lane = ((lane + 2) % 3) - 1;
      blocked.add(lane);
      const kind = kinds[Math.floor(r() * 3)];
      const w = this.world;
      const mesh = kind === 'cactus' ? (w.id === 'canyon' && r() >= 0.6 ? makeCactus() : w.jump(r)) : kind === 'arch' ? w.duck(LANE_W * 0.95) : w.block(r);
      mesh.position.set(lane * LANE_W, 0, z);
      this.scene.add(mesh);
      this.obstacles.push({ kind, lane, mesh, z, hit: false });
    }
    // a row of coins in a free lane, leading up to the obstacle
    const free = [-1, 0, 1].filter(l => !blocked.has(l));
    const cl = free[Math.floor(r() * free.length)];
    for (let k = 0; k < 5; k++) {
      const m = makeCoin();
      const cz = z + 4 + k * 2.2;
      m.position.set(cl * LANE_W, 1, cz);
      this.scene.add(m);
      this.coins.push({ lane: cl, mesh: m, z: cz, y: 1, taken: false });
    }
  }

  private autopilot() {
    const ahead = this.obstacles.filter(o => o.z < 0 && o.z > -16).sort((a, b) => b.z - a.z);
    const o = ahead.find(o => o.lane === this.lane);
    if (!o) return;
    const lanesBlocked = new Set(ahead.filter(a => Math.abs(a.z - o.z) < 3).map(a => a.lane));
    if (o.kind === 'boulder' || o.z > -5) {
      const target = [this.lane - 1, this.lane + 1].find(l => l >= -1 && l <= 1 && !lanesBlocked.has(l));
      if (target !== undefined && o.kind === 'boulder') { this.act(target < this.lane ? 'left' : 'right'); return; }
    }
    const dist = -o.z;
    if (o.kind === 'cactus' && dist < 5.5 && this.y === 0) this.act('jump');
    if (o.kind === 'arch' && dist < 4 && this.duckT <= 0) this.act('duck');
  }

  private fp = true; private eyeY = 1.65;
  private baseFov = 58; private shakeT = 0; private lastStep = 0;
  private sparkles!: Sparkles; private lines!: SpeedLines; private dust!: Dust;
  private phone = false; private pixelRatio = 1; private frameMs = 16; private blob?: THREE.Mesh;
  /** Smoothed time per rendered frame (ms), for the debug readout. */
  get renderMs() { return this.frameMs; }
  private loop(now: number) {
    this.raf = requestAnimationFrame(this.loop);
    // adaptive resolution: if frames get slow, render fewer pixels (down to 60%); recover when fast again
    this.frameMs = this.frameMs * 0.92 + (now - this.last) * 0.08;
    if (this.phone && this.t > 2) {
      const target = this.frameMs > 24 ? Math.max(0.6, this.pixelRatio - 0.05) : this.frameMs < 17 ? Math.min(1, this.pixelRatio + 0.02) : this.pixelRatio;
      if (Math.abs(target - this.pixelRatio) > 0.001) { this.pixelRatio = target; this.renderer.setPixelRatio(target); this.resize(); }
    }
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    if (!this.state.over && !this.paused) this.step(dt);
    this.renderer.render(this.scene, this.camera);
  }

  private step(dt: number) {
    const st = this.state;
    this.t += dt;
    // stumble: slow down after a hit, then ease back up
    this.effortS += (this.effort - this.effortS) * Math.min(1, dt * 6);
    st.speed = Math.min(26, 12 + this.t * 0.18)
      * (0.22 + 0.78 * this.effortS)                                                    // your running sets the pace
      * (this.hurtT > 0 ? 0.55 + 0.45 * (1 - this.hurtT / STUMBLE_S) : 1);              // stumble after a hit
    const dz = st.speed * dt;
    st.distance += dz;
    st.score = Math.max(0, Math.floor(st.distance) + st.coins * 10 - st.hits * HIT_PENALTY);
    if (this.opts.autopilot) this.autopilot();

    // move the world toward the camera and recycle
    for (const g of this.segments) {
      g.position.z += dz;
      if (g.position.z > SEG_LEN * 1.5) g.position.z -= SEG_LEN * SEGMENTS;
    }
    this.nextSpawn -= dz;
    if (this.nextSpawn <= 0) { this.spawnRow(-150); this.nextSpawn = 14 + this.r() * 10 - Math.min(6, this.t * 0.05); }

    // player physics
    this.x += (this.lane * LANE_W - this.x) * Math.min(1, dt * 14);
    this.vy -= 30 * dt; this.y = Math.max(0, this.y + this.vy * dt); if (this.y === 0) this.vy = 0;
    this.duckT = Math.max(0, this.duckT - dt);
    this.hurtT = Math.max(0, this.hurtT - dt);
    const ducking = this.duckT > 0;

    // collisions
    for (const o of this.obstacles) {
      o.z += dz; o.mesh.position.z = o.z;
      if (o.hit || o.lane !== this.lane || Math.abs(o.z) > 0.8 || this.hurtT > 0) continue;
      const safe = o.kind === 'cactus' ? this.y > 1.1 : o.kind === 'arch' ? ducking : false;
      if (!safe) {
        o.hit = true; this.hurtT = STUMBLE_S; this.shakeT = 0.3; st.hits += 1; this.opts.onHit?.();
      }
    }
    for (const c of this.coins) {
      c.z += dz; c.mesh.position.z = c.z;
      c.mesh.rotation.y += dt * 4;
      c.mesh.position.y = c.y + Math.sin(this.t * 3 + c.z * 0.4) * 0.12; // float
      // first person: the glow fades as a coin comes close, and it is collected just before it reaches your face
      if (this.fp) { const glow = c.mesh.children[0]; if (glow) glow.visible = c.z < -4; }
      const reach = this.fp ? c.z > -1.6 && c.z < 0.5 : Math.abs(c.z) < 0.9;
      if (!c.taken && c.lane === this.lane && reach && Math.abs(this.y + 1 - c.y) < 1.4) {
        c.taken = true; c.mesh.visible = false; st.coins += 1; this.opts.onCoin?.();
        if (!this.fp) this.sparkles.burst(c.mesh.position); // in first person they would burst in your face
      }
    }
    const gone = (z: number) => z > 12;
    this.obstacles = this.obstacles.filter(o => (gone(o.z) ? (this.scene.remove(o.mesh), false) : true));
    this.coins = this.coins.filter(c => (gone(c.z) ? (this.scene.remove(c.mesh), false) : true));

    // runner animation
    this.stride += dt * (2.2 + st.speed * 0.42); // legs follow the actual speed, down to a walk
    const R = this.runner, ph = this.stride;
    const air = this.y > 0.01;
    R.root.position.set(this.x, this.y, 0);
    if (this.blob) { this.blob.position.set(this.x, 0.02, 0.1); this.blob.scale.setScalar(1 / (1 + this.y * 0.4)); }
    R.root.rotation.z = (this.lane * LANE_W - this.x) * 0.1;
    R.animate(ph, air, ducking ? 1 : 0, dt);
    // a puff of dust on every footstep
    const step = Math.floor(ph / Math.PI);
    if (step !== this.lastStep && !air && !this.fp) { this.dust.puff(this.x + (step % 2 ? 0.15 : -0.15), 0); }
    this.lastStep = step;
    this.dust.update(dt, dz);
    this.sparkles.update(dt);
    // speed: streaks at the edges and a wider view as you speed up
    const fast = Math.min(1, Math.max(0, (st.speed - 10) / 14));
    this.lines.update(dz, fast, this.camera.position.x);
    this.camera.fov += (this.baseFov + fast * 9 - this.camera.fov) * Math.min(1, dt * 3);
    this.camera.updateProjectionMatrix();
    R.root.visible = !this.fp && (this.hurtT > 0 ? Math.floor(this.hurtT * 12) % 2 === 0 : true);
    if (this.blob) this.blob.visible = !this.fp;

    // camera follows, sun shadow follows
    if (this.fp) {
      // first person: eyes ride the jump, drop on a duck, a light bob with each step, a small roll into lane changes
      const eye = 1.65 + this.y * 0.9 - (ducking ? 0.85 : 0) + (air ? 0 : Math.abs(Math.sin(ph)) * 0.045);
      this.eyeY += (eye - this.eyeY) * Math.min(1, dt * 14);
      this.camera.position.set(this.x, this.eyeY, 0.4);
      this.camera.lookAt(this.x, this.eyeY - 0.3, -12);
      this.camera.rotateZ((this.lane * LANE_W - this.x) * 0.035);
    } else {
      this.camera.position.x += (this.x * 0.6 - this.camera.position.x) * Math.min(1, dt * 6);
      this.camera.position.y = 3.3 + this.y * 0.25;
      this.camera.lookAt(this.x * 0.8, 1.5, -10); // horizon sits above the runner's head
    }
    if (this.shakeT > 0) { this.shakeT -= dt; const k = this.shakeT / 0.3; this.camera.position.x += (Math.random() - 0.5) * 0.22 * k; this.camera.position.y += (Math.random() - 0.5) * 0.16 * k; }
    this.sun.target.position.set(this.x, 0, -4);
    this.sun.position.set(this.x - 6, 14, -14);

    this.opts.onState?.({ ...st });
  }
}
