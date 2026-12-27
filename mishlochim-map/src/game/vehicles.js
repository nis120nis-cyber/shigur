/* תנועת הרוכב: תאוצה, היגוי, הצמדה עדינה לכביש, החלקה לאורך בניינים ונהיגה אוטומטית */
import { CONFIG } from '../config.js';
import { DRIVABLE, nearestRoad } from '../geo/osmService.js';
import { moveRider } from './collision.js';
import { R, remaining } from './route.js';
import { alongLine } from '../map/overlayRenderer.js';
import { clamp, damp, angDiff, bearingTo, dist, inBox, lerpPt, move, RAD, toast } from '../util.js';
import { G, veh, raining, flying } from './state.js';
import { fx } from './fx.js';
import { tickTricks, driftDone, crash } from './tricks.js';
import { inBuilding } from './collision.js';
import { turbo } from './upgrades.js';
import { sfx } from './audio.js';

/* stick: כיוון ועוצמה מהג׳ויסטיק, כבר מתורגמים לכיוון על המפה.
   במבט מאחורי הנהג (wheel) הוא כידון: ימינה ושמאלה מסובבים, למטה בולם ונוסע אחורה */
export const keys = { gas: 0, brake: 0, left: 0, right: 0 }, stick = { on: false, bearing: 0, power: 0, wheel: false, turn: 0, back: false };
export const releaseKeys = () => { for (const k in keys) keys[k] = 0; stick.on = stick.back = false; stick.turn = 0; };
export function boost() { if (G.mode !== 'ride' || G.walk || G.boostCd > 0) return; const b = turbo(); G.boost = b.len; G.boostCd = b.wait; G.horn = 1; sfx.horn(veh().fuel); }
export const manual = () => stick.on || keys.gas || keys.brake || keys.left || keys.right;

export function topSpeed() { const v = veh(); let top = v.max * (G.boost > 0 ? 1.4 : 1) * (raining() ? 0.92 : 1) * (G.jam ? 1 - (1 - v.jam) * (G.jam === 2 ? 1.2 : 0.75) : 1); if (G.stopD < 70) top = Math.min(top, 5 + G.stopD * 0.24); // מאט לבד ליד היעד, כדי לא לפספס אותו
  return G.energy <= 0 ? Math.min(top, 3.6) : top; }
let bumpAt = 0;
/* גובה הרחפן: יורד ליד היעד, אלא אם יש מתחתיו בניין */
function hover(dt) { const low = G.active && G.stopD < 48 && !inBuilding(G.pos), goal = low ? 1.2 : veh().fly; fx.alt = damp(fx.alt, goal, low ? 2.4 : 1.1, dt); }
function autopilot(dt) {
  const left = remaining(), v = veh(), wait = G.active?.phase === 'at_pickup' || G.active?.phase === 'deliver';
  // האטה לפני עיקול חד ולפני העצירה
  let bend = 0; for (const d of [9, 22, 44]) if (R.s + d < R.len) { const a = alongLine(R.coords, R.cum, R.s), b = alongLine(R.coords, R.cum, R.s + d); if (dist(a.at, b.at) > 1) bend = Math.max(bend, Math.abs(angDiff(G.heading, bearingTo(a.at, b.at))) * (1 - d / 75)); }
  const want = left < 2 || (wait && left < 14) ? 0 : Math.min(topSpeed() * 0.94, 3 + left * 0.6, topSpeed() * (1 - clamp(bend - 14, 0, 62) / 82));
  G.speed = want > G.speed ? Math.min(want, G.speed + v.acc * 0.8 * dt) : Math.max(want, G.speed - 34 * dt); const s = Math.min(R.len, R.s + G.speed * dt), p = alongLine(R.coords, R.cum, s), ahead = alongLine(R.coords, R.cum, Math.min(R.len, s + 5));
  const goal = p.at, gap = dist(G.pos, goal); G.pos = gap > 60 ? goal : lerpPt(G.pos, goal, 1 - Math.exp(-(8 + G.speed) * dt)); const face = dist(goal, ahead.at) > 0.5 ? bearingTo(goal, ahead.at) : G.heading, turn = angDiff(G.heading, face); G.heading = (G.heading + turn * (1 - Math.exp(-7 * dt)) + 360) % 360; G.lean = damp(G.lean, clamp(turn / 40, -1, 1), 6, dt); G.moved = G.speed * dt; R.s = s; R.i = p.i; R.at = p.at;
}
export function physics(dt) {
  const v = veh(), top = topSpeed(); G.boost = Math.max(0, G.boost - dt); G.boostCd = Math.max(0, G.boostCd - dt); G.horn = Math.max(0, G.horn - dt * 1.4); G.moved = 0;
  if (flying()) hover(dt);
  if (G.auto && manual()) { G.auto = false; toast('חזרת לנהיגה ידנית', '', 1400); } if (G.auto && G.active && R.coords) { fx.slide = fx.drift = 0; if (!flying()) fx.alt = fx.vy = 0; autopilot(dt); drain(v); return; }
  const air = !flying() && fx.alt > 0;
  const back = keys.brake || (stick.on && stick.back), gas = keys.gas || (stick.on && stick.power > 0.12 && !stick.back) || G.boost > 0, skid = !air && !flying() && Math.abs(G.steer) > 0.7 && G.speed > 10 && !back, bite = 1 - (skid ? 0.3 : 0.5) * Math.max(0, Math.abs(G.steer) - 0.35), cap = (stick.on ? top * clamp(stick.power * 1.1, 0.25, 1) : top) * bite; // בפנייה חדה מאטים מעט
  if (gas && G.speed < cap) G.speed = Math.min(cap, G.speed + v.acc * (G.boost > 0 ? 2 : 1) * (1 - Math.max(0, G.speed) / top * 0.55) * dt); else if (G.speed > cap) G.speed = Math.max(cap, G.speed - 20 * dt);
  if (back) G.speed = G.speed > 0 ? Math.max(0, G.speed - (raining() ? 20 : 28) * dt) : Math.max(-2.5, G.speed - 4 * dt); else if (!gas) G.speed -= Math.sign(G.speed) * Math.min(Math.abs(G.speed), (2.2 + Math.abs(G.speed) * 0.35) * dt);
  let want = keys.right - keys.left; if (stick.on && stick.wheel) want = stick.turn; else if (stick.on && stick.power > 0.12) { const d = angDiff(G.heading, stick.bearing); want = clamp(d / 28, -1, 1); if (Math.abs(d) > 100) G.speed *= Math.exp(-2.5 * dt); }
  G.steer = damp(G.steer, want, 9, dt); const pace = Math.abs(G.speed), grip = Math.min(1, pace / 2.5) * (1 - 0.45 * Math.min(1, pace / 40)); G.heading = (G.heading + G.steer * v.turn * (air ? 0.25 : fx.drift > 0.12 ? 0.8 : 1) * grip * Math.sign(G.speed || 1) * dt + 360) % 360; G.lean = damp(G.lean, G.steer * Math.min(1, pace / 7), 8, dt);
  // דריפט: האף מסתובב לפני הכיוון שבו באמת נוסעים
  if (skid) fx.drift += dt; else if (fx.drift) { driftDone(fx.drift); fx.drift = 0; } fx.slide = damp(fx.slide, skid && fx.drift > 0.12 ? -Math.sign(G.steer) * 27 : 0, skid ? 5 : 7, dt);
  const m = G.speed * dt; if (Math.abs(m) < 1e-4) { tickTricks(dt); return; } const parts = Math.ceil(Math.abs(m) / 0.5), r = { hit: 0 }; for (let i = 0; i < parts; i++) { const q = flying() ? { pos: move(G.pos, G.heading, m / parts), hit: 0 } : moveRider(G.pos, G.heading + fx.slide, m / parts); G.pos = q.pos; r.hit = Math.max(r.hit, q.hit); } // צעדים קצרים, כדי לא לדלג מעל קיר
   G.moved = Math.abs(m); drain(v);
  if (r.hit > 0.15) { if (r.hit > 0.5 && pace > 4 && G.t > bumpAt) { sfx.bump(); crash(); bumpAt = G.t + 0.8; } G.speed *= Math.exp(-r.hit * 4 * dt); }
  tickTricks(dt); if (flying()) return clampWorld();
  // מגנט עדין: רק כשנוסעים בערך לאורך הכביש ולא פונים בכוח
  const near = nearestRoad(G.pos, x => DRIVABLE.has(x.cls) || x.cls === 'pedestrian' || x.cls === 'service');
  if (near && !air && near.d < 15 && pace > 2 && G.speed > 0) { let along = bearingTo(near.a, near.b); if (Math.abs(angDiff(G.heading, along)) > 90) along = (along + 180) % 360; const d = angDiff(G.heading, along), soft = 1 - Math.min(1, Math.abs(keys.right - keys.left) + (stick.on && stick.wheel ? Math.abs(stick.turn) * 1.6 : stick.on ? clamp(Math.abs(angDiff(G.heading, stick.bearing)) / 45, 0, 0.8) : 0)); if (Math.abs(d) < 34) { G.heading = (G.heading + d * (1 - Math.exp(-2.4 * soft * dt)) + 360) % 360; if (near.d > 1.2) G.pos = lerpPt(G.pos, near.at, (1 - Math.exp(-1.5 * soft * dt)) * (1 - 1.2 / near.d)); } }
  clampWorld();
}
function clampWorld() {
  if (!inBox(G.pos)) { const [w, s, e, n] = CONFIG.BBOX; G.pos = [clamp(G.pos[0], w, e), clamp(G.pos[1], s, n)]; G.speed = 0; }
}
function drain(v) { G.dist += G.moved; G.energy = Math.max(0, G.energy - G.moved / v.range * 100 * (G.boost > 0 ? 2 : 1)); }
/* תרגום הג׳ויסטיק מכיוון על המסך לכיוון על המפה */
export function setStick(dx, dy, mapHeading, wheel = false) { const l = Math.hypot(dx, dy), ax = Math.max(0, Math.abs(dx) - 0.12) / 0.88; stick.on = true; stick.wheel = wheel; stick.turn = wheel ? Math.sign(dx) * ax ** 1.4 : 0; stick.back = wheel && dy > 0.55; stick.power = Math.min(1, l); if (l > 0.05) stick.bearing = (Math.atan2(dx, -dy) / RAD + mapHeading + 360) % 360; }
