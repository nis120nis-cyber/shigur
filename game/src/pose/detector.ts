// Camera + MediaPipe PoseLandmarker, all on the device. Model and WASM are served from our own origin.
import { FilesetResolver, PoseLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision';

export type CamError = 'denied' | 'notFound' | 'insecure' | 'unsupported' | 'busy' | 'unknown';
export interface PoseFrame { landmarks?: NormalizedLandmark[]; t: number; dt: number; fps: number; inferMs?: number }

const BASE = import.meta.env.BASE_URL + 'mediapipe/';

export async function openCamera(video: HTMLVideoElement): Promise<MediaStream> {
  if (!isSecureContext) throw err('insecure');
  if (!navigator.mediaDevices?.getUserMedia) throw err('unsupported');
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 360 }, frameRate: { ideal: 30 } },
      audio: false,
    });
    video.srcObject = stream;
    video.muted = true; video.playsInline = true;
    await video.play();
    return stream;
  } catch (e) {
    const n = (e as DOMException).name;
    throw err(n === 'NotAllowedError' || n === 'SecurityError' ? 'denied'
      : n === 'NotFoundError' || n === 'OverconstrainedError' ? 'notFound'
      : n === 'NotReadableError' ? 'busy' : 'unknown');
  }
}

function err(code: CamError) { return Object.assign(new Error(code), { code }); }

let landmarker: Promise<PoseLandmarker> | undefined;
export function loadPose(): Promise<PoseLandmarker> {
  landmarker ??= (async () => {
    const files = await FilesetResolver.forVisionTasks(BASE);
    const make = (delegate: 'GPU' | 'CPU') => PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: BASE + 'pose_landmarker_lite.task', delegate },
      runningMode: 'VIDEO', numPoses: 1,
      minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
    });
    try { return await make('GPU'); } catch { return await make('CPU'); }
  })();
  return landmarker;
}

/** Runs detection on every new camera frame, independent of the render loop. Returns a stop function. */
export function track(video: HTMLVideoElement, pose: PoseLandmarker, onFrame: (f: PoseFrame) => void): () => void {
  let stopped = false, last = performance.now(), fps = 0, lastVideoTime = -1, inferMs = 0;
  const tick = () => {
    if (stopped) return;
    const now = performance.now();
    if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
      lastVideoTime = video.currentTime;
      const t0 = performance.now();
      const res = pose.detectForVideo(video, now);
      inferMs = inferMs ? inferMs * 0.9 + (performance.now() - t0) * 0.1 : performance.now() - t0;
      const dt = (now - last) / 1000; last = now;
      fps = fps ? fps * 0.9 + (1 / Math.max(dt, 1e-3)) * 0.1 : 1 / Math.max(dt, 1e-3);
      onFrame({ landmarks: res.landmarks[0], t: now / 1000, dt, fps, inferMs });
    }
    schedule();
  };
  const v = video as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number };
  const schedule = () => (v.requestVideoFrameCallback ? v.requestVideoFrameCallback(tick) : requestAnimationFrame(tick));
  schedule();
  return () => { stopped = true; };
}

export function stopCamera(stream?: MediaStream) { stream?.getTracks().forEach(t => t.stop()); }

/** Pairs to draw a stick figure. */
export const BONES: [number, number][] = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28], [0, 11], [0, 12],
];
