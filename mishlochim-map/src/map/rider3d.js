/* מבט מאחורי הנהג: דמות תלת־ממדית, מסלול על הכביש, תנועה ועמודי יעד, בתוך שכבה של MapLibre.
   ראשית הצירים היא הרוכב, קדימה = z-, למעלה = y+, והיחידה היא מטר. */
import * as T from 'three';
import { COLORS } from '../config.js';
import { G } from '../game/state.js';
import { R } from '../game/route.js';
import { alongLine } from './overlayRenderer.js';
import { cars } from './traffic.js';
import { isDeep } from './mapController.js';
import { bearingTo, clamp, dist, mLng, M_LAT, RAD } from '../util.js';

export function createRiderLayer(maplibregl, map) {
  const scene = new T.Scene(), camera = new T.Camera(); let renderer = null;
  const mat = (color, o = {}) => new T.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.05, ...o });
  const M = { brand: mat(0x00C2E8, { roughness: 0.45, emissive: 0x00C2E8, emissiveIntensity: 0.3 }), brandD: mat(0x0090B0), dark: mat(0x1b2129), grey: mat(0x78828d, { metalness: 0.5, roughness: 0.35 }), white: mat(0xf6f8fa), skin: mat(0xc98f68), cloth: mat(0x26303b), jeans: mat(0x3a5276), body: mat(0xf2f4f6, { roughness: 0.3 }), red: mat(0xff3344, { emissive: 0xff2030, emissiveIntensity: 0.9 }), lamp: mat(0xfff6d8, { emissive: 0xffeeb0, emissiveIntensity: 1 }) };
  const add = (p, geo, m, x = 0, y = 0, z = 0) => { const o = new T.Mesh(geo, m); o.position.set(x, y, z); p.add(o); return o; };
  const box = (w, h, d) => new T.BoxGeometry(w, h, d);
  const V = (x, y, z) => new T.Vector3(x, y, z), up = V(0, 1, 0);
  const tube = (p, a, b, r, m) => { const d = b.clone().sub(a), o = add(p, new T.CylinderGeometry(r, r, d.length(), 8), m); o.position.copy(a).add(b).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(up, d.normalize()); return o; };
  const joint = (p, a, b, c, r, m) => { tube(p, a, b, r, m); tube(p, b, c, r * 0.9, m); add(p, new T.SphereGeometry(r, 10, 8), m, b.x, b.y, b.z); };

  // קדימה = -z, למעלה = +y
  const wheel = (p, z, R, w, spokes) => {
    const g = new T.Group(); g.position.set(0, R, z); p.add(g);
    add(g, new T.TorusGeometry(R - w, w, 8, 26), M.dark).rotation.y = Math.PI / 2;
    const hub = add(g, new T.CylinderGeometry(R * 0.18, R * 0.18, w * 2.4, 10), M.grey); hub.rotation.z = Math.PI / 2;
    for (let i = 0; i < spokes; i++) add(g, box(0.02, (R - w) * 2, 0.025), M.grey).rotation.x = i * Math.PI / spokes;
    g.userData.R = R; return g;
  };
  function torso(p, hip, neck, handL, handR, mTop = M.cloth) {
    const g = new T.Group(), d = neck.clone().sub(hip); g.position.copy(hip); g.quaternion.setFromUnitVectors(up, d.clone().normalize()); p.add(g);
    const L = d.length(); const c = add(g, new T.CapsuleGeometry(0.17, L * 0.62, 6, 14), mTop, 0, L * 0.5, 0); c.scale.set(1.15, 1, 0.8);
    // תיק המשלוחים
    const bag = new T.Group(); bag.position.set(0, L * 0.6, 0.39); g.add(bag);
    add(bag, box(0.56, 0.58, 0.44), M.brand); add(bag, box(0.58, 0.06, 0.46), M.brandD, 0, 0.29, 0);
    add(bag, box(0.4, 0.09, 0.012), M.white, 0, 0.02, 0.226); add(bag, box(0.012, 0.09, 0.3), M.white, 0.286, 0.02, 0); add(bag, box(0.012, 0.09, 0.3), M.white, -0.286, 0.02, 0);
    add(bag, box(0.2, 0.05, 0.012), M.red, 0, -0.19, 0.226);
    // ראש וקסדה
    const h = add(p, new T.SphereGeometry(0.125, 16, 12), M.skin, neck.x, neck.y + 0.16, neck.z - 0.02);
    const helm = add(p, new T.SphereGeometry(0.165, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), M.brand, h.position.x, h.position.y + 0.02, h.position.z); helm.scale.z = 1.12; helm.rotation.x = 0.08;
    add(p, box(0.24, 0.03, 0.1), M.brandD, 0, h.position.y + 0.03, h.position.z - 0.17);
    for (const [s, hand] of [[-1, handL], [1, handR]]) {
      const sh = neck.clone().add(V(0.2 * s, -0.08, 0.02)), el = sh.clone().lerp(hand, 0.5).add(V(0.07 * s, -0.1, 0.02));
      joint(p, sh, el, hand, 0.052, mTop); add(p, new T.SphereGeometry(0.055, 8, 8), M.dark, hand.x, hand.y, hand.z);
    }
  }
  const builders = {
    bike(g) {
      const w = [wheel(g, -0.58, 0.35, 0.035, 4), wheel(g, 0.56, 0.35, 0.035, 4)], bb = V(0, 0.32, 0.08), seat = V(0, 0.82, 0.24), head = V(0, 0.86, -0.38);
      tube(g, V(0, 0.35, 0.56), bb, 0.022, M.white); tube(g, V(0, 0.35, 0.56), seat, 0.02, M.white); tube(g, bb, seat, 0.026, M.white); tube(g, bb, head, 0.04, M.white); tube(g, V(0, 0.78, 0.2), head, 0.028, M.white); tube(g, head, V(0, 0.35, -0.58), 0.026, M.dark);
      const bat = add(g, box(0.09, 0.42, 0.11), M.dark, 0, 0.57, -0.17); bat.rotation.x = -0.7;
      tube(g, seat, V(0, 0.93, 0.27), 0.018, M.grey); add(g, box(0.17, 0.06, 0.27), M.dark, 0, 0.95, 0.27);
      tube(g, head, V(0, 1.04, -0.33), 0.02, M.grey); tube(g, V(-0.31, 1.06, -0.3), V(0.31, 1.06, -0.3), 0.017, M.dark);
      add(g, new T.SphereGeometry(0.055, 10, 8), M.lamp, 0, 0.93, -0.47); add(g, box(0.08, 0.05, 0.03), M.red, 0, 0.8, 0.36);
      torso(g, V(0, 1.02, 0.26), V(0, 1.55, 0.02), V(-0.29, 1.08, -0.29), V(0.29, 1.08, -0.29));
      const crank = new T.Group(); crank.position.copy(bb); g.add(crank); // רגליים מדוושות
      const legs = [-1, 1].map(s => ({ s, a: tube(g, V(0, 0, 0), V(0, 0.44, 0), 0.075, M.jeans), b: tube(g, V(0, 0, 0), V(0, 0.44, 0), 0.058, M.jeans), f: add(g, box(0.09, 0.07, 0.23), M.white) }));
      const setTube = (o, a, b) => { const d = b.clone().sub(a); o.position.copy(a).add(b).multiplyScalar(0.5); o.scale.y = d.length() / 0.44; o.quaternion.setFromUnitVectors(up, d.normalize()); };
      const pedal = ph => { for (const l of legs) { const an = ph + (l.s > 0 ? Math.PI : 0), hip = V(0.1 * l.s, 1.0, 0.24), ft = V(0.12 * l.s, 0.36 + Math.sin(an) * 0.16, 0.06 + Math.cos(an) * 0.16), kn = hip.clone().lerp(ft, 0.5).add(V(0.02 * l.s, 0.1, -0.24)); setTube(l.a, hip, kn); setTube(l.b, kn, ft); l.f.position.set(ft.x, ft.y - 0.03, ft.z - 0.05); } };
      pedal(0); return { wheels: w, pedal, lamp: V(0, 0.93, -0.5) };
    },
    scooter(g) {
      const w = [wheel(g, -0.55, 0.13, 0.035, 0), wheel(g, 0.5, 0.13, 0.035, 0)];
      add(g, box(0.21, 0.07, 0.86), M.dark, 0, 0.19, 0.04); add(g, box(0.17, 0.012, 0.7), M.brand, 0, 0.231, 0.06);
      tube(g, V(0, 0.18, -0.52), V(0, 1.13, -0.38), 0.03, M.dark); tube(g, V(-0.27, 1.14, -0.37), V(0.27, 1.14, -0.37), 0.018, M.grey); add(g, box(0.1, 0.03, 0.08), M.grey, 0, 1.17, -0.38);
      add(g, new T.SphereGeometry(0.045, 10, 8), M.lamp, 0, 1.06, -0.43); add(g, box(0.1, 0.04, 0.03), M.red, 0, 0.27, 0.48); const fender = add(g, box(0.09, 0.02, 0.22), M.dark, 0, 0.29, 0.46); fender.rotation.x = -0.25;
      torso(g, V(0, 1.04, 0.1), V(0, 1.62, 0.02), V(-0.24, 1.17, -0.35), V(0.24, 1.17, -0.35));
      joint(g, V(-0.09, 1.06, 0.1), V(-0.1, 0.67, -0.02), V(-0.05, 0.3, -0.06), 0.075, M.jeans); joint(g, V(0.09, 1.06, 0.1), V(0.1, 0.66, 0.1), V(0.05, 0.3, 0.28), 0.075, M.jeans);
      add(g, box(0.1, 0.09, 0.26), M.white, -0.05, 0.275, -0.1); add(g, box(0.1, 0.09, 0.26), M.white, 0.05, 0.275, 0.24);
      return { wheels: w, lamp: V(0, 1.06, -0.46) };
    },
    moped(g) {
      const w = [wheel(g, -0.68, 0.25, 0.075, 2), wheel(g, 0.6, 0.25, 0.085, 2)];
      add(g, box(0.36, 0.1, 0.62), M.dark, 0, 0.33, -0.06); const rear = add(g, new T.CapsuleGeometry(0.2, 0.52, 6, 14), M.body, 0, 0.56, 0.47); rear.rotation.x = Math.PI / 2; rear.scale.set(1, 1, 1.05);
      const seat = add(g, box(0.32, 0.12, 0.74), M.dark, 0, 0.79, 0.4); seat.rotation.x = -0.04;
      const sh = add(g, box(0.44, 0.62, 0.09), M.body, 0, 0.62, -0.45); sh.rotation.x = 0.26; const f = add(g, box(0.2, 0.07, 0.42), M.body, 0, 0.5, -0.68); f.rotation.x = 0.1;
      tube(g, V(0, 0.85, -0.44), V(0, 0.25, -0.68), 0.045, M.grey); add(g, box(0.28, 0.2, 0.2), M.body, 0, 1.0, -0.44); tube(g, V(-0.34, 1.05, -0.38), V(0.34, 1.05, -0.38), 0.022, M.dark);
      add(g, new T.SphereGeometry(0.085, 12, 10), M.lamp, 0, 1.0, -0.53); add(g, box(0.22, 0.07, 0.04), M.red, 0, 0.67, 0.9); tube(g, V(0.19, 0.25, 0.25), V(0.21, 0.32, 0.86), 0.05, M.grey);
      for (const s of [-1, 1]) { tube(g, V(0.3 * s, 1.05, -0.38), V(0.4 * s, 1.27, -0.4), 0.01, M.dark); add(g, box(0.13, 0.08, 0.02), M.dark, 0.41 * s, 1.3, -0.4); }
      torso(g, V(0, 0.9, 0.24), V(0, 1.48, 0.12), V(-0.31, 1.08, -0.35), V(0.31, 1.08, -0.35));
      for (const s of [-1, 1]) { joint(g, V(0.1 * s, 0.92, 0.2), V(0.17 * s, 0.84, -0.22), V(0.14 * s, 0.44, -0.14), 0.08, M.jeans); add(g, box(0.1, 0.09, 0.27), M.white, 0.14 * s, 0.42, -0.2); }
      return { wheels: w, lamp: V(0, 1.0, -0.58) };
    },
  };

  const rider = new T.Group(), yaw = new T.Group(), roll = new T.Group(); rider.add(yaw); yaw.add(roll); scene.add(rider);
  const models = {}; for (const k of Object.keys(builders)) { const g = new T.Group(); models[k] = { g, ...builders[k](g) }; roll.add(g); }

  const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t; };
  const flat = (geo, map, o = {}) => { const m = new T.Mesh(geo, new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: T.DoubleSide, ...o })); m.rotation.x = -Math.PI / 2; return m; };
  const shadow = flat(new T.PlaneGeometry(1.5, 2.6), canvasTex(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 4, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,.42)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); })); shadow.position.y = 0.02; shadow.renderOrder = 1; yaw.add(shadow);
  // להבת הטורבו
  const flame = new T.Group(); roll.add(flame);
  for (const [r, l, c, o] of [[0.2, 2.6, COLORS.boost, 0.55], [0.1, 1.7, '#FFFFFF', 0.9]]) { const g = new T.ConeGeometry(r, l, 14, 1, true); g.rotateX(Math.PI / 2); g.translate(0, 0, l / 2); flame.add(new T.Mesh(g, new T.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false }))); } flame.position.set(0, 0.4, 0.85);

  // חץ הכוונה מעל הרוכב
  const arrow = new T.Group(); rider.add(arrow);
  { const s = new T.Shape(); s.moveTo(0, 0.62); s.lineTo(0.46, -0.42); s.lineTo(0, -0.16); s.lineTo(-0.46, -0.42); s.closePath(); const g = new T.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: false }); g.rotateX(-Math.PI / 2);
    const m = new T.Mesh(g, new T.MeshBasicMaterial({ color: 0x00C2E8, depthTest: false, transparent: true })); m.renderOrder = 21; const o = new T.Mesh(g, new T.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true })); o.scale.set(1.28, 1, 1.28); o.position.y = -0.06; o.renderOrder = 20; arrow.add(o, m); arrow.position.y = 2.6; }

  // מסלול: סרט על הכביש עם חיצים שנעים קדימה
  const ribbonTex = canvasTex(64, 128, (c, w, h) => { c.fillStyle = '#FFFFFF'; c.fillRect(0, 0, w, h); c.fillStyle = '#0091C2'; c.fillRect(9, 0, w - 18, h); c.strokeStyle = '#FFFFFF'; c.lineWidth = 7; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(20, 74); c.lineTo(32, 54); c.lineTo(44, 74); c.stroke(); });
  ribbonTex.wrapT = T.RepeatWrapping; ribbonTex.anisotropy = 8;
  const MAXP = 160, ribbonGeo = new T.BufferGeometry(), rPos = new Float32Array(MAXP * 6), rUv = new Float32Array(MAXP * 4), rIdx = []; for (let i = 0; i < MAXP - 1; i++) { const a = i * 2; rIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  ribbonGeo.setAttribute('position', new T.BufferAttribute(rPos, 3)); ribbonGeo.setAttribute('uv', new T.BufferAttribute(rUv, 2)); ribbonGeo.setIndex(rIdx);
  const ribbon = new T.Mesh(ribbonGeo, new T.MeshBasicMaterial({ map: ribbonTex, side: T.DoubleSide, transparent: true, depthWrite: false })); ribbon.frustumCulled = false; ribbon.renderOrder = 0; scene.add(ribbon);
  const local = (p, o) => [(p[0] - o[0]) * mLng(o[1]), -(p[1] - o[1]) * M_LAT];
  function placeRibbon(o, t, wide) {
    ribbon.visible = !!R.coords && !!G.active; if (!ribbon.visible) return;
    const pts = [local(R.at || R.coords[0], o)]; let run = 0; for (let i = R.i; i < R.coords.length && run < 900 && pts.length < MAXP; i++) { const q = local(R.coords[i], o), p = pts[pts.length - 1], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < 0.4) continue; pts.push(q); run += l; }
    if (pts.length < 2) { ribbon.visible = false; return; } let s = R.s;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[Math.min(pts.length - 1, i + 1)]; let ax = b[0] - a[0], ay = b[1] - a[1], cx = c[0] - b[0], cy = c[1] - b[1]; const la = Math.hypot(ax, ay), lc = Math.hypot(cx, cy); if (i) s += la;
      if (la) { ax /= la; ay /= la; } if (lc) { cx /= lc; cy /= lc; } if (!la) { ax = cx; ay = cy; } if (!lc) { cx = ax; cy = ay; }
      let mx = ax + cx, my = ay + cy; const ml = Math.hypot(mx, my); if (ml < 0.2) { mx = cx; my = cy; } else { mx /= ml; my /= ml; } const w = wide / Math.max(0.55, mx * cx + my * cy), nx = -my * w, ny = mx * w;
      rPos.set([b[0] - nx, 0.06, b[1] - ny, b[0] + nx, 0.06, b[1] + ny], i * 6); const v = s / (wide * 4) - (t * 0.9) % 1; rUv.set([1, v, 0, v], i * 4);
    }
    ribbonGeo.attributes.position.needsUpdate = ribbonGeo.attributes.uv.needsUpdate = true; ribbonGeo.setDrawRange(0, (pts.length - 1) * 6);
  }

  // יעד: עמוד אור במבנה וטבעת על הכביש
  const fade = canvasTex(4, 128, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,.85)'); c.fillStyle = g; c.fillRect(0, 0, w, h); });
  const beam = new T.Group(), basic = o => new T.MeshBasicMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, ...o });
  const column = new T.Mesh(new T.CylinderGeometry(1, 1, 1, 24, 1, true), basic({ map: fade, opacity: 0.6 })), hoop = new T.Mesh(new T.RingGeometry(0.72, 1, 48), basic({ opacity: 0.95 })); column.renderOrder = 10; hoop.rotation.x = -Math.PI / 2; hoop.renderOrder = 9; beam.add(column, hoop); scene.add(beam);
  function placeTarget(o, t) {
    const s = G.active?.stops[G.active.at]; beam.visible = !!s; if (!s) return; const color = s.type === 'pickup' ? '#FF7A3D' : COLORS.drop; column.material.color.set(color); hoop.material.color.set(color);
    const at = local(s.at, o), rd = local(s.snap || s.at, o), d = Math.hypot(at[0], at[1]), k = clamp(d / 90, 1, 9); column.scale.set(1.6 * k, 75 + d * 0.12, 1.6 * k); column.position.set(at[0], column.scale.y / 2, at[1]); hoop.position.set(rd[0], 0.08, rd[1]); hoop.scale.setScalar((5 + Math.sin(t * 4) * 0.8) * Math.min(k, 3));
  }

  // תנועה: אותם רכבים של המפה, כגופים תלת־ממדיים
  const N = 48, carBody = new T.InstancedMesh(box(1, 1, 1), mat(0xffffff, { roughness: 0.35 }), N), carTop = new T.InstancedMesh(box(1, 1, 1), mat(0x232b35, { roughness: 0.2 }), N), carTail = new T.InstancedMesh(box(1, 1, 1), new T.MeshBasicMaterial({ color: 0xff3a44 }), N), carWheels = new T.InstancedMesh(box(1, 1, 1), M.dark, N);
  const fleet = [carBody, carTop, carTail, carWheels]; for (const c of fleet) { c.frustumCulled = false; c.count = 0; scene.add(c); } const frame = new T.Matrix4(), part = new T.Matrix4(), tint = new T.Color(), e = new T.Euler(), q = new T.Quaternion(), v3 = new T.Vector3(), s3 = new T.Vector3();
  function placeCars(o, k) {
    let n = 0; for (const c of cars) {
      if (!c.live || n >= N) continue; const d = dist(c.show, o); if (d > 420 || d < 3.5) continue; const p = local(c.show, o), [L, B] = c.size, tall = c.kind === 'bus' ? 2.9 : c.kind === 'van' ? 2 : 0.85, cab = c.kind === 'car', born = clamp(c.age * 2, 0.05, 1) * k;
      frame.compose(v3.set(p[0], 0, p[1]), q.setFromEuler(e.set(0, -c.heading * RAD, 0)), s3.setScalar(born)); const put = (m, x, y, z, w, h, l) => m.setMatrixAt(n, part.makeScale(w, h, l).setPosition(x, y, z).premultiply(frame));
      put(carBody, 0, 0.32 + tall / 2, 0, B, tall, L); carBody.setColorAt(n, tint.set(c.color)); if (cab) put(carTop, 0, 0.32 + tall + 0.27, L * 0.05, B * 0.86, 0.56, L * 0.5); else put(carTop, 0, 0.32 + tall * 0.72, 0, B * 1.02, tall * 0.26, L * 0.94);
      put(carTail, 0, 0.32 + Math.min(tall, 1) * 0.68, L / 2 + 0.02, B * 0.86, c.brake ? 0.22 : 0.1, 0.06); put(carWheels, 0, 0.3, 0, B * 1.03, 0.5, L * 0.72); n++;
    }
    for (const c of fleet) { c.count = n; c.instanceMatrix.needsUpdate = true; } if (carBody.instanceColor) carBody.instanceColor.needsUpdate = true;
  }

  const sun = new T.DirectionalLight(0xffffff, 3); sun.position.set(40, 90, 30); const hemi = new T.HemisphereLight(0xdff1ff, 0xb8ae9c, 2.2); scene.add(sun, hemi);
  const ghost = new T.MeshBasicMaterial({ color: 0x00C2E8, transparent: true, opacity: 0.38, depthWrite: false, depthFunc: T.GreaterDepth });
  const proj = new T.Matrix4(), model = new T.Matrix4(), rx = new T.Matrix4().makeRotationX(Math.PI / 2), A = { t: 0, last: 0, speed: 0, acc: 0, pedal: 0, turbo: 0 };
  return {
    id: 'rider-3d', type: 'custom', renderingMode: '3d',
    onAdd(m, gl) { renderer = new T.WebGLRenderer({ canvas: m.getCanvas(), context: gl, antialias: true }); renderer.autoClear = false; },
    onRemove() { renderer?.dispose(); renderer = null; },
    render(gl, args) {
      if (!renderer || !isDeep(map.getZoom() + 1, map.getPitch())) return;
      const now = performance.now() / 1000, dt = clamp(now - A.last, 0.001, 0.05), o = G.pos, pace = Math.abs(G.speed), zoom = map.getZoom(); A.last = now; A.t += dt;
      A.acc += (clamp((G.speed - A.speed) / dt, -30, 30) - A.acc) * Math.min(1, dt * 6); A.speed = G.speed; A.turbo += ((G.boost > 0 ? 1 : 0) - A.turbo) * Math.min(1, dt * 8); A.pedal += dt * (pace < 0.4 ? 0 : Math.min(13, 3 + pace * 0.4));
      const mc = maplibregl.MercatorCoordinate.fromLngLat(o, 0), s = mc.meterInMercatorCoordinateUnits(), far = clamp(20.4 - zoom, 0, 4), big = 1.85 * 2 ** (far * 0.95), t = A.t;
      model.makeTranslation(mc.x, mc.y, 0).scale(v3.set(s, -s, s)).multiply(rx); camera.projectionMatrix.copy(proj.fromArray(args.defaultProjectionData.mainMatrix).multiply(model)); camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      const v = models[G.vehicle]; for (const k in models) models[k].g.visible = k === G.vehicle; rider.scale.setScalar(big);
      yaw.rotation.y = -G.heading * RAD; roll.rotation.z = -G.lean * 0.42; roll.rotation.x = clamp(-A.acc * 0.006, -0.1, 0.1); roll.position.y = Math.abs(Math.sin(t * (6 + Math.min(pace, 14)))) * 0.02 * Math.min(1, pace / 4);
      for (const w of v.wheels) w.rotation.x = -G.dist / w.userData.R / 1.85; v.pedal?.(-A.pedal);
      flame.visible = A.turbo > 0.03; flame.scale.set(1, 1, A.turbo * (0.85 + Math.sin(t * 50) * 0.15) + 0.01);
      arrow.visible = !!G.active && !!R.coords && R.len - R.s > 30; if (arrow.visible) { arrow.rotation.y = -bearingTo(o, alongLine(R.coords, R.cum, Math.min(R.len, R.s + 26)).at) * RAD; arrow.position.y = 2.55 + Math.sin(t * 3) * 0.07; }
      placeRibbon(o, t, 1.05 * 2 ** (far * 0.55)); placeTarget(o, t); placeCars(o, clamp(big / 1.85, 1, 1.35));
      renderer.resetState(); renderer.setViewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      // מעבר ראשון: צללית תכלת כשבניין מסתיר את הנהג
      const hidden = [hemi, sun, ...fleet, arrow, flame, shadow, ribbon, beam], was = hidden.map(h => h.visible); hidden.forEach(h => { h.visible = false; }); scene.overrideMaterial = ghost; renderer.render(scene, camera); scene.overrideMaterial = null; hidden.forEach((h, i) => { h.visible = was[i]; });
      renderer.render(scene, camera); renderer.resetState();
    },
  };
}
