import { CONFIG } from '../config.js';
import { RateQueue, fetchJson, dist } from '../util.js';
const queue = new RateQueue(CONFIG.OSRM_GAP);
const osrm = (path, prio) => queue.add(async () => {
  const j = await fetchJson(CONFIG.OSRM + path);
  if (j.code !== 'Ok') throw Object.assign(new Error(j.code), { osrm: true });
  return j;
}, prio);
export const osrmNearest = (p, prio = 0) => osrm(`/nearest/v1/driving/${p[0].toFixed(6)},${p[1].toFixed(6)}?number=1`, prio).then(j => j.waypoints[0]);
export async function osrmRoute(points) {
  const c = points.map(p => `${p[0].toFixed(6)},${p[1].toFixed(6)}`).join(';');
  const j = await osrm(`/route/v1/driving/${c}?overview=full&geometries=geojson&steps=false`, 5);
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
    legs.push({ coords, dist: leg.distance }); from = to;
  });
  return { legs, distance: route.distance, waypoints: j.waypoints };
}
