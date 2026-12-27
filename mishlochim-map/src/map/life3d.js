/* ציור העולם החי: עצים, רמפות, רמזורים, הולכי רגל, חתולים, עשן ושליח יריב. הראשית היא הרוכב, כמו ב־rider3d. */
import * as T from 'three';
import { W, nearestRoad } from '../geo/osmService.js';
import { life } from '../game/life.js';
import { fx } from '../game/fx.js';
import { G } from '../game/state.js';
import { green } from './traffic.js';
import { alongLine } from './overlayRenderer.js';
import { createCourier } from './courier.js';
import { angDiff, bearingTo, dist, move, RAD } from '../util.js';

export function createLife(scene, kit, local) {
  const root = new T.Group(), still = new T.Group(), { mat, box, M } = kit; root.add(still); scene.add(root);
  const inst = (geo, m, n, parent = root) => { const o = new T.InstancedMesh(geo, m, n); o.frustumCulled = false; o.count = 0; parent.add(o); return o; };
  const base = new T.Matrix4(), part = new T.Matrix4(), rot = new T.Matrix4(), e = new T.Euler(), q = new T.Quaternion(), v = new T.Vector3(), s = new T.Vector3(), tint = new T.Color();
  const frame = (x, y, z, heading, k) => base.compose(v.set(x, y, z), q.setFromEuler(e.set(0, -heading * RAD, 0)), s.setScalar(k));
  const put = (m, i, x, y, z, w, h, d, rx = 0) => m.setMatrixAt(i, part.makeScale(w, h, d).premultiply(rot.makeRotationX(rx)).setPosition(x, y, z).premultiply(base));
  const done = (m, n) => { m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; };

  // קבועים במקום: נבנים מחדש רק כשהרשימה משתנה, ואז כל הקבוצה זזה יחד
  const TREES = 160, trunk = inst(new T.CylinderGeometry(0.6, 1, 1, 6), mat(0x7a5a3e), TREES, still), crown = inst(new T.IcosahedronGeometry(1, 1), mat(0xffffff, { roughness: 0.9, flatShading: true }), TREES * 2, still);
  const slope = new T.Shape(); slope.moveTo(2.4, 0); slope.lineTo(-2.4, 1.35); slope.lineTo(-2.4, 0); slope.closePath(); const wedge = new T.ExtrudeGeometry(slope, { depth: 3.6, bevelEnabled: false }); wedge.translate(0, 0, -1.8); wedge.rotateY(-Math.PI / 2); // עולה לכיוון z-
  const ramp = inst(wedge, mat(0xff8a1f, { roughness: 0.5 }), 16, still), stripe = inst(box(1, 1, 1), new T.MeshBasicMaterial({ color: 0xffffff }), 48, still);
  let seen = -1, anchor = null;
  function rebuild() {
    seen = life.version; anchor = [...G.pos]; let n = 0; for (const t of life.trees) { const p = local(t.at, anchor); frame(p[0], 0, p[1], t.tone * 360, 1); put(trunk, n, 0, t.h * 0.25, 0, 0.17, t.h * 0.5, 0.17); const r = t.h * 0.27; put(crown, n * 2, 0, t.h * 0.66, 0, r, r * 1.05, r); put(crown, n * 2 + 1, r * 0.45, t.h * 0.84, r * 0.2, r * 0.68, r * 0.7, r * 0.68); tint.setHSL(0.27 + t.tone * 0.09, 0.42, 0.36 + t.tone * 0.1); crown.setColorAt(n * 2, tint); crown.setColorAt(n * 2 + 1, tint.offsetHSL(0, 0, 0.05)); n++; } done(trunk, n); done(crown, n * 2);
    n = 0; for (const r of life.ramps) { const p = local(r.at, anchor); frame(p[0], 0, p[1], r.dir, 1); put(ramp, n, 0, 0, 0, 1, 1, 1); for (let k = 0; k < 3; k++) put(stripe, n * 3 + k, 0, 0.4 + k * 0.42, 1.25 - k * 1.5, 2.6 - k * 0.6, 0.03, 0.3, 0.273); n++; } done(ramp, n); done(stripe, n * 3);
  }

  const PEDS = 40, skin = inst(new T.SphereGeometry(1, 10, 8), mat(0xc98f68), PEDS), hair = inst(new T.SphereGeometry(1, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), mat(0xffffff), PEDS), body = inst(new T.CapsuleGeometry(0.5, 0.9, 4, 10), mat(0xffffff), PEDS), limb = inst(new T.CapsuleGeometry(0.5, 2, 3, 6), mat(0x33445a), PEDS * 2), arm = inst(new T.CapsuleGeometry(0.5, 2, 3, 6), mat(0xffffff), PEDS * 2);
  function people(o) {
    let n = 0; for (const p of life.peds) {
      if (!p.live || n >= PEDS) continue; const a = local(p.at, o), hop = Math.sin(p.hop * Math.PI) * 0.7; frame(a[0], hop, a[1], p.heading, 1.6 * p.tall); const w = Math.sin(p.step) * 0.5, up = p.hop ? 2.4 : 0;
      put(body, n, 0, 1.12, 0, 0.36, 0.33, 0.25); body.setColorAt(n, tint.set(p.shirt)); put(skin, n, 0, 1.58, 0, 0.115, 0.13, 0.12); put(hair, n, 0, 1.6, 0.015, 0.128, 0.14, 0.135); hair.setColorAt(n, tint.set(p.hair));
      for (const k of [0, 1]) { const m = k ? w : -w, side = k ? 1 : -1; put(limb, n * 2 + k, 0.085 * side, 0.45, Math.sin(m) * -0.3, 0.13, 0.28, 0.13, m); const lift = up ? 0.36 : 0; put(arm, n * 2 + k, 0.235 * side, 1.14 + lift, Math.sin(m) * 0.2, 0.09, 0.2, 0.09, -m); arm.setColorAt(n * 2 + k, tint.set(p.shirt)); } n++;
    }
    for (const m of [skin, hair, body]) done(m, n); done(limb, n * 2); done(arm, n * 2);
  }

  const cat = new T.Group(), fur = mat(0xd98a3d), paws = []; { const a = (w, h, d, x, y, z) => { const m = new T.Mesh(box(w, h, d), fur); m.position.set(x, y, z); cat.add(m); return m; }; a(0.2, 0.2, 0.55, 0, 0.36, 0); a(0.2, 0.19, 0.19, 0, 0.5, -0.34); a(0.05, 0.08, 0.04, -0.06, 0.63, -0.34); a(0.05, 0.08, 0.04, 0.06, 0.63, -0.34); a(0.05, 0.42, 0.05, 0, 0.6, 0.29).rotation.x = -0.3; for (const [x, z] of [[-0.07, -0.2], [0.07, -0.2], [-0.07, 0.2], [0.07, 0.2]]) paws.push(a(0.06, 0.28, 0.06, x, 0.14, z)); } cat.scale.setScalar(1.7); root.add(cat);

  const LIGHTS = 14, pole = inst(new T.CylinderGeometry(1, 1, 1, 8), M.grey, LIGHTS), head = inst(box(1, 1, 1), M.dark, LIGHTS), lamps = inst(new T.SphereGeometry(1, 10, 8), new T.MeshBasicMaterial({ color: 0xffffff }), LIGHTS * 2); let signs = [], signsAt = 0;
  function lights(o) {
    if (G.t > signsAt || G.t < signsAt - 5) { signsAt = G.t + 1.5; signs = [...W.nodes.values()].filter(n => dist(n.at, o) < 170).slice(0, LIGHTS).map(n => { const r = nearestRoad(n.at); if (!r) return null; let dir = bearingTo(r.a, r.b); if (Math.abs(angDiff(dir, bearingTo(o, n.at))) > 90) dir = (dir + 180) % 360; return { at: move(n.at, dir + 90, 4.3), dir, src: n.at }; }).filter(Boolean); }
    let n = 0; for (const g of signs) { const a = local(g.at, o), go = green(g.src, g.dir, G.t); frame(a[0], 0, a[1], g.dir, 1.25); put(pole, n, 0, 1.7, 0, 0.06, 3.4, 0.06); put(head, n, 0, 3.6, 0, 0.42, 1, 0.3); put(lamps, n * 2, 0, 3.86, 0.17, 0.15, 0.15, 0.06); put(lamps, n * 2 + 1, 0, 3.36, 0.17, 0.15, 0.15, 0.06); lamps.setColorAt(n * 2, tint.set(go ? '#4a2020' : '#ff4038')); lamps.setColorAt(n * 2 + 1, tint.set(go ? '#38e07b' : '#1f4030')); n++; } done(pole, n); done(head, n); done(lamps, n * 2);
  }

  // עשן דריפט ואבק נחיתה
  const PUFFS = 46, smoke = inst(new T.SphereGeometry(1, 8, 6), new T.MeshBasicMaterial({ color: 0xa9b4bf, transparent: true, opacity: 0.5, depthWrite: false }), PUFFS), puffs = []; let due = 0;
  function dust(o, dt) {
    due -= dt; const land = fx.shake > 0.6; if ((fx.drift > 0.15 || land) && !fx.alt && due <= 0 && puffs.length < PUFFS) { due = land ? 0.012 : 0.03; puffs.push({ at: move(move(o, G.heading + 180, 1.1), G.heading + 90, (Math.random() - 0.5) * 1.2), t: 0, r: 0.35 + Math.random() * 0.4, up: 0.5 + Math.random() }); }
    let n = 0; for (const p of puffs) { p.t += dt; const a = local(p.at, o), k = p.t / 0.9; if (k >= 1) continue; frame(a[0], 0.3 + p.up * p.t, a[1], 0, 1); const r = p.r * (0.5 + k * 2.2) * (1 - k * k); put(smoke, n++, 0, 0, 0, r, r, r); } done(smoke, n); for (let i = puffs.length - 1; i >= 0; i--) if (puffs[i].t > 0.9) puffs.splice(i, 1);
  }

  const foe = createCourier(), rival = new T.Group(); foe.dress({ helmet: '#E5383B', bag: '#E5383B', paint: '#20262E' }); rival.add(foe.models.moped.g); rival.scale.setScalar(1.85); root.add(rival);
  function racer(o) { const r = G.active?.rival; rival.visible = !!r?.go && !r.done; if (!rival.visible) return; const a = alongLine(r.coords, r.cum, r.s), b = alongLine(r.coords, r.cum, Math.min(r.len, r.s + 4)), dir = dist(a.at, b.at) > 0.3 ? bearingTo(a.at, b.at) : r.dir || 0; r.dir = dir; r.show = move(a.at, dir + 90, 2.1); const p = local(r.show, o); rival.position.set(p[0], 0, p[1]); rival.rotation.y = -dir * RAD; for (const w of foe.models.moped.wheels) w.rotation.x = -r.s / 0.46; }

  return {
    root, reset: () => { puffs.length = 0; },
    update(o, dt) {
      if (seen !== life.version) rebuild(); const p = local(anchor, o); still.position.set(p[0], 0, p[1]); people(o); lights(o); dust(o, dt); racer(o);
      const c = life.cats[0]; cat.visible = !!c; if (c) { const a = local(c.at, o); cat.position.set(a[0], Math.abs(Math.sin(c.step)) * 0.12, a[1]); cat.rotation.y = -c.heading * RAD; paws.forEach((l, i) => { l.rotation.x = Math.sin(c.step + (i % 3 ? Math.PI : 0)) * 0.8; }); }
    },
  };
}
