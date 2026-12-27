import { CONFIG, VEHICLES } from '../config.js';
import { store } from '../geo/cache.js';
export const G = {
  mode: 'boot', // boot | pick | loading | ride | preview | summary
  token: 0, vehicle: store.get('vehicle', 'bike'), started: false, onShift: false,
  pos: [(CONFIG.BBOX[0] + CONFIG.BBOX[2]) / 2, (CONFIG.BBOX[1] + CONFIG.BBOX[3]) / 2], heading: 0, speed: 0, steer: 0, lean: 0, acc: 0,
  boost: 0, boostCd: 0, energy: 100, jam: 0, dist: 0, shake: 0, near: null,
  view: 'chase', day: 'noon', greenery: store.get('trees', false), t: 0,
  shift: CONFIG.SHIFT_SECONDS, money: 0, count: 0, stars: [],
  event: null, nextEvent: 60,
  offers: [], active: null, making: false, nextOffer: 0, offerFails: 0, recent: [],
  street: '', town: '', station: null, stationHint: 0, charging: false, nearStop: false,
};
if (!VEHICLES[G.vehicle]) G.vehicle = 'bike';
export const veh = () => VEHICLES[G.vehicle];
export const today = () => new Date().toLocaleDateString('sv');
export const stats = Object.assign({ life: 0, count: 0, best: 0, day: '', dayBest: 0 }, store.get('stats', {}));
export function saveStats() {
  if (stats.day !== today()) { stats.day = today(); stats.dayBest = 0; }
  stats.dayBest = Math.max(stats.dayBest, G.money); stats.best = Math.max(stats.best, G.money); store.set('stats', stats);
}
export const rating = () => G.stars.length ? G.stars.reduce((a, b) => a + b, 0) / G.stars.length : 5;
export const multiplier = () => G.event ? G.event.mult : 1;
export const raining = () => G.event?.kind === 'rain';
