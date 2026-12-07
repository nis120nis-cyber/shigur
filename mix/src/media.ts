// Read a picked file: check it, make a thumbnail, measure a clip.
import { closeVideo, openVideo, seekTo } from './videoload';

export const MAX_BYTES = 200 * 1024 * 1024;
export const MAX_CLIP_S = 30;

export class MediaError extends Error {}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((ok, no) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => no(new MediaError('photo_unreadable'));
    i.src = url;
  });
}
function snap(src: CanvasImageSource, w: number, h: number): Promise<Blob> {
  if (!w || !h) { w = 270; h = 480; }
  const scale = Math.min(1, 480 / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * scale);
  c.height = Math.round(h * scale);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#2a2633';
  ctx.fillRect(0, 0, c.width, c.height);
  try {
    ctx.drawImage(src, 0, 0, c.width, c.height);
  } catch {
    /* no frame yet: a plain tile will do */
  }
  // A missing thumbnail is never a reason to refuse the file.
  return new Promise((ok) => c.toBlob((b) => ok(b ?? new Blob([], { type: 'image/jpeg' })), 'image/jpeg', 0.8));
}

export async function readClip(file: File) {
  if (file.type && !/^video\/(mp4|quicktime|webm|x-m4v)$/.test(file.type)) throw new MediaError('type');
  if (file.size > MAX_BYTES) throw new MediaError('size');
  const v = await openVideo(file, () => new MediaError('clip_unreadable'));
  try {
    const durationS = v.duration;
    if (!isFinite(durationS) || durationS > MAX_CLIP_S + 0.5) throw new MediaError('long');
    await seekTo(v, Math.min(0.5, durationS / 2), 3000);
    return { durationS, thumb: await snap(v, v.videoWidth, v.videoHeight) };
  } finally {
    closeVideo(v);
  }
}

export async function readPhoto(file: File) {
  if (file.type && !/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type)) throw new MediaError('type');
  if (file.size > MAX_BYTES) throw new MediaError('size');
  const url = URL.createObjectURL(file);
  try {
    const i = await loadImage(url);
    return { thumb: await snap(i, i.naturalWidth, i.naturalHeight) };
  } finally {
    URL.revokeObjectURL(url);
  }
}
