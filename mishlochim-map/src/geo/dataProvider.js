/* מתג אחד לכל מקורות הנתונים: osm, hybrid (עסקים מ-Google וכתובות מ-OSM), או google.
   תוכן של Google מותר להצגה רק על מפה של Google, ולכן במצב MapLibre תמיד osm. */
import { CONFIG, ENV, GOOGLE } from '../config.js';
import { store } from './cache.js';
import { W, pickupList, dropList, nearestRoad, DRIVABLE } from './osmService.js';
import * as osm from './geocoder.js';
import { nearbyPlaces, googleSuggest, googleReverse, usage, budgetLeft } from './googlePlacesProvider.js';
import { dist, move, pick, rand, toast } from '../util.js';

export const PROVIDERS = { osm: 'OpenStreetMap', hybrid: 'משולב', google: 'Google' };
const state = { name: 'osm', onGoogleMap: false, warned: false };
let gPlaces = [], gCenter = null, busy = false, retryAt = 0;

export const googleAllowed = () => state.onGoogleMap && ENV.places && !!ENV.googleKey;
export const provider = () => googleAllowed() ? state.name : 'osm';
export function initProvider(onGoogleMap) { state.onGoogleMap = onGoogleMap; const want = store.get('provider', ENV.provider); state.name = PROVIDERS[want] ? want : 'osm'; if (!onGoogleMap) { gPlaces = []; gCenter = null; } }
export function setProvider(name) { if (!PROVIDERS[name] || (name !== 'osm' && !googleAllowed())) return false; state.name = name; store.set('provider', name); if (name === 'osm') { gPlaces = []; gCenter = null; } return true; }
export const counters = () => ({ places: usage.places, placesMax: GOOGLE.maxPlacesCallsPerSession, geocode: usage.geocode, geocodeMax: GOOGLE.maxGeocodeCallsPerSession });
function fell(e) { console.warn('google data', e.message); if (!state.warned) { state.warned = true; toast(e.budget ? 'נגמרה מכסת הקריאות ל־Google. ממשיכים עם OpenStreetMap.' : 'Google לא ענה. ממשיכים עם OpenStreetMap.', '', 4500); } }

/* נקרא בכל כמה שניות. מביא עסקים מ-Google רק אחרי תזוזה של ממש. מחזיר true אם השתנה משהו. */
export async function refreshGoogle(pos) {
  if (provider() === 'osm' || busy || Date.now() < retryAt || (gCenter && dist(pos, gCenter) < GOOGLE.radius * 1.4)) return false;
  busy = true;
  try { const here = [...pos], list = await nearbyPlaces(here); gPlaces = list; gCenter = here; return true; }
  catch (e) { fell(e); retryAt = Date.now() + (e.budget ? 1e9 : 60000); return false; } finally { busy = false; }
}
export const businesses = () => provider() === 'osm' || !gPlaces.length ? [...W.pois.values()] : gPlaces;
export function pickups() {
  if (provider() === 'osm' || !gPlaces.length) return pickupList();
  const all = gPlaces.filter(p => !W.bad.has(p.id)), t1 = all.filter(p => p.tier === 1); return t1.length < CONFIG.TIER1_ENOUGH ? all : t1;
}
/* יעדים ליד מסעדה. במצב google: נקודה אקראית ליד כביש אמיתי, ו-Geocoder מחזיר את הכתובת האמיתית שם. */
export async function drops(near) {
  const base = dropList(); if (provider() !== 'google' || budgetLeft('geocode') < 1) return base;
  for (let i = 0; i < 6; i++) {
    const p = move(near, rand(0, 360), rand(300, 1500)), r = nearestRoad(p, x => DRIVABLE.has(x.cls) && !['motorway', 'trunk'].includes(x.cls)); if (!r || r.d > 120) continue;
    try { const a = await googleReverse(move(r.at, rand(0, 360), 12)); if (a.street && a.no) return [{ id: a.id, src: 'google', street: a.street, no: a.no, city: a.city, at: a.at }, ...pickSome(base)]; } catch (e) { fell(e); break; }
  }
  return base;
}
const pickSome = l => l.length ? [pick(l)] : [];

export async function suggest(q) { if (googleAllowed() && state.name === 'google') try { return await googleSuggest(q); } catch (e) { fell(e); } return osm.suggest(q); }
export const search = (q, say) => osm.search(q, say);
export async function reverse(p) { if (provider() === 'google') try { return await googleReverse(p); } catch (e) { fell(e); } return osm.reverse(p); }
