import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PoseSignals, placement, type Lm, type Signal } from '../src/pose/signals.ts';

// Synthetic person in a 0..1 frame. cx = horizontal centre, hipY = hip height, s = scale (torso length).
function person({ cx = 0.5, hipY = 0.6, s = 0.18, handsUp = false, liftL = 0, liftR = 0 } = {}): Lm[] {
  const lm: Lm[] = Array.from({ length: 33 }, () => ({ x: cx, y: hipY, visibility: 0.9 }));
  const sh = hipY - s;
  const set = (i: number, x: number, y: number) => { lm[i] = { x, y, visibility: 0.95 }; };
  set(0, cx, sh - s * 0.55);                       // nose
  set(11, cx + s * 0.35, sh); set(12, cx - s * 0.35, sh);
  set(13, cx + s * 0.5, sh + s * 0.5); set(14, cx - s * 0.5, sh + s * 0.5);
  const wy = handsUp ? sh - s * 1.1 : hipY;
  set(15, cx + s * 0.45, wy); set(16, cx - s * 0.45, wy);
  set(23, cx + s * 0.2, hipY); set(24, cx - s * 0.2, hipY);
  set(25, cx + s * 0.2, hipY + s * (0.9 - liftL)); set(26, cx - s * 0.2, hipY + s * (0.9 - liftR));
  set(27, cx + s * 0.2, hipY + s * 1.8); set(28, cx - s * 0.2, hipY + s * 1.8);
  return lm;
}

function calibrated() {
  const p = new PoseSignals();
  for (let i = 0; i < 24; i++) p.calibrate(person());
  assert.equal(p.ready, true);
  return p;
}

// Run frames at 30 fps and collect every signal.
function run(p: PoseSignals, frames: Lm[][], t0 = 10): Signal[] {
  const out: Signal[] = [];
  frames.forEach((f, i) => out.push(...p.update(f, t0 + i / 30, 1 / 30)));
  return out;
}
const hold = (lm: Lm[], n: number) => Array.from({ length: n }, () => lm);

test('placement: ok, too close, too far, nobody', () => {
  assert.equal(placement(person()), 'ok');
  assert.equal(placement(person({ s: 0.35, hipY: 0.5 })), 'tooClose');
  assert.equal(placement(person({ s: 0.06 })), 'tooFar');
  assert.equal(placement(undefined), 'none');
  const cut = person(); for (const i of [25, 26, 27, 28]) cut[i] = { ...cut[i], y: 1.3 };
  assert.equal(placement(cut), 'partial');
});

test('calibration needs a steady, well-placed body', () => {
  const p = new PoseSignals();
  assert.equal(p.calibrate(person({ s: 0.35, hipY: 0.5 })), 0);
  for (let i = 0; i < 23; i++) p.calibrate(person());
  assert.equal(p.ready, false);
  p.calibrate(person());
  assert.equal(p.ready, true);
});

test('standing still fires nothing and earns no active time', () => {
  const p = calibrated();
  assert.deepEqual(run(p, hold(person(), 60)), []);
  assert.equal(p.activeS, 0);
});

test('a jump fires once', () => {
  const p = calibrated();
  const up = person({ hipY: 0.6 - 0.18 * 0.5 });
  const s = run(p, [...hold(person(), 10), ...hold(up, 8), ...hold(person(), 20)]);
  assert.deepEqual(s.filter(x => x === 'jump'), ['jump']);
});

test('a squat fires duck after a short hold, once', () => {
  const p = calibrated();
  const down = person({ hipY: 0.6 + 0.18 * 0.6 });
  const s = run(p, [...hold(person(), 10), ...hold(down, 20), ...hold(person(), 10)]);
  assert.deepEqual(s.filter(x => x === 'duck'), ['duck']);
});

test('a quick dip shorter than 120 ms is ignored', () => {
  const p = calibrated();
  const down = person({ hipY: 0.6 + 0.18 * 0.6 });
  const s = run(p, [...hold(person(), 10), ...hold(down, 2), ...hold(person(), 20)]);
  assert.equal(s.includes('duck'), false);
});

test('lean: the image is mirrored, so moving left in the image is the player stepping right', () => {
  const p = calibrated();
  const s = run(p, [...hold(person(), 5), ...hold(person({ cx: 0.5 - 0.18 * 0.7 }), 15)]);
  assert.deepEqual(s, ['right']);
  assert.equal(p.lean, 1);
  const back = run(p, hold(person(), 20), 20);
  assert.deepEqual(back, ['left']);
  assert.equal(p.lean, 0);
});

test('moving around earns active time', () => {
  const p = calibrated();
  const frames = Array.from({ length: 90 }, (_, i) => person({ hipY: 0.6 + Math.sin(i / 3) * 0.03 }));
  run(p, frames);
  assert.ok(p.activeS > 1.5, `active ${p.activeS}`);
});

test('hands up held for 0.6 s fires once, and works before calibration', () => {
  const p = new PoseSignals();
  const s = run(p, hold(person({ handsUp: true }), 40));
  assert.deepEqual(s, ['handsUp']);
});

test('leaving the frame counts out-of-frame time', () => {
  const p = calibrated();
  run(p, hold(undefined as unknown as Lm[], 45));
  assert.ok(p.outOfFrameS > 1.4);
  run(p, hold(person(), 1), 20);
  assert.equal(p.outOfFrameS, 0);
});

test('take-off: a fast upward move fires the jump early, before the hips reach the top', () => {
  const p = calibrated();
  run(p, hold(person(), 10));
  const T = 0.18, out: Signal[] = [];
  // hips rise 0.1 T per frame at 30 fps (3 T/s): the old height threshold (0.2 T) would need 2+ frames more
  for (let i = 1; i <= 4; i++) {
    out.push(...p.update(person({ hipY: 0.6 - T * 0.1 * i }), 11 + i / 30, 1 / 30));
    if (out.includes('jump')) { assert.ok(i <= 2, `jump fired on frame ${i}`); return; }
  }
  assert.fail('no jump on take-off');
});

test('slow swaying does not fire a jump', () => {
  const p = calibrated();
  const frames = Array.from({ length: 120 }, (_, i) => person({ hipY: 0.6 - Math.abs(Math.sin(i / 10)) * 0.18 * 0.12 }));
  assert.equal(run(p, frames).includes('jump'), false);
});

// knees pumping: each knee lifts by `amp` torso lengths, alternating, `hz` strides per second
const runInPlace = (amp: number, hz: number, n: number) => Array.from({ length: n }, (_, i) => {
  const ph = (i / 30) * hz * Math.PI * 2;
  return person({ liftL: Math.max(0, Math.sin(ph)) * amp, liftR: Math.max(0, -Math.sin(ph)) * amp });
});

test('effort: standing still is ~0', () => {
  const p = calibrated();
  run(p, hold(person(), 60));
  assert.ok(p.effort < 0.05, `effort ${p.effort}`);
});

test('effort: running in place hard is high, gentle jogging is in between', () => {
  const hard = calibrated(); run(hard, runInPlace(0.5, 1.4, 90));
  const easy = calibrated(); run(easy, runInPlace(0.2, 1.0, 90));
  assert.ok(hard.effort > 0.8, `hard ${hard.effort}`);
  assert.ok(easy.effort > 0.1 && easy.effort < hard.effort - 0.3, `easy ${easy.effort}`);
});

test('effort drops within about a second of stopping', () => {
  const p = calibrated(); run(p, runInPlace(0.5, 1.4, 60));
  run(p, hold(person(), 30), 20);
  assert.ok(p.effort < 0.15, `effort ${p.effort}`);
});

test('a jump alone is not running (knees move with the hips)', () => {
  const p = calibrated();
  run(p, [...hold(person(), 5), ...hold(person({ hipY: 0.6 - 0.18 * 0.5 }), 8), ...hold(person(), 10)]);
  assert.ok(p.effort < 0.3, `effort ${p.effort}`);
});

test('effort: light jogging registers clearly (not just hard running)', () => {
  const p = calibrated(); run(p, runInPlace(0.2, 1.0, 90));
  assert.ok(p.effort > 0.2, `light jog effort ${p.effort}`);
});

test('effort responds fast: over half within half a second of starting to run', () => {
  const p = calibrated(); run(p, hold(person(), 10));
  run(p, runInPlace(0.5, 1.4, 15), 20); // 0.5 s
  assert.ok(p.effort > 0.5, `effort after 0.5 s ${p.effort}`);
});

test('running in place counts as active time (the daily goal fills)', () => {
  const p = calibrated();
  run(p, runInPlace(0.4, 1.3, 90)); // 3 s of running in place, hips barely move
  assert.ok(p.activeS > 2, `active ${p.activeS}`);
});
