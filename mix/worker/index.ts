import { API, MixInput, modelFor, modelInput, progressFromLogs } from './model';

interface Env {
  ASSETS: Fetcher;
  QUOTA?: KVNamespace;
  DAILY_FREE?: string;
  REPLICATE_API_TOKEN?: string;
  ACCESS_CODE?: string;
}

const MAX_BYTES = 50 * 1024 * 1024;
const TYPES = /^(video\/(mp4|quicktime|webm)|image\/(jpeg|png|webp))$/;
const ID = /^[a-z0-9]{10,40}$/;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
const fail = (status: number, code: string) => json({ error: code }, status);

function rep(env: Env, path: string, init: RequestInit = {}) {
  return fetch(API + path, {
    ...init,
    headers: { authorization: `Bearer ${env.REPLICATE_API_TOKEN}`, ...(init.headers || {}) },
  });
}

// ---- daily quota per visitor -------------------------------------------
function quotaKey(req: Request) {
  const ip = req.headers.get('cf-connecting-ip') || 'local';
  return `q:${new Date().toISOString().slice(0, 10)}:${ip}`;
}
const limit = (env: Env) => Math.max(0, Number(env.DAILY_FREE ?? 5) || 0);
async function used(env: Env, req: Request) {
  if (!env.QUOTA) return 0;
  return Number((await env.QUOTA.get(quotaKey(req))) || 0);
}
async function spend(env: Env, req: Request) {
  if (!env.QUOTA) return;
  const n = (await used(env, req)) + 1;
  await env.QUOTA.put(quotaKey(req), String(n), { expirationTtl: 60 * 60 * 48 });
}

function codeOk(env: Env, req: Request) {
  return !env.ACCESS_CODE || req.headers.get('x-access-code') === env.ACCESS_CODE;
}

// ---- routes ------------------------------------------------------------
async function config(env: Env, req: Request) {
  return json({
    live: !!env.REPLICATE_API_TOKEN,
    dailyFree: limit(env),
    left: Math.max(0, limit(env) - (await used(env, req))),
    needsCode: !!env.ACCESS_CODE,
  });
}

async function upload(env: Env, req: Request) {
  if (!codeOk(env, req)) return fail(403, 'code');
  const len = Number(req.headers.get('content-length') || 0);
  if (len > MAX_BYTES + 64 * 1024) return fail(413, 'too_big');
  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) return fail(400, 'no_file');
  if (file.size > MAX_BYTES) return fail(413, 'too_big');
  if (!TYPES.test(file.type)) return fail(415, 'bad_type');

  const out = new FormData();
  out.append('content', file, file.name || 'upload');
  const r = await rep(env, '/files', { method: 'POST', body: out });
  if (!r.ok) return fail(502, 'provider');
  const f = (await r.json()) as { urls?: { get?: string } };
  if (!f.urls?.get) return fail(502, 'provider');
  return json({ url: f.urls.get });
}

async function start(env: Env, req: Request) {
  if (!codeOk(env, req)) return fail(403, 'code');
  const b = (await req.json().catch(() => null)) as Partial<MixInput> | null;
  const isFile = (u: unknown) => typeof u === 'string' && u.startsWith(API + '/files/');
  if (!b || !isFile(b.motionUrl) || !isFile(b.characterUrl)) return fail(400, 'bad_input');
  if ((await used(env, req)) >= limit(env)) return fail(429, 'quota');

  const input: MixInput = {
    motionUrl: b.motionUrl!,
    characterUrl: b.characterUrl!,
    background: b.background === 'photo' ? 'photo' : 'video',
    keepAudio: b.keepAudio !== false,
    hd: !!b.hd,
  };
  const r = await rep(env, `/models/${modelFor(input.background)}/predictions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ input: modelInput(input) }),
  });
  if (!r.ok) return fail(502, 'provider');
  const p = (await r.json()) as { id: string };
  await spend(env, req);
  return json({ id: p.id });
}

interface Prediction {
  status: 'starting' | 'processing' | 'succeeded' | 'failed' | 'canceled';
  output?: string | string[] | null;
  error?: string | null;
  logs?: string | null;
}
async function prediction(env: Env, id: string) {
  const r = await rep(env, `/predictions/${id}`);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('provider');
  return (await r.json()) as Prediction;
}
const outputUrl = (p: Prediction) => (Array.isArray(p.output) ? p.output[0] : p.output) || null;

async function status(env: Env, id: string) {
  const p = await prediction(env, id);
  if (!p) return fail(404, 'not_found');
  const status =
    p.status === 'succeeded' ? 'done' : p.status === 'failed' || p.status === 'canceled' ? 'failed' : p.status === 'starting' ? 'queued' : 'processing';
  return json({ status, progress: progressFromLogs(p.logs), error: p.error ? 'model' : null });
}

async function video(env: Env, id: string) {
  const p = await prediction(env, id);
  const url = p && p.status === 'succeeded' ? outputUrl(p) : null;
  if (!url) return fail(404, 'not_found');
  const u = new URL(url);
  if (u.protocol !== 'https:' || !(u.hostname === 'replicate.delivery' || u.hostname.endsWith('.replicate.delivery'))) {
    return fail(502, 'provider');
  }
  const r = await fetch(u.toString());
  if (!r.ok || !r.body) return fail(410, 'expired');
  return new Response(r.body, {
    headers: { 'content-type': r.headers.get('content-type') || 'video/mp4', 'cache-control': 'private, max-age=3600' },
  });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(req.url);
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try {
      if (pathname === '/api/config' && req.method === 'GET') return await config(env, req);
      if (!env.REPLICATE_API_TOKEN) return fail(503, 'demo');
      if (pathname === '/api/files' && req.method === 'POST') return await upload(env, req);
      if (pathname === '/api/mix' && req.method === 'POST') return await start(env, req);
      const m = pathname.match(/^\/api\/mix\/([^/]+)(\/video)?$/);
      if (m && req.method === 'GET') {
        if (!ID.test(m[1])) return fail(400, 'bad_id');
        return m[2] ? await video(env, m[1]) : await status(env, m[1]);
      }
      return fail(404, 'not_found');
    } catch {
      return fail(502, 'provider');
    }
  },
};
