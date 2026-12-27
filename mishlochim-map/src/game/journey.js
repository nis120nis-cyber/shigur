/* המסע העולמי: דרכון עם חותמת לכל עיר, אוכל מקומי, וכרטיסי טיסה. נשמר במכשיר. */
import { store } from '../geo/cache.js';
import { someCities } from '../geo/quickTiles.js';
import { G, stats, saveStats } from './state.js';
import { globe, clamp } from '../util.js';

export const NEED = 3, REWARD = 50, FLIGHT = { mult: 1.5, orders: 3 };
const raw = store.get('passport', []);
export const passport = (Array.isArray(raw) ? raw : []).filter(c => c && typeof c.name === 'string').map(c => ({ name: c.name, cc: /^[a-z]{2}$/.test(c.cc) ? c.cc : '', n: +c.n || 0, day: String(c.day || ''), foods: (Array.isArray(c.foods) ? c.foods : []).filter(f => typeof f === 'string') }));
export const trip = { city: null, left: 0 };
export const flag = cc => cc ? String.fromCodePoint(...[...cc.toUpperCase()].map(c => 127397 + c.charCodeAt(0))) : '🌍';
export function arriveIn(name, cc) { if (!name) { trip.city = null; return; } let c = passport.find(x => x.name === name && (!cc || !x.cc || x.cc === cc)); if (!c) c = { name, cc: cc || '', n: 0, day: '', foods: [] }; if (cc) c.cc = cc; trip.city = c; }
export const wantsBig = () => !!trip.city && !trip.city.day && trip.city.n === NEED - 1;
/* אחרי מסירה. מחזיר את העיר אם עכשיו היא קיבלה חותמת */
export function delivered(dish) {
  if (trip.left > 0) trip.left--; const c = trip.city; if (!c) return null; if (!passport.includes(c)) passport.unshift(c); c.n++; if (dish && !c.foods.includes(dish)) c.foods = [dish, ...c.foods].slice(0, 6);
  let won = null; if (!c.day && c.n >= NEED) { c.day = new Date().toLocaleDateString('he-IL'); stats.life += REWARD; saveStats(); won = c; } if (passport.length > 150) passport.length = 150; store.set('passport', passport); return won;
}
export const tripMult = () => trip.left > 0 ? FLIGHT.mult : 1;
let offers = null;
export async function tickets(fresh) { if (fresh || !offers?.length) offers = (await someCities(G.pos)).map(c => ({ ...c, km: Math.round(globe(c.at, G.pos) / 1000), price: Math.round(clamp(15 + globe(c.at, G.pos) / 4e5, 20, 45) / 5) * 5 })); return offers; }
export const useTicket = () => { offers = null; trip.left = FLIGHT.orders; };
