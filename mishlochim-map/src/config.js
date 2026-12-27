/* כל הכתובות, המכסות וערכי הכוונון. אין כאן שום עיר, רחוב או עסק:
   הקואורדינטות היחידות הן המסגרת של כל העולם המיושב. */
const env = import.meta.env, text = v => String(v ?? '').trim();

export const ENV = {
  googleKey: text(env.VITE_GOOGLE_MAPS_API_KEY),
  googleMapId: text(env.VITE_GOOGLE_MAP_ID),
  places: text(env.VITE_ENABLE_GOOGLE_PLACES).toLowerCase() === 'true',
  provider: text(env.VITE_DEFAULT_DATA_PROVIDER) || 'osm',
  satellite: text(env.VITE_SATELLITE_TILE_URL),
  satelliteCredit: text(env.VITE_SATELLITE_ATTRIBUTION),
  satelliteMaxZoom: Number(text(env.VITE_SATELLITE_MAX_ZOOM)) || 0,
};

export const CONFIG = {
  OVERPASS_ENDPOINTS: ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'],
  OSRM: 'https://router.project-osrm.org',
  PHOTON: 'https://photon.komoot.io/api/',
  PHOTON_REVERSE: 'https://photon.komoot.io/reverse',
  NOMINATIM: 'https://nominatim.openstreetmap.org',
  OPENFREEMAP: 'https://tiles.openfreemap.org/planet',
  GLYPHS: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  WEATHER: 'https://api.open-meteo.com/v1/forecast',

  BBOX: [-180, -56, 180, 78], // מערב, דרום, מזרח, צפון
  // מדינות שנוסעים בהן בצד שמאל
  LEFT_DRIVING: 'gb ie mt cy je gg im au nz jp in pk bd lk np bt mv th my sg id bn hk mo tl pg za na bw zw zm mz mw tz ke ug sz ls mu sc jm bb tt bs ag dm gd kn lc vc gy sr fj ws to ki sb tv nr fk sh bm ky vg vi ai ms tc'.split(' '),

  RADII: [1500, 3500, 7000], DENSE_RADIUS: 900, // במרכזי ערים צפופים השרת חותך את רשימת הכבישים, ולכן טוענים גם אזור קטן ומלא
  MIN_PICKUPS: 4, MIN_DROPS: 6, TIER1_ENOUGH: 6, TAGGED_ENOUGH: 10,
  STREAM_AT: 0.65,
  DETAIL_RADIUS: 800, DETAIL_STREAM_AT: 0.5,
  OVERPASS_GAP: 2000, OVERPASS_TIMEOUT: 30000,
  OSRM_GAP: 1100, NOMINATIM_GAP: 1200, SUGGEST_DEBOUNCE: 420,
  CACHE_ZONES: 10, CACHE_BYTES: 3200000, CACHE_DAYS: 7,

  SHIFT_SECONDS: 15 * 60,
  ARRIVE_RADIUS: 45, BUBBLE_RADIUS: 120,
};

/* ---------- Google: שדות ותקציב קריאות לכל טעינת דף ---------- */
export const GOOGLE = {
  maxPlacesCallsPerSession: 40,
  maxGeocodeCallsPerSession: 60,
  memoryTtl: 30 * 60 * 1000, // בזיכרון בלבד. תוכן של Google לא נכתב ל-localStorage
  // שדות Pro בלבד. הוספת דירוג, שעות פתיחה או טלפון מעבירה את הקריאה למחיר גבוה יותר
  fields: ['id', 'displayName', 'location', 'formattedAddress', 'addressComponents', 'primaryType', 'types', 'businessStatus'],
  searchFields: ['id', 'displayName', 'location', 'formattedAddress'],
  foodTypes: ['restaurant', 'cafe', 'bakery', 'meal_takeaway', 'fast_food_restaurant', 'ice_cream_shop', 'coffee_shop', 'pizza_restaurant'],
  shopTypes: ['supermarket', 'convenience_store', 'grocery_store'],
  radius: 700, enough: 24,
};

/* מהירות במטר לשנייה. range הוא מטרים לסוללה או למכל מלא. */
export const VEHICLES = {
  bike: { name: 'אופניים חשמליים', note: 'זריזים ויציבים', icon: 'v-bike', max: 34, acc: 20, turn: 250, range: 24000, jam: 0.86, cool: 1, fuel: false, energy: 'סוללה', color: '#1A73E8' },
  scooter: { name: 'קורקינט חשמלי', note: 'חד בפניות', icon: 'v-scooter', max: 30, acc: 24, turn: 300, range: 20000, jam: 0.82, cool: 1.08, fuel: false, energy: 'סוללה', color: '#00A7D6' },
  moped: { name: 'קטנוע', note: 'מהיר, נתקע בפקקים', icon: 'v-moped', max: 44, acc: 22, turn: 215, range: 36000, jam: 0.5, cool: 0.9, fuel: true, energy: 'דלק', color: '#3B5BDB' },
  tuktuk: { name: 'טוק־טוק', note: 'תא גדול: +20% תשלום', icon: 'v-tuktuk', max: 37, acc: 20, turn: 195, range: 34000, jam: 0.5, cool: 0.7, fuel: true, energy: 'דלק', color: '#1E9E62', price: 250, pay: 1.2 },
  sport: { name: 'אופנוע ספורט', note: 'הכי מהיר על הכביש', icon: 'v-sport', max: 58, acc: 31, turn: 230, range: 36000, jam: 0.55, cool: 0.95, fuel: true, energy: 'דלק', color: '#E5383B', price: 500 },
  hover: { name: 'רחפת', note: 'לא נתקעת בפקקים', icon: 'v-hover', max: 48, acc: 36, turn: 290, range: 30000, jam: 0.97, cool: 0.9, fuel: false, energy: 'סוללה', color: '#7C4DDB', price: 900 },
  drone: { name: 'רחפן', note: 'טס ישר מעל הבניינים', icon: 'v-drone', max: 52, acc: 30, turn: 260, range: 32000, jam: 1, cool: 0.85, fuel: false, energy: 'סוללה', color: '#17202A', price: 1600, fly: 38 },
};

/* צבעי הציור על המפה */
export const COLORS = {
  brand: '#00C2E8', boost: '#00E0C6', drop: '#12B76A', ink: '#17202A',
  route: '#00C2E8', routeCasing: '#FFFFFF', routeDone: '#98A2AE',
  jam: ['', '#FF9F1C', '#F0443E'],
  pin: { food: '#F4692E', cafe: '#A9682B', shop: '#8A4FD8', park: '#2E9E4F', fuel: '#1F6FEB', charge: '#0C9FB8' },
};
/* רוחב קו המסלול בפיקסלים */
export const ROUTE_STYLE = { width: 7.5, casing: 12, chevronGap: 46, chevronSpeed: 34 };
/* צפיפות התנועה: כמה רכבים לכל היותר, וכמה רחוק מהרוכב */
export const TRAFFIC = { phone: 26, desktop: 44, radius: 620, minZoom: 15.2 };

/* כבישים בסגנון MapLibre: כבישים אפורים, דרכים מהירות צהובות */
export const MAP_STYLE = {
  hybrid: { street: '#8E969E', streetEdge: '#F4F6F8', opacity: 0.72, main: '#B9BEC3', highway: '#FFE79A', highwayEdge: '#C9A227', label: '#FFFFFF', halo: '#1B2229' },
  clean: { land: '#F1F3F5', green: '#D3EBCF', water: '#A9D8EE', building: '#E1E5E9', street: '#FFFFFF', streetEdge: '#CDD3D9', opacity: 1, main: '#FFFFFF', highway: '#FFE08A', highwayEdge: '#DDB54A', label: '#2B343D', halo: '#FFFFFF' },
};
export const CAMERA = { ride: 17.6, fast: 17.2, min: 15, max: 19.2, tilt: 52,
  // מבט מאחורי הנהג. fast הוא כמה מתרחקים במהירות מלאה
  chase: { zoom: 21.5, pitch: 69, fov: 50, fast: 0.6, boost: 0.35, at: 0.62 } };
