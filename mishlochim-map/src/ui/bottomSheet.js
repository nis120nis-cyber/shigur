/* הלוח התחתון: מצב המתנה, "בדרך ללקוח" ורווחים */
import { VEHICLES } from '../config.js';
import { businesses } from '../geo/dataProvider.js';
import { G, stats, purse, demand, rating, todayBest } from '../game/state.js';
import { R, nextTurn, remaining } from '../game/route.js';
import { SPECIAL } from '../game/special.js';
import { trip, NEED } from '../game/journey.js';
import { worth, STEPS, PHASE, FOOD, stop, stopDistance, stopLabel, eta } from '../game/orders.js';
import { $, esc, fmtDist, fmtTime, money, iso, dist, clamp } from '../util.js';
import { svg } from './icons.js';

export const sheet = { tab: 'map', open: false };
export const actions = { locate() {}, cancel() {}, endShift() {}, garage() {} };
const TABS = [['map', 'מפה', 'map'], ['active', 'משלוח פעיל', 'box'], ['money', 'רווחים', 'wallet']];
const set = (id, v) => { const e = $(id); if (e && e.textContent !== v) e.textContent = v; };

export function initSheet() {
  $('tabs').innerHTML = TABS.map(([k, t, i]) => `<button type="button" data-tab="${k}">${svg(i)}<span>${t}</span></button>`).join('');
  $('tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) openTab(b.dataset.tab); };
  let y0 = null; const grab = $('grab'); grab.onclick = () => { if (y0 !== 'drag') toggle(!sheet.open); y0 = null; };
  grab.addEventListener('pointerdown', e => { y0 = e.clientY; }); addEventListener('pointerup', e => { if (typeof y0 === 'number' && Math.abs(e.clientY - y0) > 24) { toggle(e.clientY < y0); y0 = 'drag'; setTimeout(() => { y0 = null; }, 60); } });
  $('sheetBody').onclick = e => { const b = e.target.closest('[data-do]'); if (b) actions[b.dataset.do]?.(); };
  new ResizeObserver(() => document.documentElement.style.setProperty('--sheet', `${Math.round($('sheet').offsetHeight)}px`)).observe($('sheet')); renderSheet();
}
function toggle(open) { if (sheet.tab === 'map') return openTab(open ? (G.active ? 'active' : 'money') : 'map'); if (!open) return openTab('map'); }
export function openTab(t) { sheet.tab = t; sheet.open = t !== 'map'; renderSheet(); }

const stepper = o => { const at = PHASE[o.phase]; return `<ol class="steps" aria-label="שלב: ${STEPS[at]}">${STEPS.map((s, i) => `<li class="${i < at ? 'done' : i === at ? 'now' : ''}"><i>${i < at ? svg('check') : ''}</i><span>${s}</span></li>`).join('')}</ol>`; };
const banner = () => `<div class="turn" id="turn"><span id="turnIcon"></span><div><b id="turnText"></b><small id="turnSub"></small></div></div>`;
const progress = () => `<div class="door" aria-hidden="true"><i class="a"></i><i class="fill" id="doorFill"></i><span id="doorPuck">${svg(VEHICLES[G.vehicle].icon)}</span><i class="b">${svg('home')}</i></div>`;
function headline(o, s) { return o.phase === 'at_pickup' ? `אוסף הזמנה: ${s.name}` : o.phase === 'to_pickup' ? `איסוף: ${s.name}` : o.phase === 'deliver' ? 'הגעת ליעד' : 'בדרך ללקוח'; }

function activeView(full) {
  const o = G.active, s = stop(), rest = o.stops.length - 1 - Math.max(1, o.at);
  return `${banner()}<div class="head"><div><h2><span id="hl">${esc(headline(o, s))}</span><span id="etaTxt"></span></h2><p id="addr">${esc(stopLabel(s))}${s.access ? ` · גישה מ${esc(s.access)}` : ''}</p></div><b class="pay">${money(worth(o))}<small>+ טיפ</small></b></div>
  ${o.special ? `<p class="special s-${o.special}">${svg(SPECIAL[o.special].icon)}<span id="spec"></span></p>` : ''}${stepper(o)}${full ? `${progress()}
  <div class="pills"><div class="pill warm"><span>${svg('fire')}חום האוכל</span><div class="bar"><i id="warm"></i></div></div><div class="pill"><span>${svg('clock')}זמן למסירה</span><b id="left"></b></div><div class="pill"><span>${svg('nav')}נשאר</span><b id="rem"></b></div></div>
  ${s.note ? `<div class="note">${svg('bell')}<div><small>פרטי הגעה</small><q>${esc(s.note.text)}</q></div></div>` : `<div class="note">${svg('box')}<div><small>${FOOD[s.kind] || 'עסק'}</small><span>לעצור ליד העסק. האיסוף קורה לבד.</span></div></div>`}
  ${rest > 0 && o.stops.length > 2 ? '<p class="fine">משלוח כפול: יש עוד לקוח אחרי זה.</p>' : ''}<button type="button" class="ghost" data-do="cancel">ביטול המשלוח</button>` : `<div class="mini"><span>${svg('fire')}</span><div class="bar"><i id="warm"></i></div><span>${svg('clock')}<b id="left"></b></span><span>${svg('nav')}<b id="rem"></b></span></div>`}`;
}
function idleView() {
  if (G.mode === 'summary') return '<div class="head"><div><h2>המשמרת הסתיימה</h2></div></div>';
  if (G.mode === 'pick' || G.mode === 'boot') return `<div class="head"><div><h2>איפה מתחילים?</h2><p>מחפשים מקום, או מתקרבים במפה ומקישים על נקודה.</p></div></div><button type="button" class="main" data-do="locate">${svg('gps')}המיקום שלי</button>`;
  if (G.mode === 'loading') return `<div class="head"><div><h2>מכין את האזור</h2><p id="loadTxt">טוען…</p></div><i class="spin"></i></div>`;
  return `<div class="head"><div><h2 id="vibe"></h2><p id="vibeSub"></p></div><span class="weather" id="weather"></span></div><p class="wait"><i class="dots"><i></i><i></i><i></i></i><span id="waitTxt"></span></p>`;
}
function moneyView() {
  const row = (a, b) => `<div><b>${a}</b><small>${b}</small></div>`;
  return `<div class="head"><div><h2>${money(G.money)}</h2><p>במשמרת הזאת, מתוכם ${money(G.tips)} טיפים</p></div>${G.onShift ? '<span class="weather" id="shiftLeft"></span>' : ''}</div>
  <div class="grid">${row(G.count, 'משלוחים')}${row(iso(rating().toFixed(1)), 'דירוג')}${row(money(todayBest()), 'שיא היום')}${row(money(stats.best), 'שיא משמרת')}${row(money(stats.life), 'סך הכול')}${row(iso(`${(G.dist / 1000).toFixed(1)}`), 'ק״מ')}</div>
  <button type="button" class="main" data-do="shop">${svg('shop')}חנות שדרוגים • ${money(purse())}</button>
  <button type="button" class="ghost" data-do="passport">${svg('stamp')}הדרכון שלי${trip.city && !trip.city.day ? ` • ${iso(`${trip.city.n}/${NEED}`)}` : ''}</button>
  ${G.log.length ? `<ul class="log">${G.log.slice(0, 5).map(l => `<li><span>${esc(l.to)}</span><small>${iso(`★ ${l.star.toFixed(1)}`)}</small><b>${money(l.sum)}</b></li>`).join('')}</ul>` : '<p class="fine">המשלוחים שתמסור יופיעו כאן.</p>'}
  ${G.onShift ? '<button type="button" class="ghost" data-do="endShift">סיום משמרת</button>' : ''}`;
}
let nearCount = 0, countAt = -9;
function countNear() { nearCount = G.mode === 'ride' ? businesses().filter(p => dist(p.at, G.pos) < 1200).length : 0; countAt = G.t; }
export function renderSheet() {
  document.body.classList.toggle('onjob', !!G.active);
  const t = sheet.tab, body = $('sheetBody'); $('sheet').dataset.tab = t; $('sheet').classList.toggle('live', !!G.active);
  body.innerHTML = t === 'money' ? moneyView() : G.active ? activeView(t === 'active') : t === 'active' ? '<div class="head"><div><h2>אין משלוח פעיל</h2><p>כשתגיע הזמנה היא תופיע בראש המסך.</p></div></div>' : idleView();
  for (const b of $('tabs').children) { const on = b.dataset.tab === t; b.classList.toggle('on', on); b.setAttribute('aria-current', on ? 'page' : 'false'); b.classList.toggle('dot', b.dataset.tab === 'active' && !!G.active); }
  countNear(); tickSheet();
}
export const loadingText = t => set('loadTxt', t);
let doorS = 0;
export function tickSheet() {
  const o = G.active; if (!o) {
    if (G.mode === 'ride' && sheet.tab === 'map') { if (Math.abs(G.t - countAt) > 3) countNear(); const d = demand(); set('vibe', d.mult > 1 ? `${d.text} עמוסה • ${iso(`×${d.mult}`)}`.replace('הזמנות עמוסה', 'הזמנות') : d.text); set('vibeSub', `${nearCount} עסקים אמיתיים בסביבה${G.street ? ` • ${G.street}` : G.town ? ` • ${G.town}` : ''}`); set('weather', `${G.temp === null ? '' : `${iso(`${Math.round(G.temp)}°`)} • `}${d.badge}`); set('waitTxt', G.charging ? `${VEHICLES[G.vehicle].fuel ? 'מתדלק' : 'טוען סוללה'}… ${iso(`${Math.round(G.energy)}%`)}` : G.energy < 18 ? `${VEHICLES[G.vehicle].energy} נמוכה. ${G.station ? `${G.station.name}, ${fmtDist(dist(G.pos, G.station.at))}` : ''}` : G.fails > 2 ? 'שרת הניווט לא עונה. מנסה שוב…' : 'מחפש לך הזמנה קרובה'); }
    set('shiftLeft', `נשארו ${fmtTime(G.shift)}`); return;
  }
  if (sheet.tab === 'money') { set('shiftLeft', `נשארו ${fmtTime(G.shift)}`); return; }
  const s = stop(), left = remaining(), min = Math.max(1, Math.round(eta() / 60)); set('hl', headline(o, s)); set('etaTxt', o.phase === 'to_pickup' || o.phase === 'to_drop' ? ` • עוד ${min} דק׳` : '');
  const t = nextTurn(), near = t && t.d < 400, arriving = o.phase === 'at_pickup' || o.phase === 'deliver', icon = arriving ? 'check' : near ? t.icon : 'straight', box = $('turnIcon'); if (box && box.dataset.i !== icon) { box.dataset.i = icon; box.innerHTML = svg(icon); }
  const off = R.off > 40 && !arriving; set('turnText', arriving ? (o.phase === 'deliver' ? 'מסור את ההזמנה' : 'ההזמנה מוכנה, רגע…') : off ? 'ירדת מהמסלול' : near ? t.text : VEHICLES[G.vehicle].fly ? 'טסים ישר ליעד' : left < 90 ? 'היעד ממש כאן' : `המשך ישר${G.street ? ` ב${/^כביש/.test(G.street) ? '' : 'רח׳ '}${G.street}` : ''}`);
  set('turnSub', arriving ? stopLabel(s, false) : off ? 'מחשב דרך חדשה, או חוזרים לקו הכחול' : near ? (t.d < 18 ? 'עכשיו' : `בעוד ${fmtDist(t.d)}`) : t ? `${fmtDist(t.d)} עד הפנייה הבאה` : `${fmtDist(left)} עד היעד`); $('turn')?.classList.toggle('soon', !!near && t.d < 90);
  set('rem', fmtDist(Math.max(left, o.phase === 'deliver' ? 0 : Math.min(left, stopDistance())))); set('left', fmtTime(o.left)); $('left')?.classList.toggle('bad', o.left < 30);
  if (o.special) set('spec', o.special === 'rival' ? o.rival ? o.rival.beat ? 'ניצחת את השליח היריב' : o.rival.done ? 'היריב הגיע לפניך' : (gap => Math.abs(gap) < 8 ? 'צמודים! תן גז' : gap > 0 ? `אתה מוביל ב־${fmtDist(gap)}` : `היריב לפניך ב־${fmtDist(-gap)}`)(o.rival.len - o.rival.s - left) : 'המרוץ מתחיל אחרי האיסוף' : o.special === 'cake' && o.picked ? `העוגה שלמה ב־${iso(`${Math.round(o.whole)}%`)}` : `${SPECIAL[o.special].name}: ${SPECIAL[o.special].tip}`);
  const w = $('warm'); if (w) { w.style.transform = `scaleX(${clamp(o.warmth / 100, 0, 1)})`; w.style.background = o.warmth > 60 ? '#F4692E' : o.warmth > 30 ? '#F2A33A' : '#5B9BD5'; }
  doorS = R.len ? clamp(R.s / R.len, 0, 1) : arriving ? 1 : doorS; const f = $('doorFill'), p = $('doorPuck'); if (f) { f.style.transform = `scaleX(${doorS})`; p.style.insetInlineStart = `calc(12px + (100% - 58px) * ${doorS})`; }
}
