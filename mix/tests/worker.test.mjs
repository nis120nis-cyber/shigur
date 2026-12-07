import w from '../.wrangler/w.mjs';
const calls = [];
const kv = new Map();
const env = {
  ASSETS: { fetch: () => new Response('asset') },
  REPLICATE_API_TOKEN: 'r8_test', DAILY_FREE: '2',
  QUOTA: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v) },
};
globalThis.fetch = async (url, init = {}) => {
  url = String(url); calls.push([init.method || 'GET', url, init.body]);
  if (url.endsWith('/files')) return Response.json({ urls: { get: 'https://api.replicate.com/v1/files/abc123' } });
  if (url.includes('/predictions') && init.method === 'POST') return Response.json({ id: 'p1abc23456789' });
  if (url.endsWith('/predictions/p1abc23456789')) return Response.json({ status: 'succeeded', output: 'https://replicate.delivery/x/out.mp4', logs: ' 10%| 1/10\n 90%|x 9/10' });
  if (url.endsWith('/predictions/evilevil1234')) return Response.json({ status: 'succeeded', output: 'https://evil.example/x.mp4' });
  if (url.startsWith('https://replicate.delivery/')) return new Response('MP4DATA', { headers: { 'content-type': 'video/mp4' } });
  return new Response('nf', { status: 404 });
};
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const req = (path, init) => w.fetch(new Request('http://x' + path, init), env);
let r = await req('/api/config'); ok((await r.json()).left === 2, 'config left 2');
const fd = new FormData(); fd.append('file', new File(['x'], 'a.mp4', { type: 'video/mp4' }));
r = await req('/api/files', { method: 'POST', body: fd }); ok((await r.json()).url.includes('/files/abc123'), 'upload');
const fd2 = new FormData(); fd2.append('file', new File(['x'], 'a.exe', { type: 'application/x-msdownload' }));
r = await req('/api/files', { method: 'POST', body: fd2 }); ok(r.status === 415, 'bad type refused');
const body = (o) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(o) });
r = await req('/api/mix', body({ motionUrl: 'https://evil.example/a', characterUrl: 'https://api.replicate.com/v1/files/b' })); ok(r.status === 400, 'foreign url refused');
const good = { motionUrl: 'https://api.replicate.com/v1/files/a', characterUrl: 'https://api.replicate.com/v1/files/b', background: 'photo', keepAudio: false, hd: true };
r = await req('/api/mix', body(good)); ok((await r.json()).id === 'p1abc23456789', 'start');
const sent = calls.find((c) => c[1].includes('/models/'));
ok(sent[1].endsWith('/models/wan-video/wan-2.2-animate-animation/predictions'), 'photo bg -> animation model');
const inp = JSON.parse(sent[2]).input; ok(inp.resolution === '720' && inp.merge_audio === false && inp.character_image.endsWith('/b'), 'model input');
r = await req('/api/mix', body({ ...good, background: 'video' })); ok(r.ok, 'second start');
ok(calls.filter((c) => c[1].includes('/models/'))[1][1].includes('animate-replace'), 'video bg -> replace model');
r = await req('/api/mix', body(good)); ok(r.status === 429, 'quota enforced');
r = await req('/api/mix/p1abc23456789'); const st = await r.json(); ok(st.status === 'done' && st.progress === 90, 'status + progress');
r = await req('/api/mix/p1abc23456789/video'); ok((await r.text()) === 'MP4DATA', 'video proxied');
r = await req('/api/mix/evilevil1234/video'); ok(r.status === 502, 'non-replicate output refused');
r = await req('/api/mix/..%2Fx'); ok(r.status === 400, 'bad id');
env.ACCESS_CODE = 'k'; r = await req('/api/mix', body(good)); ok(r.status === 403, 'access code required');
delete env.REPLICATE_API_TOKEN; r = await req('/api/files', { method: 'POST', body: fd }); ok(r.status === 503, 'demo without token');
