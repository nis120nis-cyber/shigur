// MediaPipe pose + person mask, for the photo and for every sampled frame of the clip.
import { FilesetResolver, PoseLandmarker, PoseLandmarkerResult } from '@mediapipe/tasks-vision';
import type { Lm } from './rig';

const BASE = new URL('mediapipe/', document.baseURI).href;
let imageLm: Promise<PoseLandmarker> | null = null;
let videoLm: Promise<PoseLandmarker> | null = null;

// The model as a file, or (where .task files can't be served) as base64 text.
let model: Promise<Uint8Array> | null = null;
function loadModel() {
  return (model ??= (async () => {
    const r = await fetch(BASE + 'pose_landmarker_full.task').catch(() => null);
    if (r?.ok) return new Uint8Array(await r.arrayBuffer());
    const t = await fetch(BASE + 'pose_landmarker_full.task.b64.txt');
    if (!t.ok) throw new Error('model');
    const bin = atob((await t.text()).trim());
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
  onProgress: (p: number) => void,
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
  for (let i = 0; i <= n; i++) {
    const t = Math.min(duration - 0.001, i / opts.fps);
    await new Promise<void>((ok) => {
      video.onseeked = () => ok();
      video.currentTime = t;
    });
    ts = Math.max(ts + 1, performance.now());
    const r = read(det.detectForVideo(video, ts), w, h, maskW, maskH);
    let px: Uint8ClampedArray | null = null;
    if (opts.keepPixels) {
      sctx.drawImage(video, 0, 0, maskW, maskH);
      px = sctx.getImageData(0, 0, maskW, maskH).data;
    }
    frames.push({ t, lm: r.lm, mask: r.mask, px });
    onProgress((i + 1) / (n + 1));
  }
  return { w, h, duration, frames, maskW, maskH };
}
