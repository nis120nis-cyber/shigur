import { Cartesian3, Math as CMath, Ellipsoid } from 'cesium';
import { CONFIG, VIEWS } from '../config.js';
import { W, nearestRoad, townAt, streamWorld, heStreet } from '../geo/osmService.js';
import { osrmNearest } from '../geo/routingService.js';
import { H, pumpHeights, updateRider, roadHeight, surfaceAt } from '../cesium/heightSampler.js';
import { moveRider, clearance, rebuildCollision } from '../cesium/collisionSystem.js';
import { setFov } from '../cesium/viewerSetup.js';
import { makeModel, place, spin, showPart } from '../world/modelFactory.js';
import { updateTraffic, hitCar, refreshJams, refreshSignals, jams } from '../world/trafficAi.js';
import { refreshProps, tickProps, settleProps, signList } from '../world/streetProps.js';
import { refreshLabels } from '../world/streetLabels3d.js';
import { route, trackRoute, updateRouteVisuals, refreshJamLines } from '../world/routeVisuals.js';
import { updateFx, drawOverlay } from '../world/atmosphereAndFx.js';
import { $, clamp, damp, dist, move, angDiff, inBox, toast } from '../util.js';
import { G, veh, raining } from './state.js';
import { hooks, tickOrders, tickEvents, stopLabel } from './orders.js';
import { sfx } from './audio.js';
import { hud, drawRadar } from '../ui/hud.js';

/* ---------- קלט ---------- */
export const keys = { gas: 0, brake: 0, left: 0, right: 0 };
const MAP = { KeyW: 'gas', ArrowUp: 'gas', KeyS: 'brake', ArrowDown: 'brake', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' };
export const releaseKeys = () => { for (const k in keys) keys[k] = 0; document.querySelectorAll('#touch .on').forEach(b => b.classList.remove('on')); };
export const door = { code: '', typed: '', open: false, t: 0 };
export function boost() { if (G.mode !== 'ride' || door.open || G.boostCd > 0) return; G.boost = 1.9; G.boostCd = 6; sfx.horn(G.vehicle === 'moped'); }
/* actions: פעולות לפי קוד מקש, doorKey: ספרה באינטרקום */
export function initInput(actions, doorKey) {
  addEventListener('keydown', e => {
    sfx.wake(); if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (door.open) { const d = /^(?:Digit|Numpad)([1-9])$/.exec(e.code); if (d && !e.repeat) { doorKey(d[1]); e.preventDefault(); } return; }
    if (!$('help').hidden) { if (e.code === 'Escape') actions.closeHelp(); return; }
    if (G.mode !== 'ride') return;
    if (MAP[e.code]) { keys[MAP[e.code]] = 1; e.preventDefault(); }
    else if (e.code === 'Space') { if (!e.repeat) boost(); e.preventDefault(); }
    else if (!e.repeat) actions[e.code]?.();
  });
  addEventListener('keyup', e => { if (MAP[e.code]) keys[MAP[e.code]] = 0; });
  addEventListener('blur', releaseKeys); addEventListener('pointerdown', () => sfx.wake());
  document.addEventListener('visibilitychange', () => { if (document.hidden) { releaseKeys(); sfx.ambient(false, false, 0, false); } });
  if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
  addEventListener('touchstart', () => document.body.classList.add('touch'), { once: true, passive: true });
  for (const [id, k] of [['tL', 'left'], ['tR', 'right'], ['tGas', 'gas'], ['tBrake', 'brake'], ['tBoost', '']]) {
    const b = $(id), off = () => { b.classList.remove('on'); if (k) keys[k] = 0; };
    b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { /* מגע שכבר נגמר */ } b.classList.add('on'); if (k) keys[k] = 1; else boost(); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, off); b.addEventListener('contextmenu', e => e.preventDefault());
  }
}

/* ---------- רוכב ---------- */
let viewer, col, avatar = null, avatarKind = '', roll = 0, pitch = 0, bumpT = 0, phase = 0;
export function initLoop(v, collection) { viewer = v; col = collection; }
export async function loadAvatar() {
  if (avatarKind === G.vehicle) return; avatarKind = G.vehicle; const kind = avatarKind, m = await makeModel(col, kind);
  if (kind !== avatarKind) { col.remove(m); return; } if (avatar) col.remove(avatar); avatar = m;
}
function physics(dt) {
  const v = veh(), wet = raining(); G.boost = Math.max(0, G.boost - dt); G.boostCd = Math.max(0, G.boostCd - dt);
  let top = v.max * (G.boost > 0 ? 1.42 : 1) * (G.jam ? 1 - (1 - v.jam) * (G.jam === 2 ? 1.2 : 0.75) : 1); if (G.energy <= 0) top = Math.min(top, 3.8);
  const gas = keys.gas || G.boost > 0, was = G.speed;
  if (gas && G.speed < top) G.speed = Math.min(top, G.speed + v.acc * (G.boost > 0 ? 2 : 1) * (1 - Math.max(0, G.speed) / top * 0.55) * dt); else if (G.speed > top) G.speed = Math.max(top, G.speed - 9 * dt);
  if (keys.brake) G.speed = G.speed > 0 ? Math.max(0, G.speed - (wet ? 11 : 15) * dt) : Math.max(-3, G.speed - 4 * dt); else if (!gas) G.speed -= Math.sign(G.speed) * Math.min(Math.abs(G.speed), (1.8 + Math.abs(G.speed) * 0.16) * dt);
  G.acc = damp(G.acc, (G.speed - was) / Math.max(dt, 1e-3), 6, dt); G.steer = damp(G.steer, keys.right - keys.left, 7, dt);
  const pace = Math.abs(G.speed), grip = Math.min(1, pace / 4) * (1 - 0.42 * Math.min(1, pace / 20)) * (wet ? 0.86 : 1);
  G.heading = (G.heading + G.steer * v.turn * grip * Math.sign(G.speed || 1) * dt + 360) % 360; G.lean = damp(G.lean, G.steer * Math.min(1, pace / 9) * 0.46, 8, dt);
  const m = G.speed * dt; bumpT -= dt;
  if (Math.abs(m) > 1e-4) {
    const r = moveRider(G.pos, G.heading, m); G.pos = r.pos; G.dist += Math.abs(m); G.energy = Math.max(0, G.energy - Math.abs(m) / v.range * 100 * (G.boost > 0 ? 2 : 1));
    if (r.hit > 0.15) { if (r.hit > 0.4 && pace > 3 && bumpT <= 0) { sfx.bump(); G.shake = Math.min(1, pace / 14); bumpT = 0.7; G.bumps = (G.bumps || 0) + 1; } G.speed *= Math.exp(-(r.hit * 7) * dt); if (r.hit > 0.75) G.speed = clamp(G.speed, -1.2, 2.4); }
    const car = hitCar(G.pos); if (car && bumpT <= 0) { G.speed = -Math.sign(G.speed || 1) * Math.min(3, pace * 0.3); G.shake = Math.min(1, pace / 12); G.boost = 0; bumpT = 1; sfx.bump(); if (pace > 5) { if (G.active?.picked) G.active.warmth -= 3; toast('זהירות, רכב', 'bad', 1500); } }
  }
  if (!inBox(G.pos)) { G.pos = [clamp(G.pos[0], CONFIG.BBOX[0], CONFIG.BBOX[2]), clamp(G.pos[1], CONFIG.BBOX[1], CONFIG.BBOX[3])]; G.speed = 0; }
}
function drawRider(dt, h, night) {
  if (!avatar) return; const pace = Math.abs(G.speed); phase += G.speed * dt; let slope = 0;
  if (G.near && G.near.d < 9) { const dir = Math.abs(angDiff(G.heading, Math.atan2((G.near.b[0] - G.near.a[0]) * Math.cos(G.pos[1] * Math.PI / 180), G.near.b[1] - G.near.a[1]) * 180 / Math.PI)) < 90 ? 1 : -1, a = roadHeight(G.near.road, G.near.s - dir * 4), b = roadHeight(G.near.road, G.near.s + dir * 4); if (!Number.isNaN(a) && !Number.isNaN(b)) slope = clamp(Math.atan2(b - a, 8), -0.2, 0.2); }
  pitch = damp(pitch, slope + clamp(G.acc * 0.012, -0.09, 0.1), 6, dt); roll = G.lean; avatar.show = H.ready && G.mode !== 'pick' && G.mode !== 'loading';
  place(avatar, G.pos, h + 0.04 + Math.sin(phase * 1.7) * 0.018 * Math.min(1, pace / 5), G.heading, pitch, roll);
  const r = G.vehicle === 'bike' ? 0.34 : G.vehicle === 'scooter' ? 0.12 : 0.25; spin(avatar, 'wheelF', phase / r); spin(avatar, 'wheelR', phase / r);
  if (G.vehicle === 'bike') { const a = phase * 0.9; spin(avatar, 'legL', Math.sin(a) * 0.34 - 0.18); spin(avatar, 'legR', -Math.sin(a) * 0.34 - 0.18); } showPart(avatar, 'night', night);
}

/* ---------- מצלמה ---------- */
export const cam = { heading: 0, back: 40, up: 30, pitch: -30, fov: 60, lift: 0, snap: true };
let probeAt = 0, probed = 0, tight = 0;
function camera(dt, h) {
  const v = VIEWS[G.view], pace = Math.min(1, Math.abs(G.speed) / 19), tall = innerHeight > innerWidth ? 1.12 : 1, k = cam.snap ? 60 : 2.8, chase = G.view !== 'top';
  cam.heading += angDiff(cam.heading, G.heading) * (1 - Math.exp(-(cam.snap ? 99 : chase ? 3.6 : 1.8) * dt));
  let back = v.back * tall * (1 + pace * 0.12); if (chase) back = Math.min(back, clearance(G.pos, cam.heading + 180, back));
  if (tight) back = Math.min(back, tight);
  const squeeze = chase ? clamp(1 - back / (v.back * tall), 0, 1) : 0; // קיר מאחור: מתקרבים ועולים
  cam.back = damp(cam.back, back, k * 1.6, dt); cam.up = damp(cam.up, v.up * tall + squeeze * 2.6, k, dt); cam.pitch = damp(cam.pitch, v.pitch - squeeze * 14, k, dt); cam.fov = damp(cam.fov, v.fov + pace * 5 + (G.boost > 0 ? 13 : 0), 3.2, dt);
  const at = move(G.pos, cam.heading + 180, cam.back), now = performance.now();
  if (chase && now > probeAt) {
    // קצת מתחת לפני השטח: מתרוממים. מתחת לצמרת או גג: מתקרבים לרוכב, ורק אם אין ברירה עולים מעט.
    probeAt = now + 220; const need = d => { const s = surfaceAt(move(G.pos, cam.heading + 180, d)); return s === undefined ? 0 : s + 0.9 - (h + v.up * tall); }, full = need(v.back * tall);
    probed = 0; tight = 0; if (full > 0 && full <= 2.2) probed = full; else if (full > 2.2) { const half = v.back * tall * 0.5; if (need(half) <= 0) tight = half; else probed = 3; }
  }
  if (!chase) probed = tight = 0;
  cam.lift = damp(cam.lift, probed, probed > cam.lift ? 6 : 1.6, dt); cam.snap = false;
  G.shake = Math.max(0, G.shake - dt * 2.6); const j = G.shake * G.shake * 0.22, up = cam.up + cam.lift + (Math.random() - 0.5) * j;
  const p = cam.pitch - Math.atan2(cam.lift, cam.back) * 57.3 * 0.8; setFov(viewer, cam.fov);
  G.eye = v.up * tall < 12 ? at : null; // רכב שנמצא ממש מול העדשה מוסתר
  viewer.camera.setView({ destination: Cartesian3.fromDegrees(at[0], at[1], h + up, Ellipsoid.WGS84), orientation: { heading: CMath.toRadians(cam.heading + (Math.random() - 0.5) * j * 6), pitch: CMath.toRadians(p), roll: 0 } });
}

/* ---------- כלל המשחק ---------- */
const tick = { slow: 0, hud: 0, scene: 0, sceneAt: null, settle: 0 }, ask = { at: null, t: -99, name: null };
export function resetTicks() { tick.sceneAt = null; tick.slow = tick.scene = tick.settle = -9; ask.at = null; ask.t = -99; roll = pitch = 0; cam.snap = true; probed = tight = cam.lift = 0; }
export function refreshScene() {
  const night = G.day !== 'noon', s = G.active?.stops[G.active.at]; tick.sceneAt = [...G.pos]; tick.scene = G.t; refreshSignals(); refreshProps(G.pos, night);
  refreshLabels(G.pos, G.day === 'night', signList(G.pos), s ? { key: `${G.active.id}:${G.active.at}`, text: s.type === 'pickup' ? s.name : stopLabel(s), at: s.snap, pickup: s.type === 'pickup' } : null);
}
function findStation() {
  const all = [...W.stations.values()]; let list = all.filter(s => s.fuel === veh().fuel); if (!list.length) list = all;
  if (!list.length) list = [...W.pois.values()].filter(p => ['convenience', 'supermarket'].includes(p.kind)); if (!list.length) list = [...W.places.values()];
  let best = null; for (const s of list) { const d = dist(s.at, G.pos); if (!best || d < best.d) best = { ...s, d }; } if (best && !best.name) best.name = best.fuel ? 'תחנת דלק' : 'עמדת טעינה'; G.station = best;
}
function slowTick() {
  const token = G.token; findStation(); G.town = townAt(G.pos); if (refreshJams()) G.jamsDirty = true; refreshJamLines(G.pos);
  streamWorld(G.pos, { alive: () => token === G.token, onMain: refreshScene, onDetail: () => { rebuildCollision(G.pos); refreshScene(); } });
  const r = G.near; G.jam = r && r.d < 14 ? jams.get(r.road.id) || 0 : 0;
  if (r && r.d < 24) { G.street = heStreet(r.road.name); ask.at = null; }
  else if (ask.at && dist(ask.at, G.pos) < 70) { if (ask.name !== null) G.street = ask.name; }
  else if (G.t - ask.t > 7) { const here = [...G.pos]; Object.assign(ask, { at: here, t: G.t, name: null }); osrmNearest(here).then(w => { if (ask.at === here) ask.name = w.distance < 40 && w.name ? heStreet(w.name) : ''; }).catch(() => { if (ask.at === here) ask.name = ''; }); }
}
function gameplay(dt) {
  if (G.shift > 0) { G.shift = Math.max(0, G.shift - dt); if (!G.shift) { G.offers = []; if (!G.active) return hooks.end(); toast('המשמרת נגמרה. סיים את המשלוח האחרון.'); hooks.render(); } }
  if (tickEvents()) refreshJams(true);
  if (door.open) { door.t += dt; if (door.t > 15) hooks.doorTimeout(); return; }
  tickOrders(dt); G.charging = false;
  if (G.station && Math.abs(G.speed) < 2 && G.energy < 100 && dist(G.pos, G.station.at) < 32 && !G.nearStop) { G.charging = true; const add = Math.min(100 - G.energy, 13 * dt); G.energy += add; G.money = Math.max(0, G.money - add * 0.08); }
}
export function step(dt, now) {
  const riding = G.mode === 'ride' && $('help').hidden, live = G.started && (riding || G.mode === 'preview');
  if (!live) { updateFx(dt, H.rider); return; }
  const night = G.day !== 'noon';
  if (riding) { G.t += dt; G.near = nearestRoad(G.pos); if (!door.open) physics(dt); gameplay(dt); if (G.active) trackRoute(G.pos); }
  pumpHeights(G.pos, G.mode === 'preview' ? 1 : 3); const h = updateRider(G.pos, G.speed, dt, G.near);
  drawRider(dt, h, night); if (G.mode === 'ride') { updateTraffic(riding ? dt : 0, night); camera(dt, h); } updateRouteVisuals(now / 1000); tickProps(night); updateFx(dt, h); drawOverlay(dt);
  if (riding) {
    if (G.t - tick.slow > 0.7) { tick.slow = G.t; slowTick(); }
    if (!tick.sceneAt || dist(tick.sceneAt, G.pos) > 35 || G.t - tick.scene > 6) refreshScene(); else if (G.t - tick.settle > 1.5) { tick.settle = G.t; settleProps(); }
    if (now - tick.hud > 110) { tick.hud = now; hud(); drawRadar(); }
  }
  sfx.ambient(riding && !door.open, G.vehicle === 'moped', clamp(Math.abs(G.speed) / 19, 0, 1), raining());
}
export { route };
