/* המפה והמצלמה. Google Maps JavaScript API הוא המנוע הראשי, MapLibre הוא החלופה החופשית.
   שני המנועים חושפים את אותו ממשק קטן, ולכן שאר המשחק לא יודע מי מהם פועל. */
import { fx } from '../game/fx.js';
import { G } from '../game/state.js';
import { CONFIG, ENV, CAMERA } from '../config.js';
import { loadGoogle, onAuthFailure } from '../geo/googleMapsLoader.js';
import { store } from '../geo/cache.js';
import { clamp, damp, angDiff, move, dist, mLng, M_LAT, toast } from '../util.js';

let api = null, el = null;
export const map = () => api;
export const view = { layer: 'hybrid', follow: false, headingUp: store.get('headingUp', false), tilt: false, chase: false, chaseZoom: CAMERA.chase.zoom, held: false, zoom: CAMERA.ride, center: null, camZoom: 7, heading: 0, pitch: 0, fly: null };
/* השטח שמוסתר בכרטיסים, בפיקסלים. ה-HUD מעדכן אותו. */
export const cover = { top: 0, right: 0 };
export const mpp = (zoom, lat) => 156543.03392 * Math.cos(lat * Math.PI / 180) / 2 ** zoom;

/* ---------- Google ---------- */
const STYLES = [
  { featureType: 'poi', elementType: 'labels', stylers: [{ visibility: 'off' }] }, { featureType: 'transit', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'road.highway', elementType: 'geometry.fill', stylers: [{ color: '#ffe79a' }] }, { featureType: 'road.highway', elementType: 'geometry.stroke', stylers: [{ color: '#c9a227' }] },
];
async function createGoogle(node, { center, zoom, layer }) {
  const { Map: GMap, OverlayView } = await loadGoogle(), type = l => l === 'clean' ? 'roadmap' : 'hybrid', ll = p => ({ lng: p[0], lat: p[1] });
  const m = new GMap(node, {
    center: ll(center), zoom, mapTypeId: type(layer), disableDefaultUI: true, gestureHandling: 'greedy', clickableIcons: false, keyboardShortcuts: false, isFractionalZoomEnabled: true, backgroundColor: '#3B463C', minZoom: 2,
    ...(ENV.googleMapId ? { mapId: ENV.googleMapId, renderingType: 'VECTOR' } : { styles: STYLES }), // עיצוב בקוד פועל רק בלי Map ID
  });
  let last = { center, zoom, heading: 0, tilt: 0 }; // אחרי דחיית מפתח getCenter מחזירה undefined
  const draws = [], o = new OverlayView(); let ready; const wait = new Promise(r => { ready = r; });
  o.onAdd = () => {}; o.onRemove = () => {}; o.draw = () => { ready(); for (const f of draws) f(); }; o.setMap(m);
  let timer; await Promise.race([wait, new Promise((_, no) => { timer = setTimeout(() => no(new Error('google map timeout')), 20000); })]); clearTimeout(timer);
  const vector = () => m.getRenderingType?.() === 'VECTOR';
  return {
    kind: 'google', hasHybrid: true, canTilt: vector,
    setCamera: c => m.moveCamera({ center: ll(c.center), zoom: c.zoom, ...(vector() ? { heading: c.heading, tilt: c.tilt } : {}) }),
    getCamera: () => { const c = m.getCenter(); if (!c) return last; return last = { center: [c.lng(), c.lat()], zoom: m.getZoom(), heading: vector() ? m.getHeading() || 0 : 0, tilt: vector() ? m.getTilt() || 0 : 0 }; },
    project: p => { const q = o.getProjection()?.fromLatLngToContainerPixel(new google.maps.LatLng(p[1], p[0])); return q ? [q.x, q.y] : null; },
    setLayer: l => m.setMapTypeId(type(l)), setLabels: () => false, // השפה של Google נקבעת בטעינה
    onDraw: f => draws.push(f), onClick: f => m.addListener('click', e => { const p = [e.latLng.lng(), e.latLng.lat()], q = o.getProjection().fromLatLngToContainerPixel(e.latLng); f(p, [q.x, q.y]); }),
    resize: () => google.maps.event.trigger(m, 'resize'), destroy: () => { o.setMap(null); google.maps.event.clearInstanceListeners(m); node.replaceChildren(); },
  };
}

/* ---------- הקמה ---------- */
const WORLD = { center: [clamp(-new Date().getTimezoneOffset() / 4, -170, 170), 30] }; // הצד של העולם שבו השחקן נמצא, לפי השעון שלו
const fitZoom = (dx, dy, lat, w, h) => Math.log2(156543.03392 * Math.cos(lat * Math.PI / 180) / Math.max(dx / w, dy / h, 1e-6));
export function israelCamera() {
  return { center: WORLD.center, zoom: 3.4, heading: 0, tilt: 0 };
}
/* engine: 'google' | 'maplibre'. onDead נקראת כש-Google דוחה את המפתח. */
export async function createMap(node, engine, { onDraw, onClick, onDead }) {
  el = node; api?.destroy(); api = null; node.replaceChildren(); const start = israelCamera(), lang = store.get('labels', 'he');
  view.layer = store.get('layer', 'hybrid'); view.chase = false; if (engine === 'google') { onAuthFailure(onDead); api = await createGoogle(node, { ...start, layer: view.layer }); }
  else { view.chase = store.get('chase', true); const { createMapLibre, hasSatellite } = await import('./maplibreFallback.js'); if (!hasSatellite()) view.layer = 'clean'; api = await createMapLibre(node, { ...start, layer: view.layer, lang }); }
  Object.assign(view, { follow: false, tilt: false, center: start.center, camZoom: start.zoom, heading: 0, pitch: 0, fly: null }); api.onDraw(onDraw); api.onClick((p, px) => { if (!gesture.moved) onClick(p, px); }); api.setCamera(start); watchGestures(node); return api;
}

/* ---------- מחוות: בזמן נגיעה המצלמה לא זזה, וגרירה מפסיקה את המעקב ---------- */
const gesture = { ids: new Map(), moved: false }; let watched = null;
export const onFollowChange = { fn() {} };
export function setFollow(on) { if (view.follow === on) return; view.follow = on; if (on) { const c = api.getCamera(); Object.assign(view, { center: c.center, camZoom: c.zoom, heading: c.heading, pitch: c.tilt, fly: null }); if (c.zoom > CAMERA.min) view.zoom = clamp(c.zoom, 16, CAMERA.max); } onFollowChange.fn(); }
function watchGestures(node) {
  if (watched === node) return; watched = node; const end = e => { gesture.ids.delete(e.pointerId); view.held = gesture.ids.size > 0; };
  node.addEventListener('pointerdown', e => { if (!gesture.ids.size) gesture.moved = false; gesture.ids.set(e.pointerId, [e.clientX, e.clientY]); view.held = true; view.fly = null; if (gesture.ids.size > 1) { gesture.moved = true; setFollow(false); } }, true);
  addEventListener('pointermove', e => { const s = gesture.ids.get(e.pointerId); if (s && !gesture.moved && Math.hypot(e.clientX - s[0], e.clientY - s[1]) > 8) { gesture.moved = true; setFollow(false); } }, true);
  addEventListener('pointerup', end, true); addEventListener('pointercancel', end, true); addEventListener('blur', () => { gesture.ids.clear(); view.held = false; });
  node.addEventListener('wheel', e => { if (!view.follow) return; e.preventDefault(); e.stopPropagation(); zoomBy(-Math.sign(e.deltaY) * Math.min(0.35, Math.abs(e.deltaY) * 0.0025)); }, { capture: true, passive: false });
}
export function zoomBy(d) { if (view.follow && view.chase) view.chaseZoom = clamp(view.chaseZoom + d, 18.6, 22); else if (view.follow) view.zoom = clamp(view.zoom + d, CAMERA.min, CAMERA.max); else { const c = api.getCamera(); flyTo(c.center, { zoom: clamp(c.zoom + d, 2, CAMERA.max), ms: 220 }); } }

/* ---------- תנועת מצלמה ---------- */
const ease = t => t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
export function flyTo(center, { zoom = 16, heading = 0, tilt = 0, ms } = {}) {
  setFollow(false); const from = api.getCamera(), km = dist(from.center, center) / 1000;
  return new Promise(done => { view.fly?.done(); view.fly = { from, to: { center, zoom, heading, tilt }, t: 0, dur: (ms ?? (km > 300 && from.zoom > 9 ? 3200 : clamp(700 + km * 14, 700, 1900))) / 1000, dip: clamp(Math.min(from.zoom, zoom) - (12.5 - Math.log2(Math.max(1, km))), 0, km > 300 ? 14 : 8), done }; });
}
/* מציג את כל הנקודות בתוך החלק הפנוי של המסך */
export function fitPoints(pts, pad = { top: 130, side: 56, bottom: 60 }) {
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), lat = (y0 + y1) / 2, w = Math.max(120, el.clientWidth - cover.right - pad.side * 2), h = Math.max(120, el.clientHeight - pad.top - pad.bottom);
  const zoom = clamp(fitZoom((x1 - x0) * mLng(lat), (y1 - y0) * M_LAT, lat, w, h), 9, 17.6); return flyTo(move(move([(x0 + x1) / 2, lat], 0, (pad.top - pad.bottom) / 2 * mpp(zoom, lat)), 90, cover.right / 2 * mpp(zoom, lat)), { zoom });
}
/* מאחורי הנהג: המצלמה מסתובבת איתו, מתרחקת מעט במהירות, ומחזיקה אותו בחלק התחתון של השטח הפנוי */
function chaseCamera(dt, rider) {
  const C = CAMERA.chase, h = el.clientHeight, lat = rider.pos[1], pace = clamp(Math.abs(rider.speed) / 34, 0, 1.2); if (view.fov !== C.fov) { view.fov = C.fov; api.setFov(C.fov); }
  view.camZoom = damp(view.camZoom, (rider.close ? 22.1 : view.chaseZoom) + Math.log2(clamp(h / 620, 0.6, 1.4)) - pace * C.fast - (rider.boost > 0 ? C.boost : 0), 3, dt); view.pitch = damp(view.pitch, rider.close ? 62 : C.pitch + pace * 3, 3.5, dt); view.heading = (view.heading + angDiff(view.heading, rider.heading) * (1 - Math.exp(-4.2 * dt)) + 360) % 360;
  view.lift = damp(view.lift ?? 0, cover.top + Math.max(80, h - cover.top - 20) * C.at - h / 2, 5, dt); view.rise = damp(view.rise || 0, G.vehicle === 'drone' && !rider.close ? fx.alt : fx.alt * 0.45, 7, dt); const D = h / 2 / Math.tan(C.fov * Math.PI / 360), a = view.pitch * Math.PI / 180, m = mpp(view.camZoom, lat), px = view.lift * D / (D * Math.cos(a) + view.lift * Math.sin(a)); // מיקום על המסך ← מרחק על הקרקע
  view.center = move(move(rider.pos, view.heading, px * m), view.heading + 90, cover.right / 2 * m * (1 - px * Math.sin(a) / D)); api.setCamera({ center: view.center, zoom: view.camZoom, heading: view.heading + Math.sin(performance.now() / 23) * fx.shake * 0.5, tilt: view.pitch, rise: view.rise }); return true;
}
/* האם מציירים עכשיו תלת־ממד: לא בהצצה למסלול ולא כשהמפה התרחקה */
export const isDeep = (zoom, pitch) => view.chase && G.mode === 'ride' && pitch > 25 && zoom > 17.4;
export function setChase(on) { if (!api?.chase) return false; view.chase = on; view.tilt = view.headingUp = false; store.set('chase', on); api.chase(on); setFollow(false); setFollow(true); if (!on) view.zoom = CAMERA.ride; return true; }
/* מחזיר true אם המצלמה זזה, ואז הציור על המפה ממתין לפריים שלה */
export function updateCamera(dt, rider) {
  if (!api || view.held) return false; const f = view.fly;
  if (f) {
    f.t = Math.min(1, f.t + dt / f.dur); const k = ease(f.t), z = Math.max(2, f.from.zoom + (f.to.zoom - f.from.zoom) * k - f.dip * Math.sin(Math.PI * k)), c = [0, 1].map(i => f.from.center[i] + (f.to.center[i] - f.from.center[i]) * k);
    api.setCamera({ center: c, zoom: z, heading: (f.from.heading + angDiff(f.from.heading, f.to.heading) * k + 360) % 360, tilt: f.from.tilt + (f.to.tilt - f.from.tilt) * k }); if (f.t >= 1) { view.fly = null; f.done(); } return true;
  }
  if (!view.follow || !rider) return false;
  if (view.chase) return chaseCamera(dt, rider);
  const can = api.canTilt(), up = can && (view.headingUp || view.tilt), pace = clamp(Math.abs(rider.speed) / 34, 0, 1), before = [view.center[0], view.center[1], view.camZoom, view.heading, view.pitch];
  view.camZoom = damp(view.camZoom, view.zoom - (CAMERA.ride - CAMERA.fast) * pace, 1.5, dt); view.heading = (view.heading + angDiff(view.heading, up ? rider.heading : 0) * (1 - Math.exp(-2.6 * dt)) + 360) % 360; view.pitch = damp(view.pitch, can && view.tilt ? CAMERA.tilt : 0, 3, dt);
  // מקום הרוכב על המסך: מרכז השטח הפנוי, ובמבט ניווט נמוך יותר כדי לראות קדימה
  const h = el.clientHeight, free = Math.max(80, h - cover.top - 24), y = cover.top + free * (up ? 0.68 : 0.52), px = (y - h / 2) * (view.pitch > 5 ? 0.85 : 1), m = mpp(view.camZoom, rider.pos[1]), goal = move(move(rider.pos, view.heading, px * m), view.heading + 90, cover.right / 2 * m);
  const far = dist(view.center, goal); view.center = far > 2500 ? goal : [damp(view.center[0], goal[0], 10, dt), damp(view.center[1], goal[1], 10, dt)];
  const now = [view.center[0], view.center[1], view.camZoom, view.heading, view.pitch], still = Math.abs(now[0] - before[0]) + Math.abs(now[1] - before[1]) < 4e-8 && Math.abs(now[2] - before[2]) < 2e-4 && Math.abs(angDiff(now[3], before[3])) < 0.01 && Math.abs(now[4] - before[4]) < 0.01;
  if (still) return false; api.setCamera({ center: view.center, zoom: view.camZoom, heading: view.heading, tilt: view.pitch }); return true;
}
export function setLayer(name) { // hybrid | clean | tilt
  if (api.chase && (name === 'tilt' || name === 'clean' && !api.hasHybrid)) return setChase(name === 'tilt');
  if (name === 'tilt') { if (!api.canTilt()) { toast('ההטיה לא נתמכת במפה הזאת. ב־Google צריך Map ID וקטורי.', '', 4200); return false; } view.tilt = !view.tilt; setFollow(true); return true; }
  if (name === 'hybrid' && !api.hasHybrid) { toast('אין מקור לצילום לוויין. מגדירים אותו ב־.env.local', '', 4200); return false; }
  view.tilt = false; view.layer = name; store.set('layer', name); api.setLayer(name); return true;
}
export function toggleHeadingUp() { if (api.chase) { setChase(!view.chase); toast(view.chase ? 'מאחורי הנהג' : 'מבט מלמעלה', '', 1300); return; } if (!api.canTilt()) { toast('סיבוב המפה צריך Map ID וקטורי. הצפון נשאר למעלה.', '', 3800); return; } view.headingUp = !view.headingUp; if (!view.headingUp) view.tilt = false; store.set('headingUp', view.headingUp); toast(view.headingUp ? 'המפה מסתובבת עם הנסיעה' : 'הצפון למעלה', '', 1500); }
export const camera = () => api.getCamera();
export const resizeMap = () => api?.resize();
