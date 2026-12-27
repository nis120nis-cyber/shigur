import { $ } from '../util.js';
const K = 'smr:cred', env = () => { const g = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim(), i = (import.meta.env.VITE_CESIUM_ION_TOKEN || '').trim(); return g ? { google: g } : i ? { ion: i } : null; };
const read = s => { try { return window[s].getItem(K) || ''; } catch { return ''; } };
const drop = () => { for (const s of ['sessionStorage', 'localStorage']) try { window[s].removeItem(K); } catch { /* אחסון חסום */ } };
const parse = v => v.startsWith('AIza') ? { google: v } : v.startsWith('eyJ') ? { ion: v } : null;
/* מפתח שהשחקן הזין קודם למפתח מהבנייה, כדי שאפשר יהיה להחליף מפתח תקול */
export const credentials = () => parse(read('sessionStorage')) || parse(read('localStorage')) || env();

const ICON = 'פרטים: ';
export function explain(e) {
  const m = String(e?.message || e || '').replace(/key=[^&\s"]+/g, 'key=…'), code = e?.statusCode || +(/\b(4\d\d|5\d\d)\b/.exec(m) || [])[1];
  if (code === 401) return 'האסימון לא תקף. העתק אותו שוב.';
  if (code === 403) return 'הגישה נדחתה. בדוק ש־Map Tiles API מופעל, שהחיוב פעיל ושהמפתח מותר לכתובת הזאת. ב־Cesium ion, ודא שהוספת את Google Photorealistic 3D Tiles.';
  if (code === 400) return 'המפתח לא תקין. ודא שהעתקת את כולו.';
  if (code === 404) return 'נכס העיר המצולמת לא נמצא בחשבון. הוסף אותו ב־Asset Depot.';
  if (code === 429) return 'נגמרה מכסת הבקשות של המפתח. נסה מאוחר יותר או בדוק את המכסה.';
  return `לא הצלחנו להגיע לשרת האריחים. בדוק את החיבור או חוסם פרסומות.${m && m !== '[object Object]' ? ` ${ICON}${m.slice(0, 140)}` : ''}`;
}
/* מציג את המסך ומחזיר Promise עם מפתח */
export function askCredentials(why = '') {
  $('setup').hidden = false; $('loading').hidden = true; $('suWhy').hidden = !why; $('suWhy').textContent = why; $('suRetry').hidden = !(why && credentials());
  return new Promise(ok => {
    const done = c => { $('suForm').onsubmit = $('suRetry').onclick = null; $('setup').hidden = true; $('suKey').value = ''; ok(c); };
    $('suRetry').onclick = () => done(credentials());
    $('suForm').onsubmit = e => {
      e.preventDefault(); const v = $('suKey').value.trim(), c = parse(v);
      if (!c) { $('suWhy').hidden = false; $('suWhy').textContent = 'זה לא נראה כמו מפתח. מפתח Google מתחיל ב־AIza, ואסימון Cesium מתחיל ב־eyJ.'; $('suKey').focus(); return; }
      drop(); try { window[$('suKeep').checked ? 'localStorage' : 'sessionStorage'].setItem(K, v); } catch { /* נשאר בזיכרון בלבד */ }
      done(c);
    };
  });
}
