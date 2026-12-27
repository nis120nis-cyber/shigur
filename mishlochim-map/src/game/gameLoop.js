/* לולאת המשחק: פיזיקה, הזמנות, נתונים שנטענים תוך כדי נסיעה, מצלמה וציור */
import { CONFIG } from '../config.js';
import { W, mergeQuick, nearestRoad, townAt, streamWorld, heStreet } from '../geo/osmService.js';
import { osrmNearest } from '../geo/routingService.js';
import { businesses, refreshGoogle } from '../geo/dataProvider.js';
import { map, view, updateCamera, resizeMap } from '../map/mapController.js';
import { drawOverlay, fresh, tickWake, refreshPins, resizeOverlay } from '../map/overlayRenderer.js';
import { updateTraffic, refreshTraffic, refreshJams, jams } from '../map/traffic.js';
import { rebuildCollision } from './collision.js';
import { clamp, dist, toast } from '../util.js';
import { G, veh, raining } from './state.js';
import { physics } from './vehicles.js';
import { track, nextTurn, R } from './route.js';
import { hooks, tickOrders, tickEvents } from './orders.js';
import { tickWalk } from './handoff.js';
import { sfx } from './audio.js';
import { fx } from './fx.js';
import { tickLife, refreshLife } from './life.js';
import { quickZone } from '../geo/quickTiles.js';

export const ui = { tick() {}, paused: () => false };
const tick = { slow: -9, hud: 0, pins: null, turn: null, miss: 0 }, ask = { at: null, t: -99, name: null };
export function resetTicks() { Object.assign(tick, { slow: -9, pins: null, turn: null }); Object.assign(ask, { at: null, t: -99, name: null }); }
export const worldChanged = () => { refreshPins(businesses()); refreshTraffic([...G.pos]); refreshJams(true); tick.pins = [...G.pos]; };
function findStation() {
  let list = [...W.stations.values()].filter(s => s.fuel === veh().fuel); if (!list.length) list = [...W.stations.values()];
  let best = null; for (const s of list) { const d = dist(s.at, G.pos); if (!best || d < best.d) best = { ...s, d }; } if (best && !best.name) best.name = best.fuel ? 'תחנת דלק' : 'עמדת טעינה'; G.station = best;
}
/* כל עוד האזור המלא לא הגיע, ממשיכים להביא אריחים קדימה */
let tiling = false;
function moreTiles(alive) { if (W.full || !W.quick || tiling || dist(W.quick, G.pos) < 650) return; tiling = true; const here = [...G.pos]; quickZone(here).then(z => { if (alive() && mergeQuick(z)) { rebuildCollision(G.pos); worldChanged(); } }).catch(e => { W.quick = here; console.warn('tiles', e.message); }).finally(() => { tiling = false; }); }
function slowTick() {
  const token = G.token, alive = () => token === G.token; findStation(); G.town = townAt(G.pos); refreshJams();
  streamWorld(G.pos, { alive, onMain: worldChanged, onDetail: () => { rebuildCollision(G.pos); refreshTraffic([...G.pos]); refreshLife(G.pos); } }); moreTiles(alive); refreshGoogle(G.pos).then(ok => ok && alive() && worldChanged());
  const r = G.near; G.jam = !veh().fly && r && r.d < 14 ? jams.get(r.road.id) || 0 : 0;
  if (r && r.d < 24 && r.road.name) { G.street = heStreet(r.road.name); ask.at = null; } else if (ask.at && dist(ask.at, G.pos) < 70) { if (ask.name !== null) G.street = ask.name; }
  else if (G.t - ask.t > 7) { const here = [...G.pos]; Object.assign(ask, { at: here, t: G.t, name: null }); osrmNearest(here).then(w => { if (ask.at === here) ask.name = w.distance < 40 && w.name ? heStreet(w.name) : ''; }).catch(() => { if (ask.at === here) ask.name = ''; }); }
}
function gameplay(dt) {
  if (G.shift > 0) { G.shift = Math.max(0, G.shift - dt); if (!G.shift) { G.offer = null; hooks.offer(); if (!G.active) return hooks.end(); toast('המשמרת נגמרה. סיים את המשלוח האחרון.'); } }
  if (tickEvents()) { refreshJams(true); hooks.render(); } if (G.active && !G.auto) track(G.pos, dt); tickOrders(dt); if (G.mode !== 'ride') return;
  const t = G.active && nextTurn(); if (t && t.d < 65 && tick.turn !== t.at + R.len) { tick.turn = t.at + R.len; if (!away.quiet) sfx.turn(); } // צליל אחד לכל פנייה
  G.charging = false; if (G.station && Math.abs(G.speed) < 2 && G.energy < 100 && dist(G.pos, G.station.at) < 40) { G.charging = true; const add = Math.min(100 - G.energy, 13 * dt); G.energy += add; G.money = Math.max(0, G.money - add * 0.08); }
}
export function step(dt) {
  const riding = G.mode === 'ride' && !ui.paused();
  if (riding) {
    G.t += dt; G.near = nearestRoad(G.pos); if (G.walk) tickWalk(dt); else { physics(dt); gameplay(dt); } updateTraffic(dt, G.pos); tickLife(dt, G.pos); tickWake(dt);
    if (G.t - tick.slow > 0.8) { tick.slow = G.t; slowTick(); } if (tick.pins && dist(tick.pins, G.pos) > 500) { tick.pins = [...G.pos]; refreshPins(businesses()); }
  }
  sfx.ambient(riding, G.vehicle, clamp(Math.abs(G.speed) / 40, 0, 1), raining(), { drift: fx.drift, hype: G.boost > 0 || fx.combo.n > 1, calm: !!G.walk });
}
/* ---------- נהיגה אוטומטית ברקע ----------
   דף מוסתר לא מקבל פריימים, ובאייפון הוא קופא לגמרי. לכן סופרים את הזמן שעבר לפי השעון ומשלימים אותו:
   כל שנייה אם הדפדפן מרשה, ואחרת בחזרה לדף. בדלת הלקוח עוצרים ומחכים, כדי שהזמן לא ייגמר בלי השחקן. */
export const autoRuns = () => G.mode === 'ride' && !!(G.walk || (G.auto && G.active && G.active.phase !== 'deliver'));
const away = { debt: 0, seen: 0, timer: 0, from: 0, title: '' };
function bank() { const now = Date.now(); if (autoRuns()) away.debt += Math.max(0, now - away.seen) / 1000; away.seen = now; }
function payDebt(ms) {
  const end = performance.now() + ms; away.quiet = true; G.jam = 0;
  while (away.debt > 0 && autoRuns() && performance.now() < end) { const dt = Math.min(0.1, away.debt); away.debt -= dt; G.t += dt; if (G.walk) tickWalk(dt); else { physics(dt); gameplay(dt); } }
  away.quiet = false; if (!autoRuns()) away.debt = 0; if (document.hidden && G.active?.phase === 'deliver') document.title = 'הגעת ליעד! • בדרך ללקוח';
}
document.addEventListener('visibilitychange', () => {
  clearInterval(away.timer);
  if (document.hidden) { away.seen = Date.now(); away.from = G.dist; away.title ||= document.title; away.timer = setInterval(() => { bank(); payDebt(200); }, 1000); return; }
  if (!away.seen) return; bank(); away.seen = 0; document.title = away.title; away.back = true;
});
function returned() { away.back = false; tick.slow = -9; const km = G.dist - away.from; if (km > 60) { refreshTraffic([...G.pos]); toast(G.active?.phase === 'deliver' ? 'השליח הגיע ומחכה לך ליד היעד' : 'השליח המשיך לנסוע בזמן שלא היית כאן', 'good', 3500); } }

let last = 0;
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now; if (!map() || document.hidden) return;
  if (away.debt > 0) payDebt(24); else { if (away.back) returned(); step(dt); } const moved = updateCamera(dt, G.mode === 'ride' ? G.walk?.cam || G : null);
  if (!moved && view.chase) map().repaint?.();
  // כשהמפה זזה היא זו שמפעילה את הציור. אם היא לא ציירה בפריים האחרון, מציירים כאן.
  if (!moved || !fresh.drawn) { if (!moved || ++tick.miss > 1) { drawOverlay(); tick.miss = 0; } } else tick.miss = 0; fresh.drawn = false;
  if (now - tick.hud > 120) { tick.hud = now; ui.tick(); }
}
export function startLoop(node) { new ResizeObserver(() => { resizeMap(); resizeOverlay(); drawOverlay(); }).observe(node); requestAnimationFrame(frame); }
export const SHIFT = CONFIG.SHIFT_SECONDS;
