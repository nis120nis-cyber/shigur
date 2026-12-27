import { CONFIG } from '../config.js';
import { RateQueue, fetchJson, sleep, dist, mLng, M_LAT, clamp, toast } from '../util.js';
import { zoneCache } from './cache.js';

export const FOOD = { restaurant: 'מסעדה', cafe: 'בית קפה', fast_food: 'אוכל מהיר', bakery: 'מאפייה', ice_cream: 'גלידרייה', pub: 'פאב', bar: 'בר', pastry: 'קונדיטוריה', confectionery: 'ממתקים', deli: 'מעדנייה', supermarket: 'סופרמרקט', convenience: 'מכולת', greengrocer: 'ירקנייה', butcher: 'אטליז', kiosk: 'קיוסק' };
const T1_AMENITY = ['restaurant', 'cafe', 'fast_food', 'bakery', 'ice_cream', 'pub', 'bar'];
const T1_SHOP = ['bakery', 'pastry', 'confectionery', 'deli'];
const T2_SHOP = ['supermarket', 'convenience', 'greengrocer', 'butcher', 'kiosk'];
export const tierOf = k => T1_AMENITY.includes(k) || T1_SHOP.includes(k) ? 1 : T2_SHOP.includes(k) ? 2 : 0, isPublic = k => new RegExp(`^(${PUBLIC})$`).test(k);
const PUBLIC = 'school|kindergarten|library|community_centre|townhall|clinic|doctors|pharmacy|bank|post_office|place_of_worship|college|university|hospital|social_facility|theatre|cinema';
const ROADS = 'motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|pedestrian|service|track';
// גם בלי שם: כיכרות וקטעי חיבור, כדי שהתנועה תזרום ברצף
const LINKS = 'motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street';
export const DRIVABLE = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street']);

const queue = new RateQueue(CONFIG.OVERPASS_GAP);
let firstAt = 0; // מתחילים מהשרת האחרון שענה
export function overpassRaw(query, { signal, say, prio = 0, timeout = CONFIG.OVERPASS_TIMEOUT, rounds = 4 } = {}) {
  return queue.add(async () => {
    const n = CONFIG.OVERPASS_ENDPOINTS.length; let err;
    for (let i = 0; i < n * rounds; i++) {
      if (signal?.aborted) throw signal.reason;
      const at = (firstAt + i) % n;
      if (i && i % n === 0) { say?.('שרתי OpenStreetMap עמוסים. מנסה שוב…'); await sleep(1500 + i * 1000); }
      try {
        const json = await fetchJson(CONFIG.OVERPASS_ENDPOINTS[at], { method: 'POST', timeout, signal, body: new URLSearchParams({ data: query }) });
        if (/error|timed out|out of memory/i.test(json.remark || '')) throw new Error(json.remark);
        firstAt = at; return json;
      } catch (e) { err = e; if (signal?.aborted) throw e; console.warn('Overpass', CONFIG.OVERPASS_ENDPOINTS[at], e.message); }
    }
    throw err;
  }, prio);
}

const bbox = ([lng, lat], m) => { const y = m / M_LAT, x = m / mLng(lat); return `(${[lat - y, lng - x, lat + y, lng + x].map(v => v.toFixed(5)).join(',')})`; };
function zoneQuery(c, r) {
  const at = bbox(c, r), named = '["name"]';
  return `[out:json][timeout:25];
nwr["amenity"~"^(${T1_AMENITY.join('|')})$"]${at};out tags center 420;
nwr["shop"~"^(${[...T1_SHOP, ...T2_SHOP].join('|')})$"]${at};out tags center 260;
nwr["addr:street"]["addr:housenumber"]${at};out tags center 520;
nwr["addr:street"][!"addr:housenumber"]${at};out tags center 120;
nwr["amenity"~"^(${PUBLIC})$"]${named}${at};out tags center 80;
way["building"]${named}${at};out tags center 80;
way["leisure"="park"]${named}${at};out tags center 40;
nwr["amenity"~"^(fuel|charging_station)$"]${at};out tags center 90;
nwr["place"~"^(city|town|village|hamlet|isolated_dwelling|suburb|neighbourhood|quarter)$"]${named}${bbox(c, r + 6000)};out tags center 160;
(way["highway"~"^(${ROADS})$"]${named}${at};way["highway"~"^(${LINKS})$"][!"name"]${at};);out tags geom ${roadCap(r)};`;
}
function detailQuery(c, r) {
  const at = bbox(c, r);
  return `[out:json][timeout:25];
way["building"]${at};out tags geom 3500;
way["leisure"="park"]${at};out tags geom 60;
node["highway"="traffic_signals"]${at};out body 300;`;
}
const r5 = v => Math.round(v * 1e5) / 1e5, r6 = v => Math.round(v * 1e6) / 1e6;
const flat = (geom, r) => { const g = []; for (const q of geom) if (q) g.push(r(q.lon), r(q.lat)); return g; };

/* שם שאפשר לקרוא: עברית, אחרת השם המקומי אם הוא באותיות עבריות או לטיניות, אחרת אנגלית */
const READABLE = /[\u0590-\u05FFA-Za-z\u00C0-\u024F]/;
export const nameOf = (t, k = 'name') => (t[`${k}:he`] || (READABLE.test(t[k] || '') ? t[k] : t[`${k}:en`] || t[`${k}:latin`] || (k === 'name' && t.int_name) || t[`${k}:ja-Latn`] || t[`${k}:ja_rm`] || t[`${k}:zh-Latn-pinyin`] || t[`${k}:ko-Latn`] || t[k]) || '').trim();
const roadCap = r => r > 1500 ? 2800 : r <= CONFIG.DENSE_RADIUS ? 3500 : 2300;
function parseZone(json, center, r) {
  const z = { c: center, r, t: Date.now(), full: (json.elements || []).filter(e => e.geometry && e.tags?.highway).length >= roadCap(r) ? 1 : 0, p: [], a: [], b: [], s: [], w: [], l: [], d: [] }, seen = new Set();
  for (const e of json.elements || []) {
    const t = e.tags || {}, id = e.type[0] + e.id;
    if (seen.has(id)) continue;
    const name = nameOf(t);
    if (e.geometry && t.highway) {
      const g = flat(e.geometry, r5);
      if ((name || DRIVABLE.has(t.highway)) && g.length >= 4) { seen.add(id); z.w.push([id, t.highway, name, t.name && t.name !== name ? t.name : 0, g, t.oneway === '-1' ? -1 : t.oneway === 'yes' || t.junction === 'roundabout' ? 1 : 0]); }
      continue;
    }
    const lng = r5(e.lon ?? e.center?.lon ?? NaN), lat = r5(e.lat ?? e.center?.lat ?? NaN);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
    seen.add(id);
    const street = nameOf(t, 'addr:street'), no = /\?/.test(t['addr:housenumber'] || '') ? '' : (t['addr:housenumber'] || '').trim(), city = nameOf(t, 'addr:city');
    if (t.leisure === 'park') z.d.push([id, name, lng, lat]);
    else if (t.place) z.l.push([name, t.place, lng, lat]);
    else if (t.amenity === 'fuel' || t.amenity === 'charging_station') z.s.push([id, t.amenity === 'fuel' ? 1 : 0, name || (t['brand:he'] || t.brand || ''), lng, lat]);
    else if (name && T1_AMENITY.includes(t.amenity)) z.p.push([id, 1, t.amenity, name, lng, lat, street, no, city, t.cuisine || '']);
    else if (name && T1_SHOP.includes(t.shop)) z.p.push([id, 1, t.shop, name, lng, lat, street, no, city]);
    else if (name && T2_SHOP.includes(t.shop)) z.p.push([id, 2, t.shop, name, lng, lat, street, no, city]);
    else if (street) z.a.push([id, street, no, city, lng, lat]);
    else if (name) z.b.push([id, name, lng, lat, city]);
  }
  return z;
}
function parseDetail(json, center, r) {
  const z = { c: center, r, t: Date.now(), g: [], k: [], n: [] };
  for (const e of json.elements || []) {
    const t = e.tags || {}, id = e.type[0] + e.id;
    if (e.geometry && t.building) { if (!/^(roof|canopy|carport|no)$/.test(t.building)) { const g = flat(e.geometry, r6); if (g.length >= 8) z.g.push([id, g]); } }
    else if (e.geometry) { const g = flat(e.geometry, r5); if (g.length >= 8) z.k.push([id, g]); }
    else if (t.highway === 'traffic_signals' && Number.isFinite(e.lon)) z.n.push([id, 's', r6(e.lon), r6(e.lat), nameOf(t)]);
  }
  return z;
}
async function fetchZone(kind, center, r, opt) {
  const hit = zoneCache.get(kind, center, r); if (hit) return hit;
  const z = kind === 'main' ? parseZone(await overpassRaw(zoneQuery(center, r), opt), center, r) : parseDetail(await overpassRaw(detailQuery(center, r), opt), center, r);
  zoneCache.put(kind, z); return z;
}

/* ---------- העולם הטעון ---------- */
export const W = { center: null, radius: 0, dense: null, full: false, quick: null, detail: null, pois: new Map(), addr: new Map(), pub: new Map(), stations: new Map(), greens: new Map(), roads: new Map(), places: new Map(), buildings: new Map(), parks: new Map(), nodes: new Map(), grid: new Map(), joints: new Map(), heName: new Map(), bad: new Set() };
const CELL = 0.0012, jointKey = p => `${p[0].toFixed(5)},${p[1].toFixed(5)}`;
export function clearWorld() { for (const v of Object.values(W)) if (v?.clear) v.clear(); W.center = W.detail = W.dense = W.quick = null; W.full = false; W.radius = 0; }
function mergeZone(z) {
  for (const [id, tier, kind, name, lng, lat, street, no, city, cuisine] of z.p) if (!W.pois.has(id)) W.pois.set(id, { id, tier, kind, name, at: [lng, lat], street, no, city, cuisine });
  for (const [id, street, no, city, lng, lat] of z.a) W.addr.set(id, { id, street, no, city, at: [lng, lat] });
  for (const [id, name, lng, lat, city] of z.b) W.pub.set(id, { id, name, city, at: [lng, lat], street: '', no: '' });
  for (const [id, fuel, name, lng, lat] of z.s) W.stations.set(id, { id, fuel: !!fuel, name, at: [lng, lat] });
  for (const [id, name, lng, lat] of z.d) W.greens.set(id, { id, name, at: [lng, lat] });
  for (const [name, type, lng, lat] of z.l) W.places.set(`${name}|${lng}`, { name, type, at: [lng, lat] });
  for (const [id, cls, name, orig, g, oneway] of z.w) {
    if (orig) W.heName.set(orig, name);
    if (W.roads.has(id)) continue;
    const pts = [], cum = [0]; let x0 = 180, x1 = -180, y0 = 90, y1 = -90;
    for (let i = 0; i < g.length; i += 2) { pts.push([g[i], g[i + 1]]); x0 = Math.min(x0, g[i]); x1 = Math.max(x1, g[i]); y0 = Math.min(y0, g[i + 1]); y1 = Math.max(y1, g[i + 1]); }
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
    const mid = [(x0 + x1) / 2, (y0 + y1) / 2], road = { id, cls, name, oneway, pts, cum, len: cum[cum.length - 1], mid, rad: dist(mid, [x1, y1]) };
    W.roads.set(id, road); indexRoad(road);
  }
}
/* נתוני ההתחלה המהירה (מזהה שמתחיל ב־t) מתחלפים כשמגיע האזור המלא */
const isQuick = id => typeof id === 'string' && id[0] === 't';
function dropQuick() {
  W.full = true; if (!W.quick) return; W.quick = null; for (const m of [W.pois, W.pub, W.stations, W.roads]) for (const k of m.keys()) if (isQuick(k)) m.delete(k); W.places.clear(); W.grid.clear(); W.joints.clear(); for (const r of W.roads.values()) indexRoad(r);
}
export function mergeQuick(z) { if (W.full) return false; mergeZone(z); for (const [id, ring] of z.g) W.buildings.set(id, ring); W.quick = [...z.c]; return true; }
function indexRoad(road) {
  road.pts.forEach((p, i) => { const k = jointKey(p); let j = W.joints.get(k); if (!j) W.joints.set(k, j = []); j.push([road, i]); });
  for (let i = 1; i < road.pts.length; i++) {
    const a = road.pts[i - 1], b = road.pts[i], n = Math.ceil(Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) / CELL * 2) + 1;
    let prev = '';
    for (let k = 0; k <= n; k++) {
      const key = `${Math.floor((a[0] + (b[0] - a[0]) * k / n) / CELL)},${Math.floor((a[1] + (b[1] - a[1]) * k / n) / CELL)}`;
      if (key === prev) continue; prev = key;
      let cell = W.grid.get(key); if (!cell) W.grid.set(key, cell = []);
      cell.push([a, b, road, i]);
    }
  }
}
function prune(pos, limit) {
  const far = p => dist(p, pos) > limit;
  for (const m of [W.pois, W.addr, W.pub, W.stations, W.greens]) for (const [k, v] of m) if (far(v.at)) m.delete(k);
  for (const [k, v] of W.places) if (dist(v.at, pos) > limit + 8000) W.places.delete(k);
  let cut = false;
  for (const [k, v] of W.roads) if (dist(v.mid, pos) - v.rad > limit) { W.roads.delete(k); cut = true; }
  if (cut) { W.grid.clear(); W.joints.clear(); for (const r of W.roads.values()) indexRoad(r); }
}
/* הכבישים שיוצאים מצומת. at הוא נקודה על כביש. */
export const roadsAt = p => W.joints.get(jointKey(p)) || [];

export function projectSeg(p, a, b) {
  const kx = mLng(p[1]), ax = (a[0] - p[0]) * kx, ay = (a[1] - p[1]) * M_LAT, bx = (b[0] - p[0]) * kx, by = (b[1] - p[1]) * M_LAT;
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? clamp(-(ax * dx + ay * dy) / l, 0, 1) : 0;
  return { d: Math.hypot(ax + dx * t, ay + dy * t), t, at: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] };
}
/* הכביש הקרוב. s הוא המרחק במטרים לאורך הכביש. */
export function nearestRoad(p, ok) {
  const cx = Math.floor(p[0] / CELL), cy = Math.floor(p[1] / CELL); let best = null;
  for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) for (const [a, b, road, i] of W.grid.get(`${x},${y}`) || []) {
    if (ok && !ok(road)) continue;
    const q = projectSeg(p, a, b);
    if (!best || q.d < best.d) best = { ...q, road, a, b, i };
  }
  if (best) best.s = best.road.cum[best.i - 1] + (best.road.cum[best.i] - best.road.cum[best.i - 1]) * best.t;
  return best;
}
/* נקודה וכיוון במרחק s לאורך כביש */
export function alongRoad(road, s) {
  s = clamp(s, 0, road.len); let i = 1; while (i < road.cum.length - 1 && road.cum[i] < s) i++;
  const a = road.pts[i - 1], b = road.pts[i], l = road.cum[i] - road.cum[i - 1], t = l ? (s - road.cum[i - 1]) / l : 0;
  return { at: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], a, b, i };
}
const PLACE_W = { city: 4, town: 2.2, village: 1.1, hamlet: 0.8, isolated_dwelling: 0.5 };
export function townAt(p) {
  let best = null, score = Infinity;
  for (const pl of W.places.values()) { const w = PLACE_W[pl.type]; if (!w) continue; const s = dist(p, pl.at) / w; if (s < score) { score = s; best = pl; } }
  return best ? best.name : '';
}
export function pickupList() {
  const all = [...W.pois.values()].filter(p => !W.bad.has(p.id)), t1 = all.filter(p => p.tier === 1);
  return t1.length < CONFIG.TIER1_ENOUGH ? all : t1;
}
/* יעדים: כתובות מתויגות. אם יש פחות מ־10, מצרפים מבנים בעלי שם וקטעי רחוב אמיתיים. */
export function dropList() {
  const uniq = new Map();
  for (const a of W.addr.values()) if (!W.bad.has(a.id)) uniq.set(`${a.street}|${a.no}|${a.city}`, a);
  const list = [...uniq.values()];
  if (list.length >= CONFIG.TAGGED_ENOUGH) return list;
  for (const b of W.pub.values()) if (!W.bad.has(b.id)) list.push(b);
  for (const r of W.roads.values()) {
    if (!r.name || ['motorway', 'trunk'].includes(r.cls)) continue;
    const at = r.pts[Math.floor(r.pts.length / 2)], id = `${r.id}m`;
    if (!W.bad.has(id) && !list.some(o => o.street === r.name && dist(o.at, at) < 250)) list.push({ id, street: r.name, no: '', city: '', at, road: true });
  }
  return list;
}
export const heStreet = n => { const s = W.heName.get(n) || n || ''; return /^\d+$/.test(s) ? `כביש ${s}` : s; };

/* alive() מחזיר false כשהשחקן כבר עבר למקום אחר */
export async function loadAdaptive(center, { alive, say, signal }) {
  for (let i = 0; i < CONFIG.RADII.length; i++) {
    const r = CONFIG.RADII[i]; let z;
    say?.(i === 0 ? 'טוען עסקים, כתובות ורחובות אמיתיים מ־OpenStreetMap…' : `מרחיב את רדיוס החיפוש ל־${r / 1000} ק״מ כדי למצוא מקומות אמיתיים בסביבה…`);
    try { z = await fetchZone('main', center, r, { signal, say }); }
    catch (e) { if (i && alive() && pickupList().length && dropList().length) return; throw e; }
    if (!alive()) return;
    if (!W.full) dropQuick(); mergeZone(z); W.center = z.c; W.radius = r;
    if (!i) W.dense = z.full ? z.c : null;
    const near = l => l.filter(o => dist(o.at, center) < r * 1.2).length;
    if (near(pickupList()) >= CONFIG.MIN_PICKUPS && near(dropList()) >= CONFIG.MIN_DROPS) return;
  }
}
/* מרכז עיר צפוף: משלים ברקע את הרחובות שהשרת חתך. מחזיר true אם נוסף משהו. */
export async function loadDense({ alive, signal }) {
  const c = W.dense; if (!c) return false; W.dense = null;
  const z = await fetchZone('main', c, CONFIG.DENSE_RADIUS, { signal, rounds: 2 }); if (!alive()) return false; mergeZone(z); W.radius = CONFIG.DENSE_RADIUS; return true;
}
/* בניינים ופרטי רחוב סביב נקודה. מחזיר true אם נוסף משהו. */
export async function loadDetail(center, { alive, signal }) {
  const z = await fetchZone('detail', center, CONFIG.DETAIL_RADIUS, { signal, rounds: 3 });
  if (!alive()) return false;
  const far = p => dist(p, center) > CONFIG.DETAIL_RADIUS * 3, pts = g => { const o = []; for (let i = 0; i < g.length; i += 2) o.push([g[i], g[i + 1]]); return o; };
  for (const m of [W.buildings, W.parks]) for (const [k, v] of m) if (isQuick(k) || far(v[0])) m.delete(k);
  for (const [k, v] of W.nodes) if (far(v.at)) W.nodes.delete(k);
  for (const [id, g] of z.g) W.buildings.set(id, pts(g));
  for (const [id, g] of z.k) W.parks.set(id, pts(g));
  for (const [id, k, lng, lat, name] of z.n) W.nodes.set(id, { id, k, at: [lng, lat], name });
  W.detail = z.c; return true;
}

/* הזרמה בזמן רכיבה */
const stream = { main: { busy: false, next: 0 }, detail: { busy: false, next: 0 } };
export function streamWorld(pos, { alive, onMain, onDetail }) {
  const run = async (s, fn) => { s.busy = true; try { await fn(); s.next = Date.now() + 8000; } catch (e) { s.next = Date.now() + 25000; console.warn('stream', e.message); } finally { s.busy = false; } };
  const ready = s => !s.busy && Date.now() >= s.next, here = [...pos];
  if (W.center && ready(stream.main) && dist(pos, W.center) > W.radius * CONFIG.STREAM_AT) run(stream.main, async () => {
    await loadAdaptive(here, { alive }); if (!alive()) return;
    prune(here, Math.max(6000, W.radius * 2.2)); onMain(); const t = townAt(here); toast(t ? `נטען אזור חדש: ${t}` : 'נטען אזור חדש'); if (await loadDense({ alive })) onMain();
  });
  if (ready(stream.detail) && (!W.detail || dist(pos, W.detail) > CONFIG.DETAIL_RADIUS * CONFIG.DETAIL_STREAM_AT)) run(stream.detail, async () => { if (await loadDetail(here, { alive })) onDetail(); });
}
export const resetStream = () => { stream.main.next = stream.detail.next = 0; };
