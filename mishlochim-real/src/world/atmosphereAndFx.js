/* האריחים מצולמים באור יום. כאן הופכים אותם לשקיעה או ללילה בעזרת PostProcessStage אחד:
 * גוון לפי שעה, אובך לפי עומק, שמיים לפי כיוון המבט, ואלומת פנס אמיתית שמאירה את הכביש המצולם. */
import { PostProcessStage, Cartesian3, Matrix4, JulianDate, Transforms } from 'cesium';
import { Q } from '../cesium/viewerSetup.js';
import { G, raining } from '../game/state.js';
import { $, damp, rand, RAD } from '../util.js';

export const DAY = { noon: { name: 'צהריים', icon: 'i-sun', utc: 9 }, sunset: { name: 'שקיעה', icon: 'i-sunset', utc: 15 }, night: { name: 'לילה', icon: 'i-moon', utc: 21 } };
const SHADER = `
uniform sampler2D colorTexture; uniform sampler2D depthTexture; in vec2 v_textureCoordinates;
uniform float uSunset; uniform float uNight; uniform float uRain; uniform float uRide; uniform float uTime;
uniform vec3 uUp; uniform vec3 uRider; uniform vec3 uFwd; uniform vec3 uSun;
float luma(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
float grain(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec2 uv = v_textureCoordinates; vec3 src = texture(colorTexture, uv).rgb; float depth = texture(depthTexture, uv).r;
  vec4 e4 = czm_windowToEyeCoordinates(gl_FragCoord.xy, min(depth, 0.99999)); vec3 eye = e4.xyz / e4.w, ray = normalize(eye); float dist = length(eye);
  bool sky = depth >= 0.99999 || depth <= 0.0;
  float day = 1.0 - max(uSunset, uNight), mx = max(src.r, max(src.g, src.b)), mn = min(src.r, min(src.g, src.b)), sat = mx > 0.0 ? (mx - mn) / mx : 0.0;
  // מה שזוהר מצויר בצבע רווי ובהיר, ולכן שומר על עוצמתו גם בלילה
  float glow = smoothstep(0.62, 0.8, sat) * smoothstep(0.62, 0.88, mx);
  float up = dot(ray, uUp), sunDot = max(0.0, dot(ray, uSun));
  vec3 skyDay = mix(vec3(0.78, 0.88, 0.95), vec3(0.27, 0.53, 0.86), smoothstep(-0.02, 0.55, up));
  vec3 skySet = mix(vec3(1.0, 0.62, 0.36), vec3(0.36, 0.35, 0.58), smoothstep(-0.02, 0.5, up)) + vec3(1.0, 0.55, 0.2) * pow(sunDot, 9.0) * 0.55 + vec3(1.0, 0.86, 0.6) * smoothstep(0.9985, 0.9995, sunDot);
  vec3 skyNight = mix(vec3(0.10, 0.14, 0.27), vec3(0.015, 0.025, 0.075), smoothstep(-0.02, 0.45, up));
  vec2 cell = floor(ray.xy / max(0.2, abs(ray.z)) * 210.0); skyNight += step(0.9975, grain(cell)) * smoothstep(0.06, 0.4, up) * 0.75;
  vec3 skyCol = skyDay * day + skySet * uSunset + skyNight * uNight;
  float wet = uRain; skyCol = mix(skyCol, vec3(luma(skyCol)) * vec3(0.86, 0.92, 1.0) * 0.82, wet * 0.75);
  if (sky) { out_FragColor = vec4(mix(src, skyCol, uRide), 1.0); return; }

  vec3 noon = mix(vec3(luma(src)), src, 1.1); noon = clamp((noon - 0.5) * 1.07 + 0.51, 0.0, 1.0);
  float l = luma(src);
  vec3 gold = mix(vec3(l), src, 0.92) * mix(vec3(0.62, 0.50, 0.60), vec3(1.16, 0.90, 0.64), smoothstep(0.12, 0.72, l));
  vec3 dark = mix(vec3(l), src, 0.55) * vec3(0.15, 0.20, 0.36) + vec3(0.006, 0.012, 0.035);
  // פנס הרוכב: חרוט בשטח, מחושב מעומק התמונה
  vec3 to = eye - uRider; float td = max(length(to), 0.6), cone = smoothstep(0.80, 0.97, dot(to / td, uFwd)), beam = cone * (1.0 - smoothstep(9.0, 34.0, td)) * smoothstep(0.7, 3.0, td);
  float halo = (1.0 - smoothstep(0.0, 9.0, td)) * 0.3;
  dark += src * (vec3(1.0, 0.90, 0.70) * beam * 0.95 + vec3(0.55, 0.75, 0.95) * halo);
  dark = mix(dark, src * 1.12, glow);
  gold = mix(gold, src * 1.05, glow * 0.7);
  vec3 c = noon * day + gold * uSunset + dark * uNight;
  // אספלט רטוב: כהה יותר, קר יותר, עם ברק של השמיים על משטחים אופקיים רחוקים
  if (wet > 0.0) { vec3 cool = mix(vec3(luma(c)), c, 0.62) * vec3(0.80, 0.88, 0.97); cool += skyCol * 0.10 * smoothstep(0.55, 0.2, l) * smoothstep(0.35, 0.02, abs(up)); c = mix(c, mix(cool, c, glow * uNight), wet); }
  float reach = mix(5200.0, 1500.0, max(uSunset * 0.55, wet)); float haze = (1.0 - exp(-max(0.0, dist - 60.0) / reach)) * uRide * mix(0.75, 0.92, wet);
  c = mix(c, skyDay * day + mix(skySet, vec3(1.0, 0.70, 0.46), 0.4) * uSunset + vec3(0.07, 0.10, 0.20) * uNight, haze * (1.0 - glow * uNight));
  vec2 q = uv - 0.5; c *= 1.0 - dot(q, q) * 0.34 * uRide;
  out_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;
const u = { uSunset: 0, uNight: 0, uRain: 0, uRide: 0, uTime: 0, uUp: new Cartesian3(0, 1, 0), uRider: new Cartesian3(), uFwd: new Cartesian3(0, 0, -1), uSun: new Cartesian3(0, 0, 1) };
let viewer, stage;
const enu = new Matrix4(), tmp = new Cartesian3();
export function initFx(v) {
  viewer = v; const uniforms = {}; for (const k in u) uniforms[k] = () => u[k];
  stage = viewer.scene.postProcessStages.add(new PostProcessStage({ name: 'salGrade', fragmentShader: SHADER, uniforms })); applyDay();
}
export function applyDay() {
  viewer.clock.shouldAnimate = false; viewer.clock.currentTime = JulianDate.fromIso8601(`2026-03-21T${String(DAY[G.day].utc).padStart(2, '0')}:00:00Z`);
  document.body.dataset.day = G.day; $('dayIcon').setAttribute('href', `#${DAY[G.day].icon}`); applyBloom();
}
export function applyBloom() {
  const b = viewer.scene.postProcessStages.bloom, on = Q().bloom && G.day !== 'noon' && G.mode !== 'pick';
  if (b.enabled !== on) b.enabled = on; if (on) { b.uniforms.contrast = 150; b.uniforms.brightness = -0.35; b.uniforms.sigma = 2.4; b.uniforms.stepSize = 1; b.uniforms.delta = 1; }
}
/* h: גובה הרוכב. נקרא אחרי עדכון המצלמה. */
export function updateFx(dt, h) {
  const ride = G.mode !== 'pick' && G.started && G.mode !== 'loading';
  u.uSunset = damp(u.uSunset, G.day === 'sunset' && ride ? 1 : 0, 2.5, dt); u.uNight = damp(u.uNight, G.day === 'night' && ride ? 1 : 0, 2.5, dt); u.uRain = damp(u.uRain, raining() && ride ? 1 : 0, 1.5, dt); u.uRide = damp(u.uRide, ride ? 1 : 0, 4, dt); u.uTime = G.t;
  const view = viewer.camera.viewMatrix, at = Cartesian3.fromDegrees(G.pos[0], G.pos[1], h + 0.9), a = G.heading * RAD; Transforms.eastNorthUpToFixedFrame(at, undefined, enu);
  const dir = (x, y, z, out) => { Matrix4.multiplyByPointAsVector(enu, Cartesian3.fromElements(x, y, z, tmp), out); Matrix4.multiplyByPointAsVector(view, out, out); Cartesian3.normalize(out, out); };
  dir(0, 0, 1, u.uUp); dir(Math.sin(a), Math.cos(a), -0.1, u.uFwd); dir(-0.97, 0.05, 0.13, u.uSun); Matrix4.multiplyByPoint(view, at, u.uRider);
}
export const fxReady = () => stage?.ready;

/* גשם וקווי מהירות בשכבת Canvas שקופה */
const fx = { drops: [], lines: [], lit: false };
export function drawOverlay(dt) {
  const c = $('fx'), rain = raining(), fast = G.boost > 0; if (!rain && !fast) { if (fx.lit) { c.getContext('2d').clearRect(0, 0, c.width, c.height); fx.lit = false; } return; }
  fx.lit = true; if (c.width !== innerWidth || c.height !== innerHeight) { c.width = innerWidth; c.height = innerHeight; }
  const x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height);
  if (rain) {
    if (!fx.drops.length) fx.drops = Array.from({ length: 170 }, () => [Math.random(), Math.random(), rand(0.6, 1.4)]);
    const slant = 3 + G.speed * 0.25; x.strokeStyle = G.day === 'night' ? 'rgba(150,185,225,.42)' : 'rgba(222,236,246,.6)'; x.lineWidth = 1.3; x.beginPath();
    for (const d of fx.drops) { d[1] += dt * 1.9 * d[2]; d[0] -= dt * 0.12; if (d[1] > 1) { d[1] = -0.05; d[0] = Math.random() * 1.15; } const px = d[0] * c.width, py = d[1] * c.height; x.moveTo(px, py); x.lineTo(px - slant * d[2], py + 23 * d[2]); }
    x.stroke();
  }
  if (fast) {
    if (!fx.lines.length) fx.lines = Array.from({ length: 34 }, () => [rand(0, 6.283), Math.random()]);
    const cx = c.width / 2, cy = c.height * 0.46, R = Math.hypot(cx, cy); x.lineWidth = 2; x.strokeStyle = 'rgba(120,232,255,.55)'; x.beginPath();
    for (const l of fx.lines) { l[1] += dt * 1.7; if (l[1] > 1) { l[1] = 0; l[0] = rand(0, 6.283); } const r0 = R * (0.52 + l[1] * 0.5), r1 = r0 + R * 0.12; x.moveTo(cx + Math.cos(l[0]) * r0, cy + Math.sin(l[0]) * r0); x.lineTo(cx + Math.cos(l[0]) * r1, cy + Math.sin(l[0]) * r1); }
    x.stroke();
  }
}
