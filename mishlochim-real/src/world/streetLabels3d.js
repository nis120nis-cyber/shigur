import { LabelCollection, Label, LabelStyle, Color, Cartesian2, Cartesian3, HorizontalOrigin, VerticalOrigin, NearFarScalar, DistanceDisplayCondition } from 'cesium';
import { W, alongRoad, heStreet } from '../geo/osmService.js';
import { heightAt, roadHeight } from '../cesium/heightSampler.js';
import { dist } from '../util.js';

Label.enableRightToLeftDetection = true; // סדר נכון לעברית, גם כשיש מספרים בשם
const FONT = '600 26px Rubik, Heebo, Arial, sans-serif', PILL = Color.fromCssColorString('#141920').withAlpha(0.74);
let col, night = false, used = new Map();
export function initLabels(scene) { col = scene.primitives.add(new LabelCollection({ scene })); return col; }
const DAY_TXT = Color.WHITE, NIGHT_TXT = Color.fromCssColorString('#FFD23F'), CYAN = Color.fromCssColorString('#5FE3FA');

function put(key, text, p, h, o = {}) {
  let l = used.get(key);
  if (!l) {
    l = col.add({ text, font: FONT, style: LabelStyle.FILL, showBackground: true, backgroundColor: o.bg || PILL, backgroundPadding: new Cartesian2(14, 8), horizontalOrigin: HorizontalOrigin.CENTER, verticalOrigin: VerticalOrigin.BOTTOM,
      scale: o.scale || 0.62, scaleByDistance: new NearFarScalar(15, 1.15, 260, 0.62), translucencyByDistance: new NearFarScalar((o.far || 300) * 0.7, 1, o.far || 300, 0), distanceDisplayCondition: new DistanceDisplayCondition(4, o.far || 300) });
    if (o.top) l.disableDepthTestDistance = Number.POSITIVE_INFINITY;
    used.set(key, l);
  }
  l.position = Cartesian3.fromDegrees(p[0], p[1], h); l.fillColor = o.fill || (night ? NIGHT_TXT : DAY_TXT); l.keep = true; return l;
}
/* signs: [{ id, name, at, h }] שלטי עסקים. stop: היעד הפעיל. */
export function refreshLabels(pos, isNight, signs = [], stop = null) {
  if (!col) return; night = isNight; for (const l of used.values()) l.keep = false;
  const spots = [];
  for (const r of W.roads.values()) {
    if (['service', 'track'].includes(r.cls) || dist(r.mid, pos) - r.rad > 300) continue;
    const n = Math.max(1, Math.round(r.len / 170));
    for (let i = 0; i < n; i++) { const s = r.len * (i + 0.5) / n, at = alongRoad(r, s).at, d = dist(at, pos); if (d < 300) spots.push({ d, at, r, s, key: `r${r.id}:${i}` }); }
  }
  spots.sort((a, b) => a.d - b.d); const taken = [];
  for (const o of spots) {
    if (taken.length >= 28) break;
    if (taken.some(t => t.r.name === o.r.name ? dist(t.at, o.at) < 95 : dist(t.at, o.at) < 16)) continue;
    const h = roadHeight(o.r, o.s); if (Number.isNaN(h)) continue; taken.push(o); put(o.key, heStreet(o.r.name), o.at, h + 5.2);
  }
  for (const s of signs) put(`p${s.id}`, s.name, s.at, s.h + 3.5, { far: 110, scale: 0.5, fill: night ? CYAN : undefined, bg: Color.fromCssColorString('#0B4F60').withAlpha(0.82) });
  if (stop) put(`s${stop.key}`, stop.text, stop.at, heightAt(stop.at) + 7.5, { far: 5000, scale: 0.78, top: true, fill: Color.fromCssColorString('#141920'), bg: Color.fromCssColorString(stop.pickup ? '#00C2E8' : '#19E08A').withAlpha(0.95) });
  for (const [k, l] of used) if (!l.keep) { col.remove(l); used.delete(k); }
}
export const labelTexts = () => [...used.values()].map(l => l.text);
export function clearLabels() { col?.removeAll(); used.clear(); }
