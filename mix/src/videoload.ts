// Open a video so that frames can be read from it, on every browser.
// iPhone Safari ignores preload and never sends 'loadeddata' for a video that is
// not playing, so: wait for metadata, then seek once (that decodes a frame), and if
// even that does not come, play it muted for a moment.

const wait = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

function once(v: HTMLVideoElement, ev: string, ms: number): Promise<boolean> {
  return new Promise((ok) => {
    const done = (r: boolean) => { clearTimeout(t); v.removeEventListener(ev, yes); ok(r); };
    const yes = () => done(true);
    const t = setTimeout(() => done(false), ms);
    v.addEventListener(ev, yes, { once: true });
  });
}

/** Seek and wait until the frame is there (or give up after ms). */
export async function seekTo(v: HTMLVideoElement, t: number, ms = 4000) {
  if (Math.abs(v.currentTime - t) < 1e-4 && v.readyState >= 2) return true;
  const p = once(v, 'seeked', ms);
  v.currentTime = t;
  return p;
}

export async function openVideo(src: Blob | string, onError: () => Error): Promise<HTMLVideoElement> {
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.setAttribute('playsinline', '');
  v.setAttribute('muted', '');
  v.preload = 'auto';
  // Kept in the page but out of sight: some phones only decode videos that are in the document.
  v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none;z-index:-1';
  document.body.appendChild(v);
  const failed = new Promise<never>((_, no) => (v.onerror = () => no(onError())));
  failed.catch(() => {});
  v.src = typeof src === 'string' ? src : URL.createObjectURL(src);
  v.load();
  try {
    const meta = v.readyState >= 1 || (await Promise.race([once(v, 'loadedmetadata', 15000), failed]));
    if (!meta) throw onError();
    if (v.readyState < 2) {
      const ok = await Promise.race([seekTo(v, Math.min(0.05, v.duration / 2 || 0), 4000), failed]);
      if (!ok || v.readyState < 2) {
        await v.play().catch(() => {});
        await Promise.race([once(v, 'timeupdate', 3000), wait(3000)]);
        v.pause();
      }
    }
    // Enough to go on: its size and length are known. A frame that is not decoded yet
    // comes with the first seek or play later.
    if (!v.videoWidth || !isFinite(v.duration)) throw onError();
    return v;
  } catch (e) {
    closeVideo(v);
    throw e;
  }
}

export function closeVideo(v: HTMLVideoElement) {
  v.pause();
  if (v.src.startsWith('blob:')) URL.revokeObjectURL(v.src);
  v.removeAttribute('src');
  v.load();
  v.remove();
}
