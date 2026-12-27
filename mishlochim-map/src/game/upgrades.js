/* חנות: שדרוגים וצבעים. הכסף הוא מה שהרווחת בכל המשמרות פחות מה שכבר הוצאת, והכול נשמר במכשיר. */
import { store } from '../geo/cache.js';

export const UPGRADES = {
  engine: { name: 'מנוע', icon: 'auto', prices: [80, 180, 350], text: '+6% מהירות, +12% תאוצה' },
  battery: { name: 'סוללה ומכל', icon: 'charge', prices: [60, 130, 260], text: '+30% מרחק נסיעה' },
  box: { name: 'ארגז מבודד', icon: 'box', prices: [60, 140, 280], text: 'האוכל מתקרר 18% לאט יותר' },
  turbo: { name: 'טורבו', icon: 'fire', prices: [70, 160, 300], text: 'ארוך יותר, ונטען שנייה מוקדם יותר' },
};
export const SLOTS = { helmet: 'קסדה', bag: 'ארגז', paint: 'כלי הרכב' };
export const PAINTS = {
  stock: { name: 'מקורי', hex: '', price: 0 }, red: { name: 'אדום', hex: '#E5383B', price: 30 }, orange: { name: 'כתום', hex: '#FF8A1F', price: 30 }, green: { name: 'ירוק', hex: '#1FA85A', price: 30 },
  purple: { name: 'סגול', hex: '#7C4DDB', price: 45 }, pink: { name: 'ורוד', hex: '#FF5FA2', price: 45 }, black: { name: 'שחור', hex: '#20262E', price: 60 }, gold: { name: 'זהב', hex: '#E0A81C', price: 120 },
};
const raw = store.get('gear', {}) || {};
export const gear = { spent: Math.max(0, +raw.spent || 0), lv: {}, own: (Array.isArray(raw.own) ? raw.own : []).filter(x => typeof x === 'string'), wear: {} };
for (const k in UPGRADES) gear.lv[k] = Math.min(UPGRADES[k].prices.length, Math.max(0, Math.floor(+raw.lv?.[k] || 0)));
export const owns = (slot, id) => id === 'stock' || gear.own.includes(`${slot}:${id}`);
for (const s in SLOTS) { const id = raw.wear?.[s]; gear.wear[s] = PAINTS[id] && owns(s, id) ? id : 'stock'; }
const save = () => store.set('gear', gear);

/* כלי רכב מהחנות וכרטיסי טיסה */
export const ownsCar = (k, v) => !v.price || gear.own.includes(`car:${k}`);
export function buyCar(k, v, purse) { if (ownsCar(k, v)) return true; if (purse < v.price) return false; gear.spent += v.price; gear.own.push(`car:${k}`); save(); return true; }
export function spend(n) { gear.spent += n; save(); }

export const nextPrice = k => UPGRADES[k].prices[gear.lv[k]] ?? null;
export function buyUpgrade(k, purse) { const p = nextPrice(k); if (p === null || purse < p) return false; gear.spent += p; gear.lv[k]++; save(); return true; }
/* צבע שכבר נקנה רק מתחלף. מחזיר false כשאין מספיק כסף. */
export function choosePaint(slot, id, purse) {
  if (!owns(slot, id)) { const p = PAINTS[id].price; if (purse < p) return false; gear.spent += p; gear.own.push(`${slot}:${id}`); }
  gear.wear[slot] = id; save(); return true;
}
export const look = () => Object.fromEntries(Object.keys(SLOTS).map(s => [s, PAINTS[gear.wear[s]].hex]));
/* נתוני כלי הרכב אחרי השדרוגים */
export const tuned = v => { const l = gear.lv; return { ...v, max: v.max * (1 + 0.06 * l.engine), acc: v.acc * (1 + 0.12 * l.engine), range: v.range * (1 + 0.3 * l.battery), cool: v.cool * (1 - 0.18 * l.box) }; };
export const turbo = () => ({ len: 1.8 + 0.4 * gear.lv.turbo, wait: 6 - gear.lv.turbo });
