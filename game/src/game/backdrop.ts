// Painted backdrop, after the Canva in-game mockup: sunrise sky, glowing sun behind a natural stone
// arch, layered mesas fading into warm haze, brush texture. Painted once onto a canvas at load.
import * as THREE from 'three';

export function rand(seed: number) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; }

/** A ridge line across the canvas: smooth noise with flat mesa tops and cliff drops. */
export function ridge(g: CanvasRenderingContext2D, W: number, base: number, amp: number, r: () => number, fill: CanvasGradient | string) {
  g.beginPath(); g.moveTo(0, base);
  let x = 0, y = base - r() * amp;
  while (x < W) {
    const w = 40 + r() * 160;
    const flat = r() < 0.55;
    const ny = base - r() * amp;
    if (flat) { g.lineTo(x + w * 0.15, ny); g.lineTo(x + w * 0.85, ny + (r() - 0.5) * 6); }
    else { g.quadraticCurveTo(x + w / 2, (y + ny) / 2 - r() * 20, x + w, ny); }
    x += w; y = ny;
  }
  g.lineTo(W, base + 400); g.lineTo(0, base + 400); g.closePath();
  g.fillStyle = fill; g.fill();
}

export function paintBackdrop(W = 2048, H = 1024): HTMLCanvasElement {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!;
  const r = rand(11);
  const sunX = W / 2, sunY = H * 0.5;

  // sky: violet → coral → gold at the horizon
  const sky = g.createLinearGradient(0, 0, 0, H * 0.62);
  sky.addColorStop(0, '#4a2a6e'); sky.addColorStop(0.35, '#b4466a'); sky.addColorStop(0.65, '#f07a45'); sky.addColorStop(1, '#ffd08a');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);

  // sun glow + rays
  const glow = g.createRadialGradient(sunX, sunY, 10, sunX, sunY, H * 0.7);
  glow.addColorStop(0, 'rgba(255,244,200,1)'); glow.addColorStop(0.12, 'rgba(255,214,140,.9)'); glow.addColorStop(0.4, 'rgba(255,150,80,.35)'); glow.addColorStop(1, 'rgba(255,120,60,0)');
  g.fillStyle = glow; g.fillRect(0, 0, W, H);
  g.save(); g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 18; i++) {
    const a = -Math.PI + (i / 17) * Math.PI + (r() - 0.5) * 0.08, len = H * (0.6 + r() * 0.5), w = 0.02 + r() * 0.03;
    g.beginPath(); g.moveTo(sunX, sunY);
    g.lineTo(sunX + Math.cos(a - w) * len, sunY + Math.sin(a - w) * len);
    g.lineTo(sunX + Math.cos(a + w) * len, sunY + Math.sin(a + w) * len); g.closePath();
    g.fillStyle = `rgba(255,220,160,${0.05 + r() * 0.06})`; g.fill();
  }
  g.restore();
  g.beginPath(); g.arc(sunX, sunY, H * 0.075, 0, Math.PI * 2); g.fillStyle = '#fff3c4'; g.fill();

  // soft clouds
  for (let i = 0; i < 9; i++) {
    const cx = r() * W, cy = H * (0.08 + r() * 0.25), cw = 120 + r() * 260;
    const cg = g.createRadialGradient(cx, cy, 5, cx, cy, cw);
    cg.addColorStop(0, 'rgba(255,200,170,.35)'); cg.addColorStop(1, 'rgba(255,200,170,0)');
    g.fillStyle = cg; g.beginPath(); g.ellipse(cx, cy, cw, cw * 0.22, 0, 0, Math.PI * 2); g.fill();
  }

  // far → near mesa layers with atmospheric perspective
  const layers: [number, number, string, string][] = [
    [0.56, 60, '#e79a7a', '#f0b08a'],
    [0.6, 90, '#d47a62', '#e49270'],
    [0.66, 120, '#b9583f', '#cf7048'],
    [0.74, 150, '#93402c', '#b4522f'],
  ];
  for (const [b, amp, top, bot] of layers) {
    const grd = g.createLinearGradient(0, H * b - amp, 0, H);
    grd.addColorStop(0, top); grd.addColorStop(1, bot);
    ridge(g, W, H * b, amp, r, grd);
    // haze on top of each layer
    const hz = g.createLinearGradient(0, H * b - amp, 0, H * b + 60);
    hz.addColorStop(0, 'rgba(255,190,130,.0)'); hz.addColorStop(1, 'rgba(255,190,130,.28)');
    g.fillStyle = hz; g.fillRect(0, H * b - amp, W, amp + 60);
  }

  // natural stone arch in front of the sun (dark, backlit)
  g.save();
  g.fillStyle = '#7a3324';
  const ax = sunX, ay = H * 0.6, ow = H * 0.26, oh = H * 0.24, iw = H * 0.18, ih = H * 0.18;
  g.beginPath();
  g.moveTo(ax - ow, ay); g.bezierCurveTo(ax - ow, ay - oh * 1.3, ax + ow, ay - oh * 1.3, ax + ow, ay);
  g.lineTo(ax + iw, ay); g.bezierCurveTo(ax + iw, ay - ih * 1.25, ax - iw, ay - ih * 1.25, ax - iw, ay); g.closePath();
  g.fill();
  // rim light on the arch
  g.strokeStyle = 'rgba(255,200,120,.55)'; g.lineWidth = 4;
  g.beginPath(); g.moveTo(ax - iw, ay); g.bezierCurveTo(ax - iw, ay - ih * 1.25, ax + iw, ay - ih * 1.25, ax + iw, ay); g.stroke();
  g.restore();

  // bottom ground haze so the 3D path blends in
  const gh = g.createLinearGradient(0, H * 0.7, 0, H);
  gh.addColorStop(0, 'rgba(240,160,106,0)'); gh.addColorStop(1, 'rgba(240,160,106,1)');
  g.fillStyle = gh; g.fillRect(0, H * 0.7, W, H * 0.3);

  // painterly brush grain
  const img = g.getImageData(0, 0, W, H), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * 14;
    d[i] += n; d[i + 1] += n * 0.9; d[i + 2] += n * 0.8;
  }
  g.putImageData(img, 0, 0);
  for (let i = 0; i < 900; i++) {
    const x = r() * W, y = r() * H, l = 10 + r() * 40;
    g.strokeStyle = `rgba(255,${200 + r() * 55},${150 + r() * 60},${r() * 0.05})`; g.lineWidth = 2 + r() * 4;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + l, y + (r() - 0.5) * 6); g.stroke();
  }
  return cv;
}

/**
 * Big curved backdrop far behind the canyon: the Canva painting (public/backdrop/canyon.jpg).
 * A 180° arc keeps the 16:9 picture at its own proportions. Until the image loads, the
 * hand-painted canvas above stands in. No fog, no tone mapping: colours stay as painted.
 */
/** paint: the world's painted backdrop (shown at once); url: an optional picture that replaces it when loaded. */
export function backdropMesh(paint: (W: number, H: number) => HTMLCanvasElement = paintBackdrop, url?: string, eye = 3.3): THREE.Mesh {
  const painted = new THREE.CanvasTexture(paint(2048, 1024));
  painted.colorSpace = THREE.SRGBColorSpace;
  // the Canva picture has its horizon 66% up; the painted 2:1 backdrops have it 40% up, at their own proportions
  const R = 330, H = url ? 820 : 560, horizonV = url ? 0.66 : 0.4;
  const geo = new THREE.CylinderGeometry(R, R, H, 96, 1, true, Math.PI * 0.5, Math.PI);
  const mat = new THREE.MeshBasicMaterial({ map: painted, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false });
  const m = new THREE.Mesh(geo, mat);
  m.position.set(0, eye + H / 2 - horizonV * H, 0); // picture horizon at eye level
  m.renderOrder = -1;
  if (url) new THREE.TextureLoader().load(url, tex => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    mat.map = tex; mat.needsUpdate = true; painted.dispose();
  });
  return m;
}
