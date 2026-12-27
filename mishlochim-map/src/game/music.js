/* מוזיקה שנוצרת בזמן אמת: ככל שנוסעים מהר יותר הקצב עולה ונכנסות עוד שכבות */
import { store } from '../geo/cache.js';
const CHORDS = [[0, 3, 7, 10], [-4, 0, 3, 7], [-9, -5, -2, 3], [-2, 2, 5, 8]], ROOT = 110;
export const music = {
  on: store.get('music', true), bus: null, next: 0, step: 0, heat: 0, noise: null,
  toggle() { this.on = !this.on; store.set('music', this.on); },
  /* נקרא בכל פריים ומתזמן קדימה כ־0.15 שנייה */
  tick(ctx, live, pace, hype) {
    if (!ctx || ctx.state !== 'running') return; const t = ctx.currentTime;
    if (!this.bus) { this.bus = ctx.createGain(); this.bus.gain.value = 0; const c = ctx.createDynamicsCompressor(); this.bus.connect(c).connect(ctx.destination); const b = this.noise = ctx.createBuffer(1, ctx.sampleRate * 0.2, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    this.bus.gain.setTargetAtTime(live && this.on ? 0.5 : 0, t, 0.3); this.heat += ((live ? Math.min(1, pace + (hype ? 0.35 : 0)) : 0) - this.heat) * 0.02; if (!live || !this.on) { this.next = 0; return; }
    if (this.next < t) this.next = t + 0.05; while (this.next < t + 0.15) { this.play(ctx, this.next, this.step++, this.heat, hype); this.next += 60 / (92 + this.heat * 40) / 4; }
  },
  note(ctx, f, t, len, type, vol, cut) { const o = ctx.createOscillator(), g = ctx.createGain(), l = ctx.createBiquadFilter(); o.type = type; o.frequency.value = f; l.type = 'lowpass'; l.frequency.value = cut; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(l).connect(g).connect(this.bus); o.start(t); o.stop(t + len + 0.02); },
  hit(ctx, t, len, vol, f) { const s = ctx.createBufferSource(), g = ctx.createGain(), h = ctx.createBiquadFilter(); s.buffer = this.noise; h.type = 'highpass'; h.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); s.connect(h).connect(g).connect(this.bus); s.start(t); s.stop(t + len); },
  play(ctx, t, n, heat, hype) {
    const q = n % 16, c = CHORDS[Math.floor(n / 32) % 4], hz = s => ROOT * 2 ** (s / 12);
    if (q === 0 && n % 32 === 0) for (const s of c) this.note(ctx, hz(s + 12), t, 2.6, 'triangle', 0.035, 900 + heat * 900);
    if (q % 8 === 0 || (heat > 0.35 && q % 4 === 0)) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.13); g.gain.setValueAtTime(0.34, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22); o.connect(g).connect(this.bus); o.start(t); o.stop(t + 0.24); }
    if (heat > 0.12 && q % 4 === 2) this.hit(ctx, t, 0.05, 0.07, 7000); if (heat > 0.6 && q % 2 === 1) this.hit(ctx, t, 0.03, 0.035, 8000); if (heat > 0.22 && q % 8 === 4) this.hit(ctx, t, 0.14, 0.13, 1500);
    if ([0, 3, 6, 10, 12].includes(q) && (heat > 0.08 || q === 0)) this.note(ctx, hz(c[0] - 12), t, 0.2, 'sawtooth', 0.13, 260 + heat * 600);
    if (heat > 0.3 && q % 2 === 0) this.note(ctx, hz(c[(n / 2) % 4] + 24), t, 0.16, 'square', 0.022 + heat * 0.02, 1200 + heat * 2600);
    if (hype && [0, 3, 6, 8, 11, 14].includes(q)) this.note(ctx, hz(c[(q * 7 + (n >> 4)) % 4] + 36), t, 0.22, 'sawtooth', 0.03, 3600);
  },
};
