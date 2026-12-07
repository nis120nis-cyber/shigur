// Make a video: the person in the photo does the moves from the clip.
// Everything runs in the browser.

import { analyzeClip, analyzePhoto, ClipFrame, prepare } from './pose';
import { closeVideo, openVideo, seekTo } from '../videoload';
import { armsAwayFromBody, boneMaps, buildMesh, Lm, lmTransform, pelvisOf, pose, skeleton, torsoLenOf, uncrossLegs, uprightFullBody } from './rig';
import { dilate, pushPull } from './fill';
import { Renderer } from './gl';
import { audioContext, within } from './audio';

export interface MakeSettings { background: 'video' | 'photo'; keepAudio: boolean; hd: boolean }
export class MakeError extends Error {}
export type Stage = 'model' | 'photo' | 'clip' | 'build' | 'record';
export type OnProgress = (p: number, stage: Stage, etaS: number | null) => void;

const MASK_SIDE = 256;
// Fewer samples on phones: in between, the moves are interpolated.
const phone = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const sampleFps = () => (phone() ? 12 : 15);

/** Fill frames with no detection from their neighbours, then smooth (1-2-1). */
function cleanLandmarks(frames: ClipFrame[]): Lm[][] {
  const seen = frames.filter((f) => f.lm).length;
  if (seen < Math.max(2, frames.length * 0.4)) throw new MakeError('no_person_clip');
  const out: (Lm[] | null)[] = frames.map((f) => f.lm);
  let last: Lm[] | null = null;
  for (let i = 0; i < out.length; i++) out[i] ? (last = out[i]) : (out[i] = last);
  last = null;
  for (let i = out.length - 1; i >= 0; i--) out[i] ? (last = out[i]) : (out[i] = last);
  const raw = out as Lm[][];
  return raw.map((lm, i) => {
    const a = raw[Math.max(0, i - 1)], c = raw[Math.min(raw.length - 1, i + 1)];
    return lm.map((p, k) => ({
      x: (a[k].x + 2 * p.x + c[k].x) / 4,
      y: (a[k].y + 2 * p.y + c[k].y) / 4,
      z: (a[k].z + 2 * p.z + c[k].z) / 4,
      v: Math.min(a[k].v, p.v, c[k].v),
    }));
  });
}

function lerpLm(a: Lm[], b: Lm[], k: number): Lm[] {
  return a.map((p, i) => ({ x: p.x + (b[i].x - p.x) * k, y: p.y + (b[i].y - p.y) * k, z: p.z + (b[i].z - p.z) * k, v: Math.min(p.v, b[i].v) }));
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/** The cut-out of the person (RGBA canvas): the edge pulled in a little, so no rim of
 * the photo's old background shows around them. */
function cutout(bitmap: ImageBitmap, mask: Uint8Array, w: number, h: number) {
  const c = new OffscreenCanvas(w, h);
  const ctx = c.getContext('2d')!;
  ctx.drawImage(bitmap, 0, 0);
  const img = ctx.getImageData(0, 0, w, h);
  const r = Math.max(1, Math.round(Math.max(w, h) / 400)); // about 2 px on a 1024 px photo
  const inner = erode(mask, w, h, r);
  for (let i = 0; i < w * h; i++) {
    const m = inner[i] / 255;
    img.data[i * 4 + 3] = Math.round(255 * Math.min(1, Math.max(0, (m - 0.5) / 0.2)));
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function erode(m: Uint8Array, w: number, h: number, r: number) {
  const tmp = new Uint8Array(m.length), out = new Uint8Array(m.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = 255;
    for (let d = -r; d <= r; d++) v = Math.min(v, m[y * w + Math.min(w - 1, Math.max(0, x + d))]);
    tmp[y * w + x] = v;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = 255;
    for (let d = -r; d <= r; d++) v = Math.min(v, tmp[Math.min(h - 1, Math.max(0, y + d)) * w + x]);
    out[y * w + x] = v;
  }
  return out;
}

/** Background with the person painted out (low-res RGB). */
function plateFromPhoto(bitmap: ImageBitmap, mask: Uint8Array, w: number, h: number, lm: Lm[]) {
  const k = MASK_SIDE / Math.max(w, h);
  const pw = Math.max(8, Math.round(w * k)), ph = Math.max(8, Math.round(h * k));
  const c = new OffscreenCanvas(pw, ph);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0, pw, ph);
  const px = ctx.getImageData(0, 0, pw, ph).data;
  const small = new Uint8Array(pw * ph);
  for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) small[y * pw + x] = mask[Math.min(h - 1, Math.floor((y + 0.5) / k)) * w + Math.min(w - 1, Math.floor((x + 0.5) / k))];
  addHead(small, pw, ph, lm, k);
  addEnds(small, pw, ph, lm, k);
  const m = dilate(small, pw, ph, 7);
  const rgb = new Float32Array(pw * ph * 3), wt = new Float32Array(pw * ph);
  for (let i = 0; i < pw * ph; i++) {
    rgb[i * 3] = px[i * 4]; rgb[i * 3 + 1] = px[i * 4 + 1]; rgb[i * 3 + 2] = px[i * 4 + 2];
    wt[i] = m[i] > 20 ? 0 : 1;
  }
  pushPull(rgb, wt, pw, ph);
  return { plate: Uint8Array.from(rgb, (v) => Math.round(v)), pw, ph, mask: m };
}

/** Also cover the head: hair is often missed by the person mask. */
function addHead(m: Uint8Array, W: number, H: number, lm: Lm[] | null, k: number) {
  if (!lm) return;
  const cx = ((lm[7].x + lm[8].x) / 2) * k, cy = ((lm[7].y + lm[8].y) / 2) * k;
  const torso = Math.hypot((lm[11].x + lm[12].x - lm[23].x - lm[24].x) / 2, (lm[11].y + lm[12].y - lm[23].y - lm[24].y) / 2);
  const r = Math.max(Math.hypot(lm[11].x - lm[12].x, lm[11].y - lm[12].y) * 0.75, torso * 0.6) * k + 2;
  for (let y = Math.max(0, Math.floor(cy - r)); y < Math.min(H, cy + r); y++)
    for (let x = Math.max(0, Math.floor(cx - r)); x < Math.min(W, cx + r); x++)
      if ((x - cx) ** 2 + (y - cy) ** 2 < r * r) m[y * W + x] = 255;
}

/** Hands and feet too: the person mask often misses shoes and fingers. */
function addEnds(m: Uint8Array, W: number, H: number, lm: Lm[] | null, k: number) {
  if (!lm) return;
  const torso = Math.hypot((lm[11].x + lm[12].x - lm[23].x - lm[24].x) / 2, (lm[11].y + lm[12].y - lm[23].y - lm[24].y) / 2);
  const disc = (i: number, rr: number) => {
    const cx = lm[i].x * k, cy = lm[i].y * k, r = rr * torso * k + 2;
    for (let y = Math.max(0, Math.floor(cy - r)); y < Math.min(H, cy + r); y++)
      for (let x = Math.max(0, Math.floor(cx - r)); x < Math.min(W, cx + r); x++)
        if ((x - cx) ** 2 + (y - cy) ** 2 < r * r) m[y * W + x] = 255;
  };
  for (const i of [15, 16, 17, 18, 19, 20, 21, 22]) disc(i, 0.18);
  for (const i of [27, 28, 29, 30, 31, 32]) disc(i, 0.3);
}

function plateFromClip(frames: ClipFrame[], W: number, H: number, k: number) {
  const rgb = new Float32Array(W * H * 3), wt = new Float32Array(W * H);
  const masks: Uint8Array[] = [];
  for (const f of frames) {
    const base = f.mask ? f.mask.slice() : new Uint8Array(W * H);
    addHead(base, W, H, f.lm, k);
    addEnds(base, W, H, f.lm, k);
    const m = dilate(base, W, H, 7);
    masks.push(m);
    if (!f.px) continue;
    for (let i = 0; i < W * H; i++) {
      if (m[i] > 20) continue;
      rgb[i * 3] += f.px[i * 4]; rgb[i * 3 + 1] += f.px[i * 4 + 1]; rgb[i * 3 + 2] += f.px[i * 4 + 2]; wt[i]++;
    }
  }
  for (let i = 0; i < W * H; i++) if (wt[i] > 0) { rgb[i * 3] /= wt[i]; rgb[i * 3 + 1] /= wt[i]; rgb[i * 3 + 2] /= wt[i]; wt[i] = 1; }
  pushPull(rgb, wt, W, H);
  return { plate: Uint8Array.from(rgb, (v) => Math.round(v)), masks };
}

function pickMime() {
  // H.264 in MP4 first: the one every phone, gallery and messaging app opens.
  const opts = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4;codecs=avc1.42E01E',
    'video/mp4;codecs=avc1,opus', 'video/mp4;codecs=avc1', 'video/mp4',
    'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm',
  ];
  return opts.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) || '';
}

export async function makeVideo(motion: Blob, photo: Blob, s: MakeSettings, onProgress: OnProgress): Promise<Blob> {
  if (typeof MediaRecorder === 'undefined') throw new MakeError('no_recorder');
  const maxSide = s.hd ? 720 : 480;
  onProgress(0, 'model', null);
  await prepare((f) => onProgress(f * 10, 'model', null));
  onProgress(10, 'photo', null);
  const ph = await analyzePhoto(photo, 1024).catch((e) => {
    throw e instanceof Error && /^[a-z_]+$/.test(e.message) ? e : new MakeError('photo_unreadable');
  });
  if (!uprightFullBody(ph.lm)) throw new MakeError('bad_pose_photo');
  if (!armsAwayFromBody(ph.lm)) throw new MakeError('arms_photo');
  ph.lm = uncrossLegs(ph.lm);
  const rest = skeleton(ph.lm);
  const mesh = buildMesh(rest, ph.w, ph.h, (x, y) => ph.mask[Math.floor(y) * ph.w + Math.floor(x)] / 255);
  const video = await openVideo(motion, () => new MakeError('clip_unreadable_job'));
  const dur = video.duration;
  onProgress(13, 'clip', null);
  try {
    const clip = await analyzeClip(video, { fps: sampleFps(), maskSide: MASK_SIDE, keepPixels: s.background === 'video' },
      (p, eta) => onProgress(13 + p * 45, 'clip', eta == null ? null : eta + dur + 2));
    onProgress(60, 'build', null);
    await new Promise((x) => setTimeout(x, 0));
    const lms = cleanLandmarks(clip.frames);
    const times = clip.frames.map((f) => f.t);

    // Output frame and how clip landmarks map into it.
    let outW: number, outH: number, sc: number, tx: number, ty: number;
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none;z-index:-1';
    document.body.appendChild(canvas);
    const r = new Renderer(canvas);
    let masks: Uint8Array[] | undefined;
    if (s.background === 'video') {
      const k = Math.min(1, maxSide / Math.max(clip.w, clip.h));
      outW = even(clip.w * k); outH = even(clip.h * k);
      sc = outW / clip.w; tx = 0; ty = 0;
      const pc = plateFromClip(clip.frames, clip.maskW, clip.maskH, clip.maskW / clip.w);
      r.setRGB('plate', pc.plate, clip.maskW, clip.maskH);
      masks = pc.masks;
    } else {
      const k = Math.min(1, maxSide / Math.max(ph.w, ph.h));
      outW = even(ph.w * k); outH = even(ph.h * k);
      // Same body size as in the photo, starting where the person stands.
      sc = (torsoLenOf(ph.lm) * k) / median(lms.map(torsoLenOf));
      const p0 = pelvisOf(lms[0]), pr = pelvisOf(ph.lm);
      tx = pr[0] * k - p0[0] * sc; ty = pr[1] * k - p0[1] * sc;
      const pl = plateFromPhoto(ph.bitmap, ph.mask, ph.w, ph.h, ph.lm);
      r.setRGB('plate', pl.plate, pl.pw, pl.ph);
      r.setMask(pl.mask, pl.pw, pl.ph);
      r.setImage('base', ph.bitmap);
    }
    r.canvas.width = outW; r.canvas.height = outH;
    r.setImage('cutout', cutout(ph.bitmap, ph.mask, ph.w, ph.h) as unknown as TexImageSource);
    r.setMesh(mesh.uv, mesh.tris);
    const positions = new Float32Array((mesh.rest.length / 2) * 3);
    // Triangles pulled far beyond their size in the photo are torn, not bent: leave them out
    // instead of drawing long streaks.
    const restLen = new Float32Array(mesh.tris.length);
    for (let t = 0; t < mesh.tris.length; t += 3) for (let e = 0; e < 3; e++) {
      const a = mesh.tris[t + e], b = mesh.tris[t + ((e + 1) % 3)];
      restLen[t + e] = Math.hypot(mesh.rest[a * 2] - mesh.rest[b * 2], mesh.rest[a * 2 + 1] - mesh.rest[b * 2 + 1]);
    }
    const keep = new Uint32Array(mesh.tris.length);
    const restTorso = torsoLenOf(ph.lm) || 1;
    const cull = (scale: number) => {
      let n = 0;
      for (let t = 0; t < mesh.tris.length; t += 3) {
        let ok = true;
        for (let e = 0; e < 3 && ok; e++) {
          const a = mesh.tris[t + e], b = mesh.tris[t + ((e + 1) % 3)];
          const l = Math.hypot(positions[a * 3] - positions[b * 3], positions[a * 3 + 1] - positions[b * 3 + 1]);
          if (l > restLen[t + e] * scale * 2.2 + 2) ok = false;
        }
        if (ok) { keep[n++] = mesh.tris[t]; keep[n++] = mesh.tris[t + 1]; keep[n++] = mesh.tris[t + 2]; }
      }
      r.setTris(keep.subarray(0, n));
    };

    const frameAt = (t: number) => {
      let i = 0;
      while (i < times.length - 2 && times[i + 1] <= t) i++;
      const k = Math.min(1, Math.max(0, (t - times[i]) / ((times[i + 1] ?? times[i]) - times[i] || 1)));
      return { i, k };
    };
    const drawAt = (t: number) => {
      const { i, k } = frameAt(t);
      const lm = lmTransform(lerpLm(lms[i], lms[Math.min(lms.length - 1, i + 1)], k), sc, tx, ty);
      const target = skeleton(lm, rest);
      pose(mesh, boneMaps(rest, target), target.z, positions);
      cull(torsoLenOf(lm) / restTorso);
      if (masks) {
        r.setImage('base', video);
        r.setMask(masks[k < 0.5 ? i : Math.min(masks.length - 1, i + 1)], clip.maskW, clip.maskH);
      }
      r.draw(positions);
    };

    // Record in real time while the clip plays. The clip itself stays muted; its sound is
    // decoded from the file and played into the recording, started with the video.
    const stream = r.canvas.captureStream(30);
    let sound: { ctx: AudioContext; buf: AudioBuffer; dest: MediaStreamAudioDestinationNode; src?: AudioBufferSourceNode } | null = null;
    if (s.keepAudio) {
      try {
        const ctx = await audioContext();
        const buf = ctx && (await within(motion.arrayBuffer().then((b) => ctx.decodeAudioData(b)), 10000));
        if (ctx && buf) {
          const dest = ctx.createMediaStreamDestination();
          dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
          sound = { ctx, buf, dest };
        }
      } catch {
        sound = null; // a clip with no sound, or a browser that can't decode it
      }
    }
    const mime = pickMime();
    const rec = new MediaRecorder(stream, { mimeType: mime || undefined, videoBitsPerSecond: s.hd ? 5_000_000 : 2_500_000 });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const stopped = new Promise<void>((ok) => (rec.onstop = () => ok()));

    await seekTo(video, 0, 4000);
    drawAt(0);
    onProgress(62, 'record', dur + 1);
    rec.start(); // one piece at the end: Safari's sliced MP4s don't open in Photos or Files
    video.muted = true;
    const played = await within(video.play().then(() => true, () => false), 5000);
    if (!played) throw new MakeError('stalled');
    if (sound) {
      sound.src = sound.ctx.createBufferSource();
      sound.src.buffer = sound.buf;
      sound.src.connect(sound.dest);
      sound.src.start(0, video.currentTime);
    }
    await new Promise<void>((ok, no) => {
      let lastT = -1, lastAt = performance.now(), done = false;
      const finish = (e?: Error) => { if (done) return; done = true; clearInterval(watch); e ? no(e) : ok(); };
      // Hidden tabs stop drawing frames: give up after 15 s without one.
      const watch = setInterval(() => performance.now() - lastAt > 15000 && finish(new MakeError('stalled')), 1000);
      const tick = () => {
        if (done) return;
        if (video.ended) return finish();
        const t = video.currentTime;
        if (t !== lastT) { drawAt(t); lastT = t; lastAt = performance.now(); onProgress(62 + (t / clip.duration) * 37, 'record', Math.max(0, clip.duration - t) + 1); }
        requestAnimationFrame(tick);
      };
      video.onended = () => finish();
      tick();
    });
    drawAt(clip.duration);
    await new Promise((x) => setTimeout(x, 300));
    rec.stop();
    await within(stopped, 5000);
    try { sound?.src?.stop(); sound?.src?.disconnect(); } catch { /* already stopped */ }
    stream.getTracks().forEach((t) => t.stop());
    onProgress(100, 'record', 0);
    return new Blob(chunks, { type: (mime || 'video/webm').split(';')[0] });
  } finally {
    document.querySelectorAll('body > canvas').forEach((c) => c.remove());
    closeVideo(video);
    ph.bitmap.close();
  }
}
