import { CONFIG } from '../config.js';
const P = 'smr:';
export const store = {
  get(k, d) { try { const v = localStorage.getItem(P + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(P + k, typeof v === 'string' && k.startsWith('z:') ? v : JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(P + k); } catch { /* אחסון חסום */ } },
};
const key = (kind, c, r) => `z:${kind}:${(Math.round(c[1] * 200) / 200).toFixed(3)},${(Math.round(c[0] * 200) / 200).toFixed(3)}:${r}`;
/* מטמון אזורים: רק נתוני OpenStreetMap. שום תוכן של Google לא נשמר. */
export const zoneCache = {
  get(kind, c, r) {
    const z = store.get(key(kind, c, r), null);
    return z && z.c && Date.now() - z.t < CONFIG.CACHE_DAYS * 864e5 ? z : null;
  },
  put(kind, z) {
    const k = key(kind, z.c, z.r), data = JSON.stringify(z);
    if (data.length > CONFIG.CACHE_BYTES / 2) return;
    const idx = store.get('zones', []).filter(e => e[0] !== k);
    idx.push([k, data.length]);
    const evict = () => store.del(idx.shift()[0]);
    while (idx.length > CONFIG.CACHE_ZONES || idx.reduce((s, e) => s + e[1], 0) > CONFIG.CACHE_BYTES) evict();
    while (idx.length && !store.set(k, data)) evict();
    store.set('zones', idx);
  },
};
