/* שכבת הציור שמעל המפה: מסלול, תנועה, סיכות, הנקודה הכחולה, טבעות וגשם.
   בכל פריים מודדים ארבע נקודות דרך המפה ובונים מהן הומוגרפיה, כך שהציור צמוד גם בהטיה ובסיבוב. */
import { life } from '../game/life.js';
import { flying } from '../game/state.js';
import { COLORS, ROUTE_STYLE, TRAFFIC, VEHICLES } from '../config.js';
import { G } from '../game/state.js';
import { W } from '../geo/osmService.js';
import { R } from '../game/route.js';
import { cars, jams } from './traffic.js';
import { map, camera, mpp, isDeep } from './mapController.js';
import { iconPath } from '../ui/icons.js';
import { clamp, dist, move, lerpPt } from '../util.js';

let cv, x, w = 0, h = 0, dpr = 1, H = null, zoom = 7, tilt = 0, time = 0;
export const fresh = { drawn: false };
export function initOverlay(canvas) { cv = canvas; x = cv.getContext('2d'); resizeOverlay(); }
export function resizeOverlay() { dpr = Math.min(2, devicePixelRatio || 1); w = cv.clientWidth; h = cv.clientHeight; cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }

/* ---------- היטל ---------- */
const mx = lng => (lng + 180) / 360, my = lat => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2, toLL = (u, v) => [u * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * v))) * 180 / Math.PI];
function calibrate() {
  const api = map(); if (!api) return false; const c = api.getCamera(); zoom = c.zoom; tilt = c.tilt; const cx = mx(c.center[0]), cy = my(c.center[1]), d = 130 / (256 * 2 ** zoom);
  const q = [[-d, -d], [d, -d], [d, d], [-d, d]].map(([a, b]) => api.project(toLL(cx + a, cy + b))); if (q.some(p => !p || !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) return false;
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3, dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, den = dx1 * dy2 - dx2 * dy1; if (!den) return false;
  let g = (sx * dy2 - dx2 * sy) / den, k = (dx1 * sy - sx * dy1) / den; if (tilt < 1) g = k = 0; // בלי הטיה ההיטל ישר, ורעש עיגול לא נכנס
  H = { x0: cx - d, y0: cy - d, s: 1 / (2 * d), a: x1 - x0 + g * x1, b: x3 - x0 + k * x3, c: x0, d: y1 - y0 + g * y1, e: y3 - y0 + k * y3, f: y0, g, k }; return true;
}
function P(p) { const u = (mx(p[0]) - H.x0) * H.s, v = (my(p[1]) - H.y0) * H.s, q = H.g * u + H.k * v + 1; return q < 0.12 ? null : [(H.a * u + H.b * v + H.c) / q, (H.d * u + H.e * v + H.f) / q]; }
export const projectPoint = p => H && P(p);
const on = (p, m = 40) => p && p[0] > -m && p[0] < w + m && p[1] > -m && p[1] < h + m;
const screenAngle = (p, heading) => { const a = P(p), b = P(move(p, heading, 8)); return a && b ? Math.atan2(b[1] - a[1], b[0] - a[0]) : -Math.PI / 2; };
/* פיקסלים למטר בנקודה, אופקית */
const scaleAt = p => { const a = P(p), b = P(move(p, camera().heading + 90, 10)); return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) / 10 : 1 / mpp(zoom, p[1]); };
const squash = () => Math.cos(tilt * Math.PI / 180);

function trace(pts) { x.beginPath(); let last = null; for (const p of pts) { const q = P(p); if (!q) { last = null; continue; } if (last && !(on(q, 300) || on(last, 300)) && ((q[0] < 0 && last[0] < 0) || (q[0] > w && last[0] > w) || (q[1] < 0 && last[1] < 0) || (q[1] > h && last[1] > h))) { last = q; x.moveTo(q[0], q[1]); continue; } if (last) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); last = q; } }
const stroke = (color, width, alpha = 1) => { x.globalAlpha = alpha; x.strokeStyle = color; x.lineWidth = width; x.stroke(); x.globalAlpha = 1; };

/* ---------- מסלול ---------- */
function drawRoute() {
  if (!R.coords) return; const i = R.i, here = R.at || R.coords[0], k = clamp((zoom - 11) / 6, 0.5, 1); x.lineCap = x.lineJoin = 'round';
  for (const l of R.later || []) { trace(l); stroke('#FFFFFF', ROUTE_STYLE.casing * 0.72 * k, 0.75); stroke('#6FB9CC', ROUTE_STYLE.width * 0.62 * k, 0.9); }
  if (R.s > 2) { trace([...R.coords.slice(0, i), here]); stroke('#FFFFFF', ROUTE_STYLE.casing * 0.7 * k, 0.35); stroke(COLORS.routeDone, ROUTE_STYLE.width * 0.7 * k, 0.6); }
  const ahead = [here, ...R.coords.slice(i)]; trace(ahead); x.save(); x.shadowColor = 'rgba(0,194,232,.55)'; x.shadowBlur = 12 * k; stroke(COLORS.routeCasing, ROUTE_STYLE.casing * k); x.restore(); stroke(COLORS.route, ROUTE_STYLE.width * k);
  if (zoom < 14) return;
  // חיצים נעים לכיוון היעד
  let off = (time * ROUTE_STYLE.chevronSpeed) % ROUTE_STYLE.chevronGap, a = P(ahead[0]), n = 0; x.lineWidth = 2.2 * k; x.strokeStyle = '#FFFFFF';
  for (let j = 1; j < ahead.length && n < 90; j++) {
    const b = P(ahead[j]); if (!a || !b) { a = b; continue; } const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > 0.01) { const ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l; for (; off < l; off += ROUTE_STYLE.chevronGap) { const cx = a[0] + ux * off, cy = a[1] + uy * off; if (!on([cx, cy], 10)) continue; const s = 3.4 * k; x.beginPath(); x.moveTo(cx - ux * s - uy * s, cy - uy * s + ux * s); x.lineTo(cx + ux * s * 0.5, cy + uy * s * 0.5); x.lineTo(cx - ux * s + uy * s, cy - uy * s - ux * s); x.stroke(); n++; } off -= l; } a = b;
  }
}

/* ---------- פקקים ותנועה ---------- */
function drawJams() {
  if (zoom < 13.5 || G.mode === 'pick') return; x.lineCap = 'butt'; x.setLineDash([9, 7]); const near = 45 / 2 ** (zoom - 17) * 40;
  for (const [id, level] of jams) { const r = W.roads.get(id); if (!r || dist(r.mid, G.pos) - r.rad > near) continue; trace(r.pts); stroke(COLORS.jam[level], clamp(zoom - 12.5, 1.5, 4.5), 0.75); } x.setLineDash([]);
}
function drawTraffic() {
  if (zoom < TRAFFIC.minZoom) return; const fade = clamp((zoom - TRAFFIC.minZoom) / 0.6, 0, 1), sq = squash();
  for (const c of cars) {
    if (!c.live) continue; const p = P(c.show); if (!on(p, 20)) continue; const s = scaleAt(c.show) * 1.25, l = Math.max(8, c.size[0] * s), b = Math.max(4, c.size[1] * s); x.save(); x.translate(p[0], p[1]); x.scale(1, 0.4 + sq * 0.6); x.rotate(screenAngle(c.show, c.heading)); x.globalAlpha = fade * clamp(c.age * 2, 0, 0.94);
    x.fillStyle = 'rgba(0,0,0,.28)'; pill(-l / 2 + 1, -b / 2 + 1.5, l, b, b * 0.36); x.fill(); x.fillStyle = c.color; pill(-l / 2, -b / 2, l, b, b * 0.36); x.fill(); x.fillStyle = 'rgba(25,35,45,.55)'; if (c.kind === 'bus') { pill(l * 0.36, -b * 0.36, l * 0.08, b * 0.72, 1); x.fill(); } else { pill(l * 0.08, -b * 0.36, l * 0.15, b * 0.72, 1); x.fill(); pill(-l * 0.32, -b * 0.34, l * 0.1, b * 0.68, 1); x.fill(); }
    if (c.brake) { x.fillStyle = '#FF3B30'; const r = Math.max(1, b * 0.17); x.beginPath(); x.arc(-l / 2 + 0.6, -b * 0.3, r, 0, 7); x.arc(-l / 2 + 0.6, b * 0.3, r, 0, 7); x.fill(); } x.restore();
  }
}
function pill(a, b, c, d, r) { x.beginPath(); x.roundRect(a, b, c, d, r); }

/* ---------- סיכות ---------- */
const CAFE = new Set(['cafe', 'ice_cream', 'bakery', 'pastry', 'confectionery']), SHOP = new Set(['supermarket', 'convenience', 'greengrocer', 'butcher', 'kiosk', 'deli']);
export const pinType = p => p.pin || (SHOP.has(p.kind) ? 'shop' : CAFE.has(p.kind) ? 'cafe' : 'food');
export const pins = { list: [], shown: [], filter: new Set(['food', 'cafe', 'shop', 'station', 'park']), hot: false, spots: [] };
export function refreshPins(business) {
  pins.list = [...business.map(p => ({ id: p.id, at: p.at, type: pinType(p), name: p.name, kind: p.kind, src: p.src })), ...[...W.stations.values()].map(s => ({ id: s.id, at: s.at, type: s.fuel ? 'fuel' : 'charge', name: s.name || (s.fuel ? 'תחנת דלק' : 'עמדת טעינה') })), ...[...W.greens.values()].map(g => ({ id: g.id, at: g.at, type: 'park', name: g.name }))];
  const cells = new Map(), C = 0.0026; for (const p of business) { const k = `${Math.floor(p.at[0] / C)},${Math.floor(p.at[1] / C)}`; let c = cells.get(k); if (!c) cells.set(k, c = { n: 0, x: 0, y: 0 }); c.n++; c.x += p.at[0]; c.y += p.at[1]; } // אזור חם: ריכוז אמיתי של עסקים
  pins.spots = [...cells.values()].filter(c => c.n > 2).sort((a, b) => b.n - a.n).slice(0, 8).map(c => ({ at: [c.x / c.n, c.y / c.n], n: c.n }));
}
const allowed = t => pins.filter.has(t === 'fuel' || t === 'charge' ? 'station' : t);
function pin(p, color, icon, r, alpha = 1) {
  x.save(); x.globalAlpha = alpha; x.translate(p[0], p[1]); x.shadowColor = 'rgba(10,20,30,.42)'; x.shadowBlur = 5; x.shadowOffsetY = 2; x.fillStyle = '#FFFFFF'; x.beginPath(); x.arc(0, 0, r, 0, 7); x.fill(); x.shadowColor = 'transparent';
  x.fillStyle = color; x.beginPath(); x.arc(0, 0, r - r * 0.15, 0, 7); x.fill(); const g = x.createLinearGradient(0, -r, 0, r * 0.3); g.addColorStop(0, 'rgba(255,255,255,.34)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, r - r * 0.15, 0, 7); x.fill();
  const s = r * 1.12 / 24; x.scale(s, s); x.translate(-12, -12); x.strokeStyle = '#FFFFFF'; x.lineWidth = 2.5; x.lineCap = x.lineJoin = 'round'; x.stroke(iconPath(icon)); x.restore();
}
function drawPins(deep) {
  pins.shown = []; if (pins.hot) for (const s of pins.spots) { const p = P(s.at); if (!on(p, 160)) continue; const r = clamp(170 * scaleAt(s.at), 26, 240) * (0.94 + 0.06 * Math.sin(time * 2)), g = x.createRadialGradient(p[0], p[1], 0, p[0], p[1], r); g.addColorStop(0, `rgba(255,110,40,${clamp(0.28 + s.n * 0.02, 0, 0.55)})`); g.addColorStop(1, 'rgba(255,110,40,0)'); x.fillStyle = g; x.beginPath(); x.arc(p[0], p[1], r, 0, 7); x.fill(); }
  if (zoom < 13.8) return; const taken = new Set(), cell = zoom > 17 ? 38 : 46, busy = !!G.active, r = clamp(8 + (zoom - 14) * 1.5, 8, 13.5); const stops = busy ? new Set(G.active.stops.map(s => s.id)) : null, me = P(G.pos);
  for (const o of pins.list) {
    if (!allowed(o.type) || stops?.has(o.id)) continue; const far = deep ? dist(o.at, G.pos) : 0; if (far > 260) continue; const p = P(o.at); if (deep && p && me && Math.abs(p[0] - me[0]) < 46 && p[1] > me[1] - 100) continue; if (!on(p, 10) || (me && G.mode === 'ride' && Math.hypot(p[0] - me[0], p[1] - me[1]) < 30)) continue; const k = `${Math.floor(p[0] / cell)},${Math.floor(p[1] / cell)}`; if (taken.has(k) || pins.shown.length > 70) continue; taken.add(k); pin(p, COLORS.pin[o.type], o.type, deep ? clamp(16 - far * 0.035, 7, 14) : r, busy ? 0.72 : 1); pins.shown.push({ o, p });
  }
}
export const hitPin = px => pins.shown.map(s => ({ ...s, d: Math.hypot(s.p[0] - px[0], s.p[1] - px[1]) })).filter(s => s.d < 22).sort((a, b) => a.d - b.d)[0]?.o || null;

function ring(p, color, r, a) { x.save(); x.translate(p[0], p[1]); x.scale(1, squash()); x.beginPath(); x.arc(0, 0, r, 0, 7); x.globalAlpha = a; x.strokeStyle = color; x.lineWidth = 3; x.stroke(); x.globalAlpha = a * 0.22; x.fillStyle = color; x.fill(); x.restore(); }
function tag(p, text, dark) {
  x.save(); x.font = '600 13px Rubik, sans-serif'; x.direction = 'rtl'; x.textAlign = 'center'; x.textBaseline = 'middle'; const tw = Math.min(220, x.measureText(text).width) + 20, left = clamp(p[0] - tw / 2, 6, w - tw - 6), y = p[1]; x.shadowColor = 'rgba(10,20,30,.3)'; x.shadowBlur = 8; x.shadowOffsetY = 2;
  x.fillStyle = dark ? COLORS.ink : '#FFFFFF'; pill(left, y - 15, tw, 30, 15); x.fill(); x.beginPath(); x.moveTo(p[0] - 6, y + 14); x.lineTo(p[0], y + 21); x.lineTo(p[0] + 6, y + 14); x.fill(); x.shadowColor = 'transparent'; x.fillStyle = dark ? '#FFFFFF' : COLORS.ink; x.fillText(text, left + tw / 2, y + 1, 220); x.restore();
}
function drawStops(deep) {
  const o = G.active, list = o ? o.stops : G.offer?.show ? G.offer.stops : null; if (!list) return;
  list.forEach((s, i) => {
    if (o && i < o.at) return; const now = !o || i === o.at, p = P(s.at); if (!on(p, 200)) return; const pick = s.type === 'pickup', color = pick ? COLORS.pin[pinType(s)] : COLORS.drop, t = time * 0.6 + i * 0.3;
    if (now && !deep) { for (let k = 0; k < 2; k++) { const f = (t + k * 0.5) % 1; ring(p, pick ? color : COLORS.drop, 18 + f * 24, (1 - f) * 0.7); } if (o && (o.phase === 'at_pickup' || o.phase === 'deliver')) { const m = scaleAt(s.at) * 45; for (let k = 0; k < 3; k++) { const f = (time * 0.45 + k / 3) % 1; ring(p, k % 2 ? COLORS.brand : COLORS.drop, Math.max(30, m * f), (1 - f) * 0.85); } } }
    pin(p, color, pick ? pinType(s) : 'home', now ? 19 : 13); if (now) tag([p[0], p[1] - 44], o && G.near120 && !pick ? s.bubble : pick ? s.name : s.label, pick || !G.near120);
  });
}

/* ---------- הרוכב ---------- */
const wake = [];
export function tickWake(dt) { for (const p of wake) p.life -= dt * 1.9; while (wake.length && wake[0].life <= 0) wake.shift(); if (G.boost > 0 && G.speed > 3) { const b = wake[wake.length - 1]; if (!b || dist(b.at, G.pos) > 1.4) wake.push({ at: [...G.pos], life: 1 }); } }
function silhouette(kind, lean) { // מבט מלמעלה, חזית לכיוון ימין
  const L = ['moped', 'sport', 'tuktuk'].includes(kind) ? 23 : 21; x.lineCap = 'round'; x.strokeStyle = '#17202A'; x.lineWidth = kind === 'moped' ? 4.6 : 2.6; x.beginPath(); x.moveTo(-L / 2, 0); x.lineTo(L / 2, 0); x.stroke(); x.lineWidth = 2; x.beginPath(); x.moveTo(L * 0.3, -5.5); x.lineTo(L * 0.3, 5.5); x.stroke(); x.translate(0, lean * 3);
  x.fillStyle = '#FFFFFF'; pill(-3.5, -5.5, 8, 11, 4); x.fill(); x.fillStyle = COLORS.brand; pill(-10.5, -5, 8.5, 10, 2.2); x.fill(); x.strokeStyle = '#FFFFFF'; x.lineWidth = 1.2; x.stroke(); x.fillStyle = '#17202A'; x.beginPath(); x.arc(2.6, 0, 3.7, 0, 7); x.fill();
}
/* במבט מלמעלה: רמפות והשליח היריב */
function drawExtras() {
  if (G.mode !== 'ride') return; x.fillStyle = '#FF8A1F'; x.strokeStyle = '#FFFFFF'; x.lineWidth = 1.5; if (zoom > 16.4 && !flying()) for (const r of life.ramps) { const p = P(r.at); if (!on(p, 20)) continue; x.save(); x.translate(p[0], p[1]); x.rotate(screenAngle(r.at, r.dir)); x.beginPath(); x.moveTo(8, 0); x.lineTo(-6, -6); x.lineTo(-3, 0); x.lineTo(-6, 6); x.closePath(); x.fill(); x.stroke(); x.restore(); }
  const r = G.active?.rival; if (!r?.go || r.done) return; const p = P(alongLine(r.coords, r.cum, r.s).at); if (!on(p, 20)) return; x.fillStyle = '#E5383B'; x.lineWidth = 3; x.beginPath(); x.arc(p[0], p[1], 10, 0, 7); x.fill(); x.stroke();
}
function drawRider() {
  if (G.mode !== 'ride' && G.mode !== 'loading') return; const p = P(G.pos); if (!on(p, 90)) return; const a = screenAngle(G.pos, G.heading), pace = clamp(Math.abs(G.speed) / 12, 0, 1), boost = G.boost > 0, color = boost ? COLORS.boost : VEHICLES[G.vehicle].color, sq = squash();
  for (const s of wake) { const q = P(s.at); if (!q) continue; x.globalAlpha = s.life * 0.4; x.fillStyle = COLORS.boost; x.beginPath(); x.arc(q[0], q[1], 4 + s.life * 8, 0, 7); x.fill(); } x.globalAlpha = 1;
  if (G.horn > 0) ring(p, COLORS.boost, 20 + (1 - G.horn) * 60, G.horn * 0.8);
  x.save(); x.translate(p[0], p[1]); x.scale(1, sq); x.rotate(a); const len = 78 + pace * 26, half = 0.52 - pace * 0.1, g = x.createRadialGradient(0, 0, 8, 0, 0, len); g.addColorStop(0, `${color}B8`); g.addColorStop(0.55, `${color}55`); g.addColorStop(1, `${color}00`); x.fillStyle = g; x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, len, -half, half); x.closePath(); x.fill(); x.restore();
  const bounce = Math.sin(time * 13) * pace * 0.6, r = 18; x.save(); x.translate(p[0], p[1] + bounce); x.shadowColor = 'rgba(8,20,40,.45)'; x.shadowBlur = 9; x.shadowOffsetY = 3; x.fillStyle = '#FFFFFF'; x.beginPath(); x.arc(0, 0, r, 0, 7); x.fill(); x.shadowColor = 'transparent'; x.fillStyle = color; x.beginPath(); x.arc(0, 0, r - 3.5, 0, 7); x.fill();
  x.rotate(a + G.lean * 0.25); silhouette(G.vehicle, G.lean); x.restore();
}

/* ---------- גשם ---------- */
const drops = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), v: 0.8 + Math.random() * 0.6 }));
function drawRain() { if (G.event?.kind !== 'rain' || G.mode !== 'ride') return; x.strokeStyle = 'rgba(225,240,255,.5)'; x.lineWidth = 1.2; x.beginPath(); for (const d of drops) { const y = ((d.y + time * d.v) % 1) * (h + 40) - 20, q = d.x * w - y * 0.12; x.moveTo(q, y); x.lineTo(q - 2.2, y + 15 * d.v); } x.stroke(); x.fillStyle = 'rgba(30,50,80,.1)'; x.fillRect(0, 0, w, h); }

export function drawOverlay() {
  if (!cv || !w) return; time = performance.now() / 1000; fresh.drawn = true; x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, w, h); if (!calibrate()) return;
  x.save(); x.beginPath(); x.rect(0, 0, w, h - 24); x.clip(); // 24 הפיקסלים התחתונים שמורים ללוגו ולקרדיטים של המפה
  const deep = isDeep(zoom, tilt); if (!deep) { drawJams(); drawRoute(); drawTraffic(); } if (!G.walk) { drawPins(deep); drawStops(deep); } if (!deep) { drawExtras(); drawRider(); } drawRain(); x.restore();
}
/* נקודה לאורך קו, לשימוש בציור ובנהיגה האוטומטית */
export const alongLine = (coords, cum, s) => { let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const l = cum[i] - cum[i - 1]; return { at: lerpPt(coords[i - 1], coords[i], l ? clamp((s - cum[i - 1]) / l, 0, 1) : 0), i }; };
