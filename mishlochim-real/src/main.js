import '@fontsource/rubik/hebrew-400.css'; import '@fontsource/rubik/hebrew-600.css'; import '@fontsource/rubik/hebrew-700.css'; import '@fontsource/rubik/hebrew-800.css';
import '@fontsource/rubik/latin-400.css'; import '@fontsource/rubik/latin-600.css'; import '@fontsource/rubik/latin-700.css'; import '@fontsource/rubik/latin-800.css';
import './ui/styles.css';
import { PrimitiveCollection, ScreenSpaceEventHandler, ScreenSpaceEventType, Cartographic, Cartesian3, Math as CMath, BoundingSphere, HeadingPitchRange } from 'cesium';
import { CONFIG, QUALITY, VIEWS } from './config.js';
import { $, dist, move, rand, bearingTo, inBox, sleep, toast, money } from './util.js';
import { store } from './geo/cache.js';
import { W, clearWorld, loadAdaptive, loadDetail, pickupList, dropList, nearestRoad, townAt, resetStream, heStreet } from './geo/osmService.js';
import { osrmNearest } from './geo/routingService.js';
import { reverse } from './geo/geocoder.js';
import { createViewer, loadPhotorealistic, applyQuality, frameIsrael, quality, setFov } from './cesium/viewerSetup.js';
import { initHeights, setTileset, resetHeights, groundAround, sampleDetailed, placeRider, H, surfaceAt, heightAt, pumpHeights } from './cesium/heightSampler.js';
import { rebuildCollision, resetCollision, footprintCount, inBuilding } from './cesium/collisionSystem.js';
import { initTraffic, resetTraffic, refreshJams, trafficCount } from './world/trafficAi.js';
import { initProps, clearProps, propCounts } from './world/streetProps.js';
import { initLabels, clearLabels, labelTexts } from './world/streetLabels3d.js';
import { initRoute, setRoute, clearRoute, setTargetHeight, route } from './world/routeVisuals.js';
import { initFx, applyDay, applyBloom, updateFx, DAY, fxReady } from './world/atmosphereAndFx.js';
import { G, stats, saveStats, rating } from './game/state.js';
import { sfx } from './game/audio.js';
import { hooks, acceptOffer, declineOffer, payDrop, stopLabel } from './game/orders.js';
import { initLoop, initInput, loadAvatar, releaseKeys, door, step, resetTicks, refreshScene, keys, cam } from './game/gameLoop.js';
import { hud, renderOrders } from './ui/hud.js';
import { initPicker, renderVehicles, renderRecords, searchMsg, cancelSearch } from './ui/picker.js';
import { askCredentials, credentials, explain } from './ui/setup.js';

let viewer, tileset = null, props, connecting = false;

/* ---------- חיבור לאריחים ---------- */
async function connect(why) {
  if (connecting) return; connecting = true;
  let creds = why ? null : credentials(), msg = why || '';
  for (;;) {
    creds ??= await askCredentials(msg); busy('מתחבר לעיר המצולמת', '');
    if (tileset) { viewer.scene.primitives.remove(tileset); tileset = null; setTileset(null); }
    try { tileset = await loadPhotorealistic(viewer, creds, m => { if (G.mode === 'ride') { releaseKeys(); G.speed = 0; } connect(explain({ message: m })); }); break; }
    catch (e) { console.warn('tiles', String(e?.message || e?.statusCode || e).replace(/key=[^&\s]+/g, 'key=…')); msg = explain(e); creds = null; }
  }
  setTileset(tileset); applyQuality(viewer, tileset); $('loading').hidden = true; connecting = false;
}
function busy(title, text, cancel) { $('loading').hidden = false; $('loadTitle').textContent = title; $('loadText').textContent = text; $('loadCancel').hidden = !cancel; }

/* ---------- דלת ואינטרקום ---------- */
const paintDots = () => [...$('doorDots').children].forEach((d, i) => d.classList.toggle('on', i < door.typed.length));
hooks.door = stop => {
  Object.assign(door, { code: Array.from({ length: 3 }, () => 1 + Math.floor(Math.random() * 9)).join(''), typed: '', open: true, t: 0 }); releaseKeys(); G.speed = 0;
  $('doorTitle').textContent = stopLabel(stop, G.active.cross); $('doorCode').textContent = door.code; $('doorDots').className = 'dots'; paintDots(); $('door').hidden = false; $('doorPad').firstChild.focus({ preventScroll: true });
};
function doorKey(k) {
  if (!door.open) return; sfx.key(); $('doorDots').className = 'dots'; door.typed += k; paintDots(); if (door.typed.length < 3) return;
  if (door.typed === door.code) closeDoor(door.t < 4 ? 5 : door.t < 8 ? 3 : 1); else { door.typed = ''; paintDots(); $('doorDots').className = 'dots err'; sfx.bump(); }
}
function closeDoor(tip) { if (!door.open) return; door.open = false; $('door').hidden = true; document.activeElement?.blur(); payDrop(tip); }
hooks.doorTimeout = () => closeDoor(0);
for (let k = 1; k <= 9; k++) { const b = document.createElement('button'); b.textContent = k; b.onclick = () => doorKey(String(k)); $('doorPad').append(b); }
$('doorLeave').onclick = () => closeDoor(0);

/* ---------- הזמנות ומסלול ---------- */
hooks.render = renderOrders; hooks.hud = hud;
hooks.leg = () => {
  const o = G.active, s = o?.stops[o.at] || null; setRoute(o ? o.legs[o.at].coords : [], s); refreshScene();
  // גובה היעד נדגם פעם אחת ברזולוציה מלאה. גובה לא סביר (גג) מתוקן כשמגיעים קרוב.
  if (s) sampleDetailed([s.snap, move(s.snap, 0, 5), move(s.snap, 120, 5), move(s.snap, 240, 5)]).then(h => { const l = h.filter(v => !Number.isNaN(v)).sort((a, b) => a - b); if (l.length) setTargetHeight(s, l[0]); });
};
$('orders').addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return; b.blur(); const o = G.active || G.offers.find(x => x.id === +b.dataset.id); if (!o) return;
  if (b.dataset.act === 'take') acceptOffer(o.id); else if (b.dataset.act === 'no') declineOffer(o.id); else preview(o.stops[+b.dataset.i]);
});
/* הצגת היעד: טיסה קצרה והקפה. השעון עוצר בזמן התצוגה. */
async function preview(stop) {
  if (G.mode !== 'ride' || door.open) return; G.mode = 'preview'; releaseKeys(); G.speed = 0; const token = G.token, c = viewer.camera, live = () => token === G.token && G.mode === 'preview';
  toast(stop.type === 'pickup' ? `${stop.name}, ${stopLabel(stop, true)}` : stopLabel(stop, true), '', 3600);
  const h = stop.h ?? heightAt(stop.snap), at = Cartesian3.fromDegrees(stop.snap[0], stop.snap[1], h + 4), sphere = new BoundingSphere(at, 1), home = { destination: Cartesian3.clone(c.positionWC), orientation: { heading: c.heading, pitch: c.pitch, roll: 0 } };
  c.flyToBoundingSphere(sphere, { duration: 1.5, offset: new HeadingPitchRange(cam.heading * Math.PI / 180, CMath.toRadians(-34), 95) }); await sleep(3600);
  if (live()) { c.flyTo({ ...home, duration: 1.1 }); await sleep(1150); } if (!live()) return; c.cancelFlight(); G.mode = 'ride';
}

/* ---------- כלים ---------- */
function toggleView() { const k = Object.keys(VIEWS); G.view = k[(k.indexOf(G.view) + 1) % k.length]; toast(VIEWS[G.view].name, '', 1300); }
function nextDay() { G.day = { noon: 'sunset', sunset: 'night', night: 'noon' }[G.day]; applyDay(); refreshScene(); toast(DAY[G.day].name, '', 1300); }
function toggleTrees() { G.greenery = !G.greenery; store.set('trees', G.greenery); $('bTrees').setAttribute('aria-pressed', G.greenery); refreshScene(); toast(G.greenery ? `עצים נוספים: ${Object.values(propCounts()).length && (propCounts().ficus + propCounts().palm + propCounts().cypress) ? 'פועל' : 'אין פארק מתאים קרוב'}` : 'עצים נוספים: כבוי', '', 1600); }
function nextQuality() { const k = Object.keys(QUALITY); quality.key = k[(k.indexOf(quality.key) + 1) % k.length]; store.set('quality', quality.key); applyQuality(viewer, tileset); applyBloom(); toast(`איכות: ${QUALITY[quality.key].name}`, '', 1300); hud(); }
function toggleMute() { sfx.muted = !sfx.muted; store.set('mute', sfx.muted); $('bMute').setAttribute('aria-pressed', sfx.muted); toast(sfx.muted ? 'הצליל כבוי' : 'הצליל פועל', '', 1300); }
function toggleHelp(on) { $('help').hidden = !on; releaseKeys(); if (on) $('helpClose').focus(); else document.activeElement?.blur(); }
const tool = (id, fn) => { $(id).onclick = () => { $(id).blur(); fn(); }; }, menu = on => { $('tools').classList.toggle('open', on); $('bMenu').setAttribute('aria-expanded', $('tools').classList.contains('open')); };
tool('bMenu', () => menu()); $('scene').addEventListener('pointerdown', () => menu(false));
tool('bView', toggleView); tool('bDay', nextDay); tool('bTrees', toggleTrees); tool('bQual', nextQuality); tool('bMute', toggleMute); tool('bMove', openPicker); tool('bHelp', () => toggleHelp(true));
tool('sEnergyBox', () => { G.stationHint = G.t + 10; if (!G.station) toast('לא נמצאה תחנה באזור שנטען'); });
$('helpClose').onclick = () => toggleHelp(false); $('bMute').setAttribute('aria-pressed', sfx.muted); $('bTrees').setAttribute('aria-pressed', G.greenery);
initInput({ KeyV: toggleView, KeyT: nextDay, KeyG: toggleTrees, KeyM: toggleMute, closeHelp: () => toggleHelp(false) }, doorKey);

/* ---------- בחירת מקום ---------- */
const free = on => { const c = viewer.scene.screenSpaceCameraController; c.enableInputs = on; };
function openPicker() {
  if (door.open || !['boot', 'ride', 'summary', 'loading'].includes(G.mode)) return;
  G.mode = 'pick'; document.body.classList.remove('riding'); releaseKeys(); G.speed = 0; props.show = false; renderVehicles(); renderRecords(); applyBloom(); sfx.ambient(false, false, 0, false); $('fx').getContext('2d').clearRect(0, 0, 9999, 9999);
  for (const id of ['hud', 'summary', 'loading']) $(id).hidden = true; $('start').hidden = false; $('backBtn').hidden = !G.started || G.shift <= 0; free(true); setFov(viewer, 60);
  if (G.started) viewer.camera.flyTo({ destination: Cartesian3.fromDegrees(G.pos[0], G.pos[1] - (innerWidth < 820 ? 0.03 : 0), 5200), orientation: { heading: 0, pitch: CMath.toRadians(-89), roll: 0 }, duration: 1.4 });
}
function closePicker() {
  viewer.camera.cancelFlight(); document.body.classList.add('riding'); $('start').hidden = true; $('loading').hidden = true; $('hud').hidden = false; props.show = true; free(false); G.mode = 'ride'; cam.snap = true; applyBloom(); loadAvatar(); renderOrders(); hud();
}
$('backBtn').onclick = closePicker; $('keyBtn').onclick = () => connect('הזן מפתח חדש, או המשך עם הקיים.');

async function startAt(at) {
  if (G.mode !== 'pick') return; if (!inBox(at)) return toast('הנקודה מחוץ לאזור המשחק. בחר נקודה בישראל.', 'bad');
  const token = ++G.token, alive = () => token === G.token, ctl = new AbortController(), say = t => { if (alive()) $('loadText').textContent = t; }, backup = G.pos, inShift = G.onShift && G.shift > 0;
  G.mode = 'loading'; free(false); cancelSearch(); $('start').hidden = true; busy('טוען את האזור', '', true);
  Object.assign(G, { started: false, active: null, offers: [], recent: [], near: null, pos: [...at] }); clearRoute(); clearWorld(); clearProps(); clearLabels(); resetCollision(); resetHeights(); resetTraffic(); resetStream();
  const fly = (p, h, sec, pitch) => viewer.camera.flyTo({ destination: Cartesian3.fromDegrees(p[0], p[1] - h * Math.tan(CMath.toRadians(90 + pitch)) / 111320, h), orientation: { heading: 0, pitch: CMath.toRadians(pitch), roll: 0 }, duration: sec });
  fly(at, 900, 2.6, -55);
  const fail = msg => { if (!alive()) return; G.token++; ctl.abort(new Error('cancelled')); G.pos = backup; if (inShift) saveStats(); G.mode = 'loading'; openPicker(); searchMsg(msg, true); };
  $('loadCancel').onclick = () => fail('הטעינה בוטלה.'); let outside = false;
  reverse(at).then(r => { if (!alive() || G.mode !== 'loading') return; if (CONFIG.OUTSIDE_COUNTRIES.includes(r.cc)) { outside = true; return fail('הנקודה מחוץ לישראל. בחר נקודה אחרת.'); } const n = r.road || r.city; if (n) $('loadTitle').textContent = n; }).catch(() => { /* שם המקום הוא תוספת בלבד */ });
  try { await loadAdaptive(at, { alive, say, signal: ctl.signal }); } catch (e) { console.warn(e.message); return fail('שרתי OpenStreetMap עמוסים כרגע. נסה שוב בעוד רגע.'); }
  if (!alive() || outside) return;
  if (!pickupList().length || dropList().length < 2) return fail('אין מספיק עסקים או כתובות ב־OpenStreetMap סביב הנקודה הזאת. בחר נקודה קרובה ליישוב.');
  say('מצמיד אותך לכביש…'); let spawn = null;
  try { const w = await osrmNearest(at, 9); if (w.distance < 1500) spawn = w.location; } catch (e) { console.warn(e.message); }
  if (!alive()) return;
  if (!spawn) { let b = null; for (const r of W.roads.values()) for (const p of r.pts) { const d = dist(p, at); if (!b || d < b.d) b = { d, p }; } spawn = b?.p || at; }
  say('טוען בניינים ופרטי רחוב…');
  try { await loadDetail(spawn, { alive, signal: ctl.signal }); } catch (e) { console.warn('detail', e.message); toast('נתוני הבניינים יושלמו תוך כדי רכיבה', '', 4000); }
  if (!alive()) return; rebuildCollision(spawn); say('מודד את גובה הכביש…'); viewer.camera.cancelFlight(); fly(spawn, 260, 1.4, -50); await sleep(1500); if (!alive()) return;
  let h = await groundAround(spawn, [0, 60, 120, 180, 240, 300].map(b => move(spawn, b, 7))); if (Number.isNaN(h)) h = surfaceAt(spawn) ?? NaN;
  if (!alive()) return; if (Number.isNaN(h)) return fail('לא הצלחנו לקרוא את פני השטח המצולמים כאן. נסה שוב או בחר נקודה אחרת.');
  G.pos = [...spawn]; placeRider(h); const near = nearestRoad(G.pos); G.heading = near && near.d < 60 ? bearingTo(near.a, near.b) : 0; if (near?.road.oneway === -1) G.heading = (G.heading + 180) % 360;
  if (!inShift) newShift(); else toast('המשמרת ממשיכה במקום החדש');
  Object.assign(G, { started: true, near, speed: 0, steer: 0, lean: 0, boost: 0, jam: 0, street: near?.d < 24 ? heStreet(near.road.name) : '', town: townAt(G.pos), nextOffer: G.t, offerFails: 0 }); cam.heading = G.heading; resetTicks(); refreshJams(true); closePicker();
  if (!store.get('help', false)) { store.set('help', true); toast(document.body.classList.contains('touch') ? 'גז מימין, היגוי משמאל. בחר הזמנה ולדרך.' : 'רוכבים עם W A S D או החצים. רווח לטורבו.', '', 6000); }
}
function newShift() { Object.assign(G, { onShift: true, shift: CONFIG.SHIFT_SECONDS, money: 0, count: 0, stars: [], energy: 100, event: null, nextEvent: G.t + rand(50, 80), offers: [], active: null, nextOffer: G.t, dist: 0 }); }
hooks.end = () => {
  if (G.mode === 'summary') return; G.mode = 'summary'; G.onShift = false; releaseKeys(); G.speed = 0; sfx.ambient(false, false, 0, false);
  const record = G.money > 0 && G.money >= stats.best; saveStats(); $('sumText').textContent = !G.count ? 'הפעם בלי משלוחים.' : record ? 'זו המשמרת הכי טובה שלך עד היום.' : `השיא שלך: ${money(stats.best)}`;
  $('sumGrid').innerHTML = [[money(G.money), 'הרווחת'], [G.count, 'משלוחים'], [rating().toFixed(1), 'דירוג'], [money(stats.life), 'סך הכול']].map(([a, b]) => `<div><b class="num">${a}</b><small>${b}</small></div>`).join(''); $('summary').hidden = false; $('sumAgain').focus(); renderOrders(); hud();
};
$('sumAgain').onclick = () => { $('summary').hidden = true; newShift(); G.mode = 'ride'; renderOrders(); hud(); }; $('sumMove').onclick = openPicker;

/* ---------- אתחול ---------- */
function fatal(title, text) { $('loading').hidden = true; $('hud').hidden = true; $('start').hidden = true; $('stTitle').textContent = title; $('stText').textContent = text; $('status').hidden = false; }
$('stRetry').onclick = () => location.reload();
async function boot() {
  busy('טוען את המשחק', '');
  try { viewer = createViewer(); } catch (e) { console.error(e); return fatal('הדפדפן לא תומך ב־WebGL2', 'המשחק צריך האצה גרפית. פתח בגרסה עדכנית של Chrome, Edge או Safari.'); }
  const scene = viewer.scene, ground = scene.groundPrimitives; props = scene.primitives.add(new PrimitiveCollection()); props.show = false; const labels = initLabels(scene);
  scene.renderError.addEventListener((_, e) => { console.error('render', e); fatal('התצוגה נעצרה', 'הכרטיס הגרפי נתקל בבעיה. טען מחדש, ואם זה חוזר בחר איכות נמוכה.'); store.set('quality', 'low'); });
  viewer.canvas.addEventListener('webglcontextlost', () => { store.set('quality', 'low'); fatal('הזיכרון הגרפי נגמר', 'טען מחדש. המשחק יעבור לאיכות נמוכה, והשיאים שלך שמורים.'); });
  initHeights(scene, null, [props, labels, ground]); initLoop(viewer, props); initTraffic(props); initProps(scene, props, ground); initFx(viewer); applyQuality(viewer, null); setFov(viewer, 60);
  let last = performance.now();
  const frame = now => { if (!$('status').hidden) return; requestAnimationFrame(frame); const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now; try { viewer.resize(); step(dt, now); viewer.render(); } catch (e) { console.error(e); if (++frame.bad > 30) fatal('התצוגה נעצרה', 'משהו השתבש. טען את הדף מחדש.'); return; } frame.bad = 0; };
  frame.bad = 0; requestAnimationFrame(frame);
  const [, , r] = await Promise.all([document.fonts.load('600 26px Rubik', 'אבג').catch(() => null), connect(), initRoute(scene, props, ground).catch(e => e)]); if (r instanceof Error) console.error('route', r);
  initPicker(startAt);
  new ScreenSpaceEventHandler(viewer.canvas).setInputAction(e => {
    if (G.mode !== 'pick') return; const p = (scene.pickPositionSupported && scene.pickPosition(e.position)) || viewer.camera.pickEllipsoid(e.position); if (!p) return; const c = Cartographic.fromCartesian(p); if (c) startAt([CMath.toDegrees(c.longitude), CMath.toDegrees(c.latitude)]);
  }, ScreenSpaceEventType.LEFT_CLICK);
  frameIsrael(viewer); openPicker();
}
if (import.meta.env.DEV) window.__sal = { step, pumpHeights, refreshScene, acceptOffer, applyDay, heightAt, nearestRoad, G, W, H, route, keys, cam, door, stats, trafficCount, propCounts, labelTexts, footprintCount, inBuilding, fxReady, updateFx, startAt, get viewer() { return viewer; }, get tileset() { return tileset; } };
boot();
