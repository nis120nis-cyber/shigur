/* השליח: דמות מאוירת במבט מלמעלה, עם פדלים, גלגלים, הטיה, ארגז קפיצי, שובל, ניצוצות ועשן.
   כל המידות בפיקסלים, וחזית הרכב פונה ימינה (ציר x החיובי). */
import { COLORS, VEHICLES } from '../config.js';
import { G, veh, raining } from '../game/state.js';
import { clamp, damp, dist, move, angDiff } from '../util.js';

const TAU = Math.PI * 2;
/* מצב האנימציה. מתקדם עם הזמן של המשחק, ולכן נעצר יחד איתו. */
const A = { pedal: 0, wheel: 0, lean: 0, dir: 0, yaw: 0, box: 0, boxV: 0, squat: 0, foot: 1, turbo: 0, last: 0, puff: 0, t: 0 };
let unit = 0.7; // כמה מטרים שווה פיקסל אחד של הדמות, מתעדכן בכל ציור
const trail = [], bits = [];
export function resetRider() { trail.length = bits.length = 0; A.yaw = G.heading; }

const spawn = (back, side, o) => { const at = move(move(G.pos, G.heading, -back * unit), G.heading + 90, side * unit); if (bits.length < 90) bits.push({ at, dir: G.heading + 180 + (Math.random() - 0.5) * (o.spread || 40), v: 0, r: 2, life: 1, fade: 2, grow: 0, ...o }); };
export function tickRider(dt) {
  const v = Math.abs(G.speed), acc = dt ? (G.speed - A.last) / dt : 0, boost = G.boost > 0; A.last = G.speed; A.t += dt;
  A.pedal += dt * (v > 0.4 ? 3.5 + Math.min(v, 24) * 0.42 : 0) * (boost ? 1.35 : 1); A.wheel += dt * v * 2.2;
  A.lean = damp(A.lean, G.lean, 9, dt); A.dir = damp(A.dir, clamp(G.auto ? G.lean : G.steer, -1, 1), 11, dt); A.yaw += angDiff(A.yaw, G.heading) * (1 - Math.exp(-13 * dt));
  A.squat = damp(A.squat, clamp(acc / 14, -1, 1), 7, dt); A.foot = damp(A.foot, v < 0.7 ? 1 : 0, 9, dt); A.turbo = damp(A.turbo, boost ? 1 : 0, 8, dt);
  A.boxV += (-A.box * 190 - A.boxV * 9 + acc * 2.2 + (v > 3 ? Math.sin(A.t * 21) * 26 : 0)) * dt; A.box = clamp(A.box + A.boxV * dt, -3, 3); // הארגז יושב על קפיץ
  for (const p of trail) p.life -= dt * 0.75; while (trail.length && trail[0].life <= 0) trail.shift();
  const end = trail[trail.length - 1]; if (end && dist(end.at, G.pos) > 90) trail.length = 0; if (v > 5 && (!end || dist(end.at, G.pos) > 1.6)) trail.push({ at: move(G.pos, G.heading, -1.6), life: 1, hot: boost });
  for (let i = bits.length - 1; i >= 0; i--) { const b = bits[i]; b.life -= dt * b.fade; b.r += b.grow * dt; if (b.life <= 0) bits.splice(i, 1); else b.at = move(b.at, b.dir, b.v * unit * dt); }
  if ((A.puff -= dt) > 0) return; A.puff = 0.035;
  if (boost) for (const s of [-4, 4]) spawn(26, s, { v: 40 + Math.random() * 70, r: 2.4 + Math.random() * 2, fade: 2.6, color: Math.random() < 0.5 ? '#FFFFFF' : COLORS.boost, spread: 34 });
  if (v > 11 && (Math.abs(A.dir) > 0.72 || acc < -9)) for (const s of [-3, 3]) spawn(19, s, { v: 12, r: 3, grow: 13, fade: 1.7, color: '#C9D1D8', soft: 0.5 }); // עשן בפנייה חדה ובבלימה
  if (raining() && v > 6) spawn(20, Math.random() * 6 - 3, { v: 45, r: 1.8, fade: 2.8, color: '#D8EEFF', spread: 80 });
  else if (G.vehicle === 'moped' && !boost && Math.random() < 0.35) spawn(23, 6, { v: 18, r: 2, grow: 7, fade: 1.5, color: '#AEB8C1', soft: 0.4 });
}

/* ---------- חלקי הדמות ----------
   כל צורה נאספת לרשימה. קודם מציירים את כולן עבות בלבן, ואז בצבע, וכך נוצר קו מתאר נקי. */
let shapes = [];
const add = (path, fill, line, lw = 0) => shapes.push({ path, fill, line, lw });
const shape = f => { const p = new Path2D(); f(p); return p; };
const round = (x, y, w, h, r) => shape(p => p.roundRect(x, y, w, h, r)), circle = (x, y, r) => shape(p => p.arc(x, y, r, 0, TAU)), oval = (x, y, a, b, t = 0) => shape(p => p.ellipse(x, y, a, b, t, 0, TAU));
const limb = (pts, color, lw) => add(shape(p => { p.moveTo(pts[0][0], pts[0][1]); if (pts.length === 3) p.quadraticCurveTo(pts[1][0], pts[1][1], pts[2][0], pts[2][1]); else p.lineTo(pts[1][0], pts[1][1]); }), null, color, lw);
const INK = '#16202B', TIRE = '#26313C', SKIN = '#E3A77C', PANTS = '#34495E', SHOE = '#F7FAFC', JACKET = '#18324A', JACKET2 = '#24506F';

function tire(cx, cy, l, w, turn) { // גלגל מלמעלה, עם פסי צמיג שזזים
  const c = Math.cos(turn), s = Math.sin(turn), at = (a, b) => [cx + a * c - b * s, cy + a * s + b * c]; limb([at(-l / 2 + w / 2, 0), at(l / 2 - w / 2, 0)], TIRE, w);
  for (let i = 0; i < 3; i++) { const f = ((i / 3 + A.wheel * 0.16) % 1) * (l - w) - (l - w) / 2; limb([at(-f, -w * 0.24), at(-f, w * 0.24)], '#7D8B98', 0.9); }
}
function build(ctx, kind, color) {
  shapes = []; const turn = A.dir * 0.5, side = A.lean * 4.2, low = A.turbo * 2.4 + A.squat * 1.2, breathe = Math.sin(A.t * 2.2) * 0.25 * A.foot, moped = kind === 'moped', scooter = kind === 'scooter';
  const front = moped ? 17 : scooter ? 16 : 18, bar = moped ? 11 : scooter ? 14 : 11.5, half = moped ? 8 : 7.4, bc = Math.cos(turn), bs = Math.sin(turn), grip = d => [bar - d * half * bs * 0.8, d * half * bc];
  // כלי הרכב
  tire(front, 0, moped ? 13 : scooter ? 8 : 15, moped ? 4.6 : 3, turn); tire(-front + 1, 0, moped ? 13 : scooter ? 8 : 15, moped ? 5 : 3, 0);
  if (moped) {
    add(shape(p => { p.moveTo(14, 0); p.quadraticCurveTo(13, -6.6, 6, -6); p.lineTo(-2, -4.4); p.quadraticCurveTo(-11, -7.4, -17, -4); p.quadraticCurveTo(-20, 0, -17, 4); p.quadraticCurveTo(-11, 7.4, -2, 4.4); p.lineTo(6, 6); p.quadraticCurveTo(13, 6.6, 14, 0); p.closePath(); }), color, 'rgba(10,20,40,.35)', 0.8);
    add(round(-11, -3.4, 12, 6.8, 3.2), '#2A3642'); limb([[-13, 5.8], [-20, 6.4]], '#8C98A4', 2.6);
  } else if (scooter) add(round(-13, -3.6, 24, 7.2, 3.2), color, 'rgba(10,20,40,.35)', 0.8);
  else { limb([[front - 2, 0], [-front + 3, 0]], color, 3.4); limb([[-6, 0], [2, 0]], INK, 4.6); }
  limb([grip(-1), [bar + 1.6 * bc, 1.6 * bs], grip(1)], INK, 2.4); add(circle(bar + 4 * bc, 4 * bs, 2), '#FFF6C2', '#C9A227', 0.7); // כידון ופנס
  if (G.speed < A.last - 0.02 || A.squat < -0.18) add(round(-front - 7, -2.4, 2.8, 4.8, 1.3), '#FF3B30'); else add(round(-front - 6.4, -1.8, 2.2, 3.6, 1), '#B3261E');
  // רגליים: דיווש באופניים, דריכה בקורקינט, ישיבה בקטנוע. בעצירה רגל אחת על הכביש
  for (const d of [-1, 1]) {
    const phase = A.pedal + (d > 0 ? Math.PI : 0), rest = d > 0 ? A.foot : 0; let foot = moped ? [4, d * 6.2] : scooter ? [d > 0 ? -5 : 5, d * 1.6] : [6 + Math.cos(phase) * 6, d * 5.6], knee = moped ? [3, d * 7] : scooter ? [d > 0 ? -5 : 4, d * 3.6] : [4 + Math.cos(phase) * 4, d * (8.6 + Math.sin(phase) * 0.8)];
    foot = [foot[0] * (1 - rest) + 1 * rest, foot[1] * (1 - rest) + 11.4 * rest]; knee = [knee[0] * (1 - rest) + 2 * rest, knee[1] * (1 - rest) + 8.2 * rest];
    limb([[-5, d * 2.8 + side * 0.5], knee, foot], PANTS, 4.4); add(oval(foot[0] + 1.4, foot[1], 3.4, 1.9), SHOE, 'rgba(20,30,40,.4)', 0.7);
  }
  // זרועות אל הכידון
  const sx = 2.6 + low, sy = side; for (const d of [-1, 1]) { const g = grip(d); limb([[sx, sy + d * 5], [sx + 4, sy * 0.6 + d * 8.4], g], JACKET2, 4); add(circle(g[0], g[1], 2.1), SKIN); }
  // גוף
  const coat = ctx.createLinearGradient(0, sy - 8, 0, sy + 8); coat.addColorStop(0, '#2D6388'); coat.addColorStop(0.5, JACKET2); coat.addColorStop(1, JACKET); add(oval(-0.6 + low, sy, 6.6 + breathe, 7.6 + breathe, 0), coat);
  limb([[1.4 + low, sy - 7], [3 + low, sy], [1.4 + low, sy + 7]], '#D8F7FF', 1.3);
  // ארגז המשלוחים
  const bx = -17.5 + low * 0.5 + A.box * 0.6, by = side * 1.15, box = ctx.createLinearGradient(bx, by - 8, bx + 6, by + 8); box.addColorStop(0, '#4FE0FA'); box.addColorStop(0.55, COLORS.brand); box.addColorStop(1, '#0093B5');
  add(round(bx, by - 8, 15.5, 16, 3.4), box); add(round(bx + 2.1, by - 5.9, 11.3, 11.8, 2.2), null, 'rgba(255,255,255,.75)', 1); limb([[bx + 4.6, by - 2.6], [bx + 11, by - 2.6]], '#FFFFFF', 1.8); limb([[bx + 4.6, by + 1.2], [bx + 8.6, by + 1.2]], '#FFFFFF', 1.8);
  // קסדה
  const hx = 4.6 + low * 1.5, hy = side * 1.35, hd = turn * 0.7, helmet = ctx.createRadialGradient(hx - 1.4, hy - 2.2, 0.6, hx, hy, 6); helmet.addColorStop(0, '#FFFFFF'); helmet.addColorStop(0.6, '#EEF3F7'); helmet.addColorStop(1, '#BFCBD6');
  add(oval(hx, hy, 6, 5.3, hd), helmet); const hc = Math.cos(hd), hs = Math.sin(hd), hp = (a, b) => [hx + a * hc - b * hs, hy + a * hs + b * hc];
  limb([hp(3, -3.7), hp(6.6, 0), hp(3, 3.7)], INK, 2.2); limb([hp(-4.6, 0), hp(1.8, 0)], color, 2.3);
}
function paint(x) {
  x.lineCap = x.lineJoin = 'round'; x.save(); x.shadowColor = 'rgba(8,20,40,.5)'; x.shadowBlur = 7; x.shadowOffsetY = 3; x.strokeStyle = x.fillStyle = '#FFFFFF';
  for (const [i, s] of shapes.entries()) { if (i === 3) x.shadowColor = 'transparent'; x.lineWidth = s.lw + 4; x.stroke(s.path); } x.restore();
  for (const s of shapes) { if (s.fill) { x.fillStyle = s.fill; x.fill(s.path); } if (s.line) { x.strokeStyle = s.line; x.lineWidth = s.lw; x.stroke(s.path); } }
}

/* ---------- ציור על המפה ---------- */
function drawTrail(x, P, k) {
  x.lineCap = 'round'; let a = null; for (const s of trail) { const b = P(s.at); if (a && b) { x.globalAlpha = s.life ** 1.4 * (s.hot ? 0.8 : 0.4); x.strokeStyle = s.hot ? COLORS.boost : VEHICLES[G.vehicle].color; x.lineWidth = (s.hot ? 4 + s.life * 11 : 2 + s.life * 5) * k; x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke(); } a = b; }
  for (const b of bits) { const q = P(b.at); if (!q) continue; x.globalAlpha = clamp(b.life, 0, 1) * (b.soft || 0.9); x.fillStyle = b.color; x.beginPath(); x.arc(q[0], q[1], b.r * k, 0, TAU); x.fill(); } x.globalAlpha = 1;
}
export function drawRider(x, { P, angle, squash, zoom, ring, time }) {
  const p = P(G.pos); if (!p) return; const v = Math.abs(G.speed), pace = clamp(v / veh().max, 0, 1.4), k = clamp(1.12 + (zoom - 16.5) * 0.2, 0.72, 1.6), color = VEHICLES[G.vehicle].color, a = angle(G.pos, A.yaw);
  const e = P(move(G.pos, 90, 10)); if (e) unit = clamp(10 * k / Math.max(1, Math.hypot(e[0] - p[0], e[1] - p[1])), 0.1, 4);
  drawTrail(x, P, k); if (G.horn > 0) for (const d of [0, 0.25]) ring(p, COLORS.boost, 26 + (1 - G.horn) * 70 - d * 40, Math.max(0, G.horn - d) * 0.8);
  x.save(); x.translate(p[0], p[1]); x.scale(1, squash()); x.rotate(a);
  // הילה וקרן אור לכיוון הנסיעה
  const glow = x.createRadialGradient(0, 0, 6, 0, 0, 40 * k); glow.addColorStop(0, `${color}55`); glow.addColorStop(1, `${color}00`); x.fillStyle = glow; x.beginPath(); x.arc(0, 0, 40 * k, 0, TAU); x.fill();
  const len = (74 + Math.min(1, pace) * 40) * k, wide = 0.4 - Math.min(1, pace) * 0.1, beam = x.createRadialGradient(14 * k, 0, 4, 14 * k, 0, len); beam.addColorStop(0, `${color}90`); beam.addColorStop(0.5, `${color}3C`); beam.addColorStop(1, `${color}00`); x.fillStyle = beam; x.beginPath(); x.moveTo(14 * k, 0); x.arc(14 * k, 0, len, -wide, wide); x.closePath(); x.fill();
  x.scale(k, k);
  if (A.turbo > 0.03) { // להבת טורבו וקווי מהירות
    for (const [w, l, c] of [[7, 30, COLORS.boost], [4, 20, '#FFFFFF']]) { const f = l * A.turbo * (0.82 + Math.sin(time * 47 + w) * 0.18); x.fillStyle = c; x.globalAlpha = 0.85; x.beginPath(); x.moveTo(-21, -w); x.quadraticCurveTo(-24 - f * 0.5, -w * 0.7, -22 - f, 0); x.quadraticCurveTo(-24 - f * 0.5, w * 0.7, -21, w); x.closePath(); x.fill(); }
    x.strokeStyle = '#FFFFFF'; x.lineWidth = 1.6; x.lineCap = 'round'; for (let i = 0; i < 6; i++) { const f = (time * 3.4 + i * 0.37) % 1, y = (i % 2 ? 1 : -1) * (13 + (i * 5) % 12), s = 34 - f * 80; x.globalAlpha = Math.sin(f * Math.PI) * 0.8 * A.turbo; x.beginPath(); x.moveTo(s, y); x.lineTo(s - 16, y); x.stroke(); } x.globalAlpha = 1;
  }
  x.rotate(A.lean * 0.13); x.translate(0, Math.sin(A.t * 25) * Math.min(1, pace) * 0.35); build(x, G.vehicle, color); paint(x); x.restore();
}
