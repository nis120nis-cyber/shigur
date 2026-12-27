import { GroundPrimitive, GeometryInstance, EllipseGeometry, CorridorGeometry, PerInstanceColorAppearance, ColorGeometryInstanceAttribute, Color, Cartesian3, ClassificationType, CornerType } from 'cesium';
import { W, nearestRoad, projectSeg } from '../geo/osmService.js';
import { heightAt } from '../cesium/heightSampler.js';
import { inBuilding } from '../cesium/collisionSystem.js';
import { makeModel, place, showPart, variants } from './modelFactory.js';
import { signalState } from './trafficAi.js';
import { G } from '../game/state.js';
import { dist, move, bearingTo, hash, M_LAT, mLng } from '../util.js';

let scene, col, ground, glow = null, glowKey = '';
const pools = {};
class Pool {
  constructor(kind) { this.kind = kind; this.items = []; this.models = []; this.busy = false; }
  /* items: [{ at, heading, scale }] */
  set(items) { this.items = items; this.fill(); }
  async fill() {
    if (this.busy) return; this.busy = true;
    try { while (this.models.length < this.items.length) { const n = this.models.length; this.models.push(await makeModel(col, this.kind, n % (variants[this.kind] || 1))); } } catch (e) { console.warn(this.kind, e.message); } finally { this.busy = false; }
    this.settle();
  }
  settle() { this.models.forEach((m, i) => { const o = this.items[i]; m.show = !!o; if (!o) return; place(m, o.at, heightAt(o.at), o.heading || 0, 0, 0, o.scale || 1); }); }
}
export function initProps(s, collection, groundCollection) { scene = s; col = collection; ground = groundCollection; for (const k of ['awning', 'lamp', 'signal', 'busstop', 'ficus', 'palm', 'cypress']) pools[k] = new Pool(k); }

/* חזית החנות: נקודת העסק יושבת לרוב בתוך הבניין. הולכים לכיוון הכביש עד שיוצאים מהקיר. */
const fronts = new Map();
export function storefront(p) {
  const k = `${p.id}:${W.buildings.size > 0}`; if (fronts.has(k)) return fronts.get(k);
  const r = nearestRoad(p.at), f = { at: p.at, heading: 0 };
  if (r && r.d < 80) { const b = bearingTo(p.at, r.at); f.heading = b; for (let d = 0; d < r.d - 2.5; d += 0.8) { f.at = move(p.at, b, d); if (!inBuilding(f.at)) break; } }
  if (fronts.size > 600) fronts.clear(); fronts.set(k, f); return f;
}
export function signList(pos, limit = 26) {
  return [...W.pois.values()].map(p => ({ p, d: dist(p.at, pos) })).filter(o => o.d < 130).sort((a, b) => a.d - b.d).slice(0, limit).map(({ p }) => { const f = storefront(p); return { id: p.id, name: p.name, at: f.at, h: heightAt(f.at) }; });
}
const near = (kind, pos, r, n) => [...W.nodes.values()].filter(o => o.k === kind && dist(o.at, pos) < r).sort((a, b) => dist(a.at, pos) - dist(b.at, pos)).slice(0, n);

function inRing(ring, p) { let hit = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if ((ring[i][1] > p[1]) !== (ring[j][1] > p[1]) && p[0] < (ring[j][0] - ring[i][0]) * (p[1] - ring[i][1]) / (ring[j][1] - ring[i][1]) + ring[i][0]) hit = !hit; return hit; }
/* עצים אופציונליים: רק בשולי פארקים אמיתיים, רחוק מכביש ומבניין */
function parkTrees(pos) {
  const out = { ficus: [], palm: [], cypress: [] }; let n = 0;
  for (const [id, ring] of W.parks) {
    if (dist(ring[0], pos) > 420) continue;
    const step = 15; let x0 = 180, x1 = -180, y0 = 90, y1 = -90; for (const [x, y] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const kind = ['ficus', 'palm', 'cypress'][Math.floor(hash(id) * 3)], dx = step / mLng(y0), dy = step / M_LAT;
    for (let x = x0, i = 0; x < x1 && n < 45; x += dx, i++) for (let y = y0, j = 0; y < y1 && n < 45; y += dy, j++) {
      const h = hash(`${id}${i},${j}`); if (h > 0.5) continue; const p = [x + dx * h, y + dy * ((h * 7) % 1)];
      if (dist(p, pos) > 230 || !inRing(ring, p) || inBuilding(p)) continue;
      const edge = Math.min(...ring.map((a, k) => projectSeg(p, a, ring[(k + 1) % ring.length]).d)); if (edge > 13 || edge < 1.5) continue;
      const r = nearestRoad(p); if (r && r.d < 9) continue; out[kind].push({ at: p, heading: h * 360, scale: 0.75 + h * 0.6 }); n++;
    }
  }
  return out;
}

function rebuildGlow(lamps, cross, night) {
  const key = `${night}|${lamps.map(o => o.id)}|${cross.map(o => o.id)}`; if (key === glowKey) return; glowKey = key;
  if (glow) { ground.remove(glow); glow = null; }
  const inst = [], add = (geometry, css, a) => inst.push(new GeometryInstance({ geometry, attributes: { color: ColorGeometryInstanceAttribute.fromColor(Color.fromCssColorString(css).withAlpha(a)) } }));
  if (night) for (const l of lamps) for (const [r, a] of [[6.5, 0.16], [4.2, 0.2], [2.2, 0.24]]) add(new EllipseGeometry({ center: Cartesian3.fromDegrees(l.head[0], l.head[1]), semiMajorAxis: r, semiMinorAxis: r, granularity: 0.25 }), '#FFB53A', a);
  for (const c of cross) {
    const r = nearestRoad(c.at); if (!r || r.d > 6) continue; const b = bearingTo(r.a, r.b);
    for (let i = -2; i <= 2; i++) { const m = move(c.at, b + 90, i * 1.05), p = move(m, b, -1.3), q = move(m, b, 1.3); add(new CorridorGeometry({ positions: Cartesian3.fromDegreesArray([...p, ...q]), width: 0.5, cornerType: CornerType.MITERED }), night ? '#4FE0FF' : '#FFFFFF', night ? 0.5 : 0.42); }
  }
  if (inst.length && GroundPrimitive.isSupported(scene)) glow = ground.add(new GroundPrimitive({ geometryInstances: inst, appearance: new PerInstanceColorAppearance({ flat: true, translucent: true }), classificationType: ClassificationType.CESIUM_3D_TILE, allowPicking: false }));
}
let sigItems = [];
/* נקרא אחרי טעינת פרטים, תזוזה של כמה עשרות מטרים או שינוי שעה */
export function refreshProps(pos, night) {
  const roadHeading = p => { const r = nearestRoad(p); return r ? { r, b: bearingTo(r.a, r.b) } : { r: null, b: 0 }; };
  pools.awning.set(signList(pos, 14).map(s => { const f = [...W.pois.values()].find(p => p.id === s.id); return { ...storefront(f) }; }));
  const lamps = near('l', pos, 170, 22).map(o => { const r = nearestRoad(o.at), heading = r ? bearingTo(o.at, r.at) : 0; return { id: o.id, at: o.at, heading, head: move(o.at, heading, 1.45) }; });
  pools.lamp.set(night ? lamps : []); // ביום עמודי התאורה כבר מצולמים
  sigItems = near('s', pos, 230, 16).map(o => { const { r, b } = roadHeading(o.at); const side = r ? 4.2 : 0; return { id: o.id, node: o.at, axis: b, at: move(o.at, b + 90, side), heading: b + 180 }; });
  pools.signal.set(sigItems);
  pools.busstop.set(near('b', pos, 180, 8).map(o => { const { b } = roadHeading(o.at); return { at: o.at, heading: b }; }));
  const t = G.greenery ? parkTrees(pos) : { ficus: [], palm: [], cypress: [] }; for (const k in t) pools[k].set(t[k]);
  rebuildGlow(lamps, near('c', pos, 130, 12), night);
}
export function settleProps() { for (const p of Object.values(pools)) p.settle(); }
export function tickProps(night) {
  pools.lamp.models.forEach(m => m.show && showPart(m, 'night', night));
  pools.signal.models.forEach((m, i) => { const o = sigItems[i]; if (!o || !m.show) return; const s = signalState(o.node, o.axis, G.t); for (const k of ['red', 'yellow', 'green']) showPart(m, k, k === s); });
}
export function clearProps() { fronts.clear(); glowKey = ''; if (glow) { ground.remove(glow); glow = null; } for (const p of Object.values(pools)) p.set([]); }
export const propCounts = () => Object.fromEntries(Object.entries(pools).map(([k, p]) => [k, p.items.length]));
