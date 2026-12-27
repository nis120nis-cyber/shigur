import { Q } from '../cesium/viewerSetup.js';
import { W } from '../geo/osmService.js';
import { $, esc, fmtDist, fmtTime, money, iso, clamp, bearingTo, angDiff, dist, mLng, M_LAT, RAD } from '../util.js';
import { G, veh, rating, multiplier } from '../game/state.js';
import { FOOD, NO_NAME, streetLabel, stopLabel } from '../game/orders.js';
import { route } from '../world/routeVisuals.js';
import { jams, nearbyCars } from '../world/trafficAi.js';

const text = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };
const compass = b => { const d = angDiff(G.heading, b), a = Math.abs(d); return a < 35 ? 'קדימה' : a > 145 ? 'מאחור' : d > 0 ? 'מימין' : 'משמאל'; };
export function hud() {
  const o = G.active, v = veh();
  text('sMoney', money(G.money)); text('sCount', String(G.count)); text('sTime', fmtTime(G.shift)); text('sRating', rating().toFixed(1));
  text('sEnergy', `${Math.round(G.energy)}%`); text('sEnergyL', G.charging ? 'נטען…' : v.energy); $('sEnergyBox').classList.toggle('low', G.energy < 25);
  text('sMult', iso(`×${multiplier().toFixed(1)}`)); text('sMultL', G.event ? G.event.name : 'מכפיל'); $('sMultBox').className = `stat ${G.event ? (G.event.kind === 'rush' ? 'hot' : 'wet') : ''}`;
  text('kmh', String(Math.round(Math.abs(G.speed) * 3.6))); $('boostBar').style.transform = `scaleX(${G.boost > 0 ? G.boost / 1.9 : 1 - G.boostCd / 6})`; text('qualTxt', Q().name);
  text('streetName', G.street || `${NO_NAME}${G.town ? `, ליד ${G.town}` : ''}`);
  const s = o?.stops[o.at];
  if (s) {
    text('tName', s.type === 'pickup' ? `איסוף: ${s.name}` : `מסירה: ${s.name || streetLabel(s)}`);
    text('tAddr', [s.name ? stopLabel({ ...s, name: '' }, true) : s.city || s.town, s.access && `גישה מ${s.access}`].filter(Boolean).join(', '));
    text('nDist', fmtDist(route.left)); text('nTime', fmtTime(o.left)); $('nTime').classList.toggle('low', o.left < 25);
    text('warmTxt', o.picked ? `${Math.max(0, Math.round(o.warmth))}%` : 'עוד לא נאסף'); $('warmBar').style.transform = `scaleX(${o.picked ? clamp(o.warmth / 100, 0, 1) : 0})`;
  } else {
    text('tName', G.shift <= 0 ? 'המשמרת הסתיימה' : G.offers.length ? 'בחר הזמנה כדי להתחיל' : 'מחפש הזמנות בסביבה…'); text('tAddr', G.town || '');
    text('nDist', '–'); text('nTime', '–'); $('nTime').classList.remove('low'); text('warmTxt', '–'); $('warmBar').style.transform = 'scaleX(0)';
  }
  let n = '';
  if (G.charging) n = `${G.station.fuel ? 'מתדלק' : 'טוען'}: ${G.station.name}, ${Math.round(G.energy)}%`;
  else if (G.nearStop && Math.abs(G.speed) >= 4.5) n = s?.type === 'pickup' ? 'האט כדי לאסוף' : 'האט כדי למסור';
  else if (G.station && (G.energy < 25 || G.stationHint > G.t)) n = `${G.energy <= 0 ? `נגמר ה${v.fuel ? 'דלק' : 'חשמל'}. ` : ''}${G.station.name}: ${fmtDist(G.station.d)} ${compass(bearingTo(G.pos, G.station.at))}`;
  else if (G.jam && Math.abs(G.speed) > 2) n = 'פקק. נסה רחוב מקביל';
  $('notice').hidden = !n; text('notice', n);
  document.querySelectorAll('[data-ttl]').forEach(b => { b.style.transform = `scaleX(${clamp(1 - (G.t - b.dataset.ttl) / 50, 0, 1)})`; });
}
export function renderOrders() {
  const box = $('orders'), o = G.active;
  const li = (s, x, i) => `<li class="${s.type} ${x.at > i ? 'done' : x.at === i ? 'now' : ''}"><span>${esc(s.type === 'pickup' ? s.name : stopLabel(s, x.cross))}${s.type === 'pickup' ? `<small>${esc(stopLabel(s, x.cross))}</small>` : s.access ? `<small>גישה מ${esc(s.access)}</small>` : ''}</span></li>`;
  if (o) {
    box.innerHTML = `<article class="card live"><header><div><h3>${o.picked ? 'בדרך ללקוח' : 'בדרך לעסק'}</h3><div class="sub">${o.stops.length > 2 ? 'משלוח כפול' : esc(FOOD[o.pickup.kind] || 'עסק')}</div></div><div class="pay num">${money(o.pay * multiplier())}</div></header>
      <ul class="legs">${o.stops.map((s, i) => li(s, o, i)).join('')}</ul><footer><button class="btn small wide" data-act="show" data-i="${o.at}">הצג יעד</button></footer></article>`; return;
  }
  const cards = G.offers.map(x => `<article class="card"><header><div><h3>${esc(x.pickup.name)}</h3><div class="sub">${esc(FOOD[x.pickup.kind] || 'עסק')}</div></div><div class="pay num">${money(x.pay)}</div></header>
      <ul class="legs"><li class="pickup"><span>${esc(stopLabel(x.pickup, x.cross))}${x.pickup.access ? `<small>גישה מ${esc(x.pickup.access)}</small>` : ''}</span></li>${x.stops.slice(1).map(s => `<li class="drop"><span>${esc(stopLabel(s, x.cross))}${s.access ? `<small>גישה מ${esc(s.access)}</small>` : ''}</span></li>`).join('')}</ul>
      <div class="meta"><span class="tag num">${fmtDist(x.dist)}</span><span class="tag num">${fmtTime(x.limit)} דק׳</span><span class="tag">+ טיפ</span>${x.stops.length > 2 ? '<span class="tag dbl">משלוח כפול</span>' : ''}</div>
      <footer><button class="btn main small" data-act="take" data-id="${x.id}" ${x.busy ? 'disabled' : ''}>${x.busy ? 'מחשב מסלול…' : 'קבל'}</button><button class="btn small" data-act="show" data-id="${x.id}" data-i="${x.stops.length - 1}">הצג יעד</button><button class="btn small x" data-act="no" data-id="${x.id}" ${x.busy ? 'disabled' : ''}>דחה</button></footer>
      <div class="ttl"><i data-ttl="${x.born}"></i></div></article>`);
  if (!cards.length && G.started) cards.push(`<article class="card waiting">${G.offerFails > 2 ? 'שרת הניווט לא עונה. מנסים שוב.' : G.shift > 0 ? 'בודק עסקים אמיתיים ומסלולים בסביבה…' : 'אין הזמנות חדשות'}</article>`);
  box.innerHTML = cards.join('');
}
/* מפה קטנה: כיוון הנסיעה תמיד למעלה */
export function drawRadar() {
  const c = $('radar'); if (!c.offsetParent) return; const x = c.getContext('2d'), S = c.width, R = S / 2, reach = 170, k = R / reach, sn = Math.sin(-G.heading * RAD), cs = Math.cos(-G.heading * RAD), kx = mLng(G.pos[1]);
  const at = p => { const e = (p[0] - G.pos[0]) * kx * k, n = (p[1] - G.pos[1]) * M_LAT * k; return [R + e * cs + n * sn, R + e * sn - n * cs]; }, night = G.day === 'night';
  x.clearRect(0, 0, S, S); x.save(); x.beginPath(); x.arc(R, R, R, 0, 7); x.clip(); x.lineCap = x.lineJoin = 'round';
  const path = (pts, css, w) => { x.beginPath(); pts.forEach((p, i) => { const q = at(p); i ? x.lineTo(...q) : x.moveTo(...q); }); x.strokeStyle = css; x.lineWidth = w; x.stroke(); };
  for (const r of W.roads.values()) if (dist(r.mid, G.pos) - r.rad < reach) path(r.pts, jams.has(r.id) ? '#FF7A1A' : night ? '#53646F' : '#A9B6BF', ['primary', 'secondary', 'trunk', 'motorway'].includes(r.cls) ? 9 : 5);
  if (route.coords.length > 1) path(route.coords.slice(Math.max(0, route.at - 1)), '#00B4DA', 9);
  x.fillStyle = night ? '#D5DEE4' : '#5A6872'; for (const p of nearbyCars()) { const q = at(p); x.fillRect(q[0] - 3, q[1] - 3, 6, 6); }
  const s = G.active?.stops[G.active.at]; if (s) { let [px, py] = at(s.snap); const d = Math.hypot(px - R, py - R), m = R - 17; if (d > m) { px = R + (px - R) / d * m; py = R + (py - R) / d * m; } x.beginPath(); x.arc(px, py, 12, 0, 7); x.fillStyle = s.type === 'pickup' ? '#00C2E8' : '#19C37D'; x.fill(); x.lineWidth = 4; x.strokeStyle = '#fff'; x.stroke(); }
  const n = at([G.pos[0], G.pos[1] + reach / M_LAT * 0.9]); x.font = '700 24px Rubik, Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = night ? '#fff' : '#141920'; x.fillText('צ', n[0], n[1]);
  x.beginPath(); x.moveTo(R, R - 16); x.lineTo(R + 11, R + 12); x.lineTo(R, R + 6); x.lineTo(R - 11, R + 12); x.closePath(); x.fillStyle = night ? '#fff' : '#141920'; x.fill(); x.restore();
}
