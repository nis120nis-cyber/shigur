/* המסירה עצמה: יורדים מכלי הרכב, הולכים לדלת, מוסרים או מניחים, וחוזרים. רק במבט מאחורי הנהג. */
import { G, flying } from './state.js';
import { deliver, hooks, stop } from './orders.js';
import { inBuilding, wallHit } from './collision.js';
import { manual, releaseKeys } from './vehicles.js';
import { view, setFollow } from '../map/mapController.js';
import { angDiff, bearingTo, clamp, damp, dist, lerpPt, move } from '../util.js';
import { sfx } from './audio.js';

const ACT = { door: 1.5, intercom: 1.9 };
/* זווית צילום שבה אף בניין לא עומד בין המצלמה לדלת */
function shotAngle(face, pts) {
  let best = null; for (const off of [34, -34, 58, -58, 12, -12, 85, -85]) { let bad = 0; for (const p of pts) for (const m of [3, 5, 7, 9, 11]) if (inBuilding(move(p, face + off + 180, m))) bad++; if (!best || bad < best.bad) best = { off, bad }; if (!bad) break; }
  return (face + best.off + 360) % 360;
}
export function handoff(how) {
  const s = stop(); if (!s || G.active.phase !== 'deliver' || G.walk) return; if (!view.chase || flying()) return deliver(how);
  const toward = dist(G.pos, s.at) > 1 ? bearingTo(G.pos, s.at) : (G.heading + 90) % 360, side = angDiff(G.heading, toward) < 0 ? -90 : 90, from = move(G.pos, G.heading + side, 1.3);
  const hit = wallHit(G.pos, toward, Math.min(34, dist(G.pos, s.at) + 12)), wall = hit ? hit.pos : move(G.pos, toward, clamp(dist(G.pos, s.at), 7, 14)), normal = hit ? hit.normal : (toward + 180) % 360, door = move(wall, normal, 0.45), to = move(door, normal, 2.1), len = dist(from, to);
  releaseKeys(); setFollow(true); G.speed = 0; G.boost = 0; hooks.walk();
  G.walk = { how, token: G.token, phase: 'go', t: 0, dur: clamp(len / 6.5, 1.2, 3.2), from, to, door, normal, pos: from, heading: bearingTo(from, to), step: 0, moving: 1, act: 0, given: false, open: 0, cam: { pos: [...G.pos], heading: shotAngle((normal + 180) % 360, [lerpPt(from, to, 0.5), to]), speed: 0, boost: 0, close: true } };
}
function pay() { const w = G.walk; w.given = true; deliver(w.how); }
export function skipWalk() { const w = G.walk; if (!w) return; const due = w.phase !== 'back'; if (due) pay(); G.walk = null; }
export function tickWalk(dt) {
  const w = G.walk; if (!w) return; if (w.token !== G.token || (w.phase !== 'back' && G.active?.phase !== 'deliver')) { G.walk = null; return; }
  w.t += dt; const turn = to => { w.heading = (w.heading + angDiff(w.heading, to) * (1 - Math.exp(-9 * dt)) + 360) % 360; };
  if (w.phase === 'act') {
    const was = w.act; w.act = clamp(w.t / ACT[w.how], 0, 1); w.moving = damp(w.moving, 0, 12, dt); turn((w.normal + 180) % 360); if (w.how === 'intercom') w.open = clamp(w.act * 4, 0, 1);
    if (!w.given && w.act > 0.55) { w.given = true; if (w.how === 'intercom') sfx.pickup(); } if (w.how === 'door' && was < 0.75 && w.act >= 0.75) sfx.key(); // צילום השקית
    if (w.act >= 1) { w.phase = 'back'; w.t = 0; w.dur *= 0.7; pay(); }
  } else {
    const back = w.phase === 'back', k = clamp(w.t / w.dur, 0, 1), p = back ? lerpPt(w.to, w.from, k) : lerpPt(w.from, w.to, k); w.step += dist(p, w.pos); w.pos = p; w.moving = damp(w.moving, 1, 12, dt); if (dist(w.from, w.to) > 0.5) turn(back ? bearingTo(w.to, w.from) : bearingTo(w.from, w.to)); if (back) w.open = Math.max(0, w.open - dt * 2);
    if (k >= 1) { if (back) { G.walk = null; return; } w.phase = 'act'; w.t = 0; } if (back && manual()) { G.walk = null; return; }
  }
  // המצלמה הולכת איתו, מסתכלת אל הדלת, ובסוף חוזרת לכלי הרכב
  const c = w.cam, goal = w.phase === 'back' ? G.pos : lerpPt(w.pos, w.door, 0.45), r = w.phase === 'back' ? 6 : 4; c.pos = [damp(c.pos[0], goal[0], r, dt), damp(c.pos[1], goal[1], r, dt)]; if (w.phase === 'back') { c.heading = G.heading; c.close = false; }
}
