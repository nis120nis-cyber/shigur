// Fill holes in an image (push-pull): used to paint the person out of the background.
// rgb: Float32 RGB per pixel, w: weight per pixel (1 = known, 0 = hole).

export function pushPull(rgb: Float32Array, wt: Float32Array, W: number, H: number) {
  if (W <= 1 && H <= 1) return;
  const W2 = Math.ceil(W / 2), H2 = Math.ceil(H / 2);
  const rgb2 = new Float32Array(W2 * H2 * 3), wt2 = new Float32Array(W2 * H2);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, j = (y >> 1) * W2 + (x >> 1), w = wt[i];
    wt2[j] += w; rgb2[j * 3] += rgb[i * 3] * w; rgb2[j * 3 + 1] += rgb[i * 3 + 1] * w; rgb2[j * 3 + 2] += rgb[i * 3 + 2] * w;
  }
  for (let j = 0; j < W2 * H2; j++) {
    const w = wt2[j];
    if (w > 0) { rgb2[j * 3] /= w; rgb2[j * 3 + 1] /= w; rgb2[j * 3 + 2] /= w; }
    wt2[j] = Math.min(1, w);
  }
  pushPull(rgb2, wt2, W2, H2);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, w = Math.min(1, wt[i]);
    if (w >= 1) continue;
    // bilinear from the coarse level
    const fx = Math.min(W2 - 1, Math.max(0, (x - 0.5) / 2)), fy = Math.min(H2 - 1, Math.max(0, (y - 0.5) / 2));
    const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(W2 - 1, x0 + 1), y1 = Math.min(H2 - 1, y0 + 1);
    const ax = fx - x0, ay = fy - y0;
    for (let c = 0; c < 3; c++) {
      const v = (rgb2[(y0 * W2 + x0) * 3 + c] * (1 - ax) + rgb2[(y0 * W2 + x1) * 3 + c] * ax) * (1 - ay) +
        (rgb2[(y1 * W2 + x0) * 3 + c] * (1 - ax) + rgb2[(y1 * W2 + x1) * 3 + c] * ax) * ay;
      rgb[i * 3 + c] = rgb[i * 3 + c] * w + v * (1 - w);
    }
    wt[i] = 1;
  }
}

/** Grow a mask (0..255) by r pixels, then soften it. */
export function dilate(m: Uint8Array, W: number, H: number, r: number): Uint8Array {
  const a = new Uint8Array(m.length), b = new Uint8Array(m.length);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = 0;
    for (let k = -r; k <= r; k++) { const xx = x + k; if (xx >= 0 && xx < W) v = Math.max(v, m[y * W + xx]); }
    a[y * W + x] = v;
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = 0;
    for (let k = -r; k <= r; k++) { const yy = y + k; if (yy >= 0 && yy < H) v = Math.max(v, a[yy * W + x]); }
    b[y * W + x] = v;
  }
  return b;
}
