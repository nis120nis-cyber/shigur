/* התחלה מהירה: אריחי OpenFreeMap (נתוני OpenStreetMap) שהמפה טוענת ממילא מכילים כבישים, בניינים ועסקים.
   משחקים מהם מיד, ו־Overpass משלים ברקע כתובות מלאות. מכאן מגיעים גם שמות הערים לכרטיסי הטיסה. */
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { CONFIG } from '../config.js';
import { nameOf, tierOf, isPublic, projectSeg } from './osmService.js';
import { fetchJson, dist, globe, pick, RAD } from '../util.js';

const Z = 14, REACH = 1400;
let tpl = null;
const template = () => tpl ??= fetchJson(CONFIG.OPENFREEMAP).then(j => j.tiles[0]).catch(e => { tpl = null; throw e; });
const tileAt = (p, z) => [(p[0] + 180) / 360 * 2 ** z, (1 - Math.asinh(Math.tan(p[1] * RAD)) / Math.PI) / 2 * 2 ** z];
async function tile(z, x, y, signal) {
  const url = (await template()).replace('{z}', z).replace('{x}', x).replace('{y}', y), ctl = signal ? AbortSignal.any?.([signal, AbortSignal.timeout(12000)]) ?? signal : undefined, r = await fetch(url, { signal: ctl });
  if (!r.ok) throw new Error(`tile ${r.status}`); return new VectorTile(new PbfReader(await r.arrayBuffer()));
}
const CLS = { motorway: 'motorway', trunk: 'trunk', primary: 'primary', secondary: 'secondary', tertiary: 'tertiary', minor: 'residential', service: 'service', track: 'track' };
const each = (layer, fn) => { for (let i = 0; i < (layer?.length || 0); i++) { const f = layer.feature(i); fn(f, f.properties, i); } };
const parts = g => g.type === 'LineString' || g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
const near = (line, c) => line.some(p => dist(p, c) < REACH), flat = l => l.flatMap(p => [Math.round(p[0] * 1e5) / 1e5, Math.round(p[1] * 1e5) / 1e5]);

/* שם לכביש בלי שם: השכבה של השמות נפרדת, ולכן מחפשים את הקו הקרוב ביותר */
function namer(lines) {
  const C = 0.001, grid = new Map(); for (const { name, pts } of lines) for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], n = Math.ceil(Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) / C * 2) + 1; let last = ''; for (let k = 0; k <= n; k++) { const key = `${Math.floor((a[0] + (b[0] - a[0]) * k / n) / C)},${Math.floor((a[1] + (b[1] - a[1]) * k / n) / C)}`; if (key === last) continue; last = key; if (!grid.has(key)) grid.set(key, []); grid.get(key).push([a, b, name]); } }
  return p => { let best = 9, name = ''; const cx = Math.floor(p[0] / C), cy = Math.floor(p[1] / C); for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) for (const [a, b, n] of grid.get(`${x},${y}`) || []) { const d = projectSeg(p, a, b).d; if (d < best) { best = d; name = n; } } return name; };
}
/* אותו מבנה כמו אזור מ־Overpass, ובנוסף g: בניינים */
export async function quickZone(center, { signal } = {}) {
  const [fx, fy] = tileAt(center, Z), at = []; for (let x = Math.floor(fx - 0.3); x <= Math.floor(fx + 0.3); x++) for (let y = Math.floor(fy - 0.3); y <= Math.floor(fy + 0.3); y++) at.push([x, y]);
  const got = (await Promise.allSettled(at.map(async ([x, y]) => [await tile(Z, x, y, signal), x, y]))).filter(r => r.status === 'fulfilled').map(r => r.value); if (!got.length) throw new Error('no tiles');
  const z = { c: center, r: REACH, p: [], a: [], b: [], s: [], w: [], l: [], d: [], g: [] }, lines = [], roads = [];
  for (const [t, x, y] of got) {
    const id = (l, i) => `t${x}/${y}/${l}${i}`, geo = f => f.toGeoJSON(x, y, Z).geometry, spot = (l, fn) => each(t.layers[l], (f, p, i) => { const q = f.loadGeometry()[0]?.[0]; if (!q || q.x < 0 || q.y < 0 || q.x >= f.extent || q.y >= f.extent) return; const c = geo(f).coordinates; fn(p, typeof c[0] === 'number' ? c : c[0], i); });
    spot('poi', (p, c, i) => { const name = nameOf(p), kind = p.subclass, tier = tierOf(kind); if (kind === 'fuel' || kind === 'charging_station') z.s.push([id('s', i), kind === 'fuel' ? 1 : 0, name, ...c]); else if (name && dist(c, center) < REACH) { if (tier) z.p.push([id('p', i), tier, kind, name, ...c, '', '', '']); else if (isPublic(kind)) z.b.push([id('b', i), name, ...c, '']); } });
    spot('place', (p, c) => { const name = nameOf(p); if (name) z.l.push([name, p.class, ...c]); });
    each(t.layers.transportation_name, (f, p) => { const name = nameOf(p); if (name && p.subclass !== 'junction' && CLS[p.class]) for (const pts of parts(geo(f))) if (near(pts, center)) lines.push({ name, pts }); });
    each(t.layers.transportation, (f, p, i) => { const cls = p.class === 'path' ? p.subclass === 'pedestrian' && f.type === 2 ? 'pedestrian' : '' : CLS[p.class]; if (cls && f.type === 2) parts(geo(f)).forEach((pts, k) => { if (pts.length > 1 && near(pts, center)) roads.push([id(`w${k}-`, i), cls, pts, p.oneway === 1 ? 1 : p.oneway === -1 ? -1 : 0]); }); });
    each(t.layers.building, (f, p, i) => { if (f.type === 3 && !p.hide_3d) { const g = geo(f); (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).forEach((poly, k) => { if (dist(poly[0][0], center) < 900) z.g.push([id(`g${k}-`, i), poly[0]]); }); } });
  }
  const find = namer(lines); for (const [id, cls, pts, oneway] of roads) { const m = pts.length >> 1, mid = [(pts[m - 1][0] + pts[m][0]) / 2, (pts[m - 1][1] + pts[m][1]) / 2]; z.w.push([id, cls, find(mid), 0, flat(pts), oneway]); }
  return z;
}

/* שלוש ערים גדולות אמיתיות, נבחרות באקראי מהאריחים של מפת העולם */
let pool = [];
export async function someCities(from, n = 3) {
  for (let k = 0; k < 6 && pool.filter(c => globe(c.at, from) > 3e5).length < n * 4; k++) {
    const x = Math.floor(Math.random() * 8), y = 2 + Math.floor(Math.random() * 3); let t; try { t = await tile(3, x, y); } catch (e) { console.warn('cities', e.message); continue; }
    each(t.layers.place, (f, p) => { if (p.class !== 'city' || p.rank > 4) return; const at = f.toGeoJSON(x, y, 3).geometry.coordinates, name = p['name:he'] || nameOf(p); if (name && !pool.some(c => c.name === name)) pool.push({ name, at }); });
  }
  const far = pool.filter(c => globe(c.at, from) > 3e5), out = []; while (out.length < n && far.length) { const c = pick(far); far.splice(far.indexOf(c), 1); out.push(c); } return out;
}
