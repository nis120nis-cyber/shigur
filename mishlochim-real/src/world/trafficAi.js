import { W, DRIVABLE, roadsAt } from '../geo/osmService.js';
import { roadHeight } from '../cesium/heightSampler.js';
import { inBuilding } from '../cesium/collisionSystem.js';
import { Q } from '../cesium/viewerSetup.js';
import { makeModel, place, showPart, spin, variants } from './modelFactory.js';
import { G } from '../game/state.js';
import { dist, move, bearingTo, angDiff, damp, rand, pick, hash, lerpPt, clamp } from '../util.js';

const SPEED = { motorway: 24, trunk: 20, primary: 14, secondary: 12.5, tertiary: 11, unclassified: 9.5, residential: 8, living_street: 5 };
const LANE = { motorway: 4.5, trunk: 4, primary: 3.4, secondary: 3, tertiary: 2.4, unclassified: 2, residential: 1.8, living_street: 1.2 };
const LEN = { sedan: 4.4, hatch: 3.8, van: 5, bus: 11.6, motorbike: 1.9 };
const MIX = ['sedan', 'sedan', 'sedan', 'sedan', 'hatch', 'hatch', 'hatch', 'van', 'van', 'bus', 'motorbike', 'motorbike'];
const FAR = 300;
let col, cars = [], peds = [], building = false, slot = -1;
export const jams = new Map();
export function initTraffic(collection) { col = collection; }

/* ---------- רמזורים: מחזור אחיד לכל צומת, לפי כיוון הגישה ---------- */
export function signalState(at, heading, t) {
  const phase = (t + hash(`${Math.round(at[0] / 0.0009)}|${Math.round(at[1] / 0.0009)}`) * 24) % 24, ns = Math.abs(Math.cos(heading * Math.PI / 180)) > 0.707, p = ns ? phase : (phase + 12) % 24;
  return p < 9.5 ? 'green' : p < 12 ? 'yellow' : 'red';
}
let signals = [];
export function refreshSignals() { signals = [...W.nodes.values()].filter(n => n.k === 's' && dist(n.at, G.pos) < FAR + 60); }

/* ---------- פקקים על כבישים ראשיים אמיתיים, מתחלפים כל 150 שניות ---------- */
export function refreshJams(force) {
  const now = Math.floor(G.t / 150); if (!force && now === slot) return false; slot = now; jams.clear();
  const rush = G.event?.kind === 'rush' ? 0.42 : 0.2;
  for (const r of W.roads.values()) if (['primary', 'secondary', 'trunk'].includes(r.cls) && r.len > 40) { const h = hash(`${r.id}|${slot}`); if (h < rush) jams.set(r.id, h < rush * 0.4 ? 2 : 1); }
  return true;
}

function route(c) { // הקטע הבא בצומת
  const r = c.road, end = c.dir > 0 ? r.pts.length - 1 : 0, here = r.pts[c.i], heading = bearingTo(r.pts[c.i - c.dir], here);
  const opts = [];
  for (const [q, i] of roadsAt(here)) {
    if (!DRIVABLE.has(q.cls)) continue;
    for (const d of [1, -1]) {
      if (!q.pts[i + d] || (q.oneway && q.oneway !== d) || (q === r && d === -c.dir)) continue;
      const turn = Math.abs(angDiff(heading, bearingTo(here, q.pts[i + d]))); if (turn > 140) continue;
      opts.push({ q, i, d, w: q === r ? 3 : turn < 30 ? 2.4 : c.kind === 'bus' ? 0.2 : 0.8 });
    }
  }
  if (!opts.length) { // רחוב ללא מוצא: פרסה, או סיום בחד־סטרי
    if (c.i !== end) { c.next = c.i + c.dir; return true; }
    if (r.oneway) return false; c.dir = -c.dir; c.next = c.i + c.dir; return true;
  }
  let x = Math.random() * opts.reduce((s, o) => s + o.w, 0); const o = opts.find(v => (x -= v.w) <= 0) || opts[0];
  c.road = o.q; c.dir = o.d; c.i = o.i; c.next = o.i + o.d; return true;
}
function spawn(c, min) {
  const list = []; for (const r of W.roads.values()) if (DRIVABLE.has(r.cls) && r.prof && dist(r.mid, G.pos) - r.rad < FAR) list.push(r);
  for (let k = 0; k < 14 && list.length; k++) {
    let r = pick(list); if (k < 6 && Math.random() < 0.6) { const b = pick(list); if ((SPEED[b.cls] || 0) > SPEED[r.cls]) r = b; }
    if (c.kind === 'bus' && ['residential', 'living_street'].includes(r.cls)) continue;
    const i = Math.floor(Math.random() * (r.pts.length - 1)), dir = r.oneway || (Math.random() < 0.5 ? 1 : -1), a = dir > 0 ? i : i + 1, t = Math.random(), p = lerpPt(r.pts[a], r.pts[a + dir], t), d = dist(p, G.pos);
    if (d < min || d > FAR * 0.92 || cars.some(o => o !== c && o.live && dist(o.at, p) < 14) || Number.isNaN(roadHeight(r, r.cum[i]))) continue;
    Object.assign(c, { road: r, dir, i: a, next: a + dir, t, live: true, v: SPEED[r.cls] * 0.6, at: p, lane: rand(0.85, 1.1), pace: rand(0.85, 1.12), heading: bearingTo(r.pts[a], r.pts[a + dir]), pitch: 0, h: NaN, tilt: 0 });
    c.show = laneAt(c, p); return true;
  }
  c.live = false; return false;
}
const laneAt = (c, p) => { const a = c.road.pts[c.i], b = c.road.pts[c.next], off = c.road.oneway ? (c.lane - 0.97) * 14 : LANE[c.road.cls] * c.lane; return move(p, bearingTo(a, b) + 90, off); };

function drive(c, dt, night) {
  let left = c.v * dt, guard = 0;
  while (left > 0 && guard++ < 6) {
    const a = c.road.pts[c.i], b = c.road.pts[c.next], l = Math.max(0.1, dist(a, b)), rest = l * (1 - c.t);
    if (left < rest) { c.t += left / l; left = 0; } else { left -= rest; c.i = c.next; c.t = 0; if (!route(c)) { c.live = false; return; } }
  }
  const a = c.road.pts[c.i], b = c.road.pts[c.next], want = bearingTo(a, b); c.at = lerpPt(a, b, c.t);
  // הצבה מרוככת: הרכב מעגל פינות במקום לקפוץ ביניהן
  const goal = laneAt(c, c.at), k = 1 - Math.exp(-7 * dt); c.show = dist(c.show, goal) > 25 ? goal : lerpPt(c.show, goal, k);
  c.heading += angDiff(c.heading, want) * (1 - Math.exp(-(c.kind === 'bus' ? 2.6 : 4.5) * dt));
  const s0 = c.road.cum[c.i], s1 = c.road.cum[c.next], s = s0 + (s1 - s0) * c.t, h = roadHeight(c.road, s), ahead = roadHeight(c.road, s + c.dir * 7);
  if (!Number.isNaN(h)) { c.h = Number.isNaN(c.h) ? h : damp(c.h, h, 8, dt); if (!Number.isNaN(ahead)) c.tilt = damp(c.tilt, clamp(Math.atan2(ahead - h, 7), -0.2, 0.2), 5, dt); }
  // מהירות: סוג הכביש, פקק, פנייה, רמזור, רכב לפנים ורוכב לפנים
  const turn = Math.abs(angDiff(c.heading, want)), jam = jams.get(c.road.id) || 0; let v = SPEED[c.road.cls] * c.pace * (jam === 2 ? 0.16 : jam ? 0.36 : 1) * (turn > 25 ? 0.45 : 1);
  const toEnd = dist(c.at, b); if (toEnd < 16 && c.next === (c.dir > 0 ? c.road.pts.length - 1 : 0)) v = Math.min(v, 6);
  const block = (p, room) => { const d = dist(c.show, p); if (d > 30) return; const ang = Math.abs(angDiff(c.heading, bearingTo(c.show, p))); if (ang < 40 && Math.sin(ang * Math.PI / 180) * d < 1.7) v = Math.min(v, Math.max(0, (d - room) * 0.9)); };
  for (const o of cars) if (o !== c && o.live && Math.abs(angDiff(o.heading, c.heading)) < 100) block(o.show, (LEN[c.kind] + LEN[o.kind]) / 2 + 1.6);
  block(G.pos, LEN[c.kind] / 2 + 2.2);
  for (const n of signals) { const d = dist(c.at, n.at); if (d < 26 && d > 2 && Math.abs(angDiff(c.heading, bearingTo(c.at, n.at))) < 32 && signalState(n.at, want, G.t) !== 'green') v = Math.min(v, Math.max(0, (d - 5) * 0.8)); }
  c.v = v < c.v ? Math.max(v, c.v - 9 * dt) : Math.min(v, c.v + 3.2 * dt);
  // תקיעה הדדית: אחרי 12 שניות בעמידה בלי רמזור הרכב עובר למקום אחר, מחוץ לטווח הראייה הקרוב
  c.stuck = c.v < 0.3 && !jam ? (c.stuck || 0) + dt : 0; if (c.stuck > 20 && dist(c.at, G.pos) > 60) c.live = false;
  const m = c.model; m.show = !Number.isNaN(c.h) && !(G.eye && dist(c.show, G.eye) < LEN[c.kind] / 2 + 2.2); if (m.show) { place(m, c.show, c.h, c.heading, c.tilt); showPart(m, 'night', night); }
}

/* ---------- הולכי רגל ---------- */
const SIDE = { primary: 9, secondary: 8, tertiary: 6.5, unclassified: 5.5, residential: 5, living_street: 3.5, pedestrian: 1.5 };
function spawnPed(p) {
  const pois = [...W.pois.values()].filter(o => dist(o.at, G.pos) < 170), list = [...W.roads.values()].filter(r => SIDE[r.cls] && r.prof && dist(r.mid, G.pos) - r.rad < 170);
  for (let k = 0; k < 12 && list.length; k++) {
    const near = pois.length && Math.random() < 0.6 ? pick(pois).at : null, r = near ? list.reduce((a, b) => dist(b.mid, near) - b.rad * 0.5 < dist(a.mid, near) - a.rad * 0.5 ? b : a) : pick(list), s = rand(0, r.len);
    Object.assign(p, { road: r, s, dir: Math.random() < 0.5 ? 1 : -1, side: (Math.random() < 0.5 ? 1 : -1) * SIDE[r.cls], v: rand(0.9, 1.6), step: rand(0, 6), live: true, seg: 1, h: NaN });
    locate(p); const d = dist(p.at, G.pos); if (d > 18 && d < 170 && !inBuilding(p.at)) return;
  }
  p.live = false;
}
function locate(p) {
  const r = p.road; let i = 1; while (i < r.cum.length - 1 && r.cum[i] < p.s) i++;
  const a = r.pts[i - 1], b = r.pts[i], l = r.cum[i] - r.cum[i - 1] || 1, h = bearingTo(a, b); p.at = move(lerpPt(a, b, clamp((p.s - r.cum[i - 1]) / l, 0, 1)), h + 90, p.side); p.face = p.dir > 0 ? h : h + 180;
}
function walk(p, dt) {
  p.s += p.dir * p.v * dt; if (p.s < 0 || p.s > p.road.len) { p.dir = -p.dir; p.s = clamp(p.s, 0, p.road.len); }
  locate(p); p.step += p.v * dt * 4.2; const h = roadHeight(p.road, p.s); if (!Number.isNaN(h)) p.h = Number.isNaN(p.h) ? h : damp(p.h, h, 6, dt);
  const m = p.model; m.show = !Number.isNaN(p.h); if (!m.show) return;
  place(m, p.at, p.h + 0.08 + Math.abs(Math.sin(p.step)) * 0.03, p.face); const a = Math.sin(p.step) * 0.55; spin(m, 'legL', a); spin(m, 'legR', -a); spin(m, 'armL', -a * 0.8); spin(m, 'armR', a * 0.8);
}

async function populate() {
  if (building) return; building = true;
  try {
    const q = Q();
    while (cars.length > q.cars) col.remove(cars.pop().model);
    while (peds.length > q.peds) col.remove(peds.pop().model);
    if (cars.length < q.cars) { const kind = MIX[(cars.length * 5) % MIX.length]; cars.push({ kind, live: false, retry: 0, model: await makeModel(col, kind, Math.floor(Math.random() * variants[kind])) }); }
    if (peds.length < q.peds) peds.push({ live: false, retry: 0, model: await makeModel(col, 'person', peds.length % variants.person) });
  } catch (e) { console.warn('traffic', e.message); } finally { building = false; }
}
let first = true;
export function updateTraffic(dt, night) {
  populate();
  for (const c of cars) {
    if (c.live && dist(c.at, G.pos) > FAR * 1.15) c.live = false;
    if (!c.live) { c.model.show = false; if (G.t > c.retry && !spawn(c, first ? 25 : 110)) c.retry = G.t + 1 + Math.random(); continue; }
    drive(c, dt, night);
  }
  if (first && cars.length >= Q().cars) first = false;
  for (const p of peds) {
    if (p.live && dist(p.at, G.pos) > 210) p.live = false;
    if (!p.live) { p.model.show = false; if (G.t > p.retry) { p.retry = G.t + 1.5; spawnPed(p); } continue; }
    walk(p, dt);
  }
}
export function resetTraffic() { first = true; slot = -1; jams.clear(); for (const o of [...cars, ...peds]) { o.live = false; o.retry = 0; o.model.show = false; } }
/* מגע של הרוכב ברכב: מחזיר true פעם אחת לכל פגיעה */
export function hitCar(pos) {
  for (const c of cars) if (c.live && !Number.isNaN(c.h)) { const d = dist(c.show, pos); if (d > LEN[c.kind]) continue; const a = angDiff(c.heading, bearingTo(c.show, pos)) * Math.PI / 180; if (Math.abs(Math.cos(a) * d) < LEN[c.kind] / 2 + 0.6 && Math.abs(Math.sin(a) * d) < 1.25) return c; }
  return null;
}
export const trafficCount = () => ({ cars: cars.filter(c => c.live && c.model.show).length, peds: peds.filter(p => p.live && p.model.show).length });
export const nearbyCars = () => cars.filter(c => c.live).map(c => c.show);
