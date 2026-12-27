import { CONFIG } from './config.js';
export const $ = id => document.getElementById(id);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = a => a[Math.floor(Math.random() * a.length)];
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const RAD = Math.PI / 180, M_LAT = 111320;
export const mLng = lat => M_LAT * Math.cos(lat * RAD);
export const dist = (a, b) => Math.hypot((a[0] - b[0]) * mLng((a[1] + b[1]) / 2), (a[1] - b[1]) * M_LAT);
/* מרחק על פני כדור הארץ, לטיסות */
export const globe = (a, b) => { const p = a[1] * RAD, q = b[1] * RAD, h = Math.sin((q - p) / 2) ** 2 + Math.cos(p) * Math.cos(q) * Math.sin((b[0] - a[0]) * RAD / 2) ** 2; return 12742e3 * Math.asin(Math.sqrt(h)); };
export const move = (p, bearing, m) => [p[0] + Math.sin(bearing * RAD) * m / mLng(p[1]), p[1] + Math.cos(bearing * RAD) * m / M_LAT];
export const lerpPt = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const bearingTo = (a, b) => (Math.atan2((b[0] - a[0]) * mLng(a[1]), (b[1] - a[1]) * M_LAT) / RAD + 360) % 360;
export const angDiff = (a, b) => ((b - a + 540) % 360 + 360) % 360 - 180;
export const inBox = p => p[0] >= CONFIG.BBOX[0] && p[0] <= CONFIG.BBOX[2] && p[1] >= CONFIG.BBOX[1] && p[1] <= CONFIG.BBOX[3];
export const fmtDist = m => m < 995 ? `${Math.max(0, Math.round(m / 5) * 5)} מ׳` : `${(m / 1000).toFixed(1)} ק״מ`;
export const iso = s => `\u2066${s}\u2069`;
export const money = n => iso(`₪${Math.floor(n)}`);
export const fmtTime = s => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h ^= h >>> 15; return (Math.imul(h, 2246822519) >>> 0) / 4294967296; };

export function toast(text, kind = '', ms = 3200) {
  const el = document.createElement('div'), box = $('toasts');
  while (box.childElementCount > 1) box.firstChild.remove(); // לא יותר משתי הודעות יחד
  el.className = `toast ${kind}`; el.textContent = text; box.append(el);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => el.remove(), ms);
}

export async function fetchJson(url, { timeout = 12000, signal, ...opt } = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(new Error('timeout')), timeout);
  const stop = () => ctl.abort(signal.reason);
  if (signal) { if (signal.aborted) stop(); else signal.addEventListener('abort', stop, { once: true }); }
  try {
    const res = await fetch(url, { ...opt, signal: ctl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', stop); }
}

/* תור אסינכרוני עם מרווח מינימלי בין בקשות. prio גבוה נכנס ראשון. */
export class RateQueue {
  constructor(gap) { this.gap = gap; this.items = []; this.busy = false; this.last = 0; }
  add(fn, prio = 0) {
    return new Promise((ok, no) => {
      const at = this.items.findIndex(i => i.prio < prio);
      this.items.splice(at < 0 ? this.items.length : at, 0, { fn, ok, no, prio });
      this.pump();
    });
  }
  async pump() {
    if (this.busy) return;
    this.busy = true;
    while (this.items.length) {
      const wait = this.last + this.gap - Date.now();
      if (wait > 0) await sleep(wait);
      const it = this.items.shift();
      this.last = Date.now();
      try { it.ok(await it.fn()); } catch (e) { it.no(e); }
    }
    this.busy = false;
  }
}
