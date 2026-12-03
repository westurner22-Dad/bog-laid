#!/usr/bin/env node
// BoG V local dev server: static files + a Realtime-Database-REST look-alike at /rtdb, enforcing the real
// firebase/bog_laid.rules.json (via rtdb-rules.mjs). Binds 127.0.0.1 only (unless --lan). Nothing here talks to Firebase.
//   node app/dev-server.mjs [--port 8770] [--data app/gm/work/devdb.json] [--fresh] [--lan]
//   --lan binds 0.0.0.0 so a phone on the same Wi-Fi can open it (playtest only: dev auth is not real sign-in)
// Auth (dev only): players send ?auth=dev:<pid>; the GM tool sends ?access_token=<admin token> (admin bypasses
// rules, exactly like a service-account token on real RTDB; header Authorization: Bearer or ?access_token=). The admin token is random per start, written to
// app/gm/work/dev-admin-token (git-ignored), and never printed.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { fileURLToPath } from 'node:url';
import { Rules, setAt } from './rtdb-rules.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url)); const ROOT = path.resolve(HERE, '..');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const PORT = +arg('port', 8770); const DATA = path.resolve(arg('data', path.join(HERE, 'gm/work/devdb.json')));
fs.mkdirSync(path.dirname(DATA), { recursive: true });
let tree = !process.argv.includes('--fresh') && fs.existsSync(DATA) ? JSON.parse(fs.readFileSync(DATA, 'utf8')) : {};
const rules = new Rules(JSON.parse(fs.readFileSync(path.join(ROOT, 'firebase/bog_laid.rules.json'), 'utf8')));
const ADMIN = crypto.randomBytes(18).toString('base64url'); fs.writeFileSync(path.join(HERE, 'gm/work/dev-admin-token'), ADMIN, { mode: 0o600 });
let clock = null; const now = () => clock ?? Date.now();
const save = () => fs.writeFileSync(DATA, JSON.stringify(tree));
const prune = v => { if (v == null) return null; if (typeof v !== 'object') return v; const o = Array.isArray(v) ? [] : {}; let any = false; for (const [k, x] of Object.entries(v)) { const p = prune(x); if (p !== null) { o[k] = p; any = true; } } return any ? o : null; };
const getAt = segs => { let o = tree; for (const s of segs) o = o == null || typeof o !== 'object' ? null : o[s]; return o === undefined ? null : o; };
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf' };
const DENY = /(^|\/)(\.git|bog4|dbg|tools-local|node_modules|gm\/work)(\/|$)/;
const send = (res, code, body, type = 'application/json') => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
function who(u, req) { const t = u.searchParams.get('access_token') || (req?.headers.authorization || '').replace(/^Bearer\s+/i, '') || null; if (t) return t.length === ADMIN.length && crypto.timingSafeEqual(Buffer.from(t), Buffer.from(ADMIN)) ? { admin: true } : { bad: true };
  const a = u.searchParams.get('auth'); if (a && /^dev:[A-Za-z0-9_-]+$/.test(a)) return { auth: { uid: a.slice(4), provider: 'dev' } }; return { auth: null }; }
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1'); let body = '';
  req.on('data', c => { body += c; if (body.length > 2e6) req.destroy(); });
  req.on('end', () => {
    try {
      if (u.pathname === '/__dev/clock') { const w = who(u, req); if (!w.admin) return send(res, 401, { error: 'admin only' }); if (req.method === 'PUT') clock = JSON.parse(body).now ?? null; return send(res, 200, { now: now(), fixed: clock !== null }); }
      if (u.pathname.startsWith('/rtdb/')) {
        const segs = decodeURIComponent(u.pathname.slice(6)).replace(/\.json$/, '').split('/').filter(Boolean);
        if (segs[0] !== 'bog_laid' || segs.some(s => !/^[A-Za-z0-9_-]+$/.test(s))) return send(res, 403, { error: 'Permission denied (bog_laid/ only)' });
        const w = who(u, req); if (w.bad) return send(res, 401, { error: 'bad admin token' });
        if (req.method === 'GET') { if (!w.admin && !rules.canRead(tree, segs, w.auth, now())) return send(res, 401, { error: 'Permission denied' }); return send(res, 200, JSON.stringify(getAt(segs))); }
        const val = body ? JSON.parse(body) : null; const writes = req.method === 'PATCH' ? Object.entries(val || {}).map(([k, v]) => [[...segs, ...k.split('/')], v]) : [[segs, req.method === 'DELETE' ? null : val]];
        if (!['PUT', 'PATCH', 'DELETE'].includes(req.method)) return send(res, 405, { error: 'method' });
        if (!w.admin) for (const [p, v] of writes) if (!rules.canWrite(tree, p, v, w.auth, now())) return send(res, 401, { error: 'Permission denied' });
        for (const [p, v] of writes) tree = prune(setAt(tree, p, v)) || {}; save(); return send(res, 200, JSON.stringify(req.method === 'DELETE' ? null : val));
      }
      let rel = decodeURIComponent(u.pathname).replace(/^\/+/, '') || 'app/index.html'; if (rel.endsWith('/')) rel += 'index.html';
      const file = path.resolve(ROOT, rel); if (!file.startsWith(ROOT + path.sep) || DENY.test(path.relative(ROOT, file))) return send(res, 404, 'not found', 'text/plain');
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(res, 404, 'not found', 'text/plain');
      return send(res, 200, fs.readFileSync(file), MIME[path.extname(file)] || 'application/octet-stream');
    } catch (e) { send(res, 400, { error: String(e.message || e) }); }
  });
}).listen(PORT, process.argv.includes('--lan') ? '0.0.0.0' : '127.0.0.1', () => console.log(`BoG V dev server on http://${process.argv.includes('--lan') ? '0.0.0.0' : '127.0.0.1'}:${PORT}/app/  (data ${path.relative(ROOT, DATA)})`));
