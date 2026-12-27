/* מודלים תלת־ממדיים נמוכי־מצולעים שנבנים בזיכרון כקובצי GLB. אין שום קובץ חיצוני.
 * צירים: x קדימה, y שמאלה, z למעלה, במטרים. ההצללה אפויה בצבעי הקודקודים, ולכן אין תלות בתאורה. */
import { Model, Axis, Matrix3, Matrix4, Cartesian3, HeadingPitchRoll, Transforms } from 'cesium';
import { RAD } from '../util.js';

const lin = c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
const SUN = [0.45, 0.35, 0.82];

export class Shape {
  constructor() { this.solid = { p: [], c: [] }; this.glow = { p: [], c: [] }; }
  tri(a, b, c, color, { alpha = 1, lit = true, fade } = {}) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
    const shade = lit ? 0.66 + 0.34 * (n[0] * SUN[0] + n[1] * SUN[1] + n[2] * SUN[2]) / l : 1, col = rgb(color).map(x => Math.round(lin(Math.min(1, x * shade)) * 255));
    const t = alpha < 1 || fade ? this.glow : this.solid;
    for (const q of [a, b, c]) { t.p.push(...q); t.c.push(...col, Math.round(255 * (fade ? fade(q) : alpha))); }
    return this;
  }
  quad(a, b, c, d, color, o) { return this.tri(a, b, c, color, o).tri(a, c, d, color, o); }
  /* תיבה. top מצמצם את הפאה העליונה: [x, y] */
  box(cx, cy, cz, sx, sy, sz, color, o = {}) {
    const [tx, ty] = o.top || [1, 1], x = sx / 2, y = sy / 2, z = sz / 2, s = o.shift || 0;
    const v = [[-x, -y, -z], [x, -y, -z], [x, y, -z], [-x, y, -z], [-x * tx + s, -y * ty, z], [x * tx + s, -y * ty, z], [x * tx + s, y * ty, z], [-x * tx + s, y * ty, z]].map(q => [q[0] + cx, q[1] + cy, q[2] + cz]);
    for (const f of [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [3, 0, 4, 7]]) this.quad(v[f[0]], v[f[1]], v[f[2]], v[f[3]], color, o);
    return this;
  }
  /* גליל או חרוט בין שתי נקודות */
  tube(a, b, r0, r1, color, seg = 8, o = {}) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, w = d.map(x => x / l), h = Math.abs(w[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    let u = [h[1] * w[2] - h[2] * w[1], h[2] * w[0] - h[0] * w[2], h[0] * w[1] - h[1] * w[0]]; const ul = Math.hypot(...u); u = u.map(x => x / ul);
    const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
    const at = (c, r, i) => { const t = i / seg * 2 * Math.PI, x = Math.cos(t) * r, y = Math.sin(t) * r; return [0, 1, 2].map(k => c[k] + u[k] * x + v[k] * y); };
    for (let i = 0; i < seg; i++) {
      const p = at(a, r0, i), q = at(a, r0, i + 1), s = at(b, r1, i + 1), t = at(b, r1, i);
      if (r0) this.tri(p, q, r1 ? s : b, color, o); if (r1) this.tri(p, s, t, color, o);
      if (!o.open) { if (r0) this.tri(a, q, p, color, o); if (r1) this.tri(b, t, s, color, o); }
    }
    return this;
  }
  ball(c, r, color, o = {}, seg = 8, rows = 5) {
    const [sx, sy, sz] = o.scale || [1, 1, 1], at = (i, j) => { const t = i / seg * 2 * Math.PI, f = j / rows * Math.PI; return [c[0] + Math.sin(f) * Math.cos(t) * r * sx, c[1] + Math.sin(f) * Math.sin(t) * r * sy, c[2] + Math.cos(f) * r * sz]; };
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const a = at(i, j), b = at(i, j + 1), d = at(i + 1, j + 1), e = at(i + 1, j); if (j < rows - 1) this.tri(a, b, d, color, o); if (j) this.tri(a, d, e, color, o); }
    return this;
  }
}

/* parts: [{ name, shape, at }]. מחזיר GLB בינארי. */
export function buildGlb(parts) {
  const chunks = []; let size = 0;
  const g = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: parts.map((_, i) => i) }], nodes: [], meshes: [], accessors: [], bufferViews: [], buffers: [], extensionsUsed: ['KHR_materials_unlit'],
    materials: [{ extensions: { KHR_materials_unlit: {} }, doubleSided: true, pbrMetallicRoughness: {} }, { extensions: { KHR_materials_unlit: {} }, doubleSided: true, alphaMode: 'BLEND', pbrMetallicRoughness: {} }] };
  const view = arr => { const bytes = new Uint8Array(arr.buffer); g.bufferViews.push({ buffer: 0, byteOffset: size, byteLength: bytes.length, target: 34962 }); chunks.push(bytes); size += bytes.length; return g.bufferViews.length - 1; };
  for (const { name, shape, at = [0, 0, 0] } of parts) {
    const primitives = [];
    [shape.solid, shape.glow].forEach((m, k) => {
      if (!m.p.length) return;
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      m.p.forEach((v, i) => { min[i % 3] = Math.min(min[i % 3], Math.fround(v)); max[i % 3] = Math.max(max[i % 3], Math.fround(v)); });
      const n = m.p.length / 3;
      g.accessors.push({ bufferView: view(new Float32Array(m.p)), componentType: 5126, count: n, type: 'VEC3', min, max });
      g.accessors.push({ bufferView: view(new Uint8Array(m.c)), componentType: 5121, normalized: true, count: n, type: 'VEC4' });
      primitives.push({ attributes: { POSITION: g.accessors.length - 2, COLOR_0: g.accessors.length - 1 }, material: k, mode: 4 });
    });
    g.meshes.push({ primitives }); g.nodes.push({ name, mesh: g.meshes.length - 1, translation: at });
  }
  g.buffers.push({ byteLength: size });
  let json = new TextEncoder().encode(JSON.stringify(g)); const pad = (4 - json.length % 4) % 4;
  if (pad) { const j = new Uint8Array(json.length + pad).fill(32); j.set(json); json = j; }
  const out = new Uint8Array(28 + json.length + size), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546C67, true); dv.setUint32(4, 2, true); dv.setUint32(8, out.length, true);
  dv.setUint32(12, json.length, true); dv.setUint32(16, 0x4E4F534A, true); out.set(json, 20);
  let o = 20 + json.length; dv.setUint32(o, size, true); dv.setUint32(o + 4, 0x004E4942, true); o += 8;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

/* ---------- הדגמים ---------- */
const wheel = (r, w, rim = '#C9D2D9') => { const s = new Shape().tube([0, -w / 2, 0], [0, w / 2, 0], r, r, '#1B1E22', 14).tube([0, -w / 2 - 0.01, 0], [0, w / 2 + 0.01, 0], r * 0.62, r * 0.62, rim, 10); s.box(0, 0, 0, r * 1.15, w + 0.03, 0.04, '#6D757C').box(0, 0, 0, 0.04, w + 0.03, r * 1.15, '#6D757C'); return s; };
const beam = (len, w, color = '#FFE9A8') => { const s = new Shape(), f = q => 0.34 * (1 - Math.min(1, q[0] / len)); return s.quad([0, -0.12, 0], [len, -w, -0.55], [len, w, -0.55], [0, 0.12, 0], color, { lit: false, fade: f }); };
const JACKET = '#00B4D8', DARK = '#1E2630', SKIN = '#C98F68';
function courier(s, hip, lean, hands) {
  const neck = [hip[0] + lean, 0, hip[2] + 0.56];
  s.tube(hip, neck, 0.17, 0.2, JACKET, 10).ball(neck, 0.2, JACKET);
  s.ball([neck[0] + 0.05, 0, neck[2] + 0.25], 0.13, SKIN).ball([neck[0] + 0.03, 0, neck[2] + 0.3], 0.165, '#F4F7F9').box(neck[0] + 0.16, 0, neck[2] + 0.27, 0.05, 0.22, 0.09, '#20303C');
  for (const y of [-1, 1]) { const sh = [neck[0], y * 0.2, neck[2] - 0.04], el = [(neck[0] + hands[0]) / 2 - 0.03, y * 0.27, (neck[2] + hands[2]) / 2 - 0.09], h = [hands[0], y * hands[1], hands[2]]; s.tube(sh, el, 0.065, 0.055, JACKET, 7).tube(el, h, 0.055, 0.045, JACKET, 7).ball(h, 0.055, DARK, {}, 6, 4); }
  const bx = hip[0] + lean * 0.35 - 0.42, bz = hip[2] + 0.42; // תיק המשלוחים
  s.box(bx, 0, bz, 0.46, 0.52, 0.52, '#00C2E8').box(bx, 0, bz + 0.27, 0.48, 0.54, 0.05, '#0A9CBB').box(bx - 0.235, 0, bz, 0.01, 0.36, 0.1, '#FFFFFF').box(bx - 0.235, 0, bz - 0.19, 0.01, 0.46, 0.035, '#D9F8FF');
  return s;
}
const leg = (len, bend) => new Shape().tube([0, 0, 0], [bend, 0, -len * 0.5], 0.085, 0.07, DARK, 7).tube([bend, 0, -len * 0.5], [0, 0, -len], 0.07, 0.055, DARK, 7).box(0.06, 0, -len, 0.24, 0.1, 0.08, '#F2F4F5');
function rider(kind) {
  const b = new Shape(), night = [], parts = [];
  if (kind === 'bike') {
    const c = '#2B3440'; b.tube([-0.5, 0, 0.34], [-0.05, 0, 0.32], 0.03, 0.03, c).tube([-0.05, 0, 0.32], [0.42, 0, 0.78], 0.045, 0.045, c).tube([-0.05, 0, 0.32], [-0.2, 0, 0.86], 0.035, 0.035, c).tube([-0.18, 0, 0.76], [0.4, 0, 0.8], 0.035, 0.035, c).tube([0.55, 0, 0.34], [0.38, 0, 0.98], 0.035, 0.035, c)
      .tube([0.36, -0.3, 1.04], [0.36, 0.3, 1.04], 0.022, 0.022, DARK).box(0.16, 0, 0.55, 0.44, 0.1, 0.12, '#00C2E8').box(-0.22, 0, 0.9, 0.28, 0.16, 0.06, DARK).box(-0.52, 0, 0.72, 0.3, 0.2, 0.03, c);
    courier(b, [-0.2, 0, 0.95], 0.2, [0.36, 0.26, 1.07]);
    parts.push({ name: 'wheelF', shape: wheel(0.34, 0.06), at: [0.55, 0, 0.34] }, { name: 'wheelR', shape: wheel(0.34, 0.06), at: [-0.5, 0, 0.34] }, { name: 'legL', shape: leg(0.62, 0.14), at: [-0.12, 0.12, 0.95] }, { name: 'legR', shape: leg(0.62, 0.14), at: [-0.12, -0.12, 0.95] });
    night.push([0.45, 0.85], [-0.68, 0.72]);
  } else if (kind === 'scooter') {
    b.box(0.02, 0, 0.17, 0.85, 0.17, 0.06, '#2B3440').tube([0.46, 0, 0.16], [0.36, 0, 1.08], 0.035, 0.03, '#2B3440').tube([0.36, -0.26, 1.08], [0.36, 0.26, 1.08], 0.022, 0.022, DARK).box(0.02, 0, 0.21, 0.6, 0.13, 0.015, '#00C2E8');
    b.tube([-0.12, 0.08, 0.22], [-0.05, 0.1, 0.98], 0.07, 0.09, DARK).tube([0.14, -0.07, 0.22], [-0.05, -0.1, 0.98], 0.07, 0.09, DARK).box(-0.08, 0.08, 0.23, 0.26, 0.1, 0.08, '#F2F4F5').box(0.18, -0.07, 0.23, 0.26, 0.1, 0.08, '#F2F4F5');
    courier(b, [-0.05, 0, 1.0], 0.1, [0.36, 0.23, 1.12]);
    parts.push({ name: 'wheelF', shape: wheel(0.12, 0.05), at: [0.5, 0, 0.12] }, { name: 'wheelR', shape: wheel(0.12, 0.05), at: [-0.44, 0, 0.12] });
    night.push([0.44, 0.9], [-0.52, 0.24]);
  } else {
    const c = '#E9EDF0'; b.box(-0.42, 0, 0.6, 0.78, 0.36, 0.34, c, { top: [0.9, 0.8] }).box(0.06, 0, 0.32, 0.62, 0.34, 0.1, DARK).box(0.42, 0, 0.66, 0.14, 0.42, 0.62, c, { top: [0.8, 0.7], shift: -0.08 }).box(-0.3, 0, 0.82, 0.68, 0.3, 0.1, DARK).tube([0.6, 0, 0.26], [0.36, 0, 1.06], 0.04, 0.035, '#6D757C')
      .tube([0.32, -0.33, 1.08], [0.32, 0.33, 1.08], 0.025, 0.025, DARK).tube([0.34, 0.24, 1.08], [0.3, 0.32, 1.3], 0.012, 0.012, DARK).ball([0.3, 0.33, 1.32], 0.06, '#6D757C', {}, 6, 4).ball([0.3, -0.33, 1.32], 0.06, '#6D757C', {}, 6, 4).box(0.5, 0, 0.88, 0.08, 0.16, 0.12, '#FFF7D9', { lit: false }).box(-0.83, 0, 0.6, 0.04, 0.24, 0.08, '#E8302A', { lit: false }).box(-0.82, 0, 0.4, 0.02, 0.2, 0.12, '#FFD84A');
    b.tube([-0.2, 0.15, 0.88], [0.18, 0.17, 0.78], 0.09, 0.08, DARK).tube([0.18, 0.17, 0.78], [0.12, 0.14, 0.4], 0.08, 0.06, DARK).tube([-0.2, -0.15, 0.88], [0.18, -0.17, 0.78], 0.09, 0.08, DARK).tube([0.18, -0.17, 0.78], [0.12, -0.14, 0.4], 0.08, 0.06, DARK).box(0.18, 0.14, 0.38, 0.26, 0.1, 0.08, '#F2F4F5').box(0.18, -0.14, 0.38, 0.26, 0.1, 0.08, '#F2F4F5');
    courier(b, [-0.24, 0, 0.92], 0.12, [0.32, 0.3, 1.12]);
    parts.push({ name: 'wheelF', shape: wheel(0.25, 0.12), at: [0.62, 0, 0.25] }, { name: 'wheelR', shape: wheel(0.25, 0.12), at: [-0.55, 0, 0.25] });
    night.push([0.56, 0.88], [-0.86, 0.6]);
  }
  const l = beam(11, 2.6); l.ball([0, 0, 0], 0.08, '#FFD766', { lit: false }, 6, 4).ball([night[1][0] - night[0][0], 0, night[1][1] - night[0][1]], 0.07, '#FF2418', { lit: false }, 6, 4);
  return [{ name: 'body', shape: b }, ...parts, { name: 'night', shape: l, at: [night[0][0], 0, night[0][1]] }];
}

function lightsFor(f, r, y, zf, zr) { // פנסים קדמיים, אחוריים ואלומות
  const s = new Shape();
  for (const k of [-1, 1]) {
    s.box(f, k * y, zf, 0.06, 0.3, 0.14, '#FFD766', { lit: false }).box(r, k * y, zr, 0.06, 0.3, 0.14, '#FF1E14', { lit: false });
    s.quad([f, k * y - 0.12, zf], [f + 9, k * y - 1.3, 0.08], [f + 9, k * y + 1.3, 0.08], [f, k * y + 0.12, zf], '#FFE08A', { lit: false, fade: q => q[0] > f + 1 ? 0 : 0.42 });
    s.quad([r, k * y - 0.15, zr], [r - 2.6, k * y - 0.6, 0.08], [r - 2.6, k * y + 0.6, 0.08], [r, k * y + 0.15, zr], '#FF2A1E', { lit: false, fade: q => q[0] < r - 1 ? 0 : 0.34 });
  }
  return { name: 'night', shape: s };
}
const GLASS = '#26343F';
function wheels(s, xs, y, r) { for (const x of xs) for (const k of [-1, 1]) s.tube([x, k * y - 0.1, r], [x, k * y + 0.1, r], r, r, '#1B1E22', 12).tube([x, k * (y + 0.105) - 0.005, r], [x, k * (y + 0.105) + 0.005, r], r * 0.6, r * 0.6, '#AEB7BE', 8); return s; }
function plates(s, f, r, z) { return s.box(f, 0, z, 0.02, 0.5, 0.12, '#FFD84A').box(r, 0, z, 0.02, 0.5, 0.12, '#FFD84A'); }
function sedan(c) {
  const s = new Shape().box(0, 0, 0.55, 4.3, 1.76, 0.56, c, { top: [0.97, 0.94] }).box(-0.15, 0, 1.08, 2.4, 1.6, 0.52, GLASS, { top: [0.64, 0.84] }).box(-0.15, 0, 1.36, 1.52, 1.34, 0.05, c).box(0, 0, 0.3, 4.34, 1.7, 0.14, '#2A2F34');
  s.box(2.12, 0, 0.62, 0.06, 1.5, 0.12, '#E8EEF1').box(-2.12, 0, 0.66, 0.06, 1.5, 0.1, '#9E1B16');
  for (const k of [-1, 1]) s.box(0.78, k * 0.96, 0.95, 0.16, 0.18, 0.12, c);
  wheels(plates(s, 2.18, -2.18, 0.42), [1.35, -1.35], 0.78, 0.32); return [{ name: 'body', shape: s }, lightsFor(2.18, -2.18, 0.62, 0.62, 0.66)];
}
function hatch(c) {
  const s = new Shape().box(0, 0, 0.58, 3.7, 1.7, 0.62, c, { top: [0.98, 0.95] }).box(-0.4, 0, 1.15, 2.4, 1.56, 0.56, GLASS, { top: [0.7, 0.84], shift: -0.16 }).box(-0.56, 0, 1.45, 1.66, 1.32, 0.05, c).box(0, 0, 0.3, 3.74, 1.64, 0.14, '#2A2F34');
  s.box(1.83, 0, 0.66, 0.06, 1.44, 0.14, '#E8EEF1').box(-1.84, 0, 0.8, 0.06, 1.44, 0.16, '#9E1B16');
  wheels(plates(s, 1.88, -1.88, 0.44), [1.15, -1.15], 0.75, 0.3); return [{ name: 'body', shape: s }, lightsFor(1.88, -1.88, 0.58, 0.66, 0.8)];
}
function van(c) {
  const s = new Shape().box(-0.45, 0, 1.2, 3.9, 1.9, 1.75, c, { top: [0.99, 0.95] }).box(1.95, 0, 0.75, 1.1, 1.86, 0.85, c, { top: [0.8, 0.95], shift: -0.1 }).box(1.72, 0, 1.55, 0.75, 1.72, 0.75, GLASS, { top: [0.35, 0.92], shift: -0.26 }).box(0, 0, 0.32, 5, 1.8, 0.16, '#2A2F34').box(-0.5, 0, 1.35, 2.4, 1.93, 0.4, '#00A9CC');
  wheels(plates(s, 2.52, -2.42, 0.5), [1.6, -1.55], 0.84, 0.36); return [{ name: 'body', shape: s }, lightsFor(2.52, -2.44, 0.68, 0.74, 0.9)];
}
function bus(c) {
  const s = new Shape().box(0, 0, 1.65, 11.4, 2.5, 2.6, c, { top: [0.995, 0.96] }).box(0, 0, 1.95, 10.6, 2.53, 1.0, GLASS).box(5.66, 0, 1.85, 0.12, 2.2, 1.5, GLASS).box(0, 0, 0.42, 11.44, 2.42, 0.24, '#2A2F34').box(0, 0, 3.05, 9, 1.7, 0.2, '#D9DFE3').box(5.7, 0, 2.78, 0.1, 1.7, 0.26, '#FFB02E', { lit: false });
  for (const x of [-3.4, -1.2, 1, 3.2]) s.box(x, 0, 1.95, 0.12, 2.55, 1.04, c);
  wheels(plates(s, 5.75, -5.75, 0.62), [3.7, -3.4], 1.12, 0.48); return [{ name: 'body', shape: s }, lightsFor(5.75, -5.75, 0.95, 0.78, 0.9)];
}
function motorbike(c) {
  const parts = rider('moped'), s = new Shape();
  s.box(-0.4, 0, 0.62, 0.8, 0.34, 0.32, c).box(0.08, 0, 0.32, 0.6, 0.3, 0.1, DARK).box(0.42, 0, 0.66, 0.14, 0.4, 0.6, c).tube([0.32, -0.32, 1.08], [0.32, 0.32, 1.08], 0.025, 0.025, DARK).tube([-0.24, 0, 0.85], [-0.12, 0, 1.45], 0.17, 0.2, '#46525C', 8).ball([-0.08, 0, 1.72], 0.17, c);
  for (const k of [-1, 1]) s.tube([-0.12, k * 0.2, 1.42], [0.32, k * 0.28, 1.1], 0.06, 0.05, '#46525C', 6).tube([-0.2, k * 0.15, 0.85], [0.18, k * 0.16, 0.4], 0.09, 0.06, '#2C3A52', 6);
  return [{ name: 'body', shape: s }, ...parts.filter(p => p.name !== 'body')];
}
function person(shirt, pants) {
  const s = new Shape().tube([0, 0, 0.82], [0, 0, 1.4], 0.14, 0.18, shirt, 8).ball([0, 0, 1.62], 0.12, SKIN).ball([-0.02, 0, 1.67], 0.125, '#33261E').tube([0, 0, 1.4], [0, 0, 1.52], 0.05, 0.05, SKIN, 6);
  const l = () => new Shape().tube([0, 0, 0], [0, 0, -0.8], 0.085, 0.06, pants, 6).box(0.05, 0, -0.8, 0.22, 0.09, 0.07, '#F2F4F5'), a = () => new Shape().tube([0, 0, 0], [0.05, 0, -0.56], 0.055, 0.045, shirt, 6).ball([0.06, 0, -0.6], 0.05, SKIN, {}, 5, 4);
  return [{ name: 'body', shape: s }, { name: 'legL', shape: l(), at: [0, 0.09, 0.84] }, { name: 'legR', shape: l(), at: [0, -0.09, 0.84] }, { name: 'armL', shape: a(), at: [0, 0.22, 1.36] }, { name: 'armR', shape: a(), at: [0, -0.22, 1.36] }];
}
const one = s => [{ name: 'body', shape: s }];
function awning(a, b) {
  const s = new Shape();
  for (let i = 0; i < 6; i++) { const y = -1.5 + i * 0.5, c = i % 2 ? a : b; s.quad([0, y, 2.75], [1.15, y, 2.3], [1.15, y + 0.5, 2.3], [0, y + 0.5, 2.75], c).quad([1.15, y, 2.3], [1.15, y, 2.08], [1.15, y + 0.5, 2.08], [1.15, y + 0.5, 2.3], c); }
  for (const k of [-1, 1]) s.tube([1.1, k * 1.45, 0], [1.1, k * 1.45, 2.3], 0.035, 0.035, '#6D757C', 6); return one(s);
}
function arch(color) { // שער זוהר לעסק הפעיל
  const s = new Shape(), o = { lit: false }; for (const k of [-1, 1]) s.tube([0, k * 1.5, 0], [0, k * 1.5, 2.5], 0.09, 0.09, color, 8, o);
  for (let i = 0; i < 8; i++) { const a = Math.PI * i / 8, b = Math.PI * (i + 1) / 8; s.tube([0, Math.cos(a) * 1.5, 2.5 + Math.sin(a) * 0.9], [0, Math.cos(b) * 1.5, 2.5 + Math.sin(b) * 0.9], 0.09, 0.09, color, 8, o); } return one(s);
}
function pillar(color) { const s = new Shape(); s.tube([0, 0, 0], [0, 0, 70], 1.1, 0.7, color, 16, { lit: false, open: true, fade: q => 0.42 * (1 - q[2] / 70) }).tube([0, 0, 0], [0, 0, 70], 0.32, 0.2, color, 10, { lit: false, open: true, fade: q => 0.75 * (1 - q[2] / 70) }); return one(s); }
function ring(color) { const s = new Shape(), n = 32; for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, b = (i + 1) / n * 2 * Math.PI, p = (t, r) => [Math.cos(t) * r, Math.sin(t) * r, 0]; s.quad(p(a, 0.82), p(a, 1), p(b, 1), p(b, 0.82), color, { lit: false, alpha: 0.85 }).quad(p(a, 0.3), p(a, 0.82), p(b, 0.82), p(b, 0.3), color, { lit: false, alpha: 0.16 }); } return one(s); }
function chevron(color) { const s = new Shape(), o = { lit: false }; for (const k of [-1, 1]) s.box(0, 0, 0, 0.001, 0.001, 0.001, color, o).quad([0.85, 0, 0.09], [0.35, 0, 0.09], [-0.65, k * 1.05, 0.09], [-0.15, k * 1.05, 0.09], color, o).quad([0.85, 0, -0.09], [0.35, 0, -0.09], [-0.65, k * 1.05, -0.09], [-0.15, k * 1.05, -0.09], '#0091B0', o).quad([0.85, 0, 0.09], [-0.15, k * 1.05, 0.09], [-0.15, k * 1.05, -0.09], [0.85, 0, -0.09], '#0AA7C9', o).quad([0.35, 0, 0.09], [-0.65, k * 1.05, 0.09], [-0.65, k * 1.05, -0.09], [0.35, 0, -0.09], '#0AA7C9', o); return one(s); }
function lamp() { const s = new Shape().tube([0, 0, 0], [0, 0, 6.4], 0.09, 0.06, '#59636B', 8).tube([0, 0, 6.4], [1.3, 0, 6.7], 0.05, 0.045, '#59636B', 6).box(1.45, 0, 6.68, 0.6, 0.24, 0.1, '#59636B'); const g = new Shape().box(1.45, 0, 6.6, 0.5, 0.2, 0.05, '#FFC247', { lit: false }).tube([1.45, 0, 6.6], [1.45, 0, 0.3], 0.18, 2.4, '#FFC247', 12, { lit: false, open: true, fade: q => q[2] > 5 ? 0.24 : 0 }); return [{ name: 'body', shape: s }, { name: 'night', shape: g }]; }
function signal() {
  const s = new Shape().tube([0, 0, 0], [0, 0, 2.7], 0.07, 0.07, '#3B444B', 8).box(0, 0, 3.15, 0.26, 0.34, 0.98, '#20262B');
  const orb = (z, c) => ({ shape: new Shape().ball([0, 0, 0], 0.14, c, { lit: false }, 8, 6), at: [0.12, 0, z] });
  return [{ name: 'body', shape: s }, { name: 'red', ...orb(3.47, '#FF2418') }, { name: 'yellow', ...orb(3.15, '#FFB400') }, { name: 'green', ...orb(2.83, '#12E07A') }];
}
function busstop() { return one(new Shape().tube([0, 0, 0], [0, 0, 2.6], 0.05, 0.05, '#59636B', 7).box(0, 0, 2.35, 0.06, 0.55, 0.7, '#FFD23F').box(0.035, 0, 2.42, 0.01, 0.36, 0.2, '#20303C').box(0.035, 0, 2.14, 0.01, 0.4, 0.05, '#20303C')); }
function tree(kind) {
  const s = new Shape(), t = '#7A6048';
  if (kind === 'palm') { s.tube([0, 0, 0], [0.25, 0, 6.6], 0.2, 0.14, '#8D7355', 8); for (let i = 0; i < 9; i++) { const a = i / 9 * 2 * Math.PI, c = Math.cos(a), d = Math.sin(a), g = i % 2 ? '#4E7F3B' : '#5E9046'; const m = [0.25 + c * 1.3, d * 1.3, 7.1], e = [0.25 + c * 2.5, d * 2.5, 5.9], w = [-d * 0.28, c * 0.28, 0]; s.quad([0.25, 0, 6.6], [m[0] + w[0], m[1] + w[1], m[2]], e, [m[0] - w[0], m[1] - w[1], m[2]], g); } }
  else if (kind === 'cypress') s.tube([0, 0, 0], [0, 0, 1], 0.14, 0.12, t, 7).tube([0, 0, 0.7], [0, 0, 3.4], 0.55, 0.8, '#2F5A37', 9).tube([0, 0, 3.4], [0, 0, 8], 0.8, 0.04, '#376741', 9);
  else s.tube([0, 0, 0], [0, 0, 2.3], 0.24, 0.17, t, 8).ball([0, 0, 3.7], 1.85, '#3F7038', { scale: [1.1, 1.1, 0.85] }, 9, 6).ball([1, 0.5, 3.2], 1.15, '#4B7F40', {}, 8, 5).ball([-0.9, -0.5, 3.4], 1.2, '#386533', {}, 8, 5);
  return one(s);
}
const CARS = ['#F4F6F7', '#C9CED2', '#8D959C', '#33393F', '#2F5D9B', '#A3282A'], SHIRTS = ['#E76F51', '#F2F2EE', '#2A6F97', '#6A994E', '#B5838D', '#343A40'], PANTS = ['#2C3A52', '#5B5147', '#1F2429'];
export const variants = { sedan: CARS.length, hatch: CARS.length, van: 1, bus: 2, motorbike: 3, person: SHIRTS.length, awning: 3 };
const RECIPES = {
  bike: () => rider('bike'), scooter: () => rider('scooter'), moped: () => rider('moped'),
  sedan: v => sedan(CARS[v]), hatch: v => hatch(CARS[v]), van: () => van('#F4F6F7'), bus: v => bus(['#3E8E5A', '#2E6FA8'][v]), motorbike: v => motorbike(['#A3282A', '#33393F', '#E9EDF0'][v]),
  person: v => person(SHIRTS[v], PANTS[v % 3]), awning: v => awning('#FFFFFF', ['#00C2E8', '#E4572E', '#3E8E5A'][v]), arch: () => arch('#00C2E8'),
  pillarPickup: () => pillar('#00C2E8'), pillarDrop: () => pillar('#19E08A'), ringPickup: () => ring('#00C2E8'), ringDrop: () => ring('#19E08A'), chevron: () => chevron('#00D5FF'),
  lamp, signal, busstop, ficus: () => tree('ficus'), palm: () => tree('palm'), cypress: () => tree('cypress'),
};
const urls = new Map();
export function glbUrl(kind, v = 0) {
  const k = `${kind}:${v}`; if (!urls.has(k)) urls.set(k, URL.createObjectURL(new Blob([buildGlb(RECIPES[kind](v))], { type: 'model/gltf-binary' })));
  return urls.get(k);
}

const hpr = new HeadingPitchRoll(), cart = new Cartesian3();
/* מציב מודל: heading במעלות מצפון, pitch חיובי = אף למעלה, roll חיובי = הטיה ימינה */
export function place(model, p, h, heading = 0, pitch = 0, roll = 0, scale = 1) {
  hpr.heading = (heading - 90) * RAD; hpr.pitch = pitch; hpr.roll = roll;
  Transforms.headingPitchRollToFixedFrame(Cartesian3.fromDegrees(p[0], p[1], h, undefined, cart), hpr, undefined, undefined, model.modelMatrix);
  if (Array.isArray(scale)) Matrix4.multiplyByScale(model.modelMatrix, Cartesian3.fromElements(...scale, cart), model.modelMatrix);
  else if (scale !== 1) Matrix4.multiplyByUniformScale(model.modelMatrix, scale, model.modelMatrix);
}
const m3 = new Matrix3(), t3 = new Cartesian3();
/* סיבוב חלק נע (גלגל, רגל) סביב ציר y שלו */
export function spin(model, name, angle) {
  if (!model.ready) return; const n = model.getNode(name); if (!n) return;
  Matrix3.fromRotationY(angle, m3); Matrix4.getTranslation(n.originalMatrix, t3); n.matrix = Matrix4.fromRotationTranslation(m3, t3, n.matrix);
}
export function showPart(model, name, on) { if (!model.ready) return; const n = model.getNode(name); if (n && n.show !== on) n.show = on; }

export async function makeModel(collection, kind, v = 0, opt = {}) {
  const m = await Model.fromGltfAsync({ url: glbUrl(kind, v), upAxis: Axis.Z, forwardAxis: Axis.X, environmentMapOptions: { enabled: false }, allowPicking: false, show: false, ...opt });
  m.kind = kind; collection.add(m); return m;
}
