import { CONFIG } from '../config.js';
import { W, FOOD, pickupList, dropList, townAt, heStreet } from '../geo/osmService.js';
import { osrmRoute } from '../geo/routingService.js';
import { reverse } from '../geo/geocoder.js';
import { dist, pick, rand, clamp, toast, money } from '../util.js';
import { G, veh, stats, saveStats, multiplier, raining } from './state.js';
import { sfx } from './audio.js';
export { FOOD };

/* hooks מחברים את ההזמנות ל־HUD ולעולם בלי תלות מעגלית */
export const hooks = { render() {}, hud() {}, leg() {}, door() {}, end() {} };
export const NO_NAME = 'דרך ללא שם';
export const streetLabel = s => s.street ? `${s.street}${s.no ? ` ${s.no}` : ''}` : NO_NAME;
export function stopLabel(s, withTown) {
  const town = s.city || s.town; let l = streetLabel(s);
  if (!s.street) l += town ? `, ליד ${town}` : ''; else if (withTown && town) l += `, ${town}`;
  return s.name && s.type === 'drop' ? `${s.name}, ${l}` : l;
}
async function resolveStop(src, wp, type) {
  const s = { type, id: src.id, name: src.name || '', kind: src.kind, street: heStreet(src.street), no: src.no, city: src.city, town: townAt(src.at), at: src.at, snap: wp.location, access: '' };
  const road = heStreet((wp.name || '').trim());
  if (!s.street) {
    s.street = road; s.no = '';
    if (!s.street) try { const a = await reverse(src.at); s.street = heStreet(a.road); if (!s.town && !s.city && !/^מועצה/.test(a.city)) s.city = a.city; } catch { /* נשאר "דרך ללא שם" */ }
  } else if (road && road !== s.street && !road.includes(s.street) && !s.street.includes(road)) s.access = road;
  return s;
}

let seq = 0;
function pickNear(list) { const w = list.map(o => 1 / (o.d + 300) ** 2); let r = Math.random() * w.reduce((a, b) => a + b, 0); return list.find((o, i) => (r -= w[i]) <= 0) || list[0]; }
const timeLimit = o => Math.round(o.dist / (veh().max * 0.6) + 30 + o.stops.length * 14);
export async function makeOffer() {
  if (G.making) return;
  G.making = true; const token = G.token;
  try {
    const taken = new Set([...G.offers.map(o => o.pickup.id), ...G.recent]);
    const pickups = pickupList().map(p => ({ p, d: dist(p.at, G.pos) })).sort((a, b) => a.d - b.d);
    if (!pickups.length) throw new Error('no pickups');
    let pool = pickups.filter(o => !taken.has(o.p.id)); if (!pool.length) pool = pickups;
    const near = pool.filter(o => o.d < 1000), from = near.length >= 3 ? pick(near) : pickNear(pool.slice(0, 6)), src = from.p;
    const drops = dropList().map(a => ({ a, d: dist(a.at, src.at) })).filter(o => o.a.id !== src.id && o.d > 90 && !G.offers.some(x => x.pickup.id === src.id && x.stops.some(s => s.id === o.a.id))).sort((x, y) => x.d - y.d);
    let good = drops.filter(o => o.d > 250 && o.d < 1700); if (good.length < 3) good = drops.slice(0, 6);
    if (!good.length) throw new Error('no drops');
    const first = pick(good).a, chosen = [first];
    if (good.length > 5 && from.d < 2000 && Math.random() < 0.22) {
      const second = good.filter(o => o.a !== first && dist(o.a.at, first.at) > 60 && dist(o.a.at, first.at) < 900);
      if (second.length) chosen.push(pick(second).a);
    }
    const r = await osrmRoute([G.pos, src.at, ...chosen.map(c => c.at)]);
    if (token !== G.token) return;
    const all = [src, ...chosen], off = all.find((o, i) => dist(o.at, r.waypoints[i + 1].location) > 350);
    const crow = [G.pos, ...all.map(o => o.at)].reduce((s, p, i, l) => i ? s + dist(l[i - 1], p) : 0, 0);
    if (off || r.distance > crow * 4 + 2500) { W.bad.add((off || first).id); throw Object.assign(new Error('unreachable'), { skip: true }); }
    const stops = [];
    for (let i = 0; i < all.length; i++) stops.push(await resolveStop(all[i], r.waypoints[i + 1], i ? 'drop' : 'pickup'));
    if (token !== G.token || G.active) return;
    const work = r.legs.slice(1).reduce((s, l) => s + l.dist, 0), towns = new Set(stops.map(s => s.city || s.town));
    const o = { id: ++seq, pickup: stops[0], stops, legs: r.legs, dist: r.distance, from: [...G.pos], cross: towns.size > 1 || W.radius > CONFIG.RADII[0], pay: Math.round(13 + work / 1000 * 5.5 + r.legs[0].dist / 1000 * 1.5 + (chosen.length - 1) * 9), born: G.t, ttl: 50 };
    o.limit = timeLimit(o); G.offers.push(o); G.offerFails = 0; G.recent.push(src.id); if (G.recent.length > 6) G.recent.shift();
    G.nextOffer = G.t + (G.offers.length < 3 ? 0.5 : 9);
    if (G.offers.length === 1) sfx.order();
    hooks.render();
  } catch (e) {
    if (e.skip || e.osrm) { G.nextOffer = G.t + 1; return; }
    if (token !== G.token) return;
    console.warn('offer', e.message); G.offerFails++; G.nextOffer = G.t + Math.min(20, 3 * G.offerFails);
    if (G.offerFails === 3) toast('שרת הניווט לא עונה כרגע. ממשיכים לנסות.', 'bad', 5000);
    hooks.render();
  } finally { G.making = false; }
}
export async function acceptOffer(id) {
  const o = G.offers.find(x => x.id === id); if (!o || G.active || o.busy) return;
  o.busy = true; hooks.render(); const token = G.token;
  if (dist(o.from, G.pos) > 60) try { const r = await osrmRoute([G.pos, ...o.stops.map(s => s.at)]); o.legs = r.legs; o.dist = r.distance; } catch (e) { console.warn('reroute', e.message); }
  if (token !== G.token) return;
  Object.assign(o, { limit: timeLimit(o), warmth: 100, at: 0, picked: false, paid: 0 }); o.left = o.limit;
  G.active = o; G.offers = []; hooks.leg(); sfx.pickup(); hooks.render();
}
export function declineOffer(id) { G.offers = G.offers.filter(o => o.id !== id || o.busy); G.nextOffer = Math.max(G.nextOffer, G.t + 2); hooks.render(); }
function finish(good, why) {
  const o = G.active; G.active = null; hooks.leg(); G.nextOffer = G.t + 1.5;
  if (!good) { G.stars.push(o.picked ? 1.5 : 2.5); sfx.fail(); toast(why, 'bad', 4200); }
  if (G.stars.length > 12) G.stars.shift();
  hooks.render(); hooks.hud(); if (G.shift <= 0) hooks.end();
}
export function payDrop(speedTip) {
  const o = G.active; if (!o) return;
  const n = o.stops.length - 1, frac = clamp(o.left / o.limit, 0, 1), base = o.pay / n * multiplier(), tip = (frac * 12 + o.warmth * 0.05) / n + speedTip, sum = Math.round(base + tip);
  G.money += sum; G.count++; o.paid += sum; stats.life += sum; stats.count++; saveStats();
  const star = clamp(3 + frac * 2.2 + (o.warmth - 50) / 80, 3, 5); G.stars.push(star);
  sfx.pay(); toast(`נמסר. ${money(sum)}, מתוכם ${money(tip)} טיפ. דירוג ${star.toFixed(1)}`, 'good', 3600);
  if (o.at < o.stops.length - 1) { o.at++; hooks.leg(); hooks.render(); hooks.hud(); } else finish(true);
}
/* קידום ההזמנה הפעילה או רשימת ההצעות */
export function tickOrders(dt) {
  const o = G.active;
  if (!o) {
    G.nearStop = false; const n = G.offers.length;
    G.offers = G.offers.filter(x => x.busy || G.t - x.born < x.ttl); if (G.offers.length !== n) hooks.render();
    if (G.shift > 20 && G.offers.length < 3 && !G.making && G.t > G.nextOffer) makeOffer();
    return;
  }
  o.left -= dt;
  if (o.picked) o.warmth -= dt * 100 / (o.limit * 1.15) * veh().cool * (raining() ? 1.35 : 1);
  if (o.left <= 0) return finish(false, 'הזמן נגמר. ההזמנה בוטלה.');
  if (o.warmth <= 0) return finish(false, 'האוכל התקרר. הלקוח ביטל.');
  const s = o.stops[o.at], d = Math.min(dist(G.pos, s.snap), dist(G.pos, s.at));
  G.nearStop = d < 24;
  if (d >= 24 || Math.abs(G.speed) >= 4.5) return;
  G.nearStop = false;
  if (s.type === 'pickup') { o.picked = true; o.at++; hooks.leg(); sfx.pickup(); toast(o.stops.length > 2 ? 'אספת הזמנה כפולה. לדרך!' : 'ההזמנה אצלך. לדרך!', 'good'); hooks.render(); hooks.hud(); }
  else hooks.door(s);
}
export function tickEvents() {
  if (G.event && G.t > G.event.end) { toast(`${G.event.name} הסתיים`); G.event = null; G.nextEvent = G.t + rand(60, 110); return true; }
  if (!G.event && G.t > G.nextEvent && G.shift > 0) {
    G.event = Math.random() < 0.5 ? { kind: 'rush', name: 'עומס צהריים', mult: 1.5, end: G.t + 80 } : { kind: 'rain', name: 'שעת גשם', mult: 1.4, end: G.t + 80 };
    toast(G.event.kind === 'rush' ? 'עומס צהריים: תשלום ×1.5, יותר פקקים' : 'שעת גשם: תשלום ×1.4, הכביש חלק והאוכל מתקרר מהר'); return true;
  }
  return false;
}
