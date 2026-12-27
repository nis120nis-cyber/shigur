import { GroundPolylinePrimitive, GroundPolylineGeometry, GeometryInstance, PolylineMaterialAppearance, Material, Color, Cartesian3, ClassificationType } from 'cesium';
import { W, projectSeg } from '../geo/osmService.js';
import { heightAt } from '../cesium/heightSampler.js';
import { makeModel, place } from './modelFactory.js';
import { storefront } from './streetProps.js';
import { jams } from './trafficAi.js';
import { dist, bearingTo, lerpPt } from '../util.js';

let scene, ground, col, line = null, jamLine = null, jamKey = '', chev = [], marks = {}, target = null, supported = false;
export const route = { coords: [], cum: [0], at: 0, s: 0, left: 0 };
export async function initRoute(s, collection, groundCollection) {
  scene = s; col = collection; ground = groundCollection; supported = GroundPolylinePrimitive.isSupported(scene);
  if (supported) await GroundPolylinePrimitive.initializeTerrainHeights();
  for (const k of ['pillarPickup', 'pillarDrop', 'ringPickup', 'ringDrop', 'arch']) marks[k] = await makeModel(col, k);
  for (let i = 0; i < 14; i++) chev.push({ m: await makeModel(col, 'chevron'), n: -1, p: null, h: 0, b: 0 });
}
const drape = (paths, css, outline, width) => {
  const inst = paths.filter(p => p.length > 1).map(p => new GeometryInstance({ geometry: new GroundPolylineGeometry({ positions: p.map(q => Cartesian3.fromDegrees(q[0], q[1])), width, granularity: 20 }) }));
  if (!inst.length || !supported) return null;
  return ground.add(new GroundPolylinePrimitive({ geometryInstances: inst, classificationType: ClassificationType.CESIUM_3D_TILE, allowPicking: false, appearance: new PolylineMaterialAppearance({ material: Material.fromType('PolylineOutline', { color: Color.fromCssColorString(css).withAlpha(0.78), outlineColor: Color.fromCssColorString(outline).withAlpha(0.8), outlineWidth: 3 }) }) }));
};
const clean = c => c.filter((p, i) => !i || dist(p, c[i - 1]) > 0.4);
/* leg: { coords } או null. stop: היעד. */
export function setRoute(coords, stop) {
  if (line) { ground.remove(line); line = null; }
  route.coords = clean(coords || []); route.cum = [0]; route.at = 0; route.s = 0; target = stop;
  for (let i = 1; i < route.coords.length; i++) route.cum.push(route.cum[i - 1] + dist(route.coords[i - 1], route.coords[i]));
  route.left = route.cum[route.cum.length - 1] || 0; for (const c of chev) c.n = -1;
  if (route.coords.length > 1) line = drape([route.coords], '#00D2F5', '#054E60', 13);
}
/* התקדמות לאורך המסלול: חיפוש מקומי קדימה, ומלא אם התרחקנו */
export function trackRoute(pos) {
  const c = route.coords; if (c.length < 2) return;
  const scan = (a, b) => { let best = null; for (let i = Math.max(1, a); i < Math.min(c.length, b); i++) { const q = projectSeg(pos, c[i - 1], c[i]); if (!best || q.d < best.d) best = { ...q, i }; } return best; };
  let b = scan(route.at - 1, route.at + 14); if (!b || b.d > 45) b = scan(1, c.length);
  route.at = b.i; route.s = route.cum[b.i - 1] + (route.cum[b.i] - route.cum[b.i - 1]) * b.t; route.off = b.d; route.left = route.cum[c.length - 1] - route.s + (b.d > 15 ? b.d : 0);
}
function pointAt(s) { let i = 1; while (i < route.cum.length - 1 && route.cum[i] < s) i++; const a = route.coords[i - 1], b = route.coords[i], l = route.cum[i] - route.cum[i - 1] || 1; return { p: lerpPt(a, b, Math.min(1, (s - route.cum[i - 1]) / l)), b: bearingTo(a, b) }; }
export function refreshJamLines(pos) {
  const near = [...jams.keys()].map(id => W.roads.get(id)).filter(r => r && dist(r.mid, pos) - r.rad < 450).slice(0, 14), key = near.map(r => r.id).join(); if (key === jamKey) return; jamKey = key;
  if (jamLine) { ground.remove(jamLine); jamLine = null; }
  if (near.length) jamLine = drape(near.map(r => clean(r.pts)), '#FF7A1A', '#7A2A00', 8);
}
export function updateRouteVisuals(t) {
  const GAP = 13, on = route.coords.length > 1, total = route.cum[route.cum.length - 1] || 0, first = Math.ceil((route.s + 7) / GAP);
  chev.forEach((c, i) => {
    // חץ לכל מקום קבוע במסלול. החצים ממוחזרים קדימה, והגובה נשמר עד הקפיצה הבאה.
    const n = first + ((i - first) % chev.length + chev.length) % chev.length, s = n * GAP; c.m.show = on && s < total - 4; if (!c.m.show) { c.n = -1; return; }
    if (c.n !== n || t > c.again) { const q = pointAt(s); Object.assign(c, { n, p: q.p, b: q.b, h: heightAt(q.p), again: t + 1.5 }); }
    const wave = Math.max(0, Math.sin(t * 5 - (s - route.s) * 0.16)); place(c.m, c.p, c.h + 0.95 + wave * 0.28, c.b, 0.5, 0, 0.9 + wave * 0.3);
  });
  const pickup = target?.type === 'pickup'; for (const [k, on2] of [['pillarPickup', pickup], ['ringPickup', pickup], ['arch', pickup], ['pillarDrop', target && !pickup], ['ringDrop', target && !pickup]]) marks[k].show = !!on2;
  if (!target) return;
  const base = target.snap, h = target.h ?? heightAt(base), k = pickup ? 'Pickup' : 'Drop', pulse = (t * 0.7) % 1;
  place(marks[`pillar${k}`], base, h, 0, 0, 0, 1 + Math.sin(t * 2.4) * 0.12); place(marks[`ring${k}`], base, h + 0.35, 0, 0, 0, 2.5 + pulse * 6);
  if (pickup) { const f = target.front ??= storefront(target); place(marks.arch, f.at, heightAt(f.at, h), f.heading); }
}
export const setTargetHeight = (stop, h) => { if (!Number.isNaN(h)) stop.h = h; };
export function clearRoute() { setRoute([], null); jamKey = ''; if (jamLine) { ground.remove(jamLine); jamLine = null; } for (const c of chev) c.m.show = false; for (const m of Object.values(marks)) m.show = false; }
