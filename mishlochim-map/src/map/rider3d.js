/* מבט מאחורי הנהג: דמות תלת־ממדית, מסלול על הכביש, תנועה ועמודי יעד, בתוך שכבה של MapLibre.
   ראשית הצירים היא הרוכב, קדימה = z-, למעלה = y+, והיחידה היא מטר. */
import * as T from 'three';
import { createCourier } from './courier.js';
import { gear, look } from '../game/upgrades.js';
import { COLORS } from '../config.js';
import { G } from '../game/state.js';
import { R } from '../game/route.js';
import { alongLine } from './overlayRenderer.js';
import { cars } from './traffic.js';
import { createLife } from './life3d.js';
import { fx } from '../game/fx.js';
import { isDeep } from './mapController.js';
import { bearingTo, clamp, dist, mLng, M_LAT, RAD } from '../util.js';

export function createRiderLayer(maplibregl, map) {
  const scene = new T.Scene(), camera = new T.Camera(); let renderer = null;
  const kit = createCourier(), { M, add, box, mat, models } = kit;
  const rider = new T.Group(), yaw = new T.Group(), roll = new T.Group(); rider.add(yaw); yaw.add(roll); scene.add(rider);
  for (const k in models) roll.add(models[k].g);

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

  const world = createLife(scene, kit, local);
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

  // המסירה: השליח הולך, הדלת, הלקוח והשקית
  const S = 1.75, act = new T.Group(), walker = kit.person({ courier: true }), client = kit.person({}), door = kit.entrance(), bag = kit.parcel(), spot = new T.Group(), doorBox = new T.Group(), foot = shadow.clone(), flash = new T.Mesh(new T.SphereGeometry(1, 16, 12), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false })); foot.scale.set(0.75, 0.42, 1); spot.add(walker.g, foot); doorBox.add(door.g, client.g, flash); act.add(spot, doorBox); spot.scale.setScalar(S); doorBox.scale.setScalar(S); scene.add(act);
  function placeWalk(o) {
    const w = G.walk; act.visible = !!w; if (!w) return; const p = local(w.pos, o), d = local(w.door, o), a = w.act, hand = w.how === 'intercom'; spot.position.set(p[0], 0, p[1]); spot.rotation.y = -w.heading * RAD; doorBox.position.set(d[0], 0, d[1]); doorBox.rotation.y = -(w.normal + 180) * RAD; door.set(w.open);
    const busy = w.phase === 'act', arc = busy ? Math.sin(Math.min(1, a * 1.25) * Math.PI) : 0; walker.pose(w.step * 2.5, w.moving, busy && hand ? arc : 0.12 * !w.given, busy && !hand ? arc : 0);
    client.g.visible = hand && w.open > 0.15; const out = clamp((w.open - 0.3) * 1.6, 0, 1); client.pose(0, 0, w.given ? 0.5 : busy ? out * 0.95 : 0); client.g.position.z = -0.05 + out * 0.4; client.g.rotation.y = Math.PI;
    const home = !w.given ? walker.hand : hand ? client.hand : doorBox; if (bag.parent !== home) home.add(bag); if (home === doorBox) bag.position.set(0.1, 0.11, 0.72); else bag.position.set(0, -0.62, 0); bag.visible = !(hand && w.given && !client.g.visible);
    const f = !hand && busy ? clamp(1 - Math.abs(a - 0.8) / 0.12, 0, 1) : 0; flash.visible = f > 0; flash.position.set(-0.15, 1.05, 0.9); flash.scale.setScalar(0.08 + f * 0.3); flash.material.opacity = f * 0.9;
  }

  const sun = new T.DirectionalLight(0xffffff, 3); sun.position.set(40, 90, 30); const hemi = new T.HemisphereLight(0xdff1ff, 0xb8ae9c, 2.2); scene.add(sun, hemi);
  const ghost = new T.MeshBasicMaterial({ color: 0x00C2E8, transparent: true, opacity: 0.38, depthWrite: false, depthFunc: T.GreaterDepth });
  const proj = new T.Matrix4(), model = new T.Matrix4(), rx = new T.Matrix4().makeRotationX(Math.PI / 2), A = { t: 0, last: 0, speed: 0, acc: 0, pedal: 0, turbo: 0, look: '' };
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
      const key = JSON.stringify(gear.wear); if (key !== A.look) { A.look = key; kit.dress(look()); }
    const v = models[G.vehicle], walk = !!G.walk; v.body.visible = !walk; for (const k in models) models[k].g.visible = k === G.vehicle; rider.scale.setScalar(big);
      const flies = G.vehicle === 'drone'; yaw.rotation.y = -G.heading * RAD; rider.position.y = fx.alt; shadow.position.y = 0.02 - fx.alt / big; shadow.scale.setScalar(1 + Math.min(fx.alt, 12) * 0.05); ribbon.position.y = flies ? Math.max(0, fx.alt - 2.5) : 0; v.tick?.(t); roll.rotation.z = walk ? 0.13 : -G.lean * 0.42; roll.rotation.x = clamp(-A.acc * 0.006, -0.1, 0.1) + (flies ? -Math.min(0.32, pace * 0.008) : clamp(fx.vy * 0.045, -0.25, 0.4)); roll.position.y = Math.abs(Math.sin(t * (6 + Math.min(pace, 14)))) * 0.02 * Math.min(1, pace / 4);
      for (const w of v.wheels) w.rotation.x = -G.dist / w.userData.R / 1.85; v.pedal?.(-A.pedal);
      flame.visible = A.turbo > 0.03; flame.scale.set(1, 1, A.turbo * (0.85 + Math.sin(t * 50) * 0.15) + 0.01);
      arrow.visible = !walk && !!G.active && !!R.coords && R.len - R.s > 30; if (arrow.visible) { arrow.rotation.y = -bearingTo(o, alongLine(R.coords, R.cum, Math.min(R.len, R.s + 26)).at) * RAD; arrow.position.y = 2.55 + Math.sin(t * 3) * 0.07; }
      placeRibbon(o, t, 1.05 * 2 ** (far * 0.55)); placeTarget(o, t); if (walk) ribbon.visible = beam.visible = false; placeWalk(o); world.update(o, dt); placeCars(o, clamp(big / 1.85, 1, 1.35));
      renderer.resetState(); renderer.setViewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      // מעבר ראשון: צללית תכלת כשבניין מסתיר את הנהג
      const hidden = [hemi, sun, ...fleet, arrow, flame, shadow, ribbon, beam, foot, doorBox, world.root], was = hidden.map(h => h.visible); hidden.forEach(h => { h.visible = false; }); scene.overrideMaterial = ghost; renderer.render(scene, camera); scene.overrideMaterial = null; hidden.forEach((h, i) => { h.visible = was[i]; });
      renderer.render(scene, camera); renderer.resetState();
    },
  };
}
