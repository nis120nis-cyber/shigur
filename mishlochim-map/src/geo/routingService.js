import { CONFIG } from '../config.js';
import { RateQueue, fetchJson, dist } from '../util.js';
import { heStreet } from './osmService.js';
const queue = new RateQueue(CONFIG.OSRM_GAP);
const osrm = (path, prio) => queue.add(async () => {
  const j = await fetchJson(CONFIG.OSRM + path);
  if (j.code !== 'Ok') throw Object.assign(new Error(j.code), { osrm: true });
  return j;
}, prio);
export const osrmNearest = (p, prio = 0) => osrm(`/nearest/v1/driving/${p[0].toFixed(6)},${p[1].toFixed(6)}?number=1`, prio).then(j => j.waypoints[0]);
function measure(coords) { const cum = [0]; for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + dist(coords[i - 1], coords[i])); return { cum, len: cum[cum.length - 1] }; }
const SIDE = { left: 'שמאלה', right: 'ימינה', 'slight left': 'קלות שמאלה', 'slight right': 'קלות ימינה', 'sharp left': 'חדה שמאלה', 'sharp right': 'חדה ימינה' };
const NTH = ['', 'הראשונה', 'השנייה', 'השלישית', 'הרביעית', 'החמישית', 'השישית'];
/* הוראות OSRM לעברית. at הוא המרחק במטרים מתחילת הקטע. */
function parseTurns(steps, leg) {
  const out = []; let from = 0;
  for (const st of steps) {
    const m = st.maneuver || {}, name = heStreet((st.name || '').trim()), to = name ? ` ל${/^כביש/.test(name) ? '' : 'רח׳ '}${name}` : ''; if (m.type === 'depart' || m.type === 'arrive') continue;
    let icon = '', text = '';
    if (m.type === 'roundabout' || m.type === 'rotary') { icon = 'round'; text = `בכיכר, צא ביציאה ${NTH[m.exit] || m.exit || 'הבאה'}${to}`; }
    else if (m.type === 'exit roundabout' || m.type === 'exit rotary') continue;
    else if (m.modifier === 'uturn') { icon = 'uturn'; text = 'בצע פרסה'; }
    else if (SIDE[m.modifier]) { icon = m.modifier.includes('left') ? 'left' : 'right'; const keep = /slight/.test(m.modifier) || m.type === 'fork'; text = `${keep ? 'היצמד' : 'פנה'} ${SIDE[m.modifier].replace(/^קלות /, '')}${keep ? to.replace(/^ ל/, ' אל ') : to}`; }
    else continue; // המשך ישר לא מצריך הודעה
    let best = Infinity, at = from; // הקודקוד הקרוב לנקודת התמרון, תמיד קדימה
    for (let i = 0; i < leg.coords.length; i++) if (leg.cum[i] >= from - 1) { const d = dist(leg.coords[i], m.location); if (d < best - 0.5) { best = d; at = leg.cum[i]; } }
    if (best < 60) { from = at; out.push({ at, icon, text, name }); }
  }
  return out;
}
export async function osrmRoute(points) {
  const c = points.map(p => `${p[0].toFixed(6)},${p[1].toFixed(6)}`).join(';');
  const j = await osrm(`/route/v1/driving/${c}?overview=full&geometries=geojson&steps=true`, 5);
  const route = j.routes[0], line = route.geometry.coordinates, legs = [];
  // מחלקים את הקו לקטעים לפי נקודות העצירה והמרחק של כל קטע
  let from = 0, run = 0, want = 0; const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(run += dist(line[i - 1], line[i]));
  const scale = route.distance ? run / route.distance : 1;
  route.legs.forEach((leg, k) => {
    want += leg.distance * scale;
    let to = line.length - 1;
    if (k < route.legs.length - 1) {
      let best = Infinity;
      for (let i = from; i < line.length; i++) { const s = Math.abs(cum[i] - want) * 0.3 + dist(line[i], j.waypoints[k + 1].location); if (s < best) { best = s; to = i; } }
    }
    const end = j.waypoints[k + 1].location, coords = line.slice(from, to + 1);
    if (!coords.length || dist(coords[coords.length - 1], end) > 1) coords.push(end);
    if (coords.length < 2) coords.unshift(j.waypoints[k].location);
    legs.push({ coords, dist: leg.distance, ...measure(coords) }); legs[k].turns = parseTurns(leg.steps || [], legs[k]); from = to;
  });
  return { legs, distance: route.distance, waypoints: j.waypoints };
}
