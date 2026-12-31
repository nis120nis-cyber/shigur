import { openRoom, enterRoom } from './rooms.js';
export { Room } from './rooms.js';
// API לקבוצות. בלי חשבונות: כל מכשיר מחזיק מזהה סודי אקראי, ובשרת נשמר רק גיבוב שלו.
const START = Date.UTC(2026, 11, 17), POINTS = new Set([0, 10, 15, 20, 30, 60, 85, 100]);
const MAX_MEMBERS = 60, MAX_GROUPS = 10;
const today = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date()).map(x => [x.type, +x.value]));
  return Math.round((Date.UTC(p.year, p.month - 1, p.day) - START) / 864e5) + 1;
};
class Bad extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
const text = (v, max, what) => {
  const s = typeof v === 'string' ? v.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/g, ' ').trim() : '';
  if (!s) throw new Bad(`חסר ${what}`);
  return [...s].slice(0, max).join('');
};
const codeOf = v => { const c = String(v ?? '').replace(/\D/g, ''); if (c.length !== 8) throw new Bad('קוד קבוצה הוא 8 ספרות'); return c; };
const hash = async v => {
  if (typeof v !== 'string' || !/^[a-f0-9]{32}$/.test(v)) throw new Bad('מזהה לא תקין');
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)))].map(b => b.toString(16).padStart(2, '0')).join('');
};

let ready;
const setup = db => ready ??= db.batch([
  db.prepare('CREATE TABLE IF NOT EXISTS groups (code TEXT PRIMARY KEY, name TEXT NOT NULL, created INTEGER NOT NULL)'),
  db.prepare('CREATE TABLE IF NOT EXISTS members (code TEXT NOT NULL, pid TEXT NOT NULL, name TEXT NOT NULL, joined INTEGER NOT NULL, PRIMARY KEY (code, pid))'),
  db.prepare('CREATE INDEX IF NOT EXISTS members_pid ON members (pid)'),
  db.prepare('CREATE TABLE IF NOT EXISTS scores (pid TEXT NOT NULL, day INTEGER NOT NULL, total INTEGER NOT NULL, PRIMARY KEY (pid, day))'),
]).catch(e => { ready = null; throw e; });

const addMember = async (db, code, pid, name) => {
  const mine = await db.prepare('SELECT COUNT(*) n, MAX(code = ?) here FROM members WHERE pid = ?').bind(code, pid).first();
  if (!mine.here && mine.n >= MAX_GROUPS) throw new Bad(`אפשר להיות בעד ${MAX_GROUPS} קבוצות`);
  // הספירה וההוספה באותה פקודה, כדי שהצטרפויות במקביל לא יעברו את המגבלה
  const r = await db.prepare(`INSERT INTO members (code, pid, name, joined)
    SELECT ?1, ?2, ?3, ?4 WHERE EXISTS (SELECT 1 FROM members WHERE code = ?1 AND pid = ?2) OR (SELECT COUNT(*) FROM members WHERE code = ?1) < ${MAX_MEMBERS}
    ON CONFLICT (code, pid) DO UPDATE SET name = excluded.name`).bind(code, pid, name, Date.now()).run();
  if (!r.meta.changes) throw new Bad('הקבוצה מלאה');
};
const list = async (db, pid) => {
  const day = today();
  const { results } = await db.prepare(`SELECT g.code, g.name gname, m.name, m.pid = ?1 me, s.total FROM members x
    JOIN groups g ON g.code = x.code JOIN members m ON m.code = x.code LEFT JOIN scores s ON s.pid = m.pid AND s.day = ?2
    WHERE x.pid = ?1 ORDER BY x.joined, g.code, s.total IS NULL, s.total DESC, m.joined`).bind(pid, day).all();
  const groups = [];
  for (const r of results) {
    let g = groups.at(-1);
    if (g?.code !== r.code) groups.push(g = { code: r.code, name: r.gname, members: [] });
    g.members.push({ name: r.name, me: !!r.me, total: r.total });
  }
  return { day, groups };
};

const routes = {
  async groups(db, b, pid) { return list(db, pid); },
  async create(db, b, pid) {
    const name = text(b.name, 30, 'שם לקבוצה'), me = text(b.me, 20, 'השם שלך');
    for (let i = 0; i < 5; i++) {
      const code = String(10000000 + crypto.getRandomValues(new Uint32Array(1))[0] % 90000000);
      const r = await db.prepare('INSERT OR IGNORE INTO groups (code, name, created) VALUES (?, ?, ?)').bind(code, name, Date.now()).run();
      if (!r.meta.changes) continue;
      try { await addMember(db, code, pid, me); } catch (e) { await db.prepare('DELETE FROM groups WHERE code = ?').bind(code).run(); throw e; }
      return { code, ...await list(db, pid) };
    }
    throw new Bad('לא הצלחנו ליצור קוד. נסו שוב', 503);
  },
  async peek(db, b) {
    const g = await db.prepare('SELECT name, (SELECT COUNT(*) FROM members WHERE code = groups.code) n FROM groups WHERE code = ?').bind(codeOf(b.code)).first();
    if (!g) throw new Bad('לא מצאנו קבוצה עם הקוד הזה', 404);
    return g;
  },
  async join(db, b, pid) {
    const code = codeOf(b.code), me = text(b.me, 20, 'השם שלך');
    if (!await db.prepare('SELECT 1 FROM groups WHERE code = ?').bind(code).first()) throw new Bad('לא מצאנו קבוצה עם הקוד הזה', 404);
    await addMember(db, code, pid, me);
    return { code, ...await list(db, pid) };
  },
  async leave(db, b, pid) {
    const code = codeOf(b.code);
    await db.batch([
      db.prepare('DELETE FROM members WHERE code = ? AND pid = ?').bind(code, pid),
      db.prepare('DELETE FROM groups WHERE code = ?1 AND NOT EXISTS (SELECT 1 FROM members WHERE code = ?1)').bind(code),
    ]);
    return list(db, pid);
  },
  async score(db, b, pid) {
    const d = today();
    if (b.day !== d && b.day !== d - 1) throw new Bad('אפשר לשלוח רק את המשחק של היום');
    if (!Array.isArray(b.points) || b.points.length !== 7 || !b.points.every(x => POINTS.has(x))) throw new Bad('תוצאה לא תקינה');
    await db.prepare('INSERT INTO scores (pid, day, total) VALUES (?, ?, ?) ON CONFLICT (pid, day) DO UPDATE SET total = MAX(total, excluded.total)')
      .bind(pid, b.day, b.points.reduce((a, x) => a + x, 0)).run();
    return { ok: true };
  },
};

export default {
  async fetch(req, env) {
    const url = new URL(req.url), name = url.pathname.slice(5);
    if (url.pathname === '/ws/new') return openRoom(req, env, url);
    if (url.pathname.startsWith('/ws/')) return enterRoom(req, env, url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try {
      if (!Object.hasOwn(routes, name)) throw new Bad('לא נמצא', 404);
      // רק הדף של המשחק עצמו יכול לקרוא ל-API
      if (req.method !== 'POST' || req.headers.get('origin') !== url.origin || !(req.headers.get('content-type') || '').startsWith('application/json')) throw new Bad('בקשה לא תקינה', 403);
      const ip = req.headers.get('cf-connecting-ip') || 'local';
      if (!(await env.API_LIMIT.limit({ key: ip })).success || (/^(peek|join|create)$/.test(name) && !(await env.CODE_LIMIT.limit({ key: ip })).success)) throw new Bad('יותר מדי ניסיונות. חכו דקה ונסו שוב', 429);
      const raw = await req.text();
      if (raw.length > 2000) throw new Bad('בקשה גדולה מדי', 413);
      let b; try { b = JSON.parse(raw); } catch { throw new Bad('בקשה לא תקינה'); }
      if (!b || typeof b !== 'object') throw new Bad('בקשה לא תקינה');
      const pid = await hash(b.pid);
      await setup(env.DB);
      return json(await routes[name](env.DB, b, pid));
    } catch (e) {
      if (e instanceof Bad) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'משהו השתבש. נסו שוב עוד רגע' }, 500);
    }
  },
};
