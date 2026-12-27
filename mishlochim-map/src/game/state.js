import { CONFIG, VEHICLES } from '../config.js';
import { gear, ownsCar, tuned } from './upgrades.js';
import { store } from '../geo/cache.js';
export const G = {
  mode: 'boot', // boot | pick | loading | ride | summary
  token: 0, vehicle: store.get('vehicle', 'bike'), pos: [0, 0], heading: 0, speed: 0, steer: 0, lean: 0, boost: 0, boostCd: 0, horn: 0, energy: 100, dist: 0, auto: false,
  t: 0, shift: CONFIG.SHIFT_SECONDS, onShift: false, money: 0, count: 0, tips: 0, stars: [], log: [],
  event: null, nextEvent: 60, offer: null, active: null, making: false, nextOffer: 0, fails: 0, recent: [],
  near: null, near120: false, stopD: Infinity, street: '', town: '', jam: 0, station: null, charging: false, temp: null, walk: null, // walk: המסירה ברגל, ראו handoff.js
};
if (!VEHICLES[G.vehicle] || !ownsCar(G.vehicle, VEHICLES[G.vehicle])) G.vehicle = 'bike';
export const veh = () => tuned(VEHICLES[G.vehicle]);
/* הרחפן: בלי כבישים, בלי קירות ובלי פקקים */
export const flying = () => !!VEHICLES[G.vehicle].fly;
export const purse = () => Math.max(0, Math.floor(stats.life - gear.spent));
const today = () => new Date().toLocaleDateString('sv');
export const stats = Object.assign({ life: 0, count: 0, best: 0, day: '', dayBest: 0 }, store.get('stats', {}));
export function saveStats() { if (stats.day !== today()) { stats.day = today(); stats.dayBest = 0; } stats.dayBest = Math.max(stats.dayBest, G.money); stats.best = Math.max(stats.best, G.money); store.set('stats', stats); }
export const todayBest = () => stats.day === today() ? stats.dayBest : 0;
export const rating = () => G.stars.length ? G.stars.reduce((a, b) => a + b, 0) / G.stars.length : 5;
export const raining = () => G.event?.kind === 'rain';
/* הביקוש לפי השעה האמיתית בטלפון, ועליו אירועי המשחק */
export function demand() {
  const h = new Date().getHours(); if (G.event) return G.event.kind === 'rain' ? { text: 'שעת גשם', mult: G.event.mult, badge: 'שעת גשם • +30%', high: true } : { text: 'עומס הזמנות', mult: G.event.mult, badge: 'ביקוש גבוה', high: true };
  if (h >= 12 && h < 15) return { text: 'שעת צהריים', mult: 1.15, badge: 'ביקוש גבוה', high: true }; if (h >= 19 && h < 22) return { text: 'שעת ארוחת ערב', mult: 1.15, badge: 'ביקוש גבוה', high: true };
  return { text: h < 6 || h >= 22 ? 'לילה רגוע' : h < 12 ? 'בוקר בשכונה' : 'שעה רגועה', mult: 1, badge: 'ביקוש רגיל', high: false };
}
