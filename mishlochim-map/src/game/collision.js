/* התנגשות מול טביעות הרגל האמיתיות של בניינים מ־OpenStreetMap, ברשת מרחבית במטרים. */
import { W, nearestRoad } from '../geo/osmService.js';
import { mLng, M_LAT, RAD } from '../util.js';

const CELL = 24, R = 0.75;
let origin = null, kx = 1, grid = new Map(), polys = [];
const toXY = p => [(p[0] - origin[0]) * kx, (p[1] - origin[1]) * M_LAT];
const toLL = q => [origin[0] + q[0] / kx, origin[1] + q[1] / M_LAT];
const key = (x, y) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`;

export function rebuildCollision(center) {
  origin = [...center]; kx = mLng(center[1]); grid = new Map(); polys = [];
  for (const ring of W.buildings.values()) {
    const pts = ring.map(toXY); if (pts.length < 3) continue;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const poly = { pts, x0, x1, y0, y1 }; polys.push(poly);
    for (let x = Math.floor((x0 - R) / CELL); x <= Math.floor((x1 + R) / CELL); x++) for (let y = Math.floor((y0 - R) / CELL); y <= Math.floor((y1 + R) / CELL); y++) {
      const k = `${x},${y}`; let c = grid.get(k); if (!c) grid.set(k, c = []); c.push(poly);
    }
  }
}
export const resetCollision = () => { origin = null; grid = new Map(); polys = []; };
export const footprintCount = () => polys.length;

function inside(p, x, y) {
  if (x < p.x0 || x > p.x1 || y < p.y0 || y > p.y1) return false;
  let hit = false; const v = p.pts;
  for (let i = 0, j = v.length - 1; i < v.length; j = i++) if ((v[i][1] > y) !== (v[j][1] > y) && x < (v[j][0] - v[i][0]) * (y - v[i][1]) / (v[j][1] - v[i][1]) + v[i][0]) hit = !hit;
  return hit;
}
export function inBuilding(p) {
  if (!origin) return false; const [x, y] = toXY(p);
  return (grid.get(key(x, y)) || []).some(q => inside(q, x, y));
}
function nearestEdge(poly, x, y) {
  let best = { d: Infinity }; const v = poly.pts;
  for (let i = 0, j = v.length - 1; i < v.length; j = i++) {
    const ax = v[j][0], ay = v[j][1], dx = v[i][0] - ax, dy = v[i][1] - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0;
    const cx = ax + dx * t, cy = ay + dy * t, d = Math.hypot(x - cx, y - cy);
    if (d < best.d) best = { d, cx, cy };
  }
  return best;
}
/* מזיז את הרוכב מ־from בכיוון heading, ומחליק לאורך קירות. מחזיר { pos, hit }, hit בין 0 ל־1. */
export function moveRider(from, heading, meters) {
  const k = mLng(from[1]), free = [from[0] + Math.sin(heading * RAD) * meters / k, from[1] + Math.cos(heading * RAD) * meters / M_LAT];
  if (!origin) return { pos: free, hit: 0 };
  // כביש שעובר מתחת לבניין או בשער: הנתונים מאשרים שיש שם מעבר
  const road = nearestRoad(free); if (road && road.d < 3.2) return { pos: free, hit: 0 };
  let [x, y] = toXY(free), hit = 0; const vx = Math.sin(heading * RAD) * Math.sign(meters), vy = Math.cos(heading * RAD) * Math.sign(meters);
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (const p of grid.get(key(x, y)) || []) {
      const e = nearestEdge(p, x, y), ins = inside(p, x, y);
      if (!ins && e.d >= R) continue;
      let nx = x - e.cx, ny = y - e.cy; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l; if (ins) { nx = -nx; ny = -ny; }
      hit = Math.max(hit, Math.max(0, -(vx * nx + vy * ny)));
      x = e.cx + nx * (R + 0.02); y = e.cy + ny * (R + 0.02); moved = true;
    }
    if (!moved) break;
  }
  return { pos: hit || x !== toXY(free)[0] ? toLL([x, y]) : free, hit };
}
/* הקיר הראשון בכיוון heading: הנקודה על הקיר והכיוון שאליו הוא פונה. null כשאין קיר בטווח */
export function wallHit(from, heading, max) {
  if (!origin) return null; const [x0, y0] = toXY(from), sx = Math.sin(heading * RAD), sy = Math.cos(heading * RAD);
  for (let m = 0; m <= max; m += 0.2) {
    const x = x0 + sx * m, y = y0 + sy * m, p = (grid.get(key(x, y)) || []).find(q => inside(q, x, y)); if (!p) continue; if (m < 0.4) return null;
    const e = nearestEdge(p, x - sx * 0.2, y - sy * 0.2); let nx = x - sx * 0.2 - e.cx, ny = y - sy * 0.2 - e.cy; if (Math.hypot(nx, ny) < 1e-3) { nx = -sx; ny = -sy; }
    return { pos: toLL([e.cx, e.cy]), normal: (Math.atan2(nx, ny) / RAD + 360) % 360 };
  }
  return null;
}
