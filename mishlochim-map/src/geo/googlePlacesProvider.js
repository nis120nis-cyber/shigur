/* עסקים, חיפוש וכתובות מ-Google, רק אם VITE_ENABLE_GOOGLE_PLACES=true.
   הכול נשמר בזיכרון בלבד, וכל קריאה נספרת מול התקציב שב-config.js. */
import { CONFIG, GOOGLE } from '../config.js';
import { MemoryCache } from './cache.js';
import { googleLibrary } from './googleMapsLoader.js';
import { dist, move, inBox } from '../util.js';

const memory = new MemoryCache(GOOGLE.memoryTtl);
export const usage = { places: 0, geocode: 0 };
export class BudgetError extends Error { constructor(k) { super(`google ${k} budget reached`); this.budget = true; } }
function spend(kind) {
  const max = kind === 'places' ? GOOGLE.maxPlacesCallsPerSession : GOOGLE.maxGeocodeCallsPerSession;
  if (usage[kind] >= max) throw new BudgetError(kind); usage[kind]++;
}
export const budgetLeft = kind => (kind === 'places' ? GOOGLE.maxPlacesCallsPerSession : GOOGLE.maxGeocodeCallsPerSession) - usage[kind];

const KIND = [[/cafe|coffee|tea_house/, 'cafe'], [/bakery/, 'bakery'], [/ice_cream|dessert/, 'ice_cream'], [/supermarket|grocery/, 'supermarket'], [/convenience|market/, 'convenience'], [/fast_food|takeaway|hamburger|sandwich|falafel|shawarma/, 'fast_food'], [/bar|pub/, 'bar']];
const kindOf = p => { const t = [p.primaryType, ...(p.types || [])].filter(Boolean); for (const [re, k] of KIND) if (re.test(t[0] || '')) return k; return t.some(x => /supermarket|grocery/.test(x)) ? 'supermarket' : 'restaurant'; };
const part = (list, type) => { const c = (list || []).find(x => x.types.includes(type)); return c ? (c.longText ?? c.long_name ?? '') : ''; };
const cleanStreet = s => s.replace(/^רחוב\s+/, '');
const address = list => ({ street: cleanStreet(part(list, 'route')), no: part(list, 'street_number'), city: part(list, 'locality'), cc: ((list || []).find(x => x.types.includes('country'))?.shortText ?? (list || []).find(x => x.types.includes('country'))?.short_name ?? '').toLowerCase() });

/* חיפוש קרוב מחזיר עד 20 תוצאות. אם חסר, מחפשים במעגלים סמוכים ומסירים כפילויות. */
export async function nearbyPlaces(center) {
  const key = `n:${center[1].toFixed(3)},${center[0].toFixed(3)}`, hit = memory.get(key); if (hit) return hit;
  const { Place } = await googleLibrary('places'), found = new Map(), r = GOOGLE.radius;
  const spots = [center, ...[0, 60, 120, 180, 240, 300].map(b => move(center, b, r * 1.5))];
  for (const [i, c] of spots.entries()) {
    if (i && (found.size >= GOOGLE.enough || budgetLeft('places') < 8)) break; // משאירים תקציב לחיפוש ולאזור הבא
    try {
      spend('places');
      const { places } = await Place.searchNearby({ fields: GOOGLE.fields, locationRestriction: { center: { lng: c[0], lat: c[1] }, radius: r }, includedPrimaryTypes: i === 1 ? GOOGLE.shopTypes : GOOGLE.foodTypes, maxResultCount: 20, language: 'he', region: 'il' });
      for (const p of places) {
        if (!p.location || !p.displayName || (p.businessStatus && p.businessStatus !== 'OPERATIONAL')) continue;
        const kind = kindOf(p), a = address(p.addressComponents);
        found.set(p.id, { id: `g${p.id}`, src: 'google', tier: /supermarket|convenience/.test(kind) ? 2 : 1, kind, name: p.displayName, at: [p.location.lng(), p.location.lat()], street: a.street, no: a.no, city: a.city });
      }
    } catch (e) { if (!found.size) throw e; console.warn('places', e.message); break; }
  }
  return memory.set(key, [...found.values()]);
}

/* השלמה אוטומטית. אסימון אחד לכל חיפוש, עד לבחירה. */
let token = null;
export async function googleSuggest(q) {
  const { AutocompleteSuggestion, AutocompleteSessionToken } = await googleLibrary('places'); spend('places'); token ??= new AutocompleteSessionToken();
  const [w, s, e, n] = CONFIG.BBOX, { suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions({ input: q, sessionToken: token, includedRegionCodes: ['il'], locationRestriction: { west: w, south: s, east: e, north: n }, language: 'he', region: 'il' });
  return suggestions.filter(x => x.placePrediction).slice(0, 6).map(({ placePrediction: p }) => ({
    title: p.mainText?.text || p.text.text, sub: p.secondaryText?.text || '', src: 'google',
    resolve: async () => { spend('places'); const place = p.toPlace(); await place.fetchFields({ fields: GOOGLE.searchFields }); token = null; return [place.location.lng(), place.location.lat()]; },
  }));
}

let coder = null;
export async function googleReverse(p) {
  const key = `r:${p[1].toFixed(5)},${p[0].toFixed(5)}`, hit = memory.get(key); if (hit) return hit;
  const { Geocoder } = await googleLibrary('geocoding'); coder ??= new Geocoder(); spend('geocode');
  const { results } = await coder.geocode({ location: { lng: p[0], lat: p[1] }, language: 'he', region: 'IL' });
  const best = results.find(r => r.types.includes('street_address') || r.types.includes('premise')) || results[0]; if (!best) throw new Error('no address');
  const a = address(best.address_components), l = best.geometry.location, at = [l.lng(), l.lat()];
  return memory.set(key, { ...a, road: a.street, id: `g${best.place_id}`, at: inBox(at) && dist(at, p) < 200 ? at : p });
}
export const clearGoogleMemory = () => memory.clear();
