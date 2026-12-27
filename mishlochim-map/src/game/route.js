/* המסלול הפעיל: הקטע הנוכחי, כמה ממנו נעשה, והפנייה הבאה */
import { projectSeg } from '../geo/osmService.js';
export const R = { coords: null, cum: null, len: 0, s: 0, i: 1, at: null, turns: [], later: [], off: 0, offT: 0 };
export function setLeg(legs) { const l = legs?.[0]; if (!l) { Object.assign(R, { coords: null, cum: null, len: 0, s: 0, i: 1, at: null, turns: [], later: [], off: 0, offT: 0 }); return; } Object.assign(R, { coords: l.coords, cum: l.cum, len: l.len, s: 0, i: 1, at: l.coords[0], turns: l.turns.map(t => ({ ...t })), later: legs.slice(1).map(x => x.coords), off: 0, offT: 0 }); }
/* מחפש את הנקודה הקרובה סביב ההתקדמות האחרונה, כדי שלא לקפוץ לרחוב מקביל */
export function track(pos, dt) {
  if (!R.coords) return; let best = null; const scan = (a, b) => { for (let i = 1; i < R.coords.length; i++) { if (R.cum[i] < a || R.cum[i - 1] > b) continue; const q = projectSeg(pos, R.coords[i - 1], R.coords[i]), s = R.cum[i - 1] + (R.cum[i] - R.cum[i - 1]) * q.t, score = q.d + Math.abs(s - R.s) * 0.04; if (!best || score < best.score) best = { ...q, s, i, score }; } };
  scan(R.s - 25, R.s + 90); if (!best || best.d > 30) scan(0, Infinity); if (!best) return;
  R.off = best.d; if (best.d < 40) { R.s = best.s; R.i = best.i; R.at = best.at; R.offT = 0; } else R.offT += dt;
}
export const remaining = () => Math.max(0, R.len - R.s);
export function nextTurn() { const t = R.turns.find(x => x.at > R.s + 4); return t ? { ...t, d: t.at - R.s } : null; }
