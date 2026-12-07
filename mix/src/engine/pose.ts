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

export async function analyzePhoto(blob: Blob, maxSide: number): Promise<PhotoInfo> {
  const probe = await createImageBitmap(blob);
  const k = Math.min(1, maxSide / Math.max(probe.width, probe.height));
  const w = Math.round(probe.width * k), h = Math.round(probe.height * k);
  probe.close();
  const bitmap = await createImageBitmap(blob, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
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
  const frames: ClipFrame[] = [];
  const n = Math.max(1, Math.floor(duration * opts.fps));
  let ts = performance.now();
  const start = performance.now();
  for (let i = 0; i <= n; i++) {
    const t = Math.min(duration - 0.001, i / opts.fps);
    await seekTo(video, t, 3000);
    ts = Math.max(ts + 1, performance.now());
    const r = read(det.detectForVideo(video, ts), w, h, maskW, maskH);
    let px: Uint8ClampedArray | null = null;
    if (opts.keepPixels) {
      sctx.drawImage(video, 0, 0, maskW, maskH);
      px = sctx.getImageData(0, 0, maskW, maskH).data;
    }
    frames.push({ t, lm: r.lm, mask: r.mask, px });
    const per = (performance.now() - start) / (i + 1) / 1000;
    onProgress((i + 1) / (n + 1), i >= 2 ? per * (n - i) : null);
  }
  return { w, h, duration, frames, maskW, maskH };
}
