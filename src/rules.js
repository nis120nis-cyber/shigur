// =====================================================================
//  Netlify-style rules for hosted sites
//
//  _redirects   one rule per line:   FROM  TO  [STATUS][!]
//     /old            /new           301      (default 301)
//     /blog/:id       /posts/:id     302      (named placeholders)
//     /docs/*         /help/:splat            (splat)
//     /*              /index.html    200      (rewrite: single-page apps)
//     /*              /404.html      404      (custom not-found page)
//     /home           /              301!     (! = apply even if a file exists)
//     /go             https://example.com 302 (external: redirects only)
//
//  _headers     a path pattern, then indented "Name: value" lines:
//     /*
//       Cache-Control: public, max-age=600
//
//  Safety: rewrites (200/404) stay inside the site (no open proxy);
//  only a safe list of headers can be set; the sandbox can't be removed.
// =====================================================================

export const MAX_RULES = 100;
const MAX_TEXT = 20_000;
const REDIRECT_CODES = new Set([301, 302, 303, 307, 308]);
const ALLOWED_HEADERS = new Set([
  "cache-control", "x-robots-tag", "content-language", "x-frame-options", "referrer-policy",
  "access-control-allow-origin", "access-control-allow-methods", "access-control-allow-headers",
  "link", "permissions-policy", "cross-origin-resource-policy", "x-ua-compatible",
]);

function patternToRegex(from) {
  const keys = [];
  let re = "";
  const segs = from.split("/");
  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i];
    if (i > 0) re += "/";
    if (seg === "*" && i === segs.length - 1) { re += "(.*)"; keys.push("splat"); continue; }
    if (/^:[A-Za-z_][A-Za-z0-9_]*$/.test(seg)) { re += "([^/]+)"; keys.push(seg.slice(1)); continue; }
    re += seg.replace(/[.+?^${}()|[\]\\*]/g, "\\$&");
  }
  // "/a" also matches "/a/"; "/a/*" also matches "/a"
  if (re.endsWith("/(.*)")) re = re.slice(0, -5) + "(?:/(.*))?";
  else re = re.replace(/\/$/, "") + "/?";
  return { regex: new RegExp("^" + re + "$"), keys };
}

export function parseRedirects(text) {
  const rules = [], errors = [];
  if (!text) return { rules, errors };
  if (text.length > MAX_TEXT) return { rules, errors: ["הקובץ ארוך מדי"] };
  const lines = text.split(/\r?\n/);
  for (let n = 0; n < lines.length; n++) {
    const line = lines[n].replace(/#.*$/, "").trim();
    if (!line) continue;
    const parts = line.split(/\s+/);
    const at = `שורה ${n + 1}`;
    if (parts.length < 2) { errors.push(`${at}: חסר יעד`); continue; }
    if (parts.slice(1).some(x => /=/.test(x))) { errors.push(`${at}: תנאים ופרמטרים (מדינה, שפה, ?id=) לא נתמכים, השורה דולגה`); continue; }
    let [from, to, code = "301"] = parts;
    const force = code.endsWith("!");
    const status = parseInt(code.replace("!", ""), 10);
    if (!from.startsWith("/")) { errors.push(`${at}: הנתיב חייב להתחיל ב-/`); continue; }
    if (!(REDIRECT_CODES.has(status) || status === 200 || status === 404 || status === 410)) { errors.push(`${at}: קוד ${code} לא נתמך (301, 302, 200, 404...)`); continue; }
    const external = /^https?:\/\//i.test(to);
    if (!external && !to.startsWith("/")) { errors.push(`${at}: היעד חייב להתחיל ב-/ או ב-https://`); continue; }
    if (external && !REDIRECT_CODES.has(status)) { errors.push(`${at}: אפשר להפנות לאתר חיצוני רק עם 301/302 (בלי 200)`); continue; }
    if (/\.\.|[\x00-\x1f]/.test(from + to)) { errors.push(`${at}: נתיב לא תקין`); continue; }
    if (rules.length >= MAX_RULES) { errors.push(`יותר מ-${MAX_RULES} כללים, השאר דולגו`); break; }
    const { regex, keys } = patternToRegex(from);
    rules.push({ from, to, status, force, external, re: regex.source, keys });
  }
  return { rules, errors };
}

export function parseHeaders(text) {
  const rules = [], errors = [];
  if (!text) return { rules, errors };
  if (text.length > MAX_TEXT) return { rules, errors: ["הקובץ ארוך מדי"] };
  let cur = null;
  const lines = text.split(/\r?\n/);
  for (let n = 0; n < lines.length; n++) {
    const raw = lines[n].replace(/\s+#.*$/, "");
    if (!raw.trim() || raw.trim().startsWith("#")) continue;
    const at = `שורה ${n + 1}`;
    if (!/^\s/.test(raw)) {
      const path = raw.trim();
      if (!path.startsWith("/")) { errors.push(`${at}: נתיב חייב להתחיל ב-/`); cur = null; continue; }
      if (rules.length >= MAX_RULES) { errors.push(`יותר מ-${MAX_RULES} נתיבים`); break; }
      const { regex } = patternToRegex(path);
      cur = { path, re: regex.source, headers: {} };
      rules.push(cur);
      continue;
    }
    if (!cur) { errors.push(`${at}: כותרת בלי נתיב מעליה`); continue; }
    const m = raw.trim().match(/^([A-Za-z0-9-]+)\s*:\s*(.+)$/);
    if (!m) { errors.push(`${at}: צריך להיות בפורמט Name: value`); continue; }
    const name = m[1].toLowerCase(), value = m[2].trim();
    if (!ALLOWED_HEADERS.has(name)) { errors.push(`${at}: הכותרת ${m[1]} לא מותרת מטעמי אבטחה`); continue; }
    if (/[\r\n\x00]/.test(value) || value.length > 1000) { errors.push(`${at}: ערך לא תקין`); continue; }
    cur.headers[name] = value;
  }
  return { rules: rules.filter(r => Object.keys(r.headers).length), errors };
}

// ---------- runtime ----------
const cache = new Map(); // slug -> { exp, redirects, headers }
export function invalidate(slug) { cache.delete(slug); }

export async function loadRules(env, slug) {
  const c = cache.get(slug);
  if (c && c.exp > Date.now()) return c;
  const stored = (await env.SITES.get("r:" + slug, "json")) || { redirects: [], headers: [] };
  const v = {
    exp: Date.now() + 60_000,
    redirects: stored.redirects.map(r => ({ ...r, regex: new RegExp(r.re) })),
    headers: stored.headers.map(h => ({ ...h, regex: new RegExp(h.re) })),
  };
  cache.set(slug, v);
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  return v;
}

// onlyForced=true → rules marked "!" (checked before files); false → the rest (after files)
export function matchRedirect(rules, path, onlyForced, from = 0) {
  for (let i = from; i < rules.redirects.length; i++) {
    const r = rules.redirects[i];
    if (!!r.force !== onlyForced) continue;
    const m = r.regex.exec(path);
    if (!m) continue;
    let to = r.to;
    r.keys.forEach((k, i) => { to = to.split(":" + k).join(m[i + 1] || ""); });
    return { ...r, target: to, index: i };
  }
  return null;
}

export function headersFor(rules, path) {
  const out = {};
  for (const h of rules.headers) if (h.regex.test(path)) Object.assign(out, h.headers);
  return out;
}

export const isRulesFile = p => p === "_redirects" || p === "_headers";
