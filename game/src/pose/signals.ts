// Turns pose landmarks into game signals. Pure logic: no camera, no DOM, so it is unit-testable.
// Landmarks are MediaPipe Pose (33 points, x/y normalised 0..1, y grows downward).
// Every threshold is relative to torso length T, so it works at any distance from the camera.

export interface Lm { x: number; y: number; visibility?: number }
export type Signal = 'left' | 'right' | 'jump' | 'duck' | 'handsUp';
export type Placement = 'none' | 'partial' | 'tooClose' | 'tooFar' | 'ok';

export const I = {
  nose: 0, lShoulder: 11, rShoulder: 12, lWrist: 15, rWrist: 16,
  lHip: 23, rHip: 24, lKnee: 25, rKnee: 26, lAnkle: 27, rAnkle: 28,
} as const;

const KEY = [I.nose, I.lShoulder, I.rShoulder, I.lHip, I.rHip, I.lKnee, I.rKnee, I.lAnkle, I.rAnkle];
const vis = (l?: Lm) => !!l && (l.visibility ?? 1) > 0.5 && l.x > -0.02 && l.x < 1.02 && l.y > -0.02 && l.y < 1.02;
const mid = (a: Lm, b: Lm) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

export interface Body { hip: { x: number; y: number }; shoulder: { x: number; y: number }; torso: number; visibleFrac: number }

export function body(lm: Lm[] | undefined): Body | null {
  if (!lm || lm.length < 29) return null;
  const visibleFrac = KEY.filter(i => vis(lm[i])).length / KEY.length;
  if (!vis(lm[I.lShoulder]) || !vis(lm[I.rShoulder]) || !vis(lm[I.lHip]) || !vis(lm[I.rHip])) return { hip: { x: 0, y: 0 }, shoulder: { x: 0, y: 0 }, torso: 0, visibleFrac };
  const hip = mid(lm[I.lHip], lm[I.rHip]);
  const shoulder = mid(lm[I.lShoulder], lm[I.rShoulder]);
  return { hip, shoulder, torso: Math.hypot(hip.x - shoulder.x, hip.y - shoulder.y), visibleFrac };
}

/** Is the player standing well for play: whole body in frame, sensible size. */
export function placement(lm: Lm[] | undefined): Placement {
  const b = body(lm);
  if (!b || b.visibleFrac < 0.3) return 'none';
  if (b.visibleFrac < 1 || b.torso === 0) return b.torso > 0.3 ? 'tooClose' : 'partial';
  if (b.torso > 0.3) return 'tooClose';
  if (b.torso < 0.08) return 'tooFar';
  return 'ok';
}

export interface Baseline { hipY: number; shoulderX: number; torso: number }

/** One-euro filter: smooth when still, responsive when moving. */
export class OneEuro {
  private x?: number; private dx = 0; private t?: number;
  private minCutoff: number; private beta: number; private dCutoff: number;
  constructor(minCutoff = 1.5, beta = 0.3, dCutoff = 1) { this.minCutoff = minCutoff; this.beta = beta; this.dCutoff = dCutoff; }
  private a(cut: number, dt: number) { const r = 2 * Math.PI * cut * dt; return r / (r + 1); }
  filter(v: number, t: number) {
    if (this.x === undefined || this.t === undefined) { this.x = v; this.t = t; return v; }
    const dt = Math.max(1e-3, t - this.t); this.t = t;
    const d = (v - this.x) / dt;
    this.dx += this.a(this.dCutoff, dt) * (d - this.dx);
    const cut = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += this.a(cut, dt) * (v - this.x);
    return this.x;
  }
  reset() { this.x = undefined; this.t = undefined; this.dx = 0; }
}

export interface SignalOptions { jump?: number; duck?: number; lean?: number; leanBack?: number; mirror?: boolean }

/**
 * Feed one frame at a time (time in seconds). Emits edge-triggered signals.
 * Calibrate first: `calibrate()` collects ~1 s of standing frames, then `ready` turns true.
 */
export class PoseSignals {
  baseline?: Baseline;
  ready = false;
  activeS = 0;
  /** Running-in-place effort, 0 (standing) .. 1 (running hard): how fast the knees pump. Drives the runner's speed. */
  effort = 0;
  private prevKnee?: number[];
  outOfFrameS = 0;
  private cal: Body[] = [];
  // light smoothing: responsive first (latency matters more than a little jitter)
  private fHipY = new OneEuro(3, 1.2); private fShX = new OneEuro(2.5, 1);
  private prevHipRaw?: number; private prevT?: number;
  private airborne = false; private ducking = false; private duckSince = 0;
  private lastJump = -9; private leanSide: -1 | 0 | 1 = 0;
  private handsSince = -1; private handsFired = false;
  private prevHipY?: number; private prevShX?: number; private motion = 0;
  private o: Required<SignalOptions>;

  constructor(opts: SignalOptions = {}) {
    this.o = { jump: 0.2, duck: 0.26, lean: 0.32, leanBack: 0.18, mirror: true, ...opts };
  }

  /** Add a standing frame. Returns progress 0..1; ready when 1. */
  calibrate(lm: Lm[] | undefined): number {
    const b = body(lm);
    if (!b || placement(lm) !== 'ok') { this.cal = []; return 0; }
    this.cal.push(b);
    if (this.cal.length >= 24) {
      const avg = (f: (b: Body) => number) => this.cal.reduce((s, b) => s + f(b), 0) / this.cal.length;
      this.baseline = { hipY: avg(b => b.hip.y), shoulderX: avg(b => b.shoulder.x), torso: avg(b => b.torso) };
      this.ready = true;
    }
    return Math.min(1, this.cal.length / 24);
  }

  resetCalibration() { this.cal = []; this.ready = false; this.baseline = undefined; this.fHipY.reset(); this.fShX.reset(); }

  /** Process one frame. Returns signals fired this frame. */
  update(lm: Lm[] | undefined, t: number, dt: number): Signal[] {
    const out: Signal[] = [];
    const b = body(lm);
    if (!b || b.torso === 0 || b.visibleFrac < 0.5) { this.outOfFrameS += dt; return out; }
    this.outOfFrameS = 0;

    // hands up works even before calibration (it is how you start)
    const nose = lm![I.nose], lw = lm![I.lWrist], rw = lm![I.rWrist];
    const handsUp = vis(lw) && vis(rw) && lw.y < nose.y && rw.y < nose.y;
    if (handsUp) {
      if (this.handsSince < 0) this.handsSince = t;
      if (!this.handsFired && t - this.handsSince >= 0.6) { out.push('handsUp'); this.handsFired = true; }
    } else { this.handsSince = -1; this.handsFired = false; }

    if (!this.ready || !this.baseline) return out;
    const B = this.baseline, T = B.torso;
    const hipY = this.fHipY.filter(b.hip.y, t);
    const shX = this.fShX.filter(b.shoulder.x, t);

    // running in place: knees (and ankles, when seen) pumping relative to the hips, so jumps and squats barely count
    const kl = lm![I.lKnee], kr = lm![I.rKnee], al = lm![I.lAnkle], ar = lm![I.rAnkle];
    const decay = 1 - Math.exp(-dt / 0.18); // ~0.2 s response, frame-rate independent
    if (vis(kl) || vis(kr)) {
      const rel = (p: Lm) => (vis(p) ? (p.y - b.hip.y) / T : NaN);
      const k = [rel(kl), rel(kr), rel(al), rel(ar)];
      if (this.prevKnee && dt > 0) {
        // speed of each joint pair (both legs, torso lengths per second); knees or feet, whichever moves more
        const pair = (i: number, j: number) => { let sum = 0, n = 0; for (const q of [i, j]) { const v = k[q], pv = this.prevKnee![q]; if (!Number.isNaN(v) && !Number.isNaN(pv)) { sum += Math.abs(v - pv); n++; } } return n ? (sum / n) * 2 / dt : 0; };
        const pump = Math.max(pair(0, 1), pair(2, 3) * 0.7);
        const target = Math.min(1, Math.max(0, (pump - 0.3) / 1.8));
        this.effort += (target - this.effort) * decay;
      }
      this.prevKnee = k;
    } else this.effort += (0 - this.effort) * decay;

    // active time: any real movement of the hips or shoulders
    if (this.prevHipY !== undefined && this.prevShX !== undefined) {
      const v = (Math.abs(hipY - this.prevHipY) + Math.abs(shX - this.prevShX)) / T / Math.max(dt, 1e-3);
      this.motion = this.motion * 0.85 + v * 0.15;
      if (this.motion > 0.25 || this.effort > 0.15) this.activeS += dt; // moving the body or running in place
    }
    this.prevHipY = hipY; this.prevShX = shX;

    const dy = (hipY - B.hipY) / T; // negative = higher than standing

    // jump: hips rise above baseline, edge-triggered with a refractory period
    // take-off: the hips moving up fast fire the jump before they reach the top
    const rawDy = (b.hip.y - B.hipY) / T;
    const upSpeed = this.prevHipRaw !== undefined && this.prevT !== undefined && t > this.prevT ? (this.prevHipRaw - b.hip.y) / T / (t - this.prevT) : 0;
    this.prevHipRaw = b.hip.y; this.prevT = t;
    const takeOff = upSpeed > 2.4 && rawDy < -0.07;
    if (!this.airborne && (dy < -this.o.jump || takeOff) && t - this.lastJump > 0.4 && !handsUp) {
      this.airborne = true; this.lastJump = t; out.push('jump');
    } else if (this.airborne && dy > -this.o.jump * 0.4) this.airborne = false;

    // duck: hips drop below baseline for 120 ms
    if (dy > this.o.duck) {
      if (!this.ducking) { if (!this.duckSince) this.duckSince = t; if (t - this.duckSince >= 0.06) { this.ducking = true; out.push('duck'); } }
    } else { this.duckSince = 0; if (dy < this.o.duck * 0.6) this.ducking = false; }

    // lean: shoulders shift sideways, with hysteresis. The camera image is mirrored for the player.
    let dx = (shX - B.shoulderX) / T;
    if (this.o.mirror) dx = -dx;
    const side: -1 | 0 | 1 = dx > this.o.lean ? 1 : dx < -this.o.lean ? -1 : Math.abs(dx) < this.o.leanBack ? 0 : this.leanSide;
    if (side !== this.leanSide) {
      if (side === 1 || (side === 0 && this.leanSide === -1)) out.push('right');
      if (side === -1 || (side === 0 && this.leanSide === 1)) out.push('left');
      this.leanSide = side;
    }
    return out;
  }

  get lean() { return this.leanSide; }
  get isDucking() { return this.ducking; }
}
