/* כל הכתובות החיצוניות וכל ערכי הכוונון. אין כאן שום עיר, רחוב או עסק:
   הקואורדינטות היחידות הן המסגרת של ישראל כולה. */
export const CONFIG = {
  OVERPASS_ENDPOINTS: [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
  ],
  OSRM: 'https://router.project-osrm.org',
  PHOTON: 'https://photon.komoot.io/api/',
  PHOTON_REVERSE: 'https://photon.komoot.io/reverse',
  NOMINATIM: 'https://nominatim.openstreetmap.org',

  BBOX: [34.2, 29.4, 35.9, 33.4], // מערב, דרום, מזרח, צפון
  OUTSIDE_COUNTRIES: ['jo', 'lb', 'eg', 'sy', 'sa'],

  RADII: [1500, 3500, 7000],
  MIN_PICKUPS: 4, MIN_DROPS: 6, TIER1_ENOUGH: 6, TAGGED_ENOUGH: 10,
  STREAM_AT: 0.65,
  DETAIL_RADIUS: 650, DETAIL_STREAM_AT: 0.5, // בניינים, עמודי תאורה, רמזורים, פארקים
  OVERPASS_GAP: 2000, OVERPASS_TIMEOUT: 30000,
  OSRM_GAP: 1100, NOMINATIM_GAP: 1200, PHOTON_DEBOUNCE: 420,
  CACHE_ZONES: 10, CACHE_BYTES: 3200000, CACHE_DAYS: 7,

  SHIFT_SECONDS: 15 * 60,
};

/* sse: maximumScreenSpaceError. מספר גבוה = פחות פירוט, פחות הורדה. cache במגה־בייט. */
export const QUALITY = {
  low: { name: 'נמוך', sse: 36, cache: 160, overflow: 96, scale: 0.85, cars: 20, peds: 12, bloom: false, density: 4e-4 },
  mid: { name: 'בינוני', sse: 22, cache: 384, overflow: 256, scale: 1, cars: 32, peds: 20, bloom: false, density: 2.8e-4 },
  high: { name: 'גבוה', sse: 14, cache: 1024, overflow: 512, scale: 1.25, cars: 45, peds: 30, bloom: true, density: 2e-4 },
};

export const VEHICLES = {
  bike: { name: 'אופניים חשמליים', note: 'זריזים ויציבים', icon: 'v-bike', max: 13.5, acc: 6, turn: 105, range: 9000, jam: 0.84, cool: 1, fuel: false, energy: 'סוללה' },
  scooter: { name: 'קורקינט חשמלי', note: 'חד בפניות', icon: 'v-scooter', max: 12, acc: 7.5, turn: 135, range: 7000, jam: 0.8, cool: 1.08, fuel: false, energy: 'סוללה' },
  moped: { name: 'קטנוע', note: 'מהיר, נתקע בפקקים', icon: 'v-moped', max: 19, acc: 7, turn: 85, range: 15000, jam: 0.48, cool: 0.9, fuel: true, energy: 'דלק' },
};

export const COLORS = { brand: '#00C2E8', ink: '#141920', drop: '#19C37D', jam: '#FF7A1A' };

/* מרחק וגובה מצלמה במטרים, זווית במעלות */
export const VIEWS = {
  chase: { name: 'מבט קרוב', back: 9.5, up: 4.4, pitch: -13, fov: 62 },
  action: { name: 'מבט רחוב', back: 5.2, up: 1.75, pitch: -3, fov: 74 },
  top: { name: 'מבט על', back: 62, up: 105, pitch: -58, fov: 55 },
};
