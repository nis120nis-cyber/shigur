/* סינתזה בלבד, בלי קובצי קול */
import { store } from '../geo/cache.js';
export const sfx = {
  ctx: null, muted: store.get('mute', false), hum: null, rain: null,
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
  key() { this.tone(1046, 0, .07, 'sine', .1); },
  horn(moped) {
    if (moped) { this.tone(415, 0, .32, 'square', .06); this.tone(523, 0, .32, 'square', .06); }
    else { this.tone(2093, 0, .5, 'sine', .12); this.tone(2637, .11, .6, 'sine', .1); }
  },
  /* מנוע וגשם רציפים. pace בין 0 ל־1. */
  ambient(on, moped, pace, wet) {
    const c = this.ctx; if (!c || c.state !== 'running') return;
    if (!this.hum) {
      const o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(); f.type = 'lowpass'; f.frequency.value = 420; g.gain.value = 0; o.connect(f).connect(g).connect(c.destination); o.start(); this.hum = { o, g };
      const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const s = c.createBufferSource(), rf = c.createBiquadFilter(), rg = c.createGain(); s.buffer = b; s.loop = true; rf.type = 'bandpass'; rf.frequency.value = 2400; rf.Q.value = 0.4; rg.gain.value = 0; s.connect(rf).connect(rg).connect(c.destination); s.start(); this.rain = rg;
    }
    const live = on && !this.muted, t = c.currentTime;
    this.hum.o.type = moped ? 'sawtooth' : 'triangle';
    this.hum.o.frequency.setTargetAtTime(moped ? 52 + pace * 95 : 120 + pace * 260, t, 0.09);
    this.hum.g.gain.setTargetAtTime(live && pace > 0.02 ? (moped ? 0.02 : 0.008) * (0.4 + pace) : 0, t, 0.12);
    this.rain.gain.setTargetAtTime(live && wet ? 0.035 : 0, t, 0.5);
  },
};
