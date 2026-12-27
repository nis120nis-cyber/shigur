import { CONFIG, VEHICLES } from '../config.js';
import { $, esc, inBox, money } from '../util.js';
import { store } from '../geo/cache.js';
import { suggest, search } from '../geo/geocoder.js';
import { G, stats, today } from '../game/state.js';

let go = () => {}, seq = 0, debounce = 0;
export const searchMsg = (t, err) => { $('searchMsg').textContent = t; $('searchMsg').className = err ? 'err' : ''; };
export function renderVehicles() {
  $('vehicles').innerHTML = Object.entries(VEHICLES).map(([k, v]) => `<button type="button" role="radio" data-v="${k}" aria-checked="${k === G.vehicle}" tabindex="${k === G.vehicle ? 0 : -1}"><svg class="i"><use href="#${v.icon}"/></svg>${v.name}<small>${v.note}</small></button>`).join('');
}
export function renderRecords() {
  $('records').innerHTML = stats.count ? `<div><b class="num">${money(stats.day === today() ? stats.dayBest : 0)}</b>המשמרת הטובה היום</div><div><b class="num">${money(stats.best)}</b>שיא</div><div><b class="num">${money(stats.life)}</b>סך הכול</div>` : ''; $('records').hidden = !stats.count;
}
function setVehicle(k, focus) { G.vehicle = k; store.set('vehicle', k); renderVehicles(); if (focus) $('vehicles').querySelector(`[data-v=${k}]`).focus(); }
function show(list) {
  $('results').innerHTML = list.map((r, i) => `<li><button type="button" data-i="${i}"><b>${esc(r.title)}</b><span>${esc(r.sub)}</span></button></li>`).join('');
  $('results').onclick = e => { const b = e.target.closest('[data-i]'); if (b) { const r = list[+b.dataset.i]; $('q').value = r.title; show([]); go(r.at); } };
}
export function cancelSearch() { seq++; clearTimeout(debounce); show([]); searchMsg(''); }
export function initPicker(start) {
  go = start; renderVehicles();
  $('vehicles').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) setVehicle(b.dataset.v, true); });
  $('vehicles').addEventListener('keydown', e => { const d = { ArrowLeft: 1, ArrowDown: 1, ArrowRight: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const ks = Object.keys(VEHICLES); setVehicle(ks[(ks.indexOf(G.vehicle) + d + ks.length) % ks.length], true); });
  $('q').addEventListener('input', () => {
    clearTimeout(debounce); const q = $('q').value.trim(), me = ++seq; searchMsg(''); if (q.length < 2) return show([]);
    debounce = setTimeout(async () => {
      try { const r = await suggest(q); if (me !== seq) return; show(r); if (!r.length) searchMsg('אין הצעות. לחץ על חיפוש לבדיקה מלאה.'); }
      catch { if (me === seq) searchMsg('ההשלמה האוטומטית לא זמינה. לחץ על חיפוש.', true); }
    }, CONFIG.PHOTON_DEBOUNCE);
  });
  $('searchForm').addEventListener('submit', async e => {
    e.preventDefault(); clearTimeout(debounce); const q = $('q').value.trim(), me = ++seq; if (!q) return $('q').focus();
    searchMsg('מחפש…'); show([]); let list = [], msg = '';
    try { list = await search(q, t => me === seq && searchMsg(t)); if (!list.length) msg = 'לא נמצא מקום כזה בארץ. בדוק את האיות או בחר נקודה בגלובוס.'; } catch { msg = 'שירותי החיפוש לא עונים. נסה שוב או בחר נקודה בגלובוס.'; }
    if (me !== seq) return; searchMsg(msg, true); show(list);
  });
  $('geoBtn').onclick = () => {
    if (!navigator.geolocation) return searchMsg('הדפדפן לא תומך באיתור מיקום. חפש יישוב או בחר נקודה.', true);
    $('geoBtn').disabled = true; searchMsg('מאתר אותך…');
    navigator.geolocation.getCurrentPosition(p => { $('geoBtn').disabled = false; const at = [p.coords.longitude, p.coords.latitude]; if (!inBox(at)) return searchMsg('נראה שאתה מחוץ לישראל. חפש יישוב או בחר נקודה.', true); searchMsg(''); go(at); },
      e => { $('geoBtn').disabled = false; searchMsg(e.code === 1 ? 'אין הרשאה למיקום. אפשר לאשר אותה בהגדרות הדפדפן, או לחפש יישוב.' : 'לא הצלחנו לאתר אותך. חפש יישוב או בחר נקודה.', true); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
  };
}
