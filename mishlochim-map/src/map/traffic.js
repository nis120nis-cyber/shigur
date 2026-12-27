/* תנועה שקטה על כבישי OpenStreetMap אמיתיים: נתיב ימני (או שמאלי, לפי המדינה), מרחק מהרכב שלפנים, רמזורים ופקקים. */
import { TRAFFIC } from '../config.js';
import { W, DRIVABLE, roadsAt } from '../geo/osmService.js';
import { G } from '../game/state.js';
import { dist, move, bearingTo, angDiff, pick, rand, hash, lerpPt } from '../util.js';

const SPEED = { motorway: 25, trunk: 21, primary: 14, secondary: 12.5, tertiary: 11, unclassified: 9.5, residential: 8, living_street: 5 };
const LANE = { motorway: 4.5, trunk: 4, primary: 3.4, secondary: 3, tertiary: 2.5, unclassified: 2.1, residential: 1.9, living_street: 1.4 };
const WEIGHT = { motorway: 5, trunk: 5, primary: 4, secondary: 3, tertiary: 1.6 };
const MIX = ['car', 'car', 'car', 'car', 'car', 'car', 'van', 'van', 'bus'], PAINT = ['#F2F4F6', '#D9DEE3', '#AAB3BC', '#4C5661', '#6E87A3', '#8C5B56'];
const SIZE = { car: [4.4, 1.9], van: [5.2, 2.1], bus: [11.5, 2.6] };
export const cars = []; export const jams = new Map(); let slot = -1, signals = [], first = true;
const phone = matchMedia('(pointer: coarse)').matches || innerWidth < 820;

export function refreshJams(force) {
  const now = Math.floor(G.t / 150); if (!force && now === slot) return; slot = now; jams.clear(); const rush = G.event?.kind === 'rush' ? 0.42 : 0.2;
  for (const r of W.roads.values()) if (['primary', 'secondary'].includes(r.cls) && r.len > 40) { const h = hash(`${r.id}|${slot}`); if (h < rush) jams.set(r.id, h < rush * 0.4 ? 2 : 1); }
}
export const refreshSignals = pos => { signals = [...W.nodes.values()].filter(n => dist(n.at, pos) < TRAFFIC.radius); };
export function green(at, heading, t) { const p = (t + hash(`${Math.round(at[0] / 9e-4)}|${Math.round(at[1] / 9e-4)}`) * 24) % 24, ns = Math.abs(Math.cos(heading * Math.PI / 180)) > 0.707; return (ns ? p : (p + 12) % 24) < 10; }

function turn(c) {
  const r = c.road, here = r.pts[c.i], heading = bearingTo(r.pts[c.i - c.dir], here), opts = [];
  for (const [q, i] of roadsAt(here)) if (DRIVABLE.has(q.cls)) for (const d of [1, -1]) {
    if (!q.pts[i + d] || (q.oneway && q.oneway !== d) || (q === r && d === -c.dir)) continue; const a = Math.abs(angDiff(heading, bearingTo(here, q.pts[i + d]))); if (a > 140) continue;
    opts.push({ q, i, d, w: (q === r ? 3 : a < 30 ? 2.4 : c.kind === 'bus' ? 0.2 : 0.8) * (WEIGHT[q.cls] ? 1.5 : 1) });
  }
  if (!opts.length) { if (r.pts[c.i + c.dir]) { c.next = c.i + c.dir; return true; } return false; }
  let x = Math.random() * opts.reduce((s, o) => s + o.w, 0); const o = opts.find(v => (x -= v.w) <= 0) || opts[0]; Object.assign(c, { road: o.q, dir: o.d, i: o.i, next: o.i + o.d }); return true;
}
let pool = [], poolAt = null;
export function refreshTraffic(pos) { pool = []; for (const r of W.roads.values()) if (DRIVABLE.has(r.cls) && dist(r.mid, pos) - r.rad < TRAFFIC.radius) for (let k = 0; k < (WEIGHT[r.cls] || 1); k++) pool.push(r); poolAt = pos; refreshSignals(pos); }
function spawn(c, pos, min) {
  for (let k = 0; k < 8 && pool.length; k++) {
    const r = pick(pool); if (c.kind === 'bus' && !WEIGHT[r.cls]) continue; const i = Math.floor(Math.random() * (r.pts.length - 1)), dir = r.oneway || (Math.random() < 0.5 ? 1 : -1), a = dir > 0 ? i : i + 1, t = Math.random(), p = lerpPt(r.pts[a], r.pts[a + dir], t), d = dist(p, pos);
    if (d < min || d > TRAFFIC.radius || cars.some(o => o !== c && o.live && dist(o.at, p) < 16)) continue;
    Object.assign(c, { road: r, dir, i: a, next: a + dir, t, live: true, v: SPEED[r.cls] * 0.6, at: p, lane: rand(0.85, 1.1), pace: rand(0.85, 1.12), heading: bearingTo(r.pts[a], r.pts[a + dir]), stuck: 0, brake: false, age: 0 }); c.show = lane(c); return;
  }
  c.live = false;
}
let side = 1; export const setDrivingSide = left => { side = left ? -1 : 1; };
const lane = c => move(c.at, bearingTo(c.road.pts[c.i], c.road.pts[c.next]) + 90 * side, c.road.oneway ? (c.lane - 0.97) * 14 : LANE[c.road.cls] * c.lane);
function drive(c, dt, pos) {
  let left = c.v * dt, guard = 0;
  while (left > 0 && guard++ < 6) { const l = Math.max(0.1, dist(c.road.pts[c.i], c.road.pts[c.next])), rest = l * (1 - c.t); if (left < rest) { c.t += left / l; left = 0; } else { left -= rest; c.i = c.next; c.t = 0; if (!turn(c)) { c.live = false; return; } } }
  const a = c.road.pts[c.i], b = c.road.pts[c.next], want = bearingTo(a, b); c.at = lerpPt(a, b, c.t); const goal = lane(c); c.show = dist(c.show, goal) > 25 ? goal : lerpPt(c.show, goal, 1 - Math.exp(-7 * dt)); c.heading += angDiff(c.heading, want) * (1 - Math.exp(-5 * dt));
  const bend = Math.abs(angDiff(c.heading, want)), jam = jams.get(c.road.id) || 0; let v = SPEED[c.road.cls] * c.pace * (jam === 2 ? 0.16 : jam ? 0.38 : 1) * (bend > 25 ? 0.5 : 1); if (G.event?.kind === 'rain') v *= 0.85;
  const block = (p, room) => { const d = dist(c.show, p); if (d > 30) return; const g = Math.abs(angDiff(c.heading, bearingTo(c.show, p))); if (g < 40 && Math.sin(g * Math.PI / 180) * d < 1.7) v = Math.min(v, Math.max(0, (d - room) * 0.9)); }, len = SIZE[c.kind][0];
  for (const o of cars) if (o !== c && o.live && Math.abs(angDiff(o.heading, c.heading)) < 100) block(o.show, (len + SIZE[o.kind][0]) / 2 + 2.4); block(pos, len / 2 + 3);
  for (const n of signals) { const d = dist(c.at, n.at); if (d < 28 && d > 3 && Math.abs(angDiff(c.heading, bearingTo(c.at, n.at))) < 32 && !green(n.at, want, G.t)) v = Math.min(v, Math.max(0, (d - 6) * 0.8)); }
  c.brake = v < c.v - 0.6 || c.v < 0.4; c.v = v < c.v ? Math.max(v, c.v - 9 * dt) : Math.min(v, c.v + 3.2 * dt); c.age += dt; c.stuck = c.v < 0.3 && !jam ? c.stuck + dt : 0; if (c.stuck > 22) c.live = false;
}
export function updateTraffic(dt, pos) {
  if (!poolAt || dist(poolAt, pos) > 120) refreshTraffic([...pos]); const max = phone ? TRAFFIC.phone : TRAFFIC.desktop;
  while (cars.length < max) { const kind = MIX[cars.length % MIX.length]; cars.push({ kind, live: false, retry: 0, size: SIZE[kind], color: kind === 'bus' ? '#3F8F6B' : PAINT[cars.length * 7 % PAINT.length] }); }
  for (const c of cars) { if (c.live && dist(c.at, pos) > TRAFFIC.radius * 1.2) c.live = false; if (!c.live) { if (G.t > c.retry) { c.retry = G.t + 0.6; spawn(c, pos, first ? 25 : 180); } } else drive(c, dt, pos); } if (G.t > 3) first = false;
}
export function resetTraffic() { for (const c of cars) { c.live = false; c.retry = 0; } first = true; slot = -1; jams.clear(); poolAt = null; }
