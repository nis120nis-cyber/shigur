// The puppet: a mesh over the cut-out person, skinned to a 2D skeleton.
// Pure math, no DOM, so it can be tested in Node.

export type V2 = [number, number];
/** MediaPipe pose landmark in pixels, with depth (z, smaller = closer) and visibility. */
export interface Lm { x: number; y: number; z: number; v: number }

// MediaPipe Pose indices we use.
const L = { nose: 0, lEar: 7, rEar: 8, lSh: 11, rSh: 12, lEl: 13, rEl: 14, lWr: 15, rWr: 16, lHip: 23, rHip: 24, lKn: 25, rKn: 26, lAn: 27, rAn: 28 };

export type BoneId = 'torso' | 'head' | 'lUpper' | 'lFore' | 'rUpper' | 'rFore' | 'lThigh' | 'lShin' | 'rThigh' | 'rShin';
export const BONES: BoneId[] = ['torso', 'head', 'lUpper', 'lFore', 'rUpper', 'rFore', 'lThigh', 'lShin', 'rThigh', 'rShin'];
// [from, to] landmark for limbs; parent for missing-landmark fallback.
const LIMB: Record<Exclude<BoneId, 'torso' | 'head'>, [number, number, BoneId]> = {
  lUpper: [L.lSh, L.lEl, 'torso'], lFore: [L.lEl, L.lWr, 'lUpper'],
  rUpper: [L.rSh, L.rEl, 'torso'], rFore: [L.rEl, L.rWr, 'rUpper'],
  lThigh: [L.lHip, L.lKn, 'torso'], lShin: [L.lKn, L.lAn, 'lThigh'],
  rThigh: [L.rHip, L.rKn, 'torso'], rShin: [L.rKn, L.rAn, 'rThigh'],
};
const TORSO = [L.lSh, L.rSh, L.lHip, L.rHip];

const sub = (a: V2, b: V2): V2 => [a[0] - b[0], a[1] - b[1]];
const add = (a: V2, b: V2): V2 => [a[0] + b[0], a[1] + b[1]];
const mul = (a: V2, k: number): V2 => [a[0] * k, a[1] * k];
const dot = (a: V2, b: V2) => a[0] * b[0] + a[1] * b[1];
const len = (a: V2) => Math.hypot(a[0], a[1]);
const mid = (a: V2, b: V2): V2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const P = (l: Lm): V2 => [l.x, l.y];

/** Affine map [a b c; d e f]: x' = a x + b y + c, y' = d x + e y + f */
export type Aff = [number, number, number, number, number, number];
const apply = (m: Aff, p: V2): V2 => [m[0] * p[0] + m[1] * p[1] + m[2], m[3] * p[0] + m[4] * p[1] + m[5]];

/** Least-squares affine from point pairs (n >= 3). */
export function fitAffine(src: V2[], dst: V2[]): Aff {
  // Solve for each output row separately: [x y 1] * [a b c]^T = x'
  let sxx = 0, sxy = 0, sx = 0, syy = 0, sy = 0, n = 0;
  let bx0 = 0, bx1 = 0, bx2 = 0, by0 = 0, by1 = 0, by2 = 0;
  for (let i = 0; i < src.length; i++) {
    const [x, y] = src[i], [u, v] = dst[i];
    sxx += x * x; sxy += x * y; sx += x; syy += y * y; sy += y; n++;
    bx0 += x * u; bx1 += y * u; bx2 += u; by0 += x * v; by1 += y * v; by2 += v;
  }
  const M = [[sxx, sxy, sx], [sxy, syy, sy], [sx, sy, n]];
  const solve = (b: number[]) => {
    const A = M.map((r, i) => [...r, b[i]]);
    for (let c = 0; c < 3; c++) {
      let p = c;
      for (let r = c + 1; r < 3; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]];
      const d = A[c][c] || 1e-9;
      for (let r = 0; r < 3; r++) if (r !== c) { const f = A[r][c] / d; for (let k = c; k < 4; k++) A[r][k] -= f * A[c][k]; }
    }
    return [A[0][3] / (A[0][0] || 1e-9), A[1][3] / (A[1][1] || 1e-9), A[2][3] / (A[2][2] || 1e-9)];
  };
  const [a, b, c] = solve([bx0, bx1, bx2]);
  const [d, e, f] = solve([by0, by1, by2]);
  return [a, b, c, d, e, f];
}

/** A bone as a segment in pixels. */
interface Seg { a: V2; b: V2 }
export interface Skeleton {
  segs: Record<BoneId, Seg>;
  torsoPts: V2[]; // lSh, rSh, lHip, rHip
  z: Record<BoneId, number>;
}

function headSeg(lm: Lm[]): Seg {
  const neck = mid(P(lm[L.lSh]), P(lm[L.rSh]));
  const ears = mid(P(lm[L.lEar]), P(lm[L.rEar]));
  // Ears sit about mid-head; the segment runs from the neck to the ears.
  return { a: neck, b: ears };
}

/** Skeleton from 33 landmarks. Joints with low visibility fall back to the rest pose direction. */
export function skeleton(lm: Lm[], rest?: Skeleton, minVis = 0.35): Skeleton {
  const segs = {} as Record<BoneId, Seg>;
  const z = {} as Record<BoneId, number>;
  const torsoPts = TORSO.map((i) => P(lm[i]));
  const torsoZ = TORSO.reduce((s, i) => s + lm[i].z, 0) / 4;
  segs.torso = { a: mid(torsoPts[2], torsoPts[3]), b: mid(torsoPts[0], torsoPts[1]) };
  // Depth relative to the torso, in torso lengths (MediaPipe z is in image units).
  const zs = 1 / (len(sub(segs.torso.b, segs.torso.a)) || 1);
  z.torso = 0;
  segs.head = headSeg(lm);
  z.head = Math.min(-0.05, (lm[L.nose].z - torsoZ) * zs); // the face is in front of the neck
  let torsoMap: Aff | null = null;
  if (rest) torsoMap = fitAffine(rest.torsoPts, torsoPts);
  for (const id of Object.keys(LIMB) as (keyof typeof LIMB)[]) {
    const [i, j, parent] = LIMB[id];
    let a = P(lm[i]);
    let b = P(lm[j]);
    if (rest && torsoMap && parent !== 'torso') a = segs[parent].b; // chain to the (possibly fixed) parent end
    if (rest && torsoMap && Math.min(lm[i].v, lm[j].v) < minVis) {
      // Not seen: keep the rest direction, turned and scaled with the torso.
      const r = rest.segs[id];
      const d = sub(apply(torsoMap, r.b), apply(torsoMap, r.a));
      b = add(a, d);
    }
    segs[id] = { a, b };
    z[id] = ((lm[i].z + lm[j].z) / 2 - torsoZ) * zs;
  }
  return { segs, torsoPts, z };
}

/**
 * In a standing photo the person's left knee and ankle are on the left of
 * their right ones. Detection on legs held together sometimes crosses them:
 * swap them back. Returns a fixed copy.
 */
export function uncrossLegs(lm: Lm[]): Lm[] {
  const out = lm.map((p) => ({ ...p }));
  const ax = lm[L.lHip].x - lm[L.rHip].x, ay = lm[L.lHip].y - lm[L.rHip].y;
  const side = (i: number) => out[i].x * ax + out[i].y * ay;
  for (const [l, r] of [[L.lKn, L.rKn], [L.lAn, L.rAn], [29, 30], [31, 32]]) {
    if (side(l) < side(r)) [out[l], out[r]] = [out[r], out[l]];
  }
  return out;
}

/** Is this an upright, full-body pose we can rig? (head above shoulders above hips above ankles) */
export function uprightFullBody(lm: Lm[]) {
  const y = (i: number) => lm[i].y;
  const sh = (y(L.lSh) + y(L.rSh)) / 2, hip = (y(L.lHip) + y(L.rHip)) / 2, an = (y(L.lAn) + y(L.rAn)) / 2;
  const seen = [L.nose, L.lSh, L.rSh, L.lHip, L.rHip, L.lAn, L.rAn].every((i) => lm[i].v > 0.3);
  return seen && y(L.nose) < sh && sh < hip && hip < an && an - sh > 1.5 * (hip - sh) * 0.8;
}

/**
 * Hands must not touch the body in the photo: a flat cut-out can't tell the arm from
 * the jacket behind it, and a raised arm then drags a strip of the body with it.
 * Each wrist must be clearly out to the side of the hips (or raised above them).
 */
export function armsAwayFromBody(lm: Lm[]) {
  const sw = Math.abs(lm[L.lSh].x - lm[L.rSh].x) || 1;
  const hipL = lm[L.lHip], hipR = lm[L.rHip];
  const hipY = (hipL.y + hipR.y) / 2, shY = (lm[L.lSh].y + lm[L.rSh].y) / 2;
  const cx = (hipL.x + hipR.x) / 2;
  const hipHalf = Math.abs(hipL.x - hipR.x) / 2;
  const ok = (wr: Lm, el: Lm) => {
    if (wr.y < shY + (hipY - shY) * 0.35) return true; // hand up high: away from the hips
    const out = Math.min(Math.abs(wr.x - cx), Math.abs(el.x - cx) + sw * 0.1);
    return out > Math.max(sw * 0.8, hipHalf + sw * 0.4);
  };
  return ok(lm[L.lWr], lm[L.lEl]) && ok(lm[L.rWr], lm[L.rEl]);
}

// ---- mesh ---------------------------------------------------------------

export interface Mesh {
  rest: Float32Array;   // x,y per vertex (photo pixels)
  uv: Float32Array;     // u,v per vertex (0..1)
  tris: Uint32Array;
  bone: Uint8Array;     // top-3 bone indices per vertex
  weight: Float32Array; // top-3 weights per vertex
}

function distToSeg(p: V2, s: Seg) {
  const d = sub(s.b, s.a);
  const t = Math.max(0, Math.min(1, dot(sub(p, s.a), d) / (dot(d, d) || 1)));
  return len(sub(p, add(s.a, mul(d, t))));
}
function inQuad(p: V2, q: V2[]) {
  // q: lSh, rSh, lHip, rHip -> polygon lSh, rSh, rHip, lHip
  const poly = [q[0], q[1], q[3], q[2]];
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi || 1e-9) + xi) inside = !inside;
  }
  return inside;
}
function distToTorso(p: V2, q: V2[]) {
  if (inQuad(p, q)) return 0;
  const poly = [q[0], q[1], q[3], q[2]];
  let d = Infinity;
  for (let i = 0; i < 4; i++) d = Math.min(d, distToSeg(p, { a: poly[i], b: poly[(i + 1) % 4] }));
  return d;
}

/**
 * Build the mesh. `alpha(x, y)` returns the person mask (0..1) at photo pixel x,y.
 * Cells touching the mask become two triangles each.
 */
export function buildMesh(rest: Skeleton, w: number, h: number, alpha: (x: number, y: number) => number, cells = 72): Mesh {
  // Bounding box of the mask.
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  const step = Math.max(1, Math.floor(Math.max(w, h) / 256));
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
    if (alpha(x, y) > 0.1) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 <= x0 || y1 <= y0) throw new Error('no_person_photo');
  const cell = Math.max(x1 - x0, y1 - y0) / cells;
  x0 = Math.max(0, x0 - cell); y0 = Math.max(0, y0 - cell);
  const nx = Math.ceil((Math.min(w, x1 + cell) - x0) / cell), ny = Math.ceil((Math.min(h, y1 + cell) - y0) / cell);
  const idx = new Int32Array((nx + 1) * (ny + 1)).fill(-1);
  const verts: number[] = [];
  const tris: number[] = [];
  const vid = (i: number, j: number) => {
    const k = j * (nx + 1) + i;
    if (idx[k] < 0) { idx[k] = verts.length / 2; verts.push(Math.min(w, x0 + i * cell), Math.min(h, y0 + j * cell)); }
    return idx[k];
  };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const cx = x0 + (i + 0.5) * cell, cy = y0 + (j + 0.5) * cell;
    let any = false;
    for (const [dx, dy] of [[0, 0], [-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
      if (alpha(Math.min(w - 1, Math.max(0, cx + dx * cell)), Math.min(h - 1, Math.max(0, cy + dy * cell))) > 0.05) { any = true; break; }
    }
    if (!any) continue;
    const a = vid(i, j), b = vid(i + 1, j), c = vid(i, j + 1), d = vid(i + 1, j + 1);
    tris.push(a, b, d, a, d, c);
  }
  const n = verts.length / 2;
  const restA = new Float32Array(verts);
  const uv = new Float32Array(n * 2);
  for (let v = 0; v < n; v++) { uv[v * 2] = restA[v * 2] / w; uv[v * 2 + 1] = restA[v * 2 + 1] / h; }
  const torsoLen = len(sub(rest.segs.torso.b, rest.segs.torso.a)) || 1;
  const geo = geodesic(restA, tris, rest, cell, (x, y) => alpha(Math.min(w - 1, Math.max(0, x)), Math.min(h - 1, Math.max(0, y))));
  // Islands the walk along the body can't reach (a shoe or a hand the mask cut off from
  // the rest): fall back to straight-line distance, so they move with the nearest bone.
  for (let v = 0; v < n; v++) {
    if (geo.some((g) => isFinite(g[v]))) continue;
    const p: V2 = [restA[v * 2], restA[v * 2 + 1]];
    BONES.forEach((id, bi) => (geo[bi][v] = id === 'torso' ? distToTorso(p, rest.torsoPts) : distToSeg(p, rest.segs[id])));
  }
  const { bone, weight } = skinWeights(restA, geo, rest, torsoLen * 0.08);
  return { rest: restA, uv, tris: new Uint32Array(tris), bone, weight };
}

/**
 * Distance from every vertex to every bone, measured along the body: steps
 * across background (the gap between two legs) cost a lot, so a leg does not
 * pull on the other leg even when they are close in the photo.
 */
function geodesic(pos: Float32Array, tris: number[], rest: Skeleton, cell: number, alpha: (x: number, y: number) => number) {
  const n = pos.length / 2;
  const nbr: number[][] = Array.from({ length: n }, () => []);
  const cost: number[][] = Array.from({ length: n }, () => []);
  const addEdge = (a: number, b: number) => {
    if (nbr[a].includes(b)) return;
    const ax = pos[a * 2], ay = pos[a * 2 + 1], bx = pos[b * 2], by = pos[b * 2 + 1];
    const m = alpha((ax + bx) / 2, (ay + by) / 2);
    const c = Math.hypot(bx - ax, by - ay) * (m > 0.4 ? 1 : 25);
    nbr[a].push(b); cost[a].push(c); nbr[b].push(a); cost[b].push(c);
  };
  for (let i = 0; i < tris.length; i += 3) { addEdge(tris[i], tris[i + 1]); addEdge(tris[i + 1], tris[i + 2]); addEdge(tris[i + 2], tris[i]); }
  return BONES.map((id) => {
    const d = new Float64Array(n).fill(Infinity);
    const heap: [number, number][] = [];
    const push = (v: number, dv: number) => {
      heap.push([dv, v]);
      for (let i = heap.length - 1; i > 0; ) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        for (let i = 0; ; ) {
          const l = 2 * i + 1, r = l + 1; let m = i;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m;
        }
      }
      return top;
    };
    for (let v = 0; v < n; v++) {
      const p: V2 = [pos[v * 2], pos[v * 2 + 1]];
      const e = id === 'torso' ? distToTorso(p, rest.torsoPts) : distToSeg(p, rest.segs[id]);
      if (e < cell * 0.75) { d[v] = e; push(v, e); }
    }
    while (heap.length) {
      const [dv, v] = pop();
      if (dv > d[v]) continue;
      for (let k = 0; k < nbr[v].length; k++) {
        const u = nbr[v][k], du = dv + cost[v][k];
        if (du < d[u]) { d[u] = du; push(u, du); }
      }
    }
    return d;
  });
}

const LEFT_LEG = new Set<BoneId>(['lThigh', 'lShin']);
const RIGHT_LEG = new Set<BoneId>(['rThigh', 'rShin']);

function skinWeights(pos: Float32Array, geo: Float64Array[], rest: Skeleton, R: number) {
  const n = pos.length / 2;
  const bone = new Uint8Array(n * 3);
  const weight = new Float32Array(n * 3);
  // Which side of the body a point is on, along the hip line (person's left is +).
  const [, , lHip, rHip] = rest.torsoPts;
  const hipAxis = sub(lHip, rHip), hipW = len(hipAxis) || 1, pelvis = mid(lHip, rHip);
  const down = sub(rest.segs.torso.a, rest.segs.torso.b);
  for (let v = 0; v < n; v++) {
    const p: V2 = [pos[v * 2], pos[v * 2 + 1]];
    const side = dot(sub(p, pelvis), hipAxis) / hipW;
    const below = dot(sub(p, pelvis), down) > 0;
    const ws = BONES.map((id, bi) => {
      let wv = 1 / Math.pow(geo[bi][v] / R + 0.15, 6);
      if (below && ((LEFT_LEG.has(id) && side < -hipW * 0.1) || (RIGHT_LEG.has(id) && side > hipW * 0.1))) wv *= 0.001;
      return [bi, isFinite(wv) ? wv : 0] as [number, number];
    }).sort((a, b) => b[1] - a[1]).slice(0, 3);
    const sum = ws.reduce((s, x) => s + x[1], 0) || 1;
    for (let k = 0; k < 3; k++) { bone[v * 3 + k] = ws[k][0]; weight[v * 3 + k] = sum ? ws[k][1] / sum : k === 0 ? 1 : 0; }
  }
  return { bone, weight };
}


// ---- posing -------------------------------------------------------------

/** Per-bone affine maps from the rest skeleton to the target one. */
/**
 * Keep a 2x2 map from squashing too much one way: when the dancer turns
 * sideways the torso narrows in 2D, but a flat cut-out should not.
 */
export function limitSquash(m: Aff, minRatio = 0.7): Aff {
  const [a, b, , d, e] = m;
  // SVD of [[a b][d e]] = U diag(s1 s2) V^T
  const E = (a + e) / 2, F = (a - e) / 2, G = (d + b) / 2, H = (d - b) / 2;
  const Q = Math.hypot(E, H), R = Math.hypot(F, G);
  const s1 = Q + R, s2 = Q - R; // s2 < 0 means a mirror
  const a1 = Math.atan2(G, F), a2 = Math.atan2(H, E);
  const th = (a2 - a1) / 2, ph = (a2 + a1) / 2;
  const min = Math.abs(s1) * minRatio;
  // Mirrors (dancer turned around) are not something a flat cut-out can show: flip back.
  const t2 = Math.max(min, Math.abs(s2));
  const c = Math.cos, s = Math.sin;
  // M = R(ph) * diag(s1, t2) * R(th)
  const m00 = c(ph) * s1 * c(th) - s(ph) * t2 * s(th), m01 = -c(ph) * s1 * s(th) - s(ph) * t2 * c(th);
  const m10 = s(ph) * s1 * c(th) + c(ph) * t2 * s(th), m11 = -s(ph) * s1 * s(th) + c(ph) * t2 * c(th);
  return [m00, m01, m[2], m10, m11, m[5]];
}

export function boneMaps(rest: Skeleton, target: Skeleton): Aff[] {
  const raw = fitAffine(rest.torsoPts, target.torsoPts);
  // Re-anchor at the pelvis after limiting, so the hips stay where the dancer's are.
  const lim = limitSquash(raw);
  const rp = rest.segs.torso.a, tp = target.segs.torso.a;
  const torso: Aff = [lim[0], lim[1], tp[0] - lim[0] * rp[0] - lim[1] * rp[1], lim[3], lim[4], tp[1] - lim[3] * rp[0] - lim[4] * rp[1]];
  // Width scale for limbs: how much bigger the target is overall.
  const g = Math.sqrt(Math.abs(torso[0] * torso[4] - torso[1] * torso[3])) || 1;
  return BONES.map((id) => {
    if (id === 'torso') return torso;
    const r = rest.segs[id], t = target.segs[id];
    const L0 = len(sub(r.b, r.a)) || 1, L1raw = len(sub(t.b, t.a));
    // Limbs pointing at the camera look short in 2D; keep them from collapsing.
    const L1 = Math.max(L1raw, L0 * g * 0.35);
    const u0 = mul(sub(r.b, r.a), 1 / L0), v0: V2 = [-u0[1], u0[0]];
    const u1 = L1raw > 1e-6 ? mul(sub(t.b, t.a), 1 / L1raw) : u0, v1: V2 = [-u1[1], u1[0]];
    // p' = t.a + u1 * (dot(p - r.a, u0) / L0 * L1) + v1 * (dot(p - r.a, v0) * g)
    const k = L1 / L0;
    const a = u1[0] * u0[0] * k + v1[0] * v0[0] * g, b = u1[0] * u0[1] * k + v1[0] * v0[1] * g;
    const d = u1[1] * u0[0] * k + v1[1] * v0[0] * g, e = u1[1] * u0[1] * k + v1[1] * v0[1] * g;
    return [a, b, t.a[0] - a * r.a[0] - b * r.a[1], d, e, t.a[1] - d * r.a[0] - e * r.a[1]];
  });
}

/** Skin the mesh: writes x, y, depth (0..1) per vertex into `out`. */
export function pose(mesh: Mesh, maps: Aff[], z: Record<BoneId, number>, out: Float32Array) {
  const n = mesh.rest.length / 2;
  const zs = BONES.map((id) => z[id]);
  for (let v = 0; v < n; v++) {
    const px = mesh.rest[v * 2], py = mesh.rest[v * 2 + 1];
    let x = 0, y = 0, d = 0;
    for (let k = 0; k < 3; k++) {
      const bi = mesh.bone[v * 3 + k], w = mesh.weight[v * 3 + k], m = maps[bi];
      x += w * (m[0] * px + m[1] * py + m[2]);
      y += w * (m[3] * px + m[4] * py + m[5]);
      d += w * zs[bi];
    }
    out[v * 3] = x; out[v * 3 + 1] = y; out[v * 3 + 2] = Math.min(1, Math.max(0, 0.5 + d * 0.4));
  }
}

/** Similarity that maps landmarks of the clip into the output frame. */
export function lmTransform(lm: Lm[], s: number, tx: number, ty: number): Lm[] {
  return lm.map((l) => ({ x: l.x * s + tx, y: l.y * s + ty, z: l.z * s, v: l.v }));
}
export const pelvisOf = (lm: Lm[]): V2 => mid(P(lm[L.lHip]), P(lm[L.rHip]));
export const torsoLenOf = (lm: Lm[]) => len(sub(mid(P(lm[L.lSh]), P(lm[L.rSh])), pelvisOf(lm)));
