/* כל מה שצף מעל המפה: חיפוש, מסננים, שכבות, הצעות משלוח, חלון המסירה, ג׳ויסטיק, מוסך והגדרות */
import { CONFIG, ENV, VEHICLES } from '../config.js';
import { suggest, search, businesses, provider, setProvider, googleAllowed, counters, PROVIDERS } from '../geo/dataProvider.js';
import { store } from '../geo/cache.js';
import { map, view, cover, camera, setFollow, setLayer, toggleHeadingUp, zoomBy, fitPoints, onFollowChange } from '../map/mapController.js';
import { pins, refreshPins } from '../map/overlayRenderer.js';
import { satelliteCredit } from '../map/credits.js';
import { G, stats, purse, rating } from '../game/state.js';
import { R } from '../game/route.js';
import { worth, acceptOffer, declineOffer, stop, stopLabel, streetLabel } from '../game/orders.js';
import { handoff, skipWalk } from '../game/handoff.js';
import { UPGRADES, SLOTS, PAINTS, gear, owns, nextPrice, buyUpgrade, choosePaint, turbo, ownsCar, buyCar } from '../game/upgrades.js';
import { keys, stick, setStick, boost, releaseKeys } from '../game/vehicles.js';
import { SPECIAL } from '../game/special.js';
import { passport, trip, flag, tickets, NEED, FLIGHT } from '../game/journey.js';
import { music } from '../game/music.js';
import { sfx } from '../game/audio.js';
import { $, esc, fmtDist, money, iso, toast, clamp } from '../util.js';
import { svg } from './icons.js';
import { tickSheet, renderSheet } from './bottomSheet.js';

export const on = { flight() {}, place() {}, vehicle() {}, provider() {}, newShift() {}, move() {} };
const CHIPS = [['food', 'מסעדות', 'food'], ['cafe', 'בתי קפה', 'cafe'], ['shop', 'סופרים', 'shop'], ['station', 'תחנות דלק/טעינה', 'charge'], ['hot', 'אזורים חמים', 'fire']];

/* ---------- חיפוש ---------- */
let seq = 0, timer, rows = [];
function showRows(list, msg) { rows = list; const box = $('results'); box.hidden = !list.length && !msg; box.innerHTML = msg ? `<p>${esc(msg)}</p>` : list.map((r, i) => `<button type="button" role="option" data-i="${i}">${svg('gps')}<span><b>${esc(r.title)}</b><small>${esc(r.sub)}</small></span></button>`).join('') + (list.length && !list.full ? `<button type="button" data-all>${svg('search')}<span><b>לחפש בכל העולם</b><small>${esc($('q').value.trim())}</small></span></button>` : '') + (list[0]?.src === 'google' ? '<p class="g">Google Maps</p>' : ''); }
export const closeSearch = () => { seq++; clearTimeout(timer); showRows([]); $('q').blur(); };
async function choose(r) { closeSearch(); try { const at = r.at || await r.resolve(); $('q').value = r.title; $('clear').hidden = false; on.place(at, r.title); } catch (e) { console.warn('place', e.message); toast('לא הצלחנו לפתוח את המקום הזה', 'bad'); } }
function initSearch() {
  const q = $('q'); document.querySelector('.mag').innerHTML = svg('search'); $('clear').innerHTML = svg('close'); $('mic').innerHTML = svg('mic');
  q.oninput = () => { const v = q.value.trim(), id = ++seq; $('clear').hidden = !v; clearTimeout(timer); if (v.length < 2) return showRows([]); timer = setTimeout(async () => { try { const r = await suggest(v); if (id === seq) showRows(r); } catch (e) { console.warn('suggest', e.message); } }, CONFIG.SUGGEST_DEBOUNCE); };
  $('search').onsubmit = async e => { e.preventDefault(); const v = q.value.trim(), id = ++seq; clearTimeout(timer); if (!v) return; showRows([], 'מחפש…'); try { const r = await search(v, t => id === seq && showRows([], t)); if (id !== seq) return; r.full = true; if (r.length === 1) choose(r[0]); else showRows(r, r.length ? '' : 'לא נמצא מקום כזה. נסו שם אחר.'); } catch { if (id === seq) showRows([], 'שירותי החיפוש לא עונים. נסו שוב, או הקישו על המפה.'); } };
  $('results').onclick = e => { if (e.target.closest('[data-all]')) return $('search').requestSubmit(); const b = e.target.closest('[data-i]'); if (b) choose(rows[b.dataset.i]); }; $('clear').onclick = () => { q.value = ''; $('clear').hidden = true; closeSearch(); };
  q.onkeydown = e => { if (e.key === 'Escape') closeSearch(); }; q.onfocus = releaseKeys;
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition; if (Rec) { $('mic').hidden = false; $('mic').onclick = () => { try { const r = new Rec(); r.lang = 'he-IL'; r.onresult = e => { q.value = e.results[0][0].transcript; $('clear').hidden = false; $('search').requestSubmit(); }; r.onerror = () => toast('לא שמעתי. נסו שוב.'); r.start(); toast('מקשיב…', '', 1500); } catch { toast('החיפוש הקולי לא זמין בדפדפן הזה'); } }; }
}

/* ---------- מסננים ושכבות ---------- */
function drawChips() { $('chips').innerHTML = CHIPS.map(([k, t, i]) => { const a = k === 'hot' ? pins.hot : pins.filter.has(k); return `<button type="button" data-k="${k}" class="c-${k}" aria-pressed="${a}">${svg(i)}${t}</button>`; }).join(''); }
const LAYERS = [['hybrid', 'היברידי', 'לוויין ורחובות'], ['clean', 'מפה נקייה', 'בהירה ופשוטה'], ['tilt', 'ניווט מוטה', 'מבט קדימה']];
function drawLayers() {
  const three = !!map()?.chase, flat = three && !map().hasHybrid; $('layerMenu').innerHTML = LAYERS.filter(l => l[0] !== 'hybrid' || map()?.hasHybrid).map(l => three && l[0] === 'tilt' ? ['tilt', 'מאחורי הנהג', 'תלת־ממד'] : flat ? ['clean', 'מבט מלמעלה', 'כל השכונה'] : l).map(([k, t, s]) => { const a = k === 'tilt' ? view.tilt || view.chase : view.layer === k && !(flat && view.chase); return `<button type="button" data-l="${k}" aria-pressed="${a}"><i class="th ${k}"></i><span><b>${t}</b><small>${s}</small></span></button>`; }).join('') + `<label class="lang"><span>שמות רחובות</span><button type="button" data-lang>${store.get('labels', 'he') === 'en' ? 'EN' : 'עב'}</button></label>`;
}
export function drawCredit() {
  const g = map()?.kind === 'google', a = (u, t) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`, sat = !g && view.layer === 'hybrid' ? satelliteCredit() : '';
  $('credit').className = g ? 'google' : ''; $('credit').innerHTML = `${g ? 'Game data ' : ''}© ${a('https://www.openstreetmap.org/copyright', 'OpenStreetMap')}${g ? '' : ` · ${a('https://openfreemap.org', 'OpenFreeMap')} © ${a('https://www.openmaptiles.org/', 'OpenMapTiles')} · ${a('https://maplibre.org/', 'MapLibre')}`} · ${a('https://project-osrm.org/', 'OSRM')}${sat ? ` · ${esc(sat)}` : ''}`;
}

/* ---------- כרטיס הצעה, מסירה ותשלום ---------- */
export function renderOffer() {
  const o = G.offer, c = $('card'); if (c.dataset.kind === 'arrive' || c.dataset.kind === 'paid') { if (!o) return; } document.body.classList.toggle('carded', !!o); if (!o) { if (c.dataset.kind === 'offer') { c.innerHTML = ''; c.dataset.kind = ''; } return; }
  c.dataset.kind = 'offer'; const [p, ...d] = o.stops;
  c.innerHTML = `<article class="offer ${o.busy ? 'busy' : ''}"><i class="ttl" style="animation-duration:${o.ttl}s;animation-delay:-${(G.t - o.born).toFixed(1)}s"></i><header><div><small>${d.length > 1 ? '<mark>משלוח כפול</mark>' : 'משלוח חדש'}<span class="src">${o.src}</span></small><h3>${esc(p.name)}</h3></div><b class="pay">${money(worth(o))}<small>+ טיפ מהירות</small></b></header>${o.special ? `<p class="special s-${o.special}">${svg(SPECIAL[o.special].icon)}<span><b>${o.big ? 'משלוח הדגל של העיר: ' : ''}${SPECIAL[o.special].name}</b> ${SPECIAL[o.special].tip}</span></p>` : ''}
  <ul><li class="from">${svg('box')}<span>${o.dish ? `${esc(o.dish)} • ` : ''}${esc(streetLabel(p))}</span></li>${d.map(s => `<li class="to">${svg('home')}<span>${esc(stopLabel(s))}</span></li>`).join('')}</ul>
  <footer><span>${fmtDist(o.dist)}</span><button type="button" data-a="peek">הצג</button><button type="button" data-a="no">דחה</button><button type="button" class="yes" data-a="yes" ${o.busy ? 'disabled' : ''}>${o.busy ? 'רגע…' : 'קבל משלוח'}</button></footer></article>`;
}
export function showArrive(s) {
  const c = $('card'); c.dataset.kind = 'arrive'; document.body.classList.add('carded', 'arriving');
  c.innerHTML = `<article class="arrive"><h3>הגעת ליעד! מסור את ההזמנה</h3><p>${esc(stopLabel(s, false))}</p><q>${esc(s.note.text)}</q><div class="code" id="code" hidden>${[...s.note.code].map(() => '<i></i>').join('')}</div><footer><button type="button" data-a="intercom">${svg('bell')}אינטרקום</button><button type="button" data-a="door">${svg('door')}השאר ליד הדלת</button></footer></article>`;
}
export function hideArrive() { document.body.classList.remove('arriving'); const c = $('card'); if (c.dataset.kind === 'arrive') { c.innerHTML = ''; c.dataset.kind = ''; document.body.classList.remove('carded'); } }
/* בזמן ההליכה לדלת הכרטיס מפנה את המסך */
export function walkCard() { const c = $('card'); if (c.dataset.kind === 'arrive') { c.innerHTML = ''; c.dataset.kind = ''; } }
let dialing = false;
async function intercom() { // חיוג קצר, ספרה אחר ספרה, ואז הדלת נפתחת
  const s = stop(); if (!s || dialing) return; dialing = true; const box = $('code'); box.hidden = false; for (const b of $('card').querySelectorAll('button')) b.disabled = true; const wait = ms => new Promise(r => setTimeout(r, ms));
  for (const [i, n] of [...s.note.code].entries()) { sfx.dial(+n); if (box.children[i]) { box.children[i].textContent = n; box.children[i].className = 'on'; } await wait(150); } sfx.buzz(); await wait(420); dialing = false; if (stop() === s) handoff('intercom');
}
let paidT;
export function showPaid({ sum, tip, star, read, style, beat, whole }) {
  const c = $('card'); c.dataset.kind = 'paid'; document.body.classList.add('carded'); clearTimeout(paidT); c.innerHTML = `<article class="paid"><div class="burst" aria-hidden="true">${Array.from({ length: 14 }, (_, i) => `<i style="--a:${i * 25.7}deg;--d:${(i % 4) * 30}ms"></i>`).join('')}</div><span>${svg('check')}</span><h3>נמסר! ${money(sum)}</h3><p>כולל ${money(tip)} טיפ • דירוג ${iso(star.toFixed(1))}${read ? ' • עשית בדיוק כמו שביקשו' : ''}</p>${style || beat || whole ? `<p class="extra">${[style && `פעלולים: ${money(style)}`, beat && 'ניצחת את היריב', whole && `העוגה שלמה ב־${iso(`${whole}%`)}`].filter(Boolean).join(' • ')}</p>` : ''}</article>`;
  paidT = setTimeout(() => { if (c.dataset.kind === 'paid') { c.innerHTML = ''; c.dataset.kind = ''; document.body.classList.remove('carded'); renderOffer(); } }, 2800);
}

/* ---------- פעלולים ודרכון ---------- */
let trickT, stampT;
export function showTrick({ text, n, pts }) { const e = $('trick'); e.hidden = false; e.className = n ? 'go' : 'broke'; e.innerHTML = `<b>${esc(text)}</b>${n ? `<span>${n > 1 ? `קומבו ${iso(`×${n}`)} • ` : ''}${iso(`+${pts}`)}</span>` : ''}`; e.style.animation = 'none'; void e.offsetWidth; e.style.animation = ''; clearTimeout(trickT); trickT = setTimeout(() => { e.hidden = true; }, n ? 2200 : 1300); }
/* חותמת חדשה: מחכה שכרטיס התשלום ייעלם */
export function showStamp(c) { clearTimeout(stampT); stampT = setTimeout(() => { sfx.stamp(); const e = document.createElement('div'); e.className = 'stamped'; e.setAttribute('role', 'status'); e.innerHTML = `<div>${stampSvg(c)}<h3>חותמת חדשה בדרכון!</h3><p>${esc(c.name)} • בונוס ${money(50)}</p></div>`; document.body.append(e); setTimeout(() => e.remove(), 3400); }, 2700); }
const stampSvg = c => `<div class="stamp" style="--r:${(c.name.length * 7) % 17 - 8}deg"><i>${flag(c.cc)}</i><b>${esc(c.name)}</b><small>${esc(c.day)}</small></div>`;
let flights = null, flightErr = false;
export async function openPassport() {
  releaseKeys(); const d = $('passport'), first = !d.open; flightErr = false; drawPassport(); if (first) d.showModal(); try { flights = await tickets(); } catch (e) { console.warn('flights', e.message); flights = null; } flightErr = !flights?.length; if (d.open) drawPassport();
}
function drawPassport() {
  const c = trip.city, done = passport.filter(x => x.day), cash = purse(), foods = [...new Set(passport.flatMap(x => x.foods))];
  $('passport').innerHTML = `<header><h2 id="passTitle">הדרכון שלי</h2><b>${money(cash)}</b><button type="button" data-x aria-label="סגירה">${svg('close')}</button></header>
  ${c ? `<div class="city"><i>${flag(c.cc)}</i><div><b>${esc(c.name)}</b><small>${c.day ? `יש חותמת • ${c.n} משלוחים` : `עוד ${NEED - c.n} ${NEED - c.n === 1 ? 'משלוח' : 'משלוחים'} לחותמת`}</small></div><span class="lv">${[0, 1, 2].map(i => `<i class="${c.n > i ? 'on' : ''}"></i>`).join('')}</span></div>` : ''}
  <h3>טיסות</h3><p class="fine">כרטיס נותן ${FLIGHT.orders} משלוחים בתשלום ${iso(`×${FLIGHT.mult}`)}. אפשר תמיד לעבור בחינם לכל מקום בחיפוש, בלי הבונוס.</p>
  ${flights?.length ? `<div class="flights">${flights.map((f, i) => `<button type="button" data-f="${i}" class="${cash < f.price ? 'poor' : ''}">${svg('plane')}<span><b>${esc(f.name)}</b><small>${iso(f.km.toLocaleString('en'))} ק״מ</small></span><em>${money(f.price)}</em></button>`).join('')}</div><button type="button" class="ghost" data-more>יעדים אחרים</button>` : `<p class="fine">${flightErr ? 'לא הצלחנו להביא יעדים. נסו שוב.' : 'מחפש יעדים…'}</p>${flightErr ? '<button type="button" class="ghost" data-more>לנסות שוב</button>' : ''}`}
  <h3>חותמות${done.length ? ` • ${done.length}` : ''}</h3>${done.length ? `<div class="stamps">${done.map(stampSvg).join('')}</div>` : `<p class="fine">${NEED} משלוחים בעיר אחת נותנים חותמת ו־${money(50)}.</p>`}
  ${foods.length ? `<h3>מה טעמו הלקוחות שלך</h3><p class="foods">${foods.slice(0, 14).map(f => `<span>${esc(f)}</span>`).join('')}</p>` : ''}`;
}
function initPassport() {
  const d = $('passport'); d.addEventListener('close', () => { document.activeElement?.blur(); renderSheet(); }); d.onclick = async e => { const b = e.target.closest('button'); if (e.target === d || b?.hasAttribute('data-x')) return d.close(); if (!b) return; if (b.hasAttribute('data-more')) { b.disabled = true; try { flights = await tickets(true); } catch { flights = null; } flightErr = !flights?.length; if (d.open) drawPassport(); return; } const f = flights?.[b.dataset.f]; if (f) { if (purse() >= f.price && !G.active) d.close(); on.flight(f); } };
}

/* ---------- מוסך והגדרות ---------- */
export function openGarage() {
  releaseKeys(); const d = $('garage'), c = counters(), locked = !!G.active;
  d.innerHTML = `<header><h2 id="garageTitle">השליח שלך</h2><button type="button" data-x aria-label="סגירה">${svg('close')}</button></header><div class="cars">${Object.entries(VEHICLES).map(([k, v]) => { const has = ownsCar(k, v); return `<button type="button" data-v="${k}" aria-pressed="${k === G.vehicle}" class="${has ? '' : purse() < v.price ? 'buy poor' : 'buy'}" ${locked && k !== G.vehicle ? 'disabled' : ''}>${svg(v.icon)}<b>${v.name}</b><small>${v.note}</small>${has ? '' : `<em>${money(v.price)}</em>`}</button>`; }).join('')}</div>${locked ? '<p class="fine">אפשר להחליף כלי רכב אחרי המסירה.</p>' : ''}
  <div class="grid"><div><b>${money(stats.life)}</b><small>סך הכול</small></div><div><b>${stats.count}</b><small>משלוחים</small></div><div><b>${iso(rating().toFixed(1))}</b><small>דירוג</small></div></div>
  <button type="button" class="main" data-shop>${svg('shop')}חנות שדרוגים • ${money(purse())}</button>
  <button type="button" class="ghost" data-pass>${svg('stamp')}הדרכון שלי וטיסות</button>
  <div class="row"><span>מוזיקה</span><button type="button" data-music aria-pressed="${music.on}">${music.on ? 'פועלת' : 'כבויה'}</button></div>
  <div class="row"><span>צלילים</span><button type="button" data-mute aria-pressed="${!sfx.muted}">${sfx.muted ? 'כבוי' : 'פועל'}</button></div>
  ${ENV.googleKey ? `<div class="row"><span>מקור העסקים והכתובות</span><span class="seg">${Object.entries(PROVIDERS).map(([k, t]) => `<button type="button" data-p="${k}" aria-pressed="${provider() === k}" ${k !== 'osm' && !googleAllowed() ? 'disabled' : ''}>${t}</button>`).join('')}</span></div>
  <p class="fine">${googleAllowed() ? `קריאות ל־Google בטעינה הזאת: עסקים ${iso(`${c.places}/${c.placesMax}`)}, כתובות ${iso(`${c.geocode}/${c.geocodeMax}`)}. אחרי המכסה עוברים ל־OpenStreetMap.` : map()?.kind === 'google' ? 'נתוני Google כבויים. מדליקים אותם עם VITE_ENABLE_GOOGLE_PLACES=true.' : 'נתוני Google זמינים רק על מפה של Google.'}</p>` : ''}
  ${G.temp === null ? '' : '<p class="fine">הטמפרטורה מגיעה מ־<a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>.</p>'}<p class="fine keys">מקלדת: חצים או WASD לנסיעה, רווח לטורבו, F למעקב, H לכיוון המפה, R לנהיגה אוטומטית.</p>`;
  if (!d.open) d.showModal();
}
function initGarage() {
  $('garage').onclick = e => { const b = e.target.closest('button'); if (e.target === $('garage') || b?.hasAttribute('data-x')) return $('garage').close(); if (!b) return; if (b.hasAttribute('data-shop')) { $('garage').close(); return openShop(); } if (b.hasAttribute('data-pass')) { $('garage').close(); return openPassport(); } if (b.hasAttribute('data-music')) { music.toggle(); return openGarage(); } if (b.dataset.v) { const k = b.dataset.v, v = VEHICLES[k], was = G.vehicle, had = ownsCar(k, v); if (!buyCar(k, v, purse())) return toast(`חסרים ${money(v.price - purse())} ל${v.name}`, 'bad'); if (!had) { sfx.pay(); toast(`${v.name} שלך!`, 'good'); } G.vehicle = k; store.set('vehicle', G.vehicle); on.vehicle(was); drawAvatar(); } else if (b.hasAttribute('data-mute')) { sfx.muted = !sfx.muted; store.set('mute', sfx.muted); } else if (b.dataset.p) { setProvider(b.dataset.p); on.provider(); } else return; openGarage(); };
}

/* ---------- חנות ---------- */
let shopTab = 'gear', preview = null, saidWhy = '';
export function openShop() {
  releaseKeys(); const d = $('shop'), cash = purse(), first = !d.open; if (first) { d.innerHTML = `<header><h2 id="shopTitle">חנות</h2><b id="cash"></b><button type="button" data-x aria-label="סגירה">${svg('close')}</button></header><canvas id="shopView" aria-hidden="true"></canvas><div class="seg tabs"><button type="button" data-tab="gear">שדרוגים</button><button type="button" data-tab="paint">צבעים</button></div><div id="shopBody"></div><p id="shopSay" class="fine" role="status"></p>`; d.showModal();
    import('../map/shopPreview.js').then(m => { if (d.open && !preview) preview = m.createPreview($('shopView')); }).catch(e => { console.warn('preview', e.message); $('shopView').hidden = true; }); }
  $('cash').textContent = money(cash); for (const b of d.querySelectorAll('[data-tab]')) b.setAttribute('aria-pressed', b.dataset.tab === shopTab); $('shopSay').textContent = saidWhy;
  $('shopBody').innerHTML = shopTab === 'gear' ? `<ul class="ups">${Object.entries(UPGRADES).map(([k, u]) => { const p = nextPrice(k), l = gear.lv[k]; return `<li>${svg(u.icon)}<div><b>${u.name}</b><small>${u.text}</small><span class="lv" role="img" aria-label="רמה ${l} מתוך ${u.prices.length}">${u.prices.map((_, i) => `<i class="${i < l ? 'on' : ''}"></i>`).join('')}</span></div>${p === null ? '<em>מלא</em>' : `<button type="button" data-up="${k}" class="${cash < p ? 'poor' : ''}">${money(p)}</button>`}</li>`; }).join('')}</ul>`
    : Object.entries(SLOTS).map(([s, t]) => `<h3>${t}</h3><div class="paints">${Object.entries(PAINTS).map(([id, c]) => { const has = owns(s, id); return `<button type="button" data-slot="${s}" data-paint="${id}" aria-pressed="${gear.wear[s] === id}" class="${!has && cash < c.price ? 'poor' : ''}"><i style="--c:${c.hex || (s === 'paint' ? '#F2F4F6' : '#00C2E8')}"></i><b>${c.name}</b><small>${gear.wear[s] === id ? 'בשימוש' : has ? 'שלך' : money(c.price)}</small></button>`; }).join('')}</div>`).join('');
}
function initShop() {
  const d = $('shop'); d.addEventListener('close', () => { preview?.destroy(); preview = null; saidWhy = ''; document.activeElement?.blur(); renderSheet(); });
  d.onclick = e => { const b = e.target.closest('button'); if (e.target === d || b?.hasAttribute('data-x')) return d.close(); if (!b) return; const cash = purse(), short = p => { saidWhy = `חסרים ${money(p - cash)}. הכסף מגיע מהמשלוחים שתמסור.`; };
    saidWhy = ''; if (b.dataset.tab) shopTab = b.dataset.tab; else if (b.dataset.up) { const k = b.dataset.up, p = nextPrice(k); if (buyUpgrade(k, cash)) { sfx.pay(); saidWhy = `${UPGRADES[k].name}: רמה ${gear.lv[k]}`; } else short(p); } else if (b.dataset.paint) { const { slot, paint } = b.dataset, had = owns(slot, paint); if (choosePaint(slot, paint, cash)) { if (had) sfx.key(); else sfx.pay(); preview?.dress(); } else short(PAINTS[paint].price); }
    const box = $('shopBody').scrollTop; openShop(); $('shopBody').scrollTop = box; };
}
export const drawAvatar = () => { $('avatar').innerHTML = svg(VEHICLES[G.vehicle].icon); $('avatar').style.background = VEHICLES[G.vehicle].color; };
export function showSummary() {
  const d = $('summary'); d.innerHTML = `<h2 id="sumTitle">המשמרת הסתיימה</h2><p>${G.count ? `${G.count} משלוחים, ${(G.dist / 1000).toFixed(1)} ק״מ על המפה.` : 'הפעם בלי משלוחים.'}</p><div class="grid"><div><b>${money(G.money)}</b><small>הרווחת</small></div><div><b>${money(G.tips)}</b><small>טיפים</small></div><div><b>${iso(rating().toFixed(1))}</b><small>דירוג</small></div></div>${G.money > 0 && G.money >= stats.best ? '<p class="record">שיא חדש!</p>' : ''}<button type="button" class="main" data-s="again">משמרת נוספת כאן</button><button type="button" class="ghost" data-s="shop">חנות שדרוגים • ${money(purse())}</button><button type="button" class="ghost" data-s="move">מקום אחר</button>`;
  d.oncancel = e => e.preventDefault(); d.onclick = e => { const s = e.target.closest('[data-s]')?.dataset.s; if (!s) return; if (s === 'shop') return openShop(); d.close(); if (s === 'again') on.newShift(); else on.move(); }; if (!d.open) d.showModal();
}

/* ---------- קלט ---------- */
const KEY = { KeyW: 'gas', ArrowUp: 'gas', KeyS: 'brake', ArrowDown: 'brake', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' };
export function toggleAuto() { if (!G.active) { toast('הנהיגה האוטומטית פועלת כשיש משלוח פעיל'); return; } G.auto = !G.auto; if (G.auto) { releaseKeys(); setFollow(true); } toast(G.auto ? 'נהיגה אוטומטית. כל נגיעה בהגה מחזירה אליך את השליטה.' : 'חזרת לנהיגה ידנית', '', 2200); }
function navPress() { if (G.mode !== 'ride') return; if (!view.follow) return setFollow(true); if (G.active && R.coords) { fitPoints([G.pos, stop().at, ...R.coords.slice(R.i).filter((_, i) => i % 5 === 0)]); return; } toast('המפה עוקבת אחריך', '', 1200); }
function initInput() {
  addEventListener('keydown', e => { sfx.wake(); if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || /^(INPUT|TEXTAREA)$/.test(e.target?.tagName || '') || G.mode !== 'ride') return;
    if (KEY[e.code]) { keys[KEY[e.code]] = 1; e.preventDefault(); } else if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) boost(); } else if (!e.repeat) ({ KeyF: navPress, KeyH: toggleHeadingUp, KeyR: toggleAuto, Equal: () => zoomBy(0.4), Minus: () => zoomBy(-0.4), Enter: () => { if (G.offer && !/^(BUTTON|A)$/.test(document.activeElement?.tagName)) acceptOffer(); } })[e.code]?.(); });
  addEventListener('keyup', e => { if (KEY[e.code]) keys[KEY[e.code]] = 0; }); addEventListener('blur', releaseKeys); addEventListener('pointerdown', () => sfx.wake()); document.addEventListener('visibilitychange', () => { if (document.hidden) { releaseKeys(); sfx.ambient(false, false, 0, false); } });
  const touch = () => document.body.classList.add('touch'); if (matchMedia('(pointer: coarse)').matches) touch(); addEventListener('touchstart', touch, { once: true, passive: true });
  const j = $('joy'), knob = j.firstElementChild, at = e => { const b = j.getBoundingClientRect(), r = b.width / 2; let x = (e.clientX - b.left - r) / (r * 0.72), y = (e.clientY - b.top - r) / (r * 0.72); const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } knob.style.transform = `translate(${x * r * 0.55}px,${y * r * 0.55}px)`; setStick(x, y, camera().heading, view.chase); }, end = () => { stick.on = false; knob.style.transform = ''; };
  j.addEventListener('pointerdown', e => { e.preventDefault(); try { j.setPointerCapture(e.pointerId); } catch { /* המגע כבר נגמר */ } if (!view.follow) setFollow(true); at(e); }); j.addEventListener('pointermove', e => { if (stick.on) at(e); }); for (const v of ['pointerup', 'pointercancel', 'lostpointercapture']) j.addEventListener(v, end); j.addEventListener('contextmenu', e => e.preventDefault());
}
export function initHud() {
  initSearch(); initGarage(); initShop(); initPassport(); $('skip').onclick = skipWalk; initInput(); drawChips(); drawAvatar(); $('layers').innerHTML = svg('layers'); $('boost').innerHTML = svg('bolt'); $('navBtn').firstElementChild.innerHTML = svg('nav'); $('autoBtn').innerHTML = `${svg('auto')}<span>נהיגה אוטומטית</span>`;
  $('chips').onclick = e => { const k = e.target.closest('[data-k]')?.dataset.k; if (!k) return; if (k === 'hot') { pins.hot = !pins.hot; refreshPins(businesses()); if (pins.hot && G.mode === 'ride' && !pins.spots.length) toast('אין כאן ריכוז בולט של עסקים'); } else if (!pins.filter.delete(k)) pins.filter.add(k); drawChips(); };
  $('layers').onclick = () => { drawLayers(); const m = $('layerMenu'); m.hidden = !m.hidden; $('layers').setAttribute('aria-expanded', !m.hidden); };
  $('layerMenu').onclick = e => { const l = e.target.closest('[data-l]')?.dataset.l; if (l) { if (setLayer(l)) { document.body.classList.toggle('sat', view.layer === 'hybrid'); drawCredit(); } } else if (e.target.closest('[data-lang]')) { const n = store.get('labels', 'he') === 'he' ? 'en' : 'he'; store.set('labels', n); if (!map().setLabels(n)) toast('השפה תתחלף בטעינה הבאה של הדף'); } else return; drawLayers(); };
  new ResizeObserver(() => document.documentElement.style.setProperty('--cr', `${Math.max(0, $('credit').offsetHeight - 17)}px`)).observe($('credit')); // קרדיט של כמה שורות מרים את הכפתורים
  addEventListener('pointerdown', e => { if (!e.target.closest('#layersBox')) { $('layerMenu').hidden = true; $('layers').setAttribute('aria-expanded', 'false'); } if (!e.target.closest('#top')) showRows([]); }, true);
  $('avatar').onclick = openGarage; $('compass').onclick = () => { if (G.mode === 'ride' && !view.follow) setFollow(true); else toggleHeadingUp(); }; $('navBtn').onclick = navPress; $('autoBtn').onclick = toggleAuto; $('boost').onclick = boost; onFollowChange.fn = () => $('navBtn').classList.toggle('on', view.follow);
  $('card').onclick = e => { const a = e.target.closest('[data-a]')?.dataset.a; if (a === 'yes') acceptOffer(); else if (a === 'no') declineOffer(); else if (a === 'peek' && G.offer) { G.offer.show = true; fitPoints([G.pos, ...G.offer.stops.map(s => s.at)], { top: innerWidth < 900 ? 280 : 90, side: 60, bottom: 60 }); } else if (a === 'intercom') intercom(); else if (a === 'door' && !dialing) handoff('door'); };
}
export function tickHud() {
  const wide = innerWidth >= 900, card = $('card'); cover.right = wide ? 432 : 0; cover.top = wide ? 0 : card.childElementCount ? card.getBoundingClientRect().bottom : 62;
  const ride = G.mode === 'ride'; document.body.classList.toggle('walking', !!G.walk); $('skip').hidden = !G.walk || G.walk.phase === 'back'; $('speed').hidden = !ride; $('boost').hidden = !ride; $('autoBtn').hidden = !ride || !G.active; document.body.classList.toggle('riding', ride); document.body.classList.toggle('peek', !!G.offer?.show && !view.follow); if (map()) document.querySelector('.needle').style.transform = `rotate(${-camera().heading}deg)`; if (!ride) return;
  const k = String(Math.round(Math.abs(G.speed) * 3.6)); if ($('kmh').textContent !== k) $('kmh').textContent = k; $('speed').style.setProperty('--e', clamp(G.energy / 100, 0, 1)); $('speed').classList.toggle('low', G.energy < 18); $('boost').style.setProperty('--c', clamp(1 - G.boostCd / turbo().wait, 0, 1)); $('boost').classList.toggle('ready', G.boostCd <= 0); $('autoBtn').classList.toggle('on', G.auto); $('autoBtn').setAttribute('aria-pressed', G.auto); tickSheet();
}

/* ---------- מסך הגדרה ---------- */
export function showSetup(reason, onClean, onSatellite) {
  document.body.classList.remove('booting'); const s = $('setup'), code = t => `<bdi>${t}</bdi>`; s.hidden = false;
  s.innerHTML = `<div><h1>בדרך ללקוח</h1><p>${reason === 'auth' ? 'Google דחתה את המפתח. ודאו ש־Maps JavaScript API מופעל, שהחיוב פעיל ושהכתובת הזאת מותרת במגבלות המפתח.' : reason === 'load' ? 'המפה של Google לא נטענה. בדקו את החיבור ונסו שוב.' : 'כדי לראות את הרחובות על צילום לוויין צריך לחבר מקור למפה.'}</p>
  <details open><summary>Google Maps, המראה המלא</summary><ol><li>ב־<a href="https://console.cloud.google.com/google/maps-apis/" target="_blank" rel="noopener">Google Cloud</a> מפעילים את ${code('Maps JavaScript API')} ויוצרים מפתח.</li><li>מגבילים את המפתח לכתובת האתר.</li><li>מעתיקים את ${code('.env.example')} לקובץ ${code('.env.local')} וממלאים ${code('VITE_GOOGLE_MAPS_API_KEY')}.</li><li>מפעילים מחדש את השרת.</li></ol></details>
  <details><summary>לוויין פתוח, בלי Google</summary><p>ממלאים ב־${code('.env.local')} את ${code('VITE_SATELLITE_TILE_URL')} עם תבנית אריחים של ספק לוויין. יש דוגמה בתוך ${code('.env.example')}.</p></details>
  ${reason ? '<button type="button" class="main" data-r>לנסות שוב</button>' : ''}<button type="button" class="${reason ? 'ghost' : 'main'}" data-c>${ENV.satellite && reason ? 'לשחק עם הלוויין הפתוח' : 'לשחק עכשיו על מפה בהירה'}</button><p class="fine">המפה הבהירה חינמית ולא צריכה מפתח. העסקים, הכתובות והרחובות אמיתיים גם בה.</p></div>`;
  const r = s.querySelector('[data-r]'); if (r) r.onclick = () => location.reload(); s.querySelector('[data-c]').onclick = () => { s.hidden = true; (ENV.satellite ? onSatellite : onClean)(); };
}
