import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boneMaps, buildMesh, fitAffine, limitSquash, pose, skeleton, uncrossLegs, uprightFullBody, armsAwayFromBody } from '../src/engine/rig.ts';
import type { Aff, Lm } from '../src/engine/rig.ts';
import { pushPull } from '../src/engine/fill.ts';

const close = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
const ap = (m: Aff, x: number, y: number) => [m[0] * x + m[1] * y + m[2], m[3] * x + m[4] * y + m[5]];

// A person in a T-pose, 33 landmarks in pixels.
function tpose(dx = 0, dy = 0, k = 1): Lm[] {
  const lm: Lm[] = Array.from({ length: 33 }, () => ({ x: 100, y: 60, z: 0, v: 1 }));
  const set = (i: number, x: number, y: number) => (lm[i] = { x: x * k + dx, y: y * k + dy, z: 0, v: 1 });
  set(0, 100, 40); set(7, 110, 38); set(8, 90, 38);
  set(11, 120, 70); set(12, 80, 70); set(13, 150, 70); set(14, 50, 70); set(15, 180, 70); set(16, 20, 70);
  set(23, 112, 140); set(24, 88, 140); set(25, 114, 180); set(26, 86, 180); set(27, 115, 220); set(28, 85, 220);
  return lm;
}

test('fitAffine recovers a known map', () => {
  const m: Aff = [1.2, -0.3, 5, 0.4, 0.9, -7];
  const src: [number, number][] = [[0, 0], [10, 0], [0, 10], [7, 3]];
  const dst = src.map(([x, y]) => ap(m, x, y) as [number, number]);
  fitAffine(src, dst).forEach((v, i) => close(v, m[i], 1e-6));
});

test('limitSquash leaves rotation+scale alone and caps squash', () => {
  const r: Aff = [Math.cos(0.5) * 2, -Math.sin(0.5) * 2, 0, Math.sin(0.5) * 2, Math.cos(0.5) * 2, 0];
  limitSquash(r).forEach((v, i) => close(v, r[i], 1e-9));
  const sq = limitSquash([0.2, 0, 0, 0, 1, 0]); // x squashed to 20%
  close(Math.abs(sq[0]), 0.7, 1e-9);
  close(sq[4], 1, 1e-9);
});

test('posing with the rest skeleton leaves the mesh in place', () => {
  const rest = skeleton(tpose());
  const mesh = buildMesh(rest, 200, 240, (x, y) => (y > 30 && y < 225 && x > 15 && x < 185 ? 1 : 0), 24);
  const out = new Float32Array((mesh.rest.length / 2) * 3);
  pose(mesh, boneMaps(rest, skeleton(tpose(), rest)), rest.z, out);
  for (let v = 0; v < mesh.rest.length / 2; v++) {
    close(out[v * 3], mesh.rest[v * 2], 1e-3);
    close(out[v * 3 + 1], mesh.rest[v * 2 + 1], 1e-3);
  }
});

test('moving and scaling the target moves the mesh with it', () => {
  const rest = skeleton(tpose());
  const mesh = buildMesh(rest, 200, 240, () => 1, 16);
  const out = new Float32Array((mesh.rest.length / 2) * 3);
  pose(mesh, boneMaps(rest, skeleton(tpose(30, -10, 2), rest)), rest.z, out);
  for (let v = 0; v < mesh.rest.length / 2; v++) {
    close(out[v * 3], mesh.rest[v * 2] * 2 + 30, 1e-2);
    close(out[v * 3 + 1], mesh.rest[v * 2 + 1] * 2 - 10, 1e-2);
  }
});

test('a raised forearm moves the hand, not the hips', () => {
  const rest = skeleton(tpose());
  const lm = tpose();
  lm[15] = { x: 150, y: 40, z: 0, v: 1 }; // left wrist straight up from the elbow
  const maps = boneMaps(rest, skeleton(lm, rest));
  const hand = ap(maps[3], 180, 70); // lFore
  close(hand[0], 150, 1e-6); close(hand[1], 40, 1e-6);
  const hip = ap(maps[0], 112, 140);
  close(hip[0], 112, 1e-6); close(hip[1], 140, 1e-6);
});

test('a joint the camera did not see keeps its rest direction', () => {
  const rest = skeleton(tpose());
  const lm = tpose();
  lm[27] = { x: 0, y: 0, z: 0, v: 0.05 }; // left ankle lost
  const t = skeleton(lm, rest);
  close(t.segs.lShin.b[0], 115, 1e-6); close(t.segs.lShin.b[1], 220, 1e-6);
});

test('no person in the mask is an error', () => {
  assert.throws(() => buildMesh(skeleton(tpose()), 50, 50, () => 0), /no_person_photo/);
});

test('pushPull fills a hole from its surroundings', () => {
  const W = 16, H = 16, rgb = new Float32Array(W * H * 3).fill(100), wt = new Float32Array(W * H).fill(1);
  for (let y = 5; y < 11; y++) for (let x = 5; x < 11; x++) { wt[y * W + x] = 0; rgb.fill(0, (y * W + x) * 3, (y * W + x) * 3 + 3); }
  pushPull(rgb, wt, W, H);
  for (const v of rgb) close(v, 100, 1e-3);
});

test('upright check: a standing person passes, an upside-down one does not', () => {
  assert.equal(uprightFullBody(tpose()), true);
  assert.equal(uprightFullBody(tpose().map((p) => ({ ...p, y: 300 - p.y }))), false);
});

test('crossed legs in the photo are swapped back', () => {
  const lm = tpose();
  [lm[25], lm[26]] = [lm[26], lm[25]];
  const fixed = uncrossLegs(lm);
  assert.equal(fixed[25].x, 114);
  assert.equal(fixed[26].x, 86);
  assert.equal(uncrossLegs(tpose())[27].x, 115);
});

test('armsAwayFromBody: T and A poses pass, arms hanging against the body do not', () => {
  assert.equal(armsAwayFromBody(tpose()), true);
  const a = tpose();
  a[13] = { x: 138, y: 102, z: 0, v: 1 }; a[14] = { x: 62, y: 102, z: 0, v: 1 };
  a[15] = { x: 150, y: 135, z: 0, v: 1 }; a[16] = { x: 50, y: 135, z: 0, v: 1 };
  assert.equal(armsAwayFromBody(a), true);
  const down = tpose();
  down[13] = { x: 124, y: 105, z: 0, v: 1 }; down[14] = { x: 76, y: 105, z: 0, v: 1 };
  down[15] = { x: 125, y: 140, z: 0, v: 1 }; down[16] = { x: 75, y: 140, z: 0, v: 1 };
  assert.equal(armsAwayFromBody(down), false);
  const oneUp = structuredClone(down);
  oneUp[15] = { x: 150, y: 30, z: 0, v: 1 };
  assert.equal(armsAwayFromBody(oneUp), false);
});
