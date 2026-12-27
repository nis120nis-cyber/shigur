/* תצוגה מסתובבת של השליח בחנות. נוצרת כשהחנות נפתחת ומשתחררת כשהיא נסגרת. */
import * as T from 'three';
import { createCourier } from './courier.js';
import { G } from '../game/state.js';
import { look } from '../game/upgrades.js';

export function createPreview(canvas) {
  const r = new T.WebGLRenderer({ canvas, antialias: true, alpha: true }), kit = createCourier(), scene = new T.Scene(), w = canvas.clientWidth, h = canvas.clientHeight, cam = new T.PerspectiveCamera(30, w / h, 0.1, 30), m = kit.models[G.vehicle], table = new T.Group();
  r.setPixelRatio(Math.min(2, devicePixelRatio)); r.setSize(w, h, false); cam.position.set(0, 1.7, 4.6); cam.lookAt(0, 0.92, 0); const sun = new T.DirectionalLight(0xffffff, 3); sun.position.set(3, 6, 4); scene.add(sun, new T.HemisphereLight(0xdff1ff, 0xb8ae9c, 2.2), table); table.add(m.g);
  const disc = new T.Mesh(new T.CircleGeometry(1.15, 40), new T.MeshBasicMaterial({ color: 0xffffff })); disc.rotation.x = -Math.PI / 2; disc.position.y = -0.005; scene.add(disc); const dress = () => kit.dress(look()); dress();
  let id = 0, drag = null, spin = 0.55, last = performance.now(); canvas.style.touchAction = 'none'; canvas.onpointerdown = e => { drag = e.clientX; try { canvas.setPointerCapture(e.pointerId); } catch { /* המגע נגמר */ } }; canvas.onpointermove = e => { if (drag !== null) { spin += (e.clientX - drag) * 0.012; drag = e.clientX; } }; canvas.onpointerup = canvas.onpointercancel = () => { drag = null; };
  const draw = t => { id = requestAnimationFrame(draw); if (drag === null) spin += Math.min(0.05, (t - last) / 1000) * 0.6; last = t; table.rotation.y = spin; m.tick?.(t / 1000); r.render(scene, cam); }; id = requestAnimationFrame(draw);
  return { dress, destroy() { cancelAnimationFrame(id); scene.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); r.dispose(); r.forceContextLoss(); } };
}
