/* סדר העלייה: בחירת מנוע מפה, בחירת מקום, טעינת נתונים אמיתיים, משמרת */
import '@fontsource/rubik/hebrew-400.css'; import '@fontsource/rubik/hebrew-500.css'; import '@fontsource/rubik/hebrew-600.css'; import '@fontsource/rubik/hebrew-700.css';
import '@fontsource/rubik/latin-400.css'; import '@fontsource/rubik/latin-500.css'; import '@fontsource/rubik/latin-600.css'; import '@fontsource/rubik/latin-700.css';
import './ui/styles.css';
import { CAMERA, CONFIG, ENV, VEHICLES } from './config.js';
import { W, DRIVABLE, clearWorld, loadAdaptive, loadDense, loadDetail, mergeQuick, nearestRoad, resetStream, townAt } from './geo/osmService.js';
import { quickZone } from './geo/quickTiles.js';
import { reverse } from './geo/geocoder.js';
import { osrmNearest } from './geo/routingService.js';
import { initProvider, refreshGoogle } from './geo/dataProvider.js';
import { createMap, map, view, flyTo, setFollow, camera, fitPoints } from './map/mapController.js';
import { initOverlay, drawOverlay, hitPin, refreshPins, pins } from './map/overlayRenderer.js';
import { resetTraffic, setDrivingSide, cars, refreshTraffic } from './map/traffic.js';
import { rebuildCollision, resetCollision, inBuilding } from './game/collision.js';
import { G, veh, purse } from './game/state.js';
import { fx, resetFx } from './game/fx.js';
import { life, resetLife, refreshLife } from './game/life.js';
import { arriveIn, trip, passport, useTicket } from './game/journey.js';
import { spend, gear } from './game/upgrades.js';
import { sfx } from './game/audio.js';
import { R, setLeg } from './game/route.js';
import { releaseKeys, keys, stick } from './game/vehicles.js';
import { handoff, skipWalk } from './game/handoff.js';
import { hooks, FOOD, cancelOrder, acceptOffer, deliver, stop } from './game/orders.js';
import { startLoop, resetTicks, worldChanged, ui, step, autoRuns } from './game/gameLoop.js';
import { initSheet, renderSheet, openTab, sheet, actions, loadingText } from './ui/bottomSheet.js';
import { initHud, tickHud, renderOffer, showArrive, hideArrive, showPaid, showSummary, showSetup, showTrick, showStamp, openPassport, walkCard, openShop, drawCredit, on, closeSearch } from './ui/hud.js';
import { $, bearingTo, dist, fetchJson, inBox, money, rand, sleep, toast } from './util.js';

/* ---------- מפה ---------- */
async function boot(engine) {
  try {
    await createMap($('map'), engine, { onDraw: drawOverlay, onClick: tap, onDead: () => showSetup('auth', () => boot('maplibre'), () => boot('maplibre')) });
    initProvider(engine === 'google'); document.body.classList.toggle('sat', view.layer === 'hybrid'); document.body.classList.remove('booting'); drawCredit(); if (G.mode === 'boot') G.mode = 'pick'; renderSheet(); if (G.mode === 'ride') setFollow(true);
  } catch (e) { console.warn('map', e.message); document.body.classList.remove('booting'); if (engine === 'google') showSetup('load', () => boot('maplibre'), () => boot('maplibre')); else { toast('המפה לא נטענה. בדקו את החיבור ורעננו את הדף.', 'bad', 9000); } }
}
function tap(p, px) {
  closeSearch(); if (G.mode === 'pick') { const z = camera().zoom; if (z < 12) return flyTo(p, { zoom: z < 7 ? z + 3.5 : 13.5 }); return startAt(p); }
  if (G.mode !== 'ride') return; const o = hitPin(px); if (o) toast(`${o.name}${o.kind && FOOD[o.kind] ? ` • ${FOOD[o.kind]}` : o.type === 'park' ? ' • פארק' : ''}`, '', 2600);
}

/* ---------- כניסה למקום ---------- */
let loadCtl = null;
export async function startAt(p, label) {
  if (!inBox(p)) return toast('אין כאן כבישים. נסו מקום מיושב.', 'bad'); if (G.active) return toast('יש משלוח פעיל. אפשר לעבור מקום אחרי המסירה.');
  const token = ++G.token, alive = () => token === G.token; loadCtl?.abort(new Error('moved')); loadCtl = new AbortController(); const { signal } = loadCtl, back = G.onShift ? 'ride' : 'pick', old = [...G.pos];
  Object.assign(G, { walk: null, mode: 'loading', pos: [...p], speed: 0, offer: null, auto: false, near: null, street: '', temp: G.temp }); hooks.offer(); releaseKeys(); setLeg(null); openTab('map'); const fly = flyTo(p, { zoom: 16.6 }), began = Date.now(), say = t => alive() && Date.now() - began > 4000 && loadingText(t); // בדרך כלל נכנסים לפני כן
  const fail = msg => { if (!alive()) return; G.mode = back; G.pos = old; renderSheet(); toast(msg, 'bad', 6000); if (back === 'ride') { setFollow(true); resetStream(); } };
  // ים או מדבר: מגלים מהר, בלי לחכות לכל טבעות החיפוש
  osrmNearest(p, 9).then(n => { if (alive() && G.mode === 'loading' && n.distance > 12000) { fail('אין כאן כבישים קרובים. נסו מקום מיושב.'); G.token++; loadCtl.abort(new Error('no roads')); } }).catch(() => {});
  try {
    const where = reverse(p).catch(() => null); clearWorld(); resetCollision(); resetTraffic(); resetLife(); resetFx(); arriveIn(''); refreshPins([]);
    // שני מקורות במקביל: אריחי המפה מגיעים תוך רגע ומספיקים כדי לנסוע, והאזור המלא מצטרף כשהוא מוכן
    const full = loadAdaptive(p, { alive, say, signal }).then(() => { if (!W.pois.size) throw new Error('empty'); }), quick = quickZone(p, { signal }).then(z => { if (!alive() || !z.w.length || !z.p.length || !mergeQuick(z)) throw new Error('not enough'); });
    full.catch(() => {}); quick.catch(e => console.warn('quick', e.message)); await Promise.any([quick, full]); if (!alive()) return;
    let r = nearestRoad(p, x => DRIVABLE.has(x.cls) && !['motorway', 'trunk'].includes(x.cls)); if (r && r.d < 400) { G.pos = r.at; G.heading = bearingTo(r.a, r.b); }
    else { say('מחפש את הכביש הקרוב…'); const n = await osrmNearest(p, 9); if (!alive()) return; if (n.distance > 5000) return fail('אין כביש קרוב לנקודה הזאת. נסו מקום אחר.'); G.pos = n.location; }
    await fly; if (!alive()) return; G.town = townAt(G.pos) || label || ''; resetTicks(); resetStream(); if (!G.onShift) newShift(false); G.mode = 'ride'; G.nextOffer = G.t + 1.5; rebuildCollision(G.pos); worldChanged(); setFollow(true); view.zoom = CAMERA.ride; renderSheet(); weather(G.pos);
    where.then(a => { if (!alive()) return; if (a) settle(a.cc); arriveIn(a?.city || label || townAt(G.pos), a?.cc); });
    complete(full, p, alive, signal);
    loadDetail(G.pos, { alive, signal }).then(ok => { if (ok) { rebuildCollision(G.pos); refreshTraffic([...G.pos]); refreshLife(G.pos); } }).catch(e => console.warn('detail', e.message)); refreshGoogle(G.pos).then(ok => ok && alive() && worldChanged());
    return true;
  } catch (e) { if (alive()) { console.warn('start', e.errors?.map(x => x.message).join(', ') || e.message); fail('לא מצאנו כאן מספיק עסקים וכבישים, או שהשרתים עמוסים. נסו מקום אחר או שוב בעוד רגע.'); } }
}
/* האזור המלא מגיע תוך כדי נסיעה. אם השרת עמוס מנסים שוב, והמשחק ממשיך עם האריחים */
async function complete(full, p, alive, signal) {
  for (let k = 0; alive() && k < 5; k++) {
    try { await full; if (!alive()) return; worldChanged(); loadDense({ alive, signal }).then(ok => ok && worldChanged()).catch(e => console.warn('dense', e.message)); return; }
    catch (e) { if (!alive()) return; console.warn('full', e.message); if (e.message === 'empty') return; await sleep(20000 * (k + 1)); if (!alive() || W.full) return; full = loadAdaptive([...G.pos], { alive, signal }); }
  }
}
/* טיסה לעיר אחרת. הכסף יורד רק אם הגענו */
async function flyAway(c) {
  if (G.active) return toast('קודם מסיימים את המשלוח הפעיל'); if (purse() < c.price) return toast(`חסרים ${money(c.price - purse())} לכרטיס`, 'bad'); toast(`ממריאים ל${c.name} ✈️`, 'good', 3500); sfx.whoosh();
  const e = document.createElement('div'); e.className = 'airborne'; e.innerHTML = '<i></i><i></i><i></i><span>✈️</span>'; $('stage').append(e); const ok = await startAt(c.at, c.name); e.remove();
  if (ok) { spend(c.price); useTicket(); toast('בונוס טיסה: 3 משלוחים בתשלום ×1.5', 'good', 5000); renderSheet(); }
}
/* התאמה למדינה: צד הנסיעה ושפת שמות הרחובות */
function settle(cc) { if (!cc) return; setDrivingSide(CONFIG.LEFT_DRIVING.includes(cc)); map()?.setAbroad?.(cc !== 'il'); }
/* טמפרטורה אמיתית לתג הפינתי. אם השירות לא עונה, התג מציג רק ביקוש. */
async function weather(p) { try { const j = await fetchJson(`${CONFIG.WEATHER}?latitude=${p[1].toFixed(2)}&longitude=${p[0].toFixed(2)}&current=temperature_2m`, { timeout: 8000 }); const t = j.current?.temperature_2m; G.temp = Number.isFinite(t) ? t : null; } catch { G.temp = null; } }
function newShift(go = true) { Object.assign(G, { onShift: true, shift: CONFIG.SHIFT_SECONDS, money: 0, count: 0, tips: 0, stars: [], log: [], energy: 100, dist: 0, event: null, nextEvent: G.t + rand(60, 100), offer: null, active: null, nextOffer: G.t + 1.5 }); if (go) { G.mode = 'ride'; setFollow(true); openTab('map'); } }
function endShift() { G.walk = null; G.onShift = false; G.mode = 'summary'; G.offer = null; G.speed = 0; G.auto = false; releaseKeys(); hooks.offer(); renderSheet(); showSummary(); }
function locate() { if (!navigator.geolocation) return toast('הדפדפן לא תומך במיקום'); toast('מאתר את המיקום שלך…', '', 2000); navigator.geolocation.getCurrentPosition(r => startAt([r.coords.longitude, r.coords.latitude]), () => toast('אין גישה למיקום. אפשר לחפש או להקיש על המפה.', 'bad', 4500), { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }); }

/* ---------- חיבורים ---------- */
Object.assign(hooks, {
  render: renderSheet, offer: renderOffer, arrive: showArrive, walk: walkCard, leave: hideArrive, paid: showPaid, end: endShift, trick: showTrick, stamp: showStamp,
  leg(same) { if (!same && G.active) { sheet.tab = innerWidth < 900 ? 'map' : 'active'; sheet.open = sheet.tab !== 'map'; } // בטלפון נשאר לוח קטן, כדי שהמפה תישאר גדולה
    else if (!G.active && sheet.tab === 'active') { sheet.tab = 'map'; sheet.open = false; } renderSheet(); if (!same && G.mode === 'ride') setFollow(true); },
});
Object.assign(actions, { locate, shop: openShop, passport: openPassport, cancel: cancelOrder, endShift() { if (G.active) toast('מסיימים קודם את המשלוח הפעיל'); else endShift(); } });
Object.assign(on, { place: startAt, flight: flyAway, newShift, move() { G.mode = 'pick'; renderSheet(); flyTo(G.pos, { zoom: 13 }); }, vehicle(was) { // אחרי רחפן נוחתים על הכביש הקרוב
  resetFx(); if (VEHICLES[was]?.fly && G.mode === 'ride') { const r = nearestRoad(G.pos); if (r && r.d < 400) G.pos = r.at; } G.speed = 0; renderSheet(); }, provider: () => refreshGoogle(G.pos).then(() => G.mode === 'ride' && worldChanged()) });
ui.tick = tickHud; ui.paused = () => ($('garage').open || $('shop').open || $('passport').open) && !autoRuns(); // נהיגה אוטומטית ממשיכה מאחורי החלון

initSheet(); initHud(); initOverlay($('overlay')); startLoop($('stage'));
if (ENV.googleKey) boot('google'); else boot('maplibre');
if (import.meta.env.DEV) window.__game = { fx, life, trip, passport, gear, refreshLife, G, W, R, view, keys, stick, cars, pins, startAt, step, acceptOffer, deliver, handoff, skipWalk, stop, inBuilding, camera, dist, veh, fitPoints };
