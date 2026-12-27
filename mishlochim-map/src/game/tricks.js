/* דריפט, קפיצות ועקיפות צמודות. כל פעלול מאריך קומבו, ממלא טורבו, והקומבו הופך לתוספת לטיפ */
import { G, flying } from './state.js';
import { fx } from './fx.js';
import { cars } from '../map/traffic.js';
import { life } from './life.js';
import { hooks, harm } from './orders.js';
import { sfx } from './audio.js';
import { angDiff, bearingTo, dist, RAD } from '../util.js';

const HOLD = 5, GRAVITY = 13;
export const styleTip = pts => Math.min(15, Math.round(pts / 18));
function award(text, pts) {
  const c = fx.combo; c.n++; c.t = HOLD; c.pts += Math.round(pts * (1 + 0.25 * (c.n - 1))); fx.best = Math.max(fx.best, c.n); G.boostCd = Math.max(0, G.boostCd - 0.8 - pts / 40); sfx.trick(c.n); hooks.trick({ text, n: c.n, pts: c.pts });
}
export function bank() { const c = fx.combo; if (c.n && G.active) G.active.style = (G.active.style || 0) + c.pts; Object.assign(c, { n: 0, pts: 0, t: 0 }); }
export function crash() { if (fx.combo.n > 1) hooks.trick({ text: 'הקומבו נשבר', n: 0, pts: 0 }); Object.assign(fx.combo, { n: 0, pts: 0, t: 0 }); fx.shake = 1; harm(16); }

/* נקרא אחרי כל צעד פיזיקה ידני */
export function tickTricks(dt) {
  const c = fx.combo; if (c.n) { c.t -= dt; if (c.t <= 0) bank(); } fx.shake = Math.max(0, fx.shake - dt * 3);
  if (flying()) return;
  if (fx.alt > 0 || fx.vy > 0) {
    fx.vy -= GRAVITY * dt; fx.alt = Math.max(0, fx.alt + fx.vy * dt); fx.air += dt;
    if (!fx.alt) { fx.vy = 0; fx.shake = 0.7; sfx.land(); harm(10); const m = Math.round(dist(fx.from, G.pos)); if (m > 5) award(`קפיצה ${m} מ׳`, 18 + m * 0.7); }
    return;
  }
  if (G.speed > 7) for (const r of life.ramps) {
    if (Math.abs(r.at[1] - G.pos[1]) > 1e-4) continue; const d = dist(r.at, G.pos); if (d > 5) continue; const a = angDiff(r.dir, bearingTo(r.at, G.pos)) * RAD, along = Math.cos(a) * d, side = Math.sin(a) * d;
    if (Math.abs(along) < 2.6 && Math.abs(side) < 2.3 && Math.abs(angDiff(G.heading, r.dir)) < 50) { fx.vy = 3.2 + Math.min(G.speed, 46) * 0.13; fx.alt = 1.3; fx.air = 0; fx.from = [...G.pos]; sfx.jump(); break; }
  }
  for (const o of cars) { // עקיפה צמודה: עברנו קרוב לרכב בלי לעבור דרכו
    if (!o.live) { o.pass = 0; continue; } const d = dist(o.show, G.pos); if (d < 4.6) o.pass = Math.min(o.pass || 9, d); else if (o.pass) { if (o.pass > 1.2 && o.pass < 3.4 && G.speed > 9 && G.t > (o.scoredAt || 0)) { o.scoredAt = G.t + 9; sfx.whoosh(); award('עקיפה צמודה', 14); } o.pass = 0; }
  }
}
/* סוף דריפט. s הוא כמה שניות הוא נמשך */
export function driftDone(s) { if (s > 0.55) { award(s > 1.6 ? 'דריפט ענק' : 'דריפט', 10 + Math.min(s, 3) * 14); if (s > 1.2) harm(4); } }
