// The server, or a demo stand-in with the same functions when there is no
// model key on the Worker. Screens only talk to this file.

export interface Config {
  live: boolean;
  dailyFree: number;
  left: number;
  needsCode: boolean;
}
export interface Remote {
  status: 'queued' | 'processing' | 'done' | 'failed';
  progress: number | null;
  error: string | null;
}
export class ApiError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

const CODE_KEY = 'mix.code';
export const accessCode = {
  get: () => localStorage.getItem(CODE_KEY) || '',
  set: (v: string) => localStorage.setItem(CODE_KEY, v.trim()),
};

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(path, {
    ...init,
    headers: { 'x-access-code': accessCode.get(), ...(init.headers || {}) },
  }).catch(() => {
    throw new ApiError('network');
  });
  if (!r.ok) {
    const b = (await r.json().catch(() => ({}))) as { error?: string };
    throw new ApiError(b.error || `http_${r.status}`);
  }
  return r.json() as Promise<T>;
}

const DEMO: Config = { live: false, dailyFree: 5, left: 5, needsCode: false };
export async function getConfig(): Promise<Config> {
  try {
    return await call<Config>('/api/config');
  } catch {
    return DEMO; // static hosting / no Worker: demo
  }
}

export async function upload(blob: Blob, name: string): Promise<string> {
  const f = new FormData();
  f.append('file', blob, name);
  return (await call<{ url: string }>('/api/files', { method: 'POST', body: f })).url;
}

export async function startMix(input: {
  motionUrl: string;
  characterUrl: string;
  background: 'video' | 'photo';
  keepAudio: boolean;
  hd: boolean;
}): Promise<string> {
  const r = await call<{ id: string }>('/api/mix', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
  return r.id;
}

export const getMix = (id: string) => call<Remote>(`/api/mix/${id}`);

export async function getVideo(id: string): Promise<Blob> {
  const r = await fetch(`/api/mix/${id}/video`).catch(() => null);
  if (!r || !r.ok) throw new ApiError(r?.status === 410 ? 'expired' : 'download');
  return r.blob();
}

// ---- demo ---------------------------------------------------------------
const DEMO_MS = 9000;
export function demoStatus(startedAt: number): Remote {
  const p = Math.min(100, Math.round(((Date.now() - startedAt) / DEMO_MS) * 100));
  return { status: p >= 100 ? 'done' : p < 8 ? 'queued' : 'processing', progress: p, error: null };
}
