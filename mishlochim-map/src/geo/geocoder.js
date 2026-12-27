import { CONFIG } from '../config.js';
import { RateQueue, fetchJson, inBox, dist } from '../util.js';
import { overpassRaw } from './osmService.js';
const queue = new RateQueue(CONFIG.NOMINATIM_GAP);

const LANG = 'he,en', regions = new Intl.DisplayNames(['he'], { type: 'region', fallback: 'none' });
const country = cc => { try { return regions.of(cc.toUpperCase()) || ''; } catch { return ''; } };
/* השלמה אוטומטית. הקורא אחראי ל־debounce של 400ms ומעלה. */
export async function suggest(q) {
  const j = await fetchJson(`${CONFIG.PHOTON}?q=${encodeURIComponent(q)}&limit=6${/^[\x00-\x7f]+$/.test(q) ? '&lang=en' : ''}`, { timeout: 9000 });
  const seen = new Set();
  return (j.features || []).map(f => {
    const p = f.properties || {}, title = p.name || [p.street, p.housenumber].filter(Boolean).join(' ') || p.city || '';
    return { title, at: f.geometry.coordinates, cc: (p.countrycode || '').toLowerCase(), sub: [...new Set([p.name && p.street ? [p.street, p.housenumber].filter(Boolean).join(' ') : '', p.district, p.city, p.state])].filter(x => x && x !== title).slice(0, 2).concat(country(p.countrycode || '') || p.country || []).join(', ') };
  }).filter(r => { const k = `${r.title}|${r.sub}`; if (!r.title || seen.has(k) || !inBox(r.at)) return false; seen.add(k); return true; });
}

async function nominatimSearch(q) {
  const j = await queue.add(() => fetchJson(`${CONFIG.NOMINATIM}/search?q=${encodeURIComponent(q)}&accept-language=${LANG}&format=jsonv2&limit=6`), 5);
  // ערים ויישובים לפני תחנות ועסקים, ובלי כפילויות
  const area = r => (['place', 'boundary'].includes(r.category) ? 0 : 1); return j.sort((x, y) => area(x) - area(y)).map(r => { const parts = r.display_name.split(', '), title = r.name || parts[0]; return { title, sub: [...new Set([...parts.filter(x => x !== title && !/^\d+$/.test(x)).slice(0, 2), parts[parts.length - 1]])].filter(x => x !== title).join(', '), at: [+r.lon, +r.lat] }; }).filter((r, i, l) => inBox(r.at) && l.findIndex(o => o.title === r.title && o.sub === r.sub) === i);
}

/* שם יישוב מדויק ישירות ב־OpenStreetMap, כששירותי החיפוש לא עונים */
async function overpassSearch(q) {
  const name = q.replace(/["\\\n]/g, '').replace(/\s+/g, ' ').trim();
  if (name.length < 2) return [];
  const kind = '["place"~"^(city|town|village|suburb)$"]', en = name.toLowerCase().replace(/(^|[\s-])\p{L}/gu, c => c.toUpperCase());
  const body = /[\u0590-\u05FF]/.test(name) ? `node["name"="${name}"]${kind};node["name:he"="${name}"]${kind};` : `node["name:en"="${en}"]${kind};node["name"="${en}"]${kind};`;
  const j = await overpassRaw(`[out:json][timeout:25];(${body});out tags center 20;`, { prio: 5, timeout: 14000 });
  const rank = { city: 0, town: 1, village: 2, hamlet: 3 }, he = { city: 'עיר', town: 'עיר', village: 'יישוב', hamlet: 'יישוב', suburb: 'שכונה', neighbourhood: 'שכונה', isolated_dwelling: 'יישוב' };
  return j.elements.map(o => ({ title: o.tags['name:he'] || o.tags.name, sub: he[o.tags.place] || '', at: [o.lon ?? o.center?.lon, o.lat ?? o.center?.lat], k: rank[o.tags.place] ?? 4 }))
    .filter((r, i, l) => r.title && l.findIndex(o => o.title === r.title && dist(o.at, r.at) < 3000) === i).sort((x, y) => x.k - y.k).slice(0, 6);
}

/* חיפוש מלא בלחיצה: Nominatim, Photon, Overpass */
export async function search(q, say) {
  const steps = [nominatimSearch, suggest, t => { say?.('מחפש ישירות ב־OpenStreetMap…'); return overpassSearch(t); }];
  let failed = 0;
  for (const s of steps) try { const r = await s(q); if (r.length) return r; } catch (e) { failed++; console.warn('search', e.message); }
  if (failed === steps.length) throw new Error('all search services failed');
  return [];
}

const memo = new Map();
async function reverseNow(p) {
  try {
    const a = (await fetchJson(`${CONFIG.NOMINATIM}/reverse?lat=${p[1].toFixed(6)}&lon=${p[0].toFixed(6)}&zoom=17&accept-language=${LANG}&format=jsonv2`)).address || {};
    return { road: a.road || a.pedestrian || '', city: a.city || a.town || a.village || a.hamlet || '', cc: a.country_code || '' };
  } catch (e) { console.warn('nominatim', e.message); }
  const f = (await fetchJson(`${CONFIG.PHOTON_REVERSE}?lat=${p[1].toFixed(6)}&lon=${p[0].toFixed(6)}&limit=1`)).features?.[0]?.properties || {};
  return { road: f.street || (f.osm_key === 'highway' ? f.name : '') || '', city: f.city || '', cc: (f.countrycode || '').toLowerCase() };
}
export function reverse(p) {
  const k = `${p[0].toFixed(4)},${p[1].toFixed(4)}`;
  if (!memo.has(k)) {
    if (memo.size > 200) memo.clear();
    const q = queue.add(() => reverseNow(p)); q.catch(() => memo.delete(k)); memo.set(k, q);
  }
  return memo.get(k);
}
