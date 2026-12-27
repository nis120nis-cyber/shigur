/* סינתזה בלבד, בלי קובצי קול */
import { store } from '../geo/cache.js';
import { music } from './music.js';
/* מנוע לכל כלי: צורת גל, תדר נמוך, טווח, עוצמה, רעידה */
const ENGINE = { bike: ['triangle', 120, 260, 0.008, 0], scooter: ['triangle', 170, 380, 0.008, 0], moped: ['sawtooth', 52, 95, 0.02, 0], tuktuk: ['square', 38, 52, 0.016, 46], sport: ['sawtooth', 70, 210, 0.022, 0], hover: ['sine', 85, 190, 0.03, 9], drone: ['sawtooth', 185, 130, 0.011, 31] };
export const sfx = {
  ctx: null, muted: store.get('mute', false), hum: null, rain: null, skid: null, street: 0,
  wake() {
    try { this.ctx ??= new (window.AudioContext || window.webkitAudioContext)(); if (this.ctx.state === 'suspended') this.ctx.resume(); } catch { /* אין תמיכה */ }
  },
  tone(f, at, len, type = 'sine', vol = 0.16, to = f) {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime + at, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(this.ctx.destination); o.start(t); o.stop(t + len + 0.02);
  },
  order() { this.tone(880, 0, .16); this.tone(1318, .13, .28); },
  pickup() { [523, 659, 784].forEach((f, i) => this.tone(f, i * .09, .22, 'triangle')); },
  pay() { [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, i * .075, .3, 'triangle', .15)); },
  fail() { this.tone(330, 0, .25, 'sawtooth', .07, 220); this.tone(220, .2, .4, 'sawtooth', .07, 130); },
  bump() { this.tone(130, 0, .16, 'square', .1, 60); },
  turn() { this.tone(988, 0, .07, 'sine', .07); this.tone(1318, .08, .09, 'sine', .07); },
  ping() { this.tone(1244, 0, .5, 'sine', .11, 1240); this.tone(1244, .42, .5, 'sine', .06, 1240); },
  dial(n) { this.tone(697 + n * 24, 0, .11, 'sine', .08); this.tone(1209 + n * 30, 0, .11, 'sine', .06); },
  buzz() { this.tone(180, 0, .5, 'sawtooth', .05); },
  trick(n) { const f = 520 * 2 ** (Math.min(n, 10) * 2 / 12); this.tone(f, 0, .12, 'triangle', .13); this.tone(f * 1.5, .07, .2, 'triangle', .11); },
  jump() { this.tone(240, 0, .32, 'sine', .14, 760); }, land() { this.tone(150, 0, .2, 'sine', .22, 48); }, whoosh() { this.tone(900, 0, .28, 'sine', .07, 190); },
  hey() { const f = 380 + Math.random() * 260; this.tone(f, 0, .09, 'triangle', .07, f * 1.5); this.tone(f * 1.4, .1, .13, 'triangle', .06, f); }, meow() { this.tone(620, 0, .16, 'sawtooth', .035, 980); this.tone(980, .16, .26, 'sawtooth', .035, 520); },
  stamp() { this.tone(110, 0, .25, 'square', .14, 50); [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, .25 + i * .09, .4, 'triangle', .14)); },
  city() { const r = Math.random(); if (r < .4) { const f = 2400 + Math.random() * 1300; for (let i = 0; i < 4; i++) this.tone(f + Math.random() * 400, i * .13, .08, 'sine', .018, f * 1.2); } else if (r < .7) { this.tone(392, 0, .16, 'square', .012); this.tone(494, 0, .16, 'square', .012); } else if (r < .85) { this.tone(420, 0, .1, 'square', .012, 260); this.tone(420, .22, .12, 'square', .012, 240); } },
  key() { this.tone(1046, 0, .07, 'sine', .1); },
  horn(motor) {
    if (motor) { this.tone(415, 0, .32, 'square', .06); this.tone(523, 0, .32, 'square', .06); }
    else { this.tone(2093, 0, .5, 'sine', .12); this.tone(2637, .11, .6, 'sine', .1); }
  },
  /* מנוע וגשם רציפים. pace בין 0 ל־1. */
  ambient(on, car, pace, wet, extra) {
    const c = this.ctx; if (!c || c.state !== 'running') return;
    if (!this.hum) {
      const o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(); f.type = 'lowpass'; f.frequency.value = 420; g.gain.value = 0; o.connect(f).connect(g).connect(c.destination); o.start(); this.hum = { o, g };
      const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const s = c.createBufferSource(), rf = c.createBiquadFilter(), rg = c.createGain(); s.buffer = b; s.loop = true; rf.type = 'bandpass'; rf.frequency.value = 2400; rf.Q.value = 0.4; rg.gain.value = 0; s.connect(rf).connect(rg).connect(c.destination); s.start(); this.rain = rg; const kf = c.createBiquadFilter(), kg = c.createGain(); kf.type = 'bandpass'; kf.frequency.value = 1150; kf.Q.value = 5; kg.gain.value = 0; s.connect(kf).connect(kg).connect(c.destination); this.skid = kg;
    }
    const live = on && !this.muted, t = c.currentTime, [type, low, span, vol, wob] = ENGINE[car] || ENGINE.bike;
    if (this.hum.o.type !== type) this.hum.o.type = type; const shake = wob ? Math.sin(t * wob) * low * 0.06 : 0;
    this.hum.o.frequency.setTargetAtTime(low + pace * span + shake, t, 0.09);
    this.hum.g.gain.setTargetAtTime(live && (pace > 0.02 || car === 'drone') ? vol * (0.45 + pace) : 0, t, 0.12);
    this.skid.gain.setTargetAtTime(live && extra?.drift > 0.12 ? 0.05 : 0, t, 0.05);
    if (live && t > this.street) { if (this.street) this.city(); this.street = t + 6 + Math.random() * 10; }
    music.tick(c, live && !extra?.calm, pace, !!extra?.hype);
    this.rain.gain.setTargetAtTime(live && wet ? 0.035 : 0, t, 0.5);
  },
};
