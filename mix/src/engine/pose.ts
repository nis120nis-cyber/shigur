// MediaPipe pose + person mask, for the photo and for every sampled frame of the clip.
import { FilesetResolver, PoseLandmarker, PoseLandmarkerResult } from '@mediapipe/tasks-vision';
import type { Lm } from './rig';
import { seekTo } from '../videoload';

const BASE = new URL('mediapipe/', document.baseURI).href;
let imageLm: Promise<PoseLandmarker> | null = null;
let videoLm: Promise<PoseLandmarker> | null = null;

// The model as a file, or (where .task files can't be served) as base64 text.
let model: Promise<Uint8Array> | null = null;
let modelProgress: ((f: number) => void) | null = null;

/** Read a response, telling how far along it is (0..1). */
async function readAll(r: Response, onP: (f: number) => void): Promise<Uint8Array> {
  const total = Number(r.headers.get('content-length')) || 0;
  if (!r.body || !total) return new Uint8Array(await r.arrayBuffer());
  const out = new Uint8Array(total);
  const rd = r.body.getReader();
  let got = 0;
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    if (got + value.length > out.length) return concatRest(out.subarray(0, got), value, rd);
    out.set(value, got);
    got += value.length;
    onP(got / total);
  }
  return out.subarray(0, got);
}
async function concatRest(head: Uint8Array, value: Uint8Array, rd: ReadableStreamDefaultReader<Uint8Array>) {
  const parts = [head, value];
  for (;;) {
    const { done, value: v } = await rd.read();
    if (done) break;
    parts.push(v);
  }
  return new Uint8Array(await new Blob(parts as BlobPart[]).arrayBuffer());
}

function loadModel() {
  return (model ??= (async () => {
    const tell = (f: number) => modelProgress?.(f);
    const r = await fetch(BASE + 'pose_landmarker_full.task').catch(() => null);
    if (r?.ok && !(r.headers.get('content-type') || '').includes('html')) return readAll(r, tell);
    const t = await fetch(BASE + 'pose_landmarker_full.task.b64.txt');
    if (!t.ok) throw new Error('model');
    const bin = atob(new TextDecoder().decode(await readAll(t, tell)).trim());
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  })());
}

async function create(mode: 'IMAGE' | 'VIDEO') {
  const [files, buf] = await Promise.all([FilesetResolver.forVisionTasks(BASE.replace(/\/$/, '')), loadModel()]); // it adds the slash itself
  const opts = (delegate: 'GPU' | 'CPU') => ({
    baseOptions: { modelAssetBuffer: buf, delegate },
    runningMode: mode,
    numPoses: 1,
    minPoseDetectionConfidence: 0.4,
    minPosePresenceConfidence: 0.4,
    minTrackingConfidence: 0.4,
    outputSegmentationMasks: true,
  });
  try {
    return await PoseLandmarker.createFromOptions(files, opts('GPU'));
  } catch {
    return await PoseLandmarker.createFromOptions(files, opts('CPU'));
  }
}
const getImage = () => (imageLm ??= create('IMAGE'));
const getVideo = () => (videoLm ??= create('VIDEO'));
const forget = (e: unknown) => { model = imageLm = videoLm = null; throw e; };

/** Load the model (downloaded once per visit) and both detectors. */
export async function prepare(onP: (f: number) => void) {
  modelProgress = onP;
  try {
    await Promise.all([getImage(), getVideo()]).catch(forget);
    onP(1);
  } finally {
    modelProgress = null;
  }
}

function read(r: PoseLandmarkerResult, w: number, h: number, maskW: number, maskH: number) {
  const lms = r.landmarks[0];
  const m = r.segmentationMasks?.[0];
  let mask: Uint8Array | null = null;
  if (m) {
    // Resample the float mask to maskW x maskH bytes.
    const src = m.getAsFloat32Array(), sw = m.width, sh = m.height;
    mask = new Uint8Array(maskW * maskH);
    for (let y = 0; y < maskH; y++) for (let x = 0; x < maskW; x++) {
      mask[y * maskW + x] = Math.round(255 * src[Math.min(sh - 1, Math.floor(((y + 0.5) * sh) / maskH)) * sw + Math.min(sw - 1, Math.floor(((x + 0.5) * sw) / maskW))]);
    }
  }
  r.segmentationMasks?.forEach((x) => x.close());
  if (!lms) return { lm: null, mask };
  const lm: Lm[] = lms.map((p) => ({ x: p.x * w, y: p.y * h, z: p.z * w, v: p.visibility ?? 1 }));
  return { lm, mask };
}

export interface PhotoInfo { bitmap: ImageBitmap; w: number; h: number; lm: Lm[]; mask: Uint8Array /* w*h */ }

/** Decode a picked photo, whichever way this browser can. */
async function decodeImage(blob: Blob): Promise<{ img: ImageBitmap | HTMLImageElement; width: number; height: number }> {
  try {
    const b = await createImageBitmap(blob);
    return { img: b, width: b.width, height: b.height };
  } catch {
    const url = URL.createObjectURL(blob);
    try {
      const i = new Image();
      i.src = url;
      await i.decode();
      return { img: i, width: i.naturalWidth, height: i.naturalHeight };
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }
}

export async function analyzePhoto(blob: Blob, maxSide: number): Promise<PhotoInfo> {
  const src = await decodeImage(blob);
  const k = Math.min(1, maxSide / Math.max(src.width, src.height));
  const w = Math.round(src.width * k), h = Math.round(src.height * k);
  // Resized through a canvas: works the same on every browser, iPhone Safari included.
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const cx = c.getContext('2d')!;
  cx.imageSmoothingQuality = 'high';
  cx.drawImage(src.img, 0, 0, w, h);
  if ('close' in src.img) src.img.close();
  const bitmap = await createImageBitmap(c);
  const det = await getImage();
  const r = read(det.detect(bitmap), w, h, w, h);
  if (!r.lm || !r.mask) throw new Error('no_person_photo');
  return { bitmap, w, h, lm: r.lm, mask: r.mask };
}

export interface ClipFrame { t: number; lm: Lm[] | null; mask: Uint8Array | null; px: Uint8ClampedArray | null }
export interface ClipInfo { w: number; h: number; duration: number; frames: ClipFrame[]; maskW: number; maskH: number }

export async function analyzeClip(
  video: HTMLVideoElement,
  opts: { fps: number; maskSide: number; keepPixels: boolean },
  onProgress: (p: number, etaS: number | null) => void,
): Promise<ClipInfo> {
  const det = await getVideo();
  const w = video.videoWidth, h = video.videoHeight, duration = video.duration;
  const k = opts.maskSide / Math.max(w, h);
  const maskW = Math.max(8, Math.round(w * k)), maskH = Math.max(8, Math.round(h * k));
  const small = document.createElement('canvas');
  small.width = maskW; small.height = maskH;
  const sctx = small.getContext('2d', { willReadFrequently: true })!;
  // The detector gets a small copy of the frame: a 4K phone video is far too big to send each time.
  const dk = Math.min(1, 512 / Math.max(w, h));
  const dc = document.createElement('canvas');
  dc.width = Math.max(8, Math.round(w * dk)); dc.height = Math.max(8, Math.round(h * dk));
  const dctx = dc.getContext('2d')!;
  const frames: ClipFrame[] = [];
  let ts = performance.now();

  const sample = (t: number) => {
    dctx.drawImage(video, 0, 0, dc.width, dc.height);
    ts = Math.max(ts + 1, performance.now());
    const r = read(det.detectForVideo(dc, ts), w, h, maskW, maskH);
    let px: Uint8ClampedArray | null = null;
    if (opts.keepPixels) {
      sctx.drawImage(video, 0, 0, maskW, maskH);
      px = sctx.getImageData(0, 0, maskW, maskH).data;
    }
    frames.push({ t, lm: r.lm, mask: r.mask, px });
  };

  // Play the clip (no seeking: phones are slow at it) and read frames as they come.
  // When reading a frame takes longer than the gap between samples, play slower.
  await seekTo(video, 0, 4000);
  video.muted = true;
  let rate = 1;
  video.playbackRate = rate;
  await new Promise<void>((ok, no) => {
    let done = false, lastT = -1, lastSample = -Infinity, movedAt = performance.now();
    const finish = (e?: Error) => {
      if (done) return;
      done = true;
      clearInterval(watch);
      video.pause();
      video.playbackRate = 1;
      e ? no(e) : ok();
    };
    // Nothing moved for 15 s (screen locked, app in the background): stop with a clear message.
    const watch = setInterval(() => performance.now() - movedAt > 15000 && finish(new Error('stalled')), 1000);
    const tick = () => {
      if (done) return;
      const t = video.currentTime;
      if (t !== lastT) {
        lastT = t;
        movedAt = performance.now();
        if (t - lastSample >= 1 / opts.fps - 0.005) {
          const t0 = performance.now();
          sample(t);
          lastSample = t;
          const cost = (performance.now() - t0) / 1000;
          const want = Math.min(1, Math.max(0.25, 1 / (opts.fps * cost * 1.3)));
          if (want < rate * 0.8 || want > rate * 1.25) video.playbackRate = rate = Math.max(0.25, Math.round(want * 4) / 4);
        }
        onProgress(Math.min(1, t / duration), (duration - t) / rate);
      }
      if (video.ended || t >= duration - 0.01) return finish();
      requestAnimationFrame(tick);
    };
    video.onended = () => finish();
    video.play().then(() => requestAnimationFrame(tick), () => finish(new Error('stalled')));
  });
  return { w, h, duration, frames, maskW, maskH };
}
