// חדרי משחק: כל אחד מהטלפון שלו. לכל חדר אובייקט אחד שמחזיק את המצב ומדבר עם כולם ב-WebSocket.
// השרת שולח לכל שחקן רק מה שמותר לו לדעת: המילה והתפקידים של אחרים לא יוצאים מכאן לפני החשיפה.
import { DurableObject } from 'cloudflare:workers';
import { CATS, buildPool } from '../public/words.js';

const MAX = 15, MIN = 3, IDLE = 3 * 3600e3, GONE = 25e3, POLL = 9e3;
const rnd = n => crypto.getRandomValues(new Uint32Array(1))[0] % n;
const pick = a => a[rnd(a.length)];
const clean = (v, max) => [...(typeof v === 'string' ? v : '').normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/g, ' ').trim()].slice(0, max).join('');
const norm = v => clean(v, 60).replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
const same = (a, b) => { const x = norm(a), y = norm(b); return !!x && (x === y || x === 'ה' + y || y === 'ה' + x); };
const one = (v, list, d) => list.includes(v) ? v : d;
const IDS = [...CATS.map(c => c.id), 'own'];
const settings = o => {
  o = o && typeof o === 'object' ? o : {};
  const cats = Array.isArray(o.cats) ? IDS.filter(c => o.cats.includes(c)) : [];
  return {
    cats: cats.length ? cats : ['food', 'animals', 'local', 'home'], own: typeof o.own === 'string' ? o.own.slice(0, 5000) : '',
    level: one(o.level, ['easy', 'hard', 'mix'], 'hard'), hint: one(o.hint, ['off', 'cat', 'word'], 'word'),
    chaos: one(o.chaos, ['off', 'maybe', 'on'], 'off'), spies: one(o.spies, [1, 2, 3, 4], 1), turn: one(o.turn, [0, 30, 60, 120], 60),
  };
};

const sameSite = (req, url) => req.headers.get('origin') === url.origin;
const room = (env, code) => env.ROOMS.get(env.ROOMS.idFromName(code));
const allowed = async (req, env) => (await env.API_LIMIT.limit({ key: 'room:' + (req.headers.get('cf-connecting-ip') || 'local') })).success;

export async function openRoom(req, env, url) {
  if (req.method !== 'POST' || !sameSite(req, url)) return Response.json({ error: 'בקשה לא תקינה' }, { status: 403 });
  if (!await allowed(req, env)) return Response.json({ error: 'יותר מדי ניסיונות. חכו דקה ונסו שוב' }, { status: 429 });
  for (let i = 0; i < 8; i++) {
    const code = String(10000 + rnd(90000));
    if (await room(env, code).create(code)) return Response.json({ code }, { headers: { 'cache-control': 'no-store' } });
  }
  return Response.json({ error: 'לא הצלחנו לפתוח חדר. נסו שוב' }, { status: 503 });
}
export async function enterRoom(req, env, url) {
  const code = url.pathname.slice(4);
  if (req.method === 'POST') return poll(req, env, url, code);
  if (!/^\d{5}$/.test(code) || req.headers.get('upgrade') !== 'websocket' || !sameSite(req, url)) return new Response('בקשה לא תקינה', { status: 400 });
  // מי שכבר בחדר תמיד יכול לחזור. ההגבלה חוסמת רק ניחוש של קודים.
  const h = new Headers(req.headers); h.set('x-limited', await allowed(req, env) ? '0' : '1');
  return room(env, code).fetch(new Request(req, { headers: h }));
}

// גיבוי לרשתות שחוסמות WebSocket: הטלפון שואל כל שתי שניות מה חדש, ושולח פעולות באותה בקשה
async function poll(req, env, url, code) {
  const out = (o, status = 200) => Response.json(o, { status, headers: { 'cache-control': 'no-store' } });
  if (!/^\d{5}$/.test(code) || !sameSite(req, url)) return out({ err: 'gone' }, 400);
  const raw = await req.text(); if (raw.length > 12000) return out({ err: 'busy' }, 413);
  let b; try { b = JSON.parse(raw); } catch { return out({ err: 'busy' }, 400); }
  const r = room(env, code); let v = await r.poll(b, false);
  if (v.err === 'new') v = await allowed(req, env) ? await r.poll(b, true) : { err: 'busy' };
  return out(v);
}

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.rate = new WeakMap();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => { this.s = await ctx.storage.get('s') ?? null; });
  }
  async create(code) {
    if (this.s) return false;
    this.s = { code, nid: 0, host: null, players: [], set: settings(), used: {}, no: 0, phase: 'lobby', r: null, note: '', last: Date.now() };
    await this.commit();
    return true;
  }
  async fetch(req) {
    const { 0: client, 1: ws } = new WebSocketPair();
    this.ctx.acceptWebSocket(ws);
    ws.serializeAttachment({ id: null, limited: req.headers.get('x-limited') === '1' });
    return new Response(null, { status: 101, webSocket: client });
  }

  // ---------- עזרים ----------
  p(id) { return this.s.players.find(p => p.id === id); }
  gone(p) { return !!p.off && Date.now() - p.off >= GONE; }
  inRound() { return this.s.r ? this.s.players.filter(p => this.s.r.ids.includes(p.id)) : []; }
  waiting(done) { return this.inRound().filter(p => !this.gone(p) && !done.includes(p.id)); }
  send(ws, o) { try { ws.send(JSON.stringify(o)); } catch {} }
  drop(ws, err) { this.send(ws, { err }); ws.serializeAttachment({ id: null, dead: true }); try { ws.close(4000, err); } catch {} }
  sockets(id) { return this.ctx.getWebSockets().filter(w => w.deserializeAttachment()?.id === id); }
  fixHost() {
    const h = this.p(this.s.host);
    if (!h || this.gone(h)) this.s.host = (this.s.players.find(p => !p.off) ?? h ?? this.s.players[0])?.id ?? null;
  }
  // כשמי שמנהל את החדר הוא השתול, אדם אחר מחליט אם הניחוש נכון
  judge() {
    const ok = this.inRound().filter(p => !this.s.r.spies.includes(p.id));
    return (ok.find(p => p.id === this.s.host) ?? ok.find(p => !p.off) ?? this.p(this.s.host))?.id;
  }

  async commit() {
    const s = this.s; if (!s) return;
    this.fixHost();
    await this.ctx.storage.put('s', s);
    for (const w of this.ctx.getWebSockets()) { const id = w.deserializeAttachment()?.id; if (id != null && this.p(id)) this.send(w, this.view(id)); }
    const t = [s.last + IDLE];
    if (s.phase === 'play' && s.r.end) t.push(s.r.end);
    for (const p of s.players) if (p.poll && !p.off) t.push(p.poll + POLL + 50);
    for (const p of s.players) if (p.off && !this.gone(p)) t.push(p.off + GONE + 50);
    await this.ctx.storage.setAlarm(Math.max(Date.now() + 20, Math.min(...t)));
  }
  view(id) {
    const s = this.s, r = s.r, spy = r?.spies.includes(id), playing = !!r?.ids.includes(id), ph = s.phase;
    const v = { code: s.code, phase: ph, no: s.no, me: id, host: s.host, note: s.note, now: Date.now(), set: s.set, playing,
      players: s.players.map(p => ({ id: p.id, name: p.name, off: !!p.off, score: p.score, in: !!r?.ids.includes(p.id) })) };
    if (id !== s.host) v.set = { ...s.set, own: '' };
    if (!r) return v;
    const h = s.set.hint, R = v.r = { n: r.n };
    if (playing) R.card = spy ? { spy: true, top: h === 'off' ? 'התפקיד שלך' : 'קטגוריה: ' + r.cat, foot: h === 'word' ? 'רמז: ' + r.hint : 'מקשיבים ומאלתרים' }
      : { word: r.word, top: 'קטגוריה: ' + r.cat, foot: 'זו המילה הסודית' };
    if (ph === 'deal') { R.ready = r.ready; R.wait = this.waiting(r.ready).map(p => p.id); }
    if (ph === 'play') Object.assign(R, { order: r.order, t: r.t, lap: r.lap, done: r.done, left: r.left, total: r.total, end: r.end });
    if (ph === 'vote') Object.assign(R, { cands: r.cands, runoff: r.runoff, mine: r.votes[id] ?? null, wait: this.waiting(Object.keys(r.votes).map(Number)).map(p => p.id) });
    if (['guess', 'judge', 'result'].includes(ph)) Object.assign(R, { spies: r.spies, sus: r.sus, votes: r.votes });
    if (ph === 'judge') Object.assign(R, { word: r.word, guess: r.guess, judge: this.judge() });
    if (ph === 'result') Object.assign(R, { word: r.word, guess: r.guess, out: r.out, tie: r.tie, pts: r.pts });
    return v;
  }

  // ---------- מהלך הסיבוב ----------
  start() {
    const s = this.s, ids = s.players.filter(p => !this.gone(p)).map(p => p.id);
    if (ids.length < MIN) { s.note = `צריך לפחות ${MIN} שחקנים מחוברים.`; return; }
    const all = buildPool(s.set); if (!all.length) { s.note = 'אין מילים בקטגוריות שנבחרו.'; return; }
    let left = all.filter(w => !s.used[w[0]]);
    if (!left.length) { s.used = {}; left = all; }
    const [word, hint, cat] = pick(left); s.used[word] = 1;
    const n = Math.max(1, Math.min(s.set.spies, Math.floor((ids.length - 1) / 2))), bag = [...ids], spies = [];
    while (spies.length < n) spies.push(bag.splice(rnd(bag.length), 1)[0]);
    const chaos = s.set.chaos === 'on' || s.set.chaos === 'maybe' && rnd(6) === 0, k = rnd(ids.length);
    s.no++; s.note = ''; s.phase = 'deal';
    s.r = { word, hint, cat, chaos, n, ids, spies: chaos ? [...ids] : spies, ready: [], order: [...ids.slice(k), ...ids.slice(0, k)],
      t: 0, lap: 1, done: false, total: s.set.turn * 1000, left: 0, end: 0, votes: {}, cands: null, runoff: false, sus: [], pts: {} };
  }
  turn(i) { const r = this.s.r; r.t = i; r.done = false; r.left = r.total; r.end = r.total ? Date.now() + r.total : 0; }
  next() { const r = this.s.r; if (r.done) { r.lap++; this.turn(0); } else if (r.t < r.order.length - 1) this.turn(r.t + 1); else { r.done = true; r.end = 0; } }
  toVote() { const s = this.s, r = s.r; s.phase = 'vote'; r.end = 0; r.votes = {}; r.cands = [...r.ids]; r.runoff = false; }
  tally() {
    const s = this.s, r = s.r, c = {};
    for (const v of Object.values(r.votes)) for (const i of v) c[i] = (c[i] || 0) + 1;
    const ranked = r.cands.filter(i => c[i]).sort((a, b) => c[b] - c[a]), cut = c[ranked[r.n - 1]] ?? 0;
    let sus = ranked.filter(i => c[i] >= cut);
    if (sus.length > r.n) {
      if (!r.runoff) { r.runoff = true; r.cands = sus; r.votes = {}; return; }
      r.tie = true; sus = ranked.filter(i => c[i] > cut);
    }
    r.sus = sus;
    if (r.chaos) return this.finish('chaos');
    if (r.spies.every(i => sus.includes(i))) { s.phase = 'guess'; return; }
    this.finish('free', r.spies.filter(i => !sus.includes(i)), 2);
  }
  finish(out, ids = [], n = 0) {
    const s = this.s; s.r.out = out; s.r.pts = {}; s.phase = 'result';
    for (const i of ids) { const p = this.p(i); if (p) { p.score += n; s.r.pts[i] = n; } }
  }
  settle(ok) { const r = this.s.r; ok ? this.finish('guess', r.spies, 1) : this.finish('caught', r.ids.filter(i => !r.spies.includes(i)), 1); }
  // ממשיכים לבד כשכל מי שמחובר סיים את חלקו
  check() {
    const s = this.s, r = s.r; if (!r || !this.inRound().some(p => !this.gone(p))) return;
    if (s.phase === 'deal' && r.ready.length && !this.waiting(r.ready).length) { s.phase = 'play'; this.turn(0); }
    if (s.phase === 'vote' && Object.keys(r.votes).length && !this.waiting(Object.keys(r.votes).map(Number)).length) this.tally();
  }
  remove(id) {
    const s = this.s, r = s.r; s.players = s.players.filter(p => p.id !== id);
    if (s.host === id) s.host = null;
    if (!r?.ids.includes(id)) return;
    if (s.phase === 'result') { r.ids = r.ids.filter(i => i !== id); r.spies = r.spies.filter(i => i !== id); r.sus = r.sus.filter(i => i !== id); return; }
    if (r.spies.includes(id) && !r.chaos || r.ids.length - 1 < MIN) { s.phase = 'lobby'; s.r = null; s.note = 'מישהו יצא באמצע, אז הסיבוב נעצר.'; return; }
    const at = r.order.indexOf(id), last = r.t === r.order.length - 1;
    for (const k of ['ids', 'spies', 'ready', 'order', 'cands']) if (r[k]) r[k] = r[k].filter(i => i !== id);
    delete r.votes[id]; for (const k in r.votes) if (r.votes[k].includes(id)) delete r.votes[k];
    if (s.phase === 'vote' && r.cands.length < 2) { r.cands = [...r.ids]; r.votes = {}; }
    if (at < r.t) r.t--;
    else if (at === r.t && s.phase === 'play' && !r.done) { if (last) { r.t = r.order.length - 1; r.done = true; r.end = 0; } else this.turn(r.t); }
    else if (r.t >= r.order.length) r.t = r.order.length - 1;
  }

  // ---------- הודעות ----------
  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > 12000) return;
    const now = Date.now(), q = this.rate.get(ws) ?? { n: 0, at: now };
    if (now - q.at > 5000) { q.n = 0; q.at = now; }
    this.rate.set(ws, q); if (++q.n > 60) return this.drop(ws, 'busy');
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    const a = ws.deserializeAttachment(); if (a?.dead) return;
    if (!this.s) return this.drop(ws, 'gone');
    const s = this.s;
    if (m.t === 'hi') {
      if (typeof m.pid !== 'string' || !/^[a-f0-9]{32}$/.test(m.pid) || a.id != null) return;
      const p = this.enter(m, !a.limited); if (p.err) return this.drop(ws, p.err);
      p.poll = 0;
      p.off = 0; ws.serializeAttachment({ id: p.id }); s.last = now;
      return this.commit();
    }
    const me = a?.id != null && this.p(a.id); if (!me) return;
    await this.act(me, m);
  }
  enter(m, ok) {
    const s = this.s, p = s.players.find(x => x.pid === m.pid);
    if (p) { for (const w of this.sockets(p.id)) this.drop(w, 'other'); return p; }
    if (!ok) return { err: 'busy' };
    if (s.players.length >= MAX) return { err: 'full' };
    const name = clean(m.name, 18); if (!name) return { err: 'name' };
    const q = { id: s.nid++, pid: m.pid, name, score: 0, off: 0, poll: 0 };
    s.players.push(q); s.note = ''; return q;
  }
  async poll(b, ok) {
    const s = this.s; if (!s) return { err: ok ? 'gone' : 'new' };
    if (!b || typeof b.pid !== 'string' || !/^[a-f0-9]{32}$/.test(b.pid)) return { err: 'name' };
    let p = s.players.find(x => x.pid === b.pid);
    if (!p && b.in) return { err: 'kicked' };
    if (!p && !ok) return { err: 'new' };
    const fresh = !p || p.off || !p.poll;
    if (fresh) { p = this.enter(b, true); if (p.err) return p; p.off = 0; s.last = Date.now(); }
    p.poll = Date.now();
    if (fresh) await this.commit();
    if (b.m && typeof b.m === 'object') { await this.act(p, b.m); if (!this.s) return { err: 'gone' }; if (!this.p(p.id)) return { err: 'left' }; }
    return this.view(p.id);
  }
  async act(me, m) {
    const s = this.s, now = Date.now(), r = s.r, ph = s.phase, host = s.host === me.id, playing = !!r?.ids.includes(me.id);
    const act = {
      set: () => host && (s.set = settings(m.set), s.note = '', 1),
      start: () => host && (ph === 'lobby' || ph === 'result') && (this.start(), 1),
      lobby: () => host && ph !== 'lobby' && (s.phase = 'lobby', s.r = null, s.note = '', 1),
      ready: () => ph === 'deal' && playing && !r.ready.includes(me.id) && r.ready.push(me.id),
      go: () => host && ph === 'deal' && (s.phase = 'play', this.turn(0), 1),
      next: () => ph === 'play' && m.at === r.t + ':' + r.lap + ':' + +r.done && (host || !r.done && r.order[r.t] === me.id) && (this.next(), 1),
      pause: () => { if (!host || ph !== 'play' || !r.total || r.done) return; if (r.end) { r.left = Math.max(1000, r.end - now); r.end = 0; } else r.end = now + r.left; return 1; },
      tovote: () => host && ph === 'play' && (this.toVote(), 1),
      vote: () => {
        if (ph !== 'vote' || !playing || !Array.isArray(m.ids)) return;
        const opts = r.cands.filter(i => i !== me.id), ids = [...new Set(m.ids)];
        if (ids.length !== Math.min(r.n, opts.length) || !ids.every(i => opts.includes(i))) return;
        r.votes[me.id] = ids; return 1;
      },
      close: () => host && ph === 'vote' && Object.keys(r.votes).length && (this.tally(), 1),
      guess: () => {
        if (ph !== 'guess' || !(host && m.skip || r.spies.includes(me.id))) return;
        const g = m.skip ? '' : clean(m.g, 40); if (!g && !m.skip) return;
        r.guess = g; if (!g) this.settle(false); else if (same(g, r.word)) this.settle(true); else s.phase = 'judge';
        return 1;
      },
      judge: () => ph === 'judge' && me.id === this.judge() && (this.settle(m.ok === true), 1),
      kick: () => { const k = this.p(m.id); if (!host || !k || k === me) return; for (const w of this.sockets(k.id)) this.drop(w, 'kicked'); this.remove(k.id); return 1; },
      leave: () => { for (const w of this.sockets(me.id)) this.drop(w, 'left'); this.remove(me.id); return 1; },
      zero: () => host && (s.players.forEach(p => p.score = 0), r && (r.pts = {}), 1),
    };
    if (!Object.hasOwn(act, m.t) || !act[m.t]()) return;
    s.last = now; this.check(); await this.commit();
  }
  async webSocketClose(ws) { await this.closed(ws); }
  async webSocketError(ws) { await this.closed(ws); }
  async closed(ws) {
    const id = ws.deserializeAttachment()?.id, p = id != null && this.s && this.p(id);
    try { ws.close(); } catch {}
    if (!p || this.sockets(id).some(w => w !== ws)) return;
    ws.serializeAttachment({ id: null, dead: true });
    p.off = Date.now(); await this.commit();
  }
  async alarm() {
    const s = this.s, now = Date.now(); if (!s) return;
    if (now >= s.last + IDLE - 1000) {
      for (const w of this.ctx.getWebSockets()) this.drop(w, 'gone');
      this.s = null; await this.ctx.storage.deleteAlarm(); await this.ctx.storage.deleteAll(); return;
    }
    for (const p of s.players) if (p.poll && !p.off && now - p.poll >= POLL) { p.off = now; p.poll = 0; }
    if (s.phase === 'play' && s.r.end && now >= s.r.end - 30) this.next();
    this.check(); await this.commit();
  }
}
