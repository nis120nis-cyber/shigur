/* טעינה עצלה של Google Maps JavaScript API דרך הטוען הרשמי. נטען רק כשיש מפתח. */
import { setOptions, importLibrary } from '@googlemaps/js-api-loader';
import { ENV } from '../config.js';
import { store } from './cache.js';

let started = null; const failed = new Set();
/* fn נקראת אם Google דוחה את המפתח, גם אחרי שהמפה כבר עלתה */
export const onAuthFailure = fn => failed.add(fn);
export function loadGoogle() {
  if (!ENV.googleKey) return Promise.reject(new Error('no google key'));
  if (!started) {
    window.gm_authFailure = () => { for (const fn of failed) fn(); };
    setOptions({ key: ENV.googleKey, v: 'weekly', language: store.get('labels', 'he'), region: 'IL', ...(ENV.googleMapId ? { mapIds: [ENV.googleMapId] } : {}) });
    started = importLibrary('maps').catch(e => { started = null; throw e; });
  }
  return started;
}
export const googleLibrary = async name => { await loadGoogle(); return importLibrary(name); };
