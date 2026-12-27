/* עולם חי: עצים, רמפות, הולכי רגל וחתולים לאורך הרחובות האמיתיים. המיקום שלהם הוא חלק מהמשחק, לא נתון מהמפה. */
import { W, DRIVABLE, alongRoad, nearestRoad } from '../geo/osmService.js';
import { inBuilding } from './collision.js';
import { G } from './state.js';
import { sfx } from './audio.js';
import { bearingTo, damp, dist, hash, move, pick, rand } from '../util.js';

const phone = matchMedia('(pointer: coarse)').matches || innerWidth < 820, LEAFY = new Set(['residential', 'living_street', 'tertiary', 'secondary', 'unclassified', 'pedestrian']), WALK = new Set([...LEAFY, 'primary']);
export const life = { ramps: [], trees: [], peds: [], cats: [], version: 0 };
let at = null, streets = [], nextCat = 14;
const SHIRTS = ['#E5533D', '#2F7DD1', '#F2B134', '#3BA36B', '#8A5BC7', '#E8E4DA', '#37424E', '#E67FA6'];
export function resetLife() { at = null; streets = []; Object.assign(life, { ramps: [], trees: [], peds: [], cats: [] }); life.version++; }
const spot = (road, s, off) => { const q = alongRoad(road, s), dir = bearingTo(q.a, q.b); return { at: move(q.at, dir + 90, off), dir }; };

export function refreshLife(pos) {
  at = [...pos]; const ramps = [], trees = []; streets = [];
  for (const r of W.roads.values()) {
    const d = dist(r.mid, pos) - r.rad; if (d > 520) continue; if (WALK.has(r.cls) && d < 170 && r.len > 25) streets.push(r);
    if (DRIVABLE.has(r.cls) && !['motorway', 'trunk'].includes(r.cls) && r.len > 100 && ramps.length < 14 && hash(`${r.id}r`) < 0.4) { const dir = r.oneway || (hash(`${r.id}d`) < 0.5 ? 1 : -1), q = spot(r, r.len * (0.35 + 0.3 * hash(`${r.id}s`)), 0), head = dir > 0 ? q.dir : (q.dir + 180) % 360; ramps.push({ at: move(q.at, head + 90, 1.4), dir: head }); }
  }
  const max = phone ? 90 : 150;
  for (const r of streets) if (LEAFY.has(r.cls)) for (let s = 9; s < r.len - 6 && trees.length < max; s += 17) for (const side of [-1, 1]) {
    const h = hash(`${r.id}|${s}|${side}`); if (h > 0.42) continue; const p = spot(r, s, side * (r.cls === 'secondary' ? 8.5 : 6.6)).at; if (dist(p, pos) > 190 || inBuilding(p)) continue; const n = nearestRoad(p); if (n && n.d < 4.8) continue; trees.push({ at: p, h: 4.6 + h * 6, tone: h / 0.42 });
  }
  Object.assign(life, { ramps, trees }); life.version++;
}
function place(p, pos, min) {
  for (let k = 0; k < 6 && streets.length; k++) { const road = pick(streets), s = rand(0, road.len), side = Math.random() < 0.5 ? -1 : 1, off = side * (road.cls === 'pedestrian' ? rand(0, 2) : rand(4.4, 5.4)), q = spot(road, s, off), d = dist(q.at, pos); if (d < min || d > 150 || inBuilding(q.at)) continue; Object.assign(p, { live: true, road, s, off, home: off, dir: Math.random() < 0.5 ? 1 : -1, at: q.at, heading: q.dir, v: rand(1, 1.7), hop: 0, step: rand(0, 6) }); return; } p.live = false;
}
export function tickLife(dt, pos) {
  if (!at || dist(at, pos) > 90) refreshLife(pos); const n = phone ? 20 : 34; while (life.peds.length < n) life.peds.push({ live: false, wait: rand(0, 2), shirt: pick(SHIRTS), hair: pick(['#2A1D16', '#5B3A22', '#B98A4A', '#7D8086']), tall: rand(0.92, 1.08) });
  const fast = Math.abs(G.speed) > 4 && G.pos === pos;
  for (const p of life.peds) {
    if (!p.live) { p.wait -= dt; if (p.wait <= 0) { p.wait = 0.7; place(p, pos, G.t < 4 ? 12 : 55); } continue; }
    const d = dist(p.at, pos); if (d > 170) { p.live = false; continue; }
    if (fast && d < 8 && !p.hop) { p.hop = 1; p.home += Math.sign(p.off || 1) * 1.8; sfx.hey(); } // קופצים הצידה
    p.hop = Math.max(0, p.hop - dt * 1.7); p.off = damp(p.off, p.home, 6, dt); p.s += p.dir * p.v * (p.hop ? 2.4 : 1) * dt; p.step += p.v * dt * 2.6; if (p.s < 0 || p.s > p.road.len) { p.dir *= -1; p.s = Math.min(p.road.len, Math.max(0, p.s)); } const q = spot(p.road, p.s, p.off); if (inBuilding(q.at)) { p.dir *= -1; p.s += p.dir * 1.5; p.home = p.off = Math.sign(p.off || 1) * 3.9; } p.at = q.at; p.heading = p.dir > 0 ? q.dir : (q.dir + 180) % 360;
  }
  if (G.t > nextCat || G.t < nextCat - 60) { nextCat = G.t + rand(16, 34); const r = nearestRoad(pos); if (r && r.d < 12 && G.speed > 5) { const side = Math.random() < 0.5 ? -1 : 1, from = move(move(pos, G.heading, rand(24, 34)), G.heading + 90 * side, 7); if (!inBuilding(from)) { life.cats = [{ at: from, heading: (G.heading - 90 * side + 360) % 360, left: 15, step: 0 }]; } } }
  for (const c of life.cats) { const near = dist(c.at, pos) < 9, m = (near ? 11 : 5.5) * dt; if (near && !c.said) { c.said = true; sfx.meow(); } c.at = move(c.at, c.heading, m); c.left -= m; c.step += m * 3; } life.cats = life.cats.filter(c => c.left > 0);
}
