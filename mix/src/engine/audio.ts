// iPhone Safari starts sound only from a tap. The Create (and Try again) tap calls
// unlockAudio(); the job, which runs later, uses that same unlocked context.

let ctx: AudioContext | null = null;

export function unlockAudio() {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});
    // A silent blip, played inside the tap, is what really unlocks it on iOS.
    const src = ctx.createBufferSource();
    src.buffer = ctx.createBuffer(1, 1, 22050);
    src.connect(ctx.destination);
    src.start(0);
  } catch {
    /* no sound then */
  }
}

/** Never waits forever: a promise, or null after ms. */
export function within<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([p, new Promise<null>((ok) => setTimeout(() => ok(null), ms))]);
}

/** The unlocked context, or null if this browser will not give us sound now. */
export async function audioContext(): Promise<AudioContext | null> {
  if (!ctx) unlockAudio();
  if (!ctx) return null;
  if (ctx.state !== 'running') await within(ctx.resume().catch(() => {}), 1500);
  return ctx.state === 'running' ? ctx : null;
}
