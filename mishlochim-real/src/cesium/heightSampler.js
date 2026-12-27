/* גובה פני הכביש.
 * דוגמים את האריחים ברשת צפופה לאורך הכבישים שליד השחקן, מסננים צמרות עצים, גשרים וכבלים,
 * ומשם והלאה כל רכב מקבל גובה מאינטרפולציה בלבד. אין דגימה לכל רכב בכל פריים. */
import { Cartographic } from 'cesium';
import { W, nearestRoad, alongRoad } from '../geo/osmService.js';
import { dist, clamp, damp } from '../util.js';

const STEP = 12, NEAR = 280, REFINE = 90, MAX_SLOPE = 0.2;
let scene, tileset, hideable = [], queue = [], scanAt = 0, scanPos = null;
export const H = { base: 0, rider: 0, target: 0, ready: false, samples: 0, rejected: 0 };

export function initHeights(s, t, collections) { scene = s; tileset = t; hideable = collections; }
export function resetHeights() { queue = []; scanAt = 0; scanPos = null; H.ready = false; }
export const setTileset = t => { tileset = t; };

/* מסתירים את כל מה שהמשחק הוסיף, כדי שקרן הגובה תפגע רק בצילום */
function withoutProps(fn) {
  const was = hideable.map(c => c.show); hideable.forEach(c => { c.show = false; });
  try { return fn(); } finally { hideable.forEach((c, i) => { c.show = was[i]; }); }
}
const probe = new Cartographic();
function raw(p) {
  Cartographic.fromDegrees(p[0], p[1], 0, probe); H.samples++;
  try { if (scene.sampleHeightSupported) { const h = scene.sampleHeight(probe, undefined, 0.4); if (h !== undefined) return h; } return tileset?.getHeight(probe, scene); }
  catch { return undefined; }
}

/* מסנן חריגים: חציון מקומי נגד בורות, ואז מעטפת תחתונה עם שיפוע מוגבל נגד צמרות וגשרים.
 * s בסדר עולה, h עם NaN היכן שאין דגימה. מחזיר מערך מלא היכן שיש ממה להשלים. */
export function cleanProfile(s, h, step = STEP) {
  const n = h.length, out = new Float64Array(n).fill(NaN), ok = [];
  for (let i = 0; i < n; i++) {
    if (Number.isNaN(h[i])) continue;
    const win = []; for (let k = Math.max(0, i - 6); k <= Math.min(n - 1, i + 6); k++) if (!Number.isNaN(h[k])) win.push(h[k]);
    win.sort((a, b) => a - b);
    // בור ברשת הצילום: נמוך בהרבה גם מהרבעון התחתון של הסביבה
    if (win.length >= 5 && h[i] < win[Math.floor(win.length * 0.25)] - 5) continue;
    ok.push(i);
  }
  const env = new Map();
  for (const i of ok) env.set(i, h[i]);
  let last = null;
  for (const i of ok) { if (last !== null) env.set(i, Math.min(env.get(i), env.get(last) + MAX_SLOPE * (s[i] - s[last]) + 0.35)); last = i; }
  last = null;
  for (const i of [...ok].reverse()) { if (last !== null) env.set(i, Math.min(env.get(i), env.get(last) + MAX_SLOPE * (s[last] - s[i]) + 0.35)); last = i; }
  // נקודה שהמעטפת הורידה ביותר ממטר היא חריג: משלימים אותה בקו ישר מהשכנות התקינות
  const good = ok.filter(i => h[i] - env.get(i) < 1); H.rejected += ok.length - good.length;
  for (const i of good) out[i] = h[i];
  for (let g = 1; g < good.length; g++) {
    const a = good[g - 1], b = good[g]; if (b - a < 2 || s[b] - s[a] > step * 14) continue;
    for (let i = a + 1; i < b; i++) out[i] = h[a] + (h[b] - h[a]) * (s[i] - s[a]) / (s[b] - s[a]);
  }
  // החלקה קלה
  const sm = out.slice();
  for (let i = 1; i < n - 1; i++) if (!Number.isNaN(out[i - 1]) && !Number.isNaN(out[i]) && !Number.isNaN(out[i + 1])) sm[i] = (out[i - 1] + out[i] * 2 + out[i + 1]) / 4;
  return sm;
}

function profile(road) {
  if (road.prof) return road.prof;
  const n = Math.max(2, Math.ceil(road.len / STEP) + 1), s = Array.from({ length: n }, (_, i) => road.len * i / (n - 1));
  return road.prof = { s, at: s.map(v => alongRoad(road, v).at), raw: new Float64Array(n).fill(NaN), from: new Float32Array(n).fill(1e9), h: new Float64Array(n).fill(NaN), dirty: false };
}
function scan(pos) {
  queue = [];
  for (const r of W.roads.values()) {
    if (dist(r.mid, pos) - r.rad > NEAR) continue;
    const p = profile(r);
    for (let i = 0; i < p.s.length; i++) {
      const d = dist(p.at[i], pos);
      // דגימה מרחוק נעשתה על אריח גס, ולכן חוזרים עליה פעם אחת מקרוב
      if (d < NEAR && (p.from[i] === 1e9 || (p.from[i] > REFINE * 1.4 && d < REFINE))) queue.push([d, r, i]);
    }
  }
  queue.sort((a, b) => b[0] - a[0]); scanAt = performance.now(); scanPos = [...pos];
}
/* נקרא בכל פריים עם תקציב זמן קטן */
export function pumpHeights(pos, budgetMs = 3) {
  if (!scanPos || dist(scanPos, pos) > 30 || (performance.now() - scanAt > 2500 && !queue.length)) scan(pos);
  if (!queue.length) return;
  const end = performance.now() + budgetMs, touched = new Set();
  withoutProps(() => {
    do {
      const [d, r, i] = queue.pop(), p = r.prof; if (!p) continue;
      const h = raw(p.at[i]); if (h === undefined) continue;
      p.raw[i] = h; p.from[i] = d; touched.add(r);
    } while (queue.length && performance.now() < end);
  });
  for (const r of touched) r.prof.h = cleanProfile(r.prof.s, r.prof.raw);
}

export function roadHeight(road, s) {
  const p = road.prof; if (!p) return NaN;
  const f = clamp(s / road.len, 0, 1) * (p.s.length - 1), i = Math.min(Math.floor(f), p.s.length - 2), a = p.h[i], b = p.h[i + 1];
  if (Number.isNaN(a)) return b; if (Number.isNaN(b)) return a;
  return a + (b - a) * (f - i);
}
/* הגובה הטוב ביותר הידוע בנקודה, בלי דגימה חדשה */
export function heightAt(p, fallback = H.rider) {
  const r = nearestRoad(p, q => q.prof); if (!r || r.d > 60) return fallback;
  const h = roadHeight(r.road, r.s); return Number.isNaN(h) ? fallback : h;
}

/* דגימה חד־פעמית ברזולוציה מלאה: נקודת הזינוק ויעדים רחוקים */
export async function sampleDetailed(points, timeout = 9000) {
  const c = points.map(p => Cartographic.fromDegrees(p[0], p[1]));
  if (!scene.sampleHeightSupported) return points.map(p => raw(p) ?? NaN);
  const exclude = []; for (const col of hideable) for (let i = 0; i < col.length; i++) exclude.push(col.get(i));
  const res = await Promise.race([scene.sampleHeightMostDetailed(c, exclude, 0.4), new Promise(r => setTimeout(() => r(null), timeout))]).catch(() => null);
  return points.map((_, i) => res?.[i]?.height ?? NaN);
}
/* גובה התחלתי: נקודות סביב הזינוק, והרבעון התחתון שלהן הוא הכביש */
export async function groundAround(p, ring) {
  const h = (await sampleDetailed([p, ...ring])).filter(v => !Number.isNaN(v)).sort((a, b) => a - b);
  return h.length ? h[Math.floor(h.length * 0.25)] : NaN;
}
export function placeRider(h) { H.base = H.rider = H.target = h; H.ready = true; }

let nextOff = 0;
/* גובה הרוכב: על כביש מהפרופיל, מחוץ לכביש דגימה ב־8 הרץ, ובסוף מסנן מעביר נמוכים */
export function updateRider(pos, speed, dt, near) {
  let h = NaN;
  if (near && near.d < 9) h = roadHeight(near.road, near.s);
  const now = performance.now();
  if (Number.isNaN(h) && now > nextOff) {
    nextOff = now + 125;
    const v = withoutProps(() => raw(pos));
    // קפיצה גדולה משיפוע סביר היא צמרת או גג, לא קרקע
    if (v !== undefined && Math.abs(v - H.target) < 0.9 + Math.abs(speed) * 0.05) h = v;
    else if (near) { const r = roadHeight(near.road, near.s); if (!Number.isNaN(r) && near.d < 60) h = r; }
  }
  if (!Number.isNaN(h)) H.target = h;
  H.rider = damp(H.rider, H.target, 7, dt); return H.rider;
}
/* גובה פני השטח ממש, כולל גגות וצמרות: למניעת כניסת המצלמה לתוך הצילום */
export const surfaceAt = p => withoutProps(() => raw(p));
