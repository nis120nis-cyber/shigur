// Read a picked file: check it, make a thumbnail, measure a clip.

export const MAX_BYTES = 50 * 1024 * 1024;
export const MAX_CLIP_S = 30;

export class MediaError extends Error {}

function loadVideo(url: string): Promise<HTMLVideoElement> {
  return new Promise((ok, no) => {
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.onloadeddata = () => ok(v);
    v.onerror = () => no(new MediaError('unreadable'));
    v.src = url;
  });
}
function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((ok, no) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => no(new MediaError('unreadable'));
    i.src = url;
  });
}
function snap(src: CanvasImageSource, w: number, h: number): Promise<Blob> {
  const scale = Math.min(1, 480 / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * scale);
  c.height = Math.round(h * scale);
  c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new MediaError('unreadable'))), 'image/jpeg', 0.8));
}

export async function readClip(file: File) {
  if (!/^video\/(mp4|quicktime|webm)$/.test(file.type)) throw new MediaError('type');
  if (file.size > MAX_BYTES) throw new MediaError('size');
  const url = URL.createObjectURL(file);
  try {
    const v = await loadVideo(url);
    const durationS = v.duration;
    if (!isFinite(durationS) || durationS > MAX_CLIP_S + 0.5) throw new MediaError('long');
    await new Promise<void>((ok) => {
      v.onseeked = () => ok();
      v.currentTime = Math.min(0.5, durationS / 2);
    });
    return { durationS, thumb: await snap(v, v.videoWidth, v.videoHeight) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function readPhoto(file: File) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new MediaError('type');
  if (file.size > MAX_BYTES) throw new MediaError('size');
  const url = URL.createObjectURL(file);
  try {
    const i = await loadImage(url);
    return { thumb: await snap(i, i.naturalWidth, i.naturalHeight) };
  } finally {
    URL.revokeObjectURL(url);
  }
}
