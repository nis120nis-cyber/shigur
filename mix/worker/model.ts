// The model provider, in one place. Replicate's official HTTP API with
// Wan 2.2 Animate. Input names follow the public model pages; check them
// against https://replicate.com/wan-video/wan-2.2-animate-replace/api
// if the provider changes them.

export const API = 'https://api.replicate.com/v1';

export interface MixInput {
  motionUrl: string;     // the clip whose movement we copy
  characterUrl: string;  // the photo of who should move
  background: 'video' | 'photo';
  keepAudio: boolean;
  hd: boolean;
}

export function modelFor(background: MixInput['background']): string {
  // replace: the character goes into the clip, background stays from the clip.
  // animation: the photo itself comes alive, with the photo's background.
  return background === 'video'
    ? 'wan-video/wan-2.2-animate-replace'
    : 'wan-video/wan-2.2-animate-animation';
}

export function modelInput(i: MixInput): Record<string, unknown> {
  return {
    video: i.motionUrl,
    character_image: i.characterUrl,
    resolution: i.hd ? '720' : '480',
    merge_audio: i.keepAudio,
    go_fast: true,
  };
}

// Replicate writes tqdm bars to the logs: "  45%|████      | 9/20".
export function progressFromLogs(logs: string | null | undefined): number | null {
  if (!logs) return null;
  const all = [...logs.matchAll(/(\d{1,3})%\|/g)];
  if (!all.length) return null;
  return Math.min(100, Number(all[all.length - 1][1]));
}
