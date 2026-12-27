import { CONFIG, VEHICLES } from '../config.js';
import { W, FOOD, townAt, heStreet } from '../geo/osmService.js';
import { osrmRoute } from '../geo/routingService.js';
import { pickups, drops, reverse } from '../geo/dataProvider.js';
import { dist, pick, rand, clamp, toast, money, iso } from '../util.js';
import { G, flying, veh, stats, saveStats, demand, raining } from './state.js';
import { R, setLeg, remaining } from './route.js';
import { sfx } from './audio.js';
import { SPECIAL, pickSpecial, dishOf } from './special.js';
import { delivered, tripMult, wantsBig } from './journey.js';
import { fx } from './fx.js';
import { styleTip, bank } from './tricks.js';
export { FOOD };

/* hooks מחברים את ההזמנות לממשק בלי תלות מעגלית */
export const hooks = { render() {}, offer() {}, leg() {}, arrive() {}, walk() {}, leave() {}, paid() {}, end() {}, trick() {}, stamp() {} };
/* נזק לעוגה: מכות, נחיתות ודריפטים */
export function harm(n) { const o = G.active; if (o?.special !== 'cake' || !o.picked) return; o.whole = Math.max(0, o.whole - n); if (o.whole < 50 && !o.warned) { o.warned = true; toast('העוגה נפגעה! לאט יותר', 'bad'); } }
/* כמה שווה המשלוח עכשיו, לפני טיפ */
export const worth = o => o.pay * demand().mult * tripMult() * (veh().pay || 1) * (o.special === 'cake' && o.picked ? 0.5 + o.whole / 200 : 1) * (o.rival?.done ? 0.65 : 1);
export const STEPS = ['אושר', 'במסעדה', 'בדרך ללקוח', 'מסירה'];
export const PHASE = { to_pickup: 0, at_pickup: 1, to_drop: 2, deliver: 3 };
export const stop = () => G.active?.stops[G.active.at] || null;

export const streetLabel = s => s.street ? `${s.street}${s.no ? ` ${s.no}` : ''}` : 'דרך ללא שם';
export function stopLabel(s, withTown = true) { const town = s.city || s.town; let l = streetLabel(s); if (town && (withTown || !s.street)) l += s.street ? `, ${town}` : `, ליד ${town}`; return s.name && s.type === 'drop' ? `${s.name}, ${l}` : l; }

/* הערות הלקוח וקוד הכניסה הם חלק מהמשחק ונבחרים באקראי. הם לא מידע על הבניין האמיתי. */
function customerNote() {
  const code = String(1000 + Math.floor(Math.random() * 9000)), floor = 1 + Math.floor(Math.random() * 5);
  return pick([
    { want: 'door', text: 'להשאיר ליד הדלת, התינוק ישן', bubble: 'אפשר ליד הדלת' }, { want: 'door', text: 'להניח על השטיח ולצלם, תודה!', bubble: 'כאן הכניסה!' }, { want: 'door', text: 'אני בפגישה, להשאיר ליד הדלת', bubble: 'תשאיר ליד הדלת' },
    { want: 'intercom', text: `קוד אינטרקום ${iso(code)} • קומה ${floor}`, bubble: `המעלית לקומה ${floor}` }, { want: 'intercom', text: `לצלצל באינטרקום ${iso(code)}, אני רעב!`, bubble: 'מחכה לך למעלה!' }, { want: 'intercom', text: `קוד ${iso(code)} • הכלב נובח אבל חמוד`, bubble: 'כאן הכניסה!' },
  ].map(n => ({ ...n, code })));
}
async function resolveStop(src, wp, type) {
  const s = { type, id: src.id, src: src.src || 'osm', name: src.name || '', kind: src.kind, street: heStreet(src.street), no: src.no || '', city: src.city || '', town: townAt(src.at), at: src.at, snap: wp.location, access: '' }, road = heStreet((wp.name || '').trim());
  if (!s.street) { s.street = road; s.no = ''; if (!s.street) try { const a = await reverse(src.at); s.street = heStreet(a.road); if (!s.town && !s.city && !/^מועצה/.test(a.city)) s.city = a.city; } catch { /* נשאר "דרך ללא שם" */ } }
  else if (road && road !== s.street && !road.includes(s.street) && !s.street.includes(road)) s.access = road;
  if (type === 'drop') { s.note = customerNote(); s.bubble = s.note.bubble; } s.label = stopLabel(s, false); return s;
}

let seq = 0;
const timeLimit = o => Math.round((o.dist / (VEHICLES[G.vehicle].max * 0.45) + 40 + o.stops.length * 14) * (o.special === 'vip' ? 0.75 : 1));
/* הרחפן טס בקו ישר בין העצירות */
function straight(o, from) { let a = from; o.legs = o.stops.slice(o.at || 0).map(s => { const len = dist(a, s.snap), leg = { coords: [a, s.snap], cum: [0, len], len, dist: len, turns: [] }; a = s.snap; return leg; }); o.dist = o.legs.reduce((n, l) => n + l.dist, 0); }
function pickNear(list) { const w = list.map(o => 1 / (o.d + 300) ** 2); let r = Math.random() * w.reduce((a, b) => a + b, 0); return list.find((o, i) => (r -= w[i]) <= 0) || list[0]; }
export async function makeOffer() {
  if (G.making || G.offer || G.active) return; G.making = true; const token = G.token;
  try {
    const near = pickups().map(p => ({ p, d: dist(p.at, G.pos) })).sort((a, b) => a.d - b.d); if (!near.length) throw new Error('no pickups'); let pool = near.filter(o => !G.recent.includes(o.p.id)); if (!pool.length) pool = near;
    const close = pool.filter(o => o.d < 900), from = close.length >= 3 ? pick(close) : pickNear(pool.slice(0, 6)), src = from.p, all = await drops(src.at); if (token !== G.token || G.active) return;
    const list = all.map(a => ({ a, d: dist(a.at, src.at) })).filter(o => o.a.id !== src.id && o.d > 90).sort((x, y) => x.d - y.d); let good = list.filter(o => o.d > 250 && o.d < 1700); if (good.length < 2) good = list.slice(0, 6); if (!good.length) throw new Error('no drops');
    const first = (good.find(o => o.a.src === 'google') || pick(good)).a, chosen = [first];
    if (good.length > 5 && from.d < 2000 && Math.random() < 0.22) { const second = good.filter(o => o.a !== first && dist(o.a.at, first.at) > 60 && dist(o.a.at, first.at) < 900); if (second.length) chosen.push(pick(second).a); }
    const pts = [src, ...chosen], start = [...G.pos], r = await osrmRoute([start, ...pts.map(c => c.at)]); if (token !== G.token || G.active) return;
    const off = pts.find((o, i) => dist(o.at, r.waypoints[i + 1].location) > 350), crow = [start, ...pts.map(o => o.at)].reduce((s, p, i, l) => i ? s + dist(l[i - 1], p) : 0, 0);
    if (off || r.distance > crow * 4 + 2500) { W.bad.add((off || first).id); throw Object.assign(new Error('unreachable'), { skip: true }); }
    const stops = []; for (let i = 0; i < pts.length; i++) stops.push(await resolveStop(pts[i], r.waypoints[i + 1], i ? 'drop' : 'pickup')); if (token !== G.token || G.active) return;
    const work = r.legs.slice(1).reduce((s, l) => s + l.dist, 0), o = { id: ++seq, stops, legs: r.legs, dist: r.distance, from: start, pay: Math.round(13 + work / 1000 * 5.5 + r.legs[0].dist / 1000 * 1.5 + (chosen.length - 1) * 9), born: G.t, ttl: 28, src: stops.some(s => s.src === 'google') ? 'Google' : 'OSM' };
    o.limit = timeLimit(o); G.fails = 0; o.big = wantsBig(); o.special = pickSpecial(stops, o.big); if (o.special) { o.pay = Math.round(o.pay * SPECIAL[o.special].pay); o.limit = timeLimit(o); } o.dish = dishOf(src.cuisine) || (['ice_cream', 'cafe', 'bakery'].includes(src.kind) ? FOOD[src.kind] : ''); G.offer = o; G.recent.push(src.id); if (G.recent.length > 6) G.recent.shift(); sfx.order(); hooks.offer();
  } catch (e) {
    if (token !== G.token) return; if (e.skip || e.osrm) { G.nextOffer = G.t + 1; return; }
    console.warn('offer', e.message); G.fails++; G.nextOffer = G.t + Math.min(20, 3 * G.fails); if (G.fails === 3) toast('שרת הניווט לא עונה כרגע. ממשיכים לנסות.', 'bad', 5000); hooks.render();
  } finally { G.making = false; }
}
export async function acceptOffer() {
  const o = G.offer; if (!o || o.busy) return; o.busy = true; hooks.offer(); const token = G.token;
  if (flying()) straight(o, [...G.pos]); else if (dist(o.from, G.pos) > 50) try { const r = await osrmRoute([G.pos, ...o.stops.map(s => s.at)]); o.legs = r.legs; o.dist = r.distance; } catch (e) { console.warn('reroute', e.message); }
  if (token !== G.token || G.offer !== o) return; Object.assign(o, { limit: timeLimit(o), warmth: 100, at: 0, picked: false, paid: 0, phase: 'to_pickup', wait: 0, whole: 100, style: 0, rival: null }); o.left = o.limit; G.active = o; G.offer = null; setLeg(o.legs); sfx.pickup(); hooks.offer(); hooks.leg();
}
export function declineOffer() { if (G.offer?.busy) return; G.offer = null; G.nextOffer = G.t + 3; hooks.offer(); }
function finish(good, why) { const o = G.active; G.active = null; G.near120 = false; setLeg(null); G.nextOffer = G.t + 4; hooks.leave(); if (!good) { G.stars.push(o.picked ? 1.5 : 2.5); sfx.fail(); toast(why, 'bad', 4200); } if (G.stars.length > 12) G.stars.shift(); hooks.leg(); if (G.shift <= 0) hooks.end(); }
export const cancelOrder = () => { G.walk = null; if (G.active) finish(false, 'המשלוח בוטל. הדירוג ירד מעט.'); };
/* how: 'intercom' או 'door'. מי שקרא את ההערה מקבל תוספת לטיפ. */
export function deliver(how) {
  const o = G.active, s = stop(); if (!o || o.phase !== 'deliver') return; const n = o.stops.length - 1, frac = clamp(o.left / o.limit, 0, 1), read = s.note.want === how, base = worth(o) / n, style = (bank(), styleTip(o.style)), tip = (frac * 12 + o.warmth * 0.05) / n + (read ? 3 : 0) + style, sum = Math.round(base + tip), star = clamp(3 + frac * 2 + (o.warmth - 50) / 80 + (read ? 0.2 : -0.4), 2.5, 5);
  G.money += sum; G.tips += Math.round(tip); G.count++; o.paid += sum; stats.life += sum; stats.count++; G.stars.push(star); G.log.unshift({ to: s.label, sum, star }); if (G.log.length > 20) G.log.pop(); saveStats(); sfx.pay(); o.style = 0; const won = delivered(o.dish); hooks.paid({ sum, tip: Math.round(tip), star, read, style, beat: !!o.rival?.beat, whole: o.special === 'cake' ? Math.round(o.whole) : 0 }); if (won) hooks.stamp(won);
  if (o.at < o.stops.length - 1) { o.at++; o.phase = 'to_drop'; o.legs = o.legs.slice(1); G.near120 = false; setLeg(o.legs); hooks.leave(); hooks.leg(); } else finish(true);
}
let rerouting = false, rerouteAt = 0;
async function reroute() {
  const o = G.active, token = G.token; rerouting = true; rerouteAt = G.t + 9;
  if (flying()) { straight(o, [...G.pos]); setLeg(o.legs); rerouting = false; return; }
  try { const at = o.at, r = await osrmRoute([G.pos, ...o.stops.slice(at).map(s => s.at)]); if (token === G.token && G.active === o && o.at === at) { o.legs = r.legs; setLeg(r.legs); hooks.render(); toast('המסלול עודכן', '', 1400); } } catch (e) { console.warn('reroute', e.message); } finally { rerouting = false; }
}
export const stopDistance = () => { const s = stop(); return s ? Math.min(dist(G.pos, s.snap), dist(G.pos, s.at)) : Infinity; };
export const eta = () => { const o = G.active; if (!o) return 0; return (remaining() + R.off) / (veh().max * 0.72); };
export function tickOrders(dt) {
  G.stopD = Infinity;
  const o = G.active;
  if (!o) { if (G.offer && !G.offer.busy && G.t - G.offer.born > G.offer.ttl) { G.offer = null; G.nextOffer = G.t + 4; hooks.offer(); } if (G.shift > 20 && !G.offer && !G.making && G.t > G.nextOffer) makeOffer(); return; }
  o.left -= dt; if (o.picked) o.warmth -= dt * 100 / (o.limit * 1.15) * veh().cool * (raining() ? 1.3 : 1) * (o.special === 'ice' ? 1.7 : 1); tickRival(o, dt);
  if (o.left <= 0) return finish(false, 'הזמן נגמר. ההזמנה בוטלה.'); if (o.warmth <= 0) return finish(false, 'האוכל התקרר. הלקוח ביטל.');
  if (R.offT > 2 && !rerouting && G.t > rerouteAt) reroute();
  const d = G.stopD = stopDistance(), inside = d < CONFIG.ARRIVE_RADIUS; G.near120 = d < CONFIG.BUBBLE_RADIUS;
  if (o.phase === 'to_pickup' && inside && Math.abs(G.speed) < 7) { o.phase = 'at_pickup'; o.wait = 0; sfx.ping(); hooks.leg(true); }
  else if (o.phase === 'at_pickup') {
    if (d > CONFIG.ARRIVE_RADIUS + 25) { o.phase = 'to_pickup'; hooks.leg(true); return; } o.wait += dt; if (o.wait < 2.4) return;
    o.picked = true; o.at++; o.phase = 'to_drop'; o.legs = o.legs.slice(1); setLeg(o.legs); if (o.special === 'rival') { const l = o.legs[0]; o.rival = { coords: l.coords, cum: l.cum, len: l.len, s: 0, v: VEHICLES[G.vehicle].max * 0.56, go: true, done: false, beat: false }; } sfx.pickup(); toast(o.rival ? 'השליח היריב יצא לדרך. תשיג אותו!' :o.stops.length > 2 ? 'אספת הזמנה כפולה. לדרך!' : 'ההזמנה אצלך. לדרך!', 'good'); hooks.leg();
  } else if (o.phase === 'to_drop' && inside) { o.phase = 'deliver'; if (o.rival && !o.rival.done) { o.rival.beat = true; toast('ניצחת את השליח היריב!', 'good'); } sfx.ping(); hooks.arrive(stop()); hooks.leg(true); }
  else if (o.phase === 'deliver' && d > CONFIG.ARRIVE_RADIUS + 25) { o.phase = 'to_drop'; hooks.leave(); hooks.leg(true); }
}
function tickRival(o, dt) { const r = o.rival; if (!r || r.done || r.beat) return; r.s = Math.min(r.len, r.s + r.v * (0.85 + 0.25 * Math.sin(G.t * 0.7)) * dt); if (r.s >= r.len) { r.done = true; sfx.fail(); toast('השליח היריב הגיע ראשון. התשלום ירד.', 'bad'); } }
export function tickEvents() {
  if (G.event && G.t > G.event.end) { toast(`${G.event.name} הסתיים`); G.event = null; G.nextEvent = G.t + rand(70, 120); return true; }
  if (!G.event && G.t > G.nextEvent && G.shift > 30) { G.event = Math.random() < 0.5 ? { kind: 'rush', name: 'עומס ההזמנות', mult: 1.3, end: G.t + 80 } : { kind: 'rain', name: 'הגשם', mult: 1.3, end: G.t + 80 }; toast(G.event.kind === 'rush' ? 'עומס הזמנות: תשלום ×1.3, יותר פקקים' : 'שעת גשם: תשלום ×1.3, והאוכל מתקרר מהר', '', 4000); return true; }
  return false;
}
