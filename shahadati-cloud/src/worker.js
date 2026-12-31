// «شهادتي» accounts API on Cloudflare Workers, data in a SQLite-backed Durable Object.
// Sellers sign up, a manager approves them, then they log in and their progress and certificates
// are kept on the server. Tokens are bearer tokens (the pages live on another origin), stored hashed.

const SESSION_DAYS = 30;
const PBKDF2_ITER = 100000; // the Workers runtime caps PBKDF2 at 100k iterations
const MAX_FAILS = 8, LOCK_MIN = 15;
const ROLES = ['seller', 'manager', 'admin'];
const KINDS = ['supervisor', 'promoter', 'shop'];
const PERMS = ['accounts', 'content'];
const permsOf = u => u.role === 'admin' ? PERMS : u.role === 'manager' ? (u.perms ? JSON.parse(u.perms) : PERMS) : [];
const can = (u, p) => permsOf(u).includes(p);

import { DurableObject } from 'cloudflare:workers';
import { gate, isGated } from './gate.js';

const SCHEMA = `CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  phone TEXT, store TEXT, wilaya TEXT,
  pass TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'seller',
  status TEXT NOT NULL DEFAULT 'pending',
  note TEXT,
  decided_by INTEGER, decided_at TEXT,
  progress TEXT,
  fails INTEGER NOT NULL DEFAULT 0, locked_until TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_login TEXT
);
CREATE INDEX IF NOT EXISTS users_status ON users(status);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  expires TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS certs (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  data TEXT NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS certs_user ON certs(user_id);
CREATE TABLE IF NOT EXISTS content (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by INTEGER
);
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor INTEGER, target INTEGER, action TEXT NOT NULL, detail TEXT,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);`;

const enc = new TextEncoder();
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const sha256 = async s => b64u(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const rand = n => b64u(crypto.getRandomValues(new Uint8Array(n)));

async function pbkdf2(pass, salt, iter) {
  const key = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits']);
  return b64u(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256));
}
async function hashPass(pass) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${PBKDF2_ITER}$${b64u(salt)}$${await pbkdf2(pass, salt, PBKDF2_ITER)}`;
}
async function checkPass(pass, stored) {
  const [, iter, salt, hash] = String(stored).split('$');
  const got = await pbkdf2(pass, unb64u(salt), +iter);
  if (got.length !== hash.length) return false;
  let d = 0; for (let i = 0; i < got.length; i++) d |= got.charCodeAt(i) ^ hash.charCodeAt(i);
  return d === 0;
}

class HttpError extends Error { constructor(status, code, msg) { super(msg || code); this.status = status; this.code = code; } }
const fail = (status, code) => { throw new HttpError(status, code); };

function cors(req, env) {
  const origin = req.headers.get('Origin') || '';
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  const h = { 'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type,Authorization', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
  if (allowed.includes(origin)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}
const json = (data, status, extra) => new Response(JSON.stringify(data), { status: status || 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra } });

async function body(req) {
  if ((req.headers.get('Content-Length') | 0) > 200000) fail(413, 'too_large');
  try { const b = await req.json(); if (b && typeof b === 'object') return b; } catch (e) {}
  fail(400, 'bad_json');
}
const str = (v, max) => String(v ?? '').trim().slice(0, max);
const cleanEmail = v => str(v, 120).toLowerCase();
const okEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

const pub = u => u && ({ id: u.id, email: u.email, name: u.name, kind: u.kind, perms: permsOf(u), phone: u.phone, store: u.store, wilaya: u.wilaya, role: u.role, status: u.status, note: u.note, created_at: u.created_at, last_login: u.last_login, decided_at: u.decided_at });

async function authUser(req, env) {
  const m = /^Bearer\s+(\S+)$/.exec(req.headers.get('Authorization') || '');
  if (!m) return null;
  const row = await env.DB.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>datetime('now')`).bind(await sha256(m[1])).first();
  if (!row || row.status !== 'approved') return null;
  return row;
}
async function need(req, env, roles) {
  const u = await authUser(req, env);
  if (!u) fail(401, 'login_required');
  if (roles && !roles.includes(u.role)) fail(403, 'forbidden');
  return u;
}
const audit = (env, actor, target, action, detail) => env.DB.prepare('INSERT INTO audit(actor,target,action,detail) VALUES(?,?,?,?)').bind(actor, target, action, detail || null).run();

const routes = [
  ['GET', /^\/api\/health$/, async () => ({ ok: true, service: 'shahadati-api' })],

  ['POST', /^\/api\/signup$/, async (req, env) => {
    const b = await body(req);
    const email = cleanEmail(b.email), name = str(b.name, 80), pass = String(b.password || '');
    if (!okEmail(email)) fail(400, 'bad_email');
    if (name.length < 3) fail(400, 'bad_name');
    if (pass.length < 8 || pass.length > 200) fail(400, 'weak_password');
    const kind = KINDS.includes(b.kind) ? b.kind : 'promoter';
    if ((kind === 'supervisor' || kind === 'shop') && !str(b.wilaya, 40)) fail(400, 'wilaya_required');
    if (kind === 'shop' && !str(b.store, 100)) fail(400, 'store_required');
    const admins = String(env.ADMIN_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    // The first admin needs the one-time setup code (secret ADMIN_SETUP_CODE) and only works while no admin exists,
    // so nobody can take the owner's email first; email is not verified.
    let isAdmin = admins.includes(email) && !!env.ADMIN_SETUP_CODE && String(b.setup_code || '') === env.ADMIN_SETUP_CODE;
    if (isAdmin && await env.DB.prepare("SELECT id FROM users WHERE role='admin' LIMIT 1").first()) isAdmin = false;
    const exists = await env.DB.prepare('SELECT id FROM users WHERE email=?').bind(email).first();
    if (exists) fail(409, 'email_taken');
    const r = await env.DB.prepare('INSERT INTO users(email,name,kind,phone,store,wilaya,pass,role,status,decided_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
      .bind(email, name, kind, str(b.phone, 30) || null, str(b.store, 100) || null, str(b.wilaya, 40) || null, await hashPass(pass),
        isAdmin ? 'admin' : 'seller', isAdmin ? 'approved' : 'pending', isAdmin ? new Date().toISOString() : null).run();
    await audit(env, null, r.meta.last_row_id, 'signup', isAdmin ? 'auto-admin' : null);
    return { status: isAdmin ? 'approved' : 'pending' };
  }],

  ['POST', /^\/api\/login$/, async (req, env) => {
    const b = await body(req);
    const email = cleanEmail(b.email), pass = String(b.password || '');
    const u = await env.DB.prepare('SELECT * FROM users WHERE email=?').bind(email).first();
    if (u && u.locked_until && u.locked_until > new Date().toISOString()) fail(429, 'locked');
    if (!u || !(await checkPass(pass, u.pass))) {
      if (u) {
        const fails = u.fails + 1;
        await env.DB.prepare('UPDATE users SET fails=?, locked_until=? WHERE id=?')
          .bind(fails >= MAX_FAILS ? 0 : fails, fails >= MAX_FAILS ? new Date(Date.now() + LOCK_MIN * 60000).toISOString() : null, u.id).run();
      }
      fail(401, 'bad_credentials');
    }
    await env.DB.prepare('UPDATE users SET fails=0, locked_until=NULL WHERE id=?').bind(u.id).run();
    if (u.status !== 'approved') return { status: u.status, note: u.note || null };
    const token = rand(32);
    await env.DB.prepare(`INSERT INTO sessions(token,user_id,expires) VALUES(?,?,datetime('now','+${SESSION_DAYS} days'))`).bind(await sha256(token), u.id).run();
    await env.DB.prepare(`UPDATE users SET last_login=datetime('now') WHERE id=?`).bind(u.id).run();
    await env.DB.prepare(`DELETE FROM sessions WHERE expires<datetime('now')`).run();
    return { status: 'approved', token, user: pub(u), progress: u.progress ? JSON.parse(u.progress) : null };
  }],

  ['POST', /^\/api\/logout$/, async (req, env) => {
    const m = /^Bearer\s+(\S+)$/.exec(req.headers.get('Authorization') || '');
    if (m) await env.DB.prepare('DELETE FROM sessions WHERE token=?').bind(await sha256(m[1])).run();
    return { ok: true };
  }],

  ['GET', /^\/api\/me$/, async (req, env) => {
    const u = await need(req, env);
    return { user: pub(u), progress: u.progress ? JSON.parse(u.progress) : null };
  }],

  ['PUT', /^\/api\/me\/progress$/, async (req, env) => {
    const u = await need(req, env);
    const b = await body(req);
    const p = JSON.stringify(b.progress ?? null);
    if (p.length > 150000) fail(413, 'too_large');
    await env.DB.prepare('UPDATE users SET progress=? WHERE id=?').bind(p, u.id).run();
    return { ok: true };
  }],

  ['POST', /^\/api\/me\/password$/, async (req, env) => {
    const u = await need(req, env);
    const b = await body(req);
    if (!(await checkPass(String(b.old || ''), u.pass))) fail(401, 'bad_credentials');
    const np = String(b.password || '');
    if (np.length < 8 || np.length > 200) fail(400, 'weak_password');
    await env.DB.prepare('UPDATE users SET pass=? WHERE id=?').bind(await hashPass(np), u.id).run();
    await env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(u.id).run();
    return { ok: true };
  }],

  // Certificates: an approved account records its certificate so any device can verify it.
  ['POST', /^\/api\/certs$/, async (req, env) => {
    const u = await need(req, env);
    const b = await body(req);
    const id = str(b.id, 40);
    if (!/^CND-\d{4}-[A-Z0-9]{6,12}$/.test(id)) fail(400, 'bad_id');
    const data = JSON.stringify(b.data ?? {});
    if (data.length > 20000) fail(413, 'too_large');
    const ex = await env.DB.prepare('SELECT user_id FROM certs WHERE id=?').bind(id).first();
    if (ex && ex.user_id !== u.id) fail(409, 'id_taken');
    await env.DB.prepare('INSERT OR REPLACE INTO certs(id,user_id,data) VALUES(?,?,?)').bind(id, u.id, data).run();
    return { ok: true };
  }],
  ['GET', /^\/api\/certs\/([A-Z0-9-]{8,40})$/, async (req, env, m) => {
    const c = await env.DB.prepare('SELECT c.id,c.data,c.revoked,c.created_at,u.name,u.store,u.wilaya FROM certs c JOIN users u ON u.id=c.user_id WHERE c.id=?').bind(m[1]).first();
    if (!c) fail(404, 'not_found');
    return { id: c.id, data: JSON.parse(c.data), revoked: !!c.revoked, created_at: c.created_at, holder: { name: c.name, store: c.store, wilaya: c.wilaya } };
  }],

  // Managers and admins
  ['GET', /^\/api\/admin\/stats$/, async (req, env) => {
    await need(req, env, ['manager', 'admin']);
    const r = await env.DB.prepare('SELECT status, COUNT(*) n FROM users GROUP BY status').all();
    const c = await env.DB.prepare('SELECT COUNT(*) n FROM certs WHERE revoked=0').first();
    const out = { pending: 0, approved: 0, rejected: 0, suspended: 0, certs: c.n };
    r.results.forEach(x => out[x.status] = x.n);
    return out;
  }],
  ['GET', /^\/api\/admin\/users$/, async (req, env) => {
    await need(req, env, ['manager', 'admin']);
    const url = new URL(req.url);
    const status = url.searchParams.get('status'), q = str(url.searchParams.get('q'), 60);
    let sql = 'SELECT u.*, (SELECT COUNT(*) FROM certs c WHERE c.user_id=u.id AND c.revoked=0) certs FROM users u WHERE 1=1', args = [];
    if (status) { sql += ' AND status=?'; args.push(status); }
    const kind = url.searchParams.get('kind'), role = url.searchParams.get('role'), wil = str(url.searchParams.get('wilaya'), 40);
    if (kind) { sql += ' AND kind=?'; args.push(kind); }
    if (role) { sql += ' AND role=?'; args.push(role); }
    if (wil) { sql += ' AND wilaya=?'; args.push(wil); }
    if (q) { sql += ' AND (name LIKE ? OR email LIKE ? OR store LIKE ? OR wilaya LIKE ? OR phone LIKE ?)'; const l = `%${q}%`; args.push(l, l, l, l, l); }
    sql += ' ORDER BY (status=\'pending\') DESC, created_at DESC LIMIT 500';
    const r = await env.DB.prepare(sql).bind(...args).all();
    return { users: r.results.map(u => ({ ...pub(u), certs: u.certs, done: u.progress ? Object.keys((JSON.parse(u.progress) || {}).res || {}).length : 0 })) };
  }],
  ['POST', /^\/api\/admin\/users\/(\d+)$/, async (req, env, m) => {
    const me = await need(req, env, ['manager', 'admin']);
    const b = await body(req);
    const t = await env.DB.prepare('SELECT * FROM users WHERE id=?').bind(+m[1]).first();
    if (!t) fail(404, 'not_found');
    if (t.id === me.id) fail(403, 'not_self');
    if (me.role === 'manager' && (t.role !== 'seller' || !can(me, 'accounts'))) fail(403, 'forbidden');
    const action = String(b.action || ''), note = str(b.note, 300) || null;
    const next = { approve: 'approved', reject: 'rejected', suspend: 'suspended', restore: 'approved' }[action];
    if (next) {
      await env.DB.prepare(`UPDATE users SET status=?, note=?, decided_by=?, decided_at=datetime('now') WHERE id=?`).bind(next, next === 'approved' ? null : note, me.id, t.id).run();
      if (next !== 'approved') await env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(t.id).run();
    } else if (action === 'role') {
      if (me.role !== 'admin') fail(403, 'forbidden');
      if (!ROLES.includes(b.role)) fail(400, 'bad_role');
      await env.DB.prepare('UPDATE users SET role=? WHERE id=?').bind(b.role, t.id).run();
    } else if (action === 'perms') {
      if (me.role !== 'admin') fail(403, 'forbidden');
      const list = (Array.isArray(b.perms) ? b.perms : []).filter(x => PERMS.includes(x));
      await env.DB.prepare('UPDATE users SET perms=? WHERE id=?').bind(JSON.stringify(list), t.id).run();
    } else if (action === 'edit') {
      const f = b.fields || {};
      const email = f.email != null ? cleanEmail(f.email) : t.email;
      if (!okEmail(email)) fail(400, 'bad_email');
      if (email !== t.email && await env.DB.prepare('SELECT id FROM users WHERE email=?').bind(email).first()) fail(409, 'email_taken');
      const name = f.name != null ? str(f.name, 80) : t.name; if (name.length < 3) fail(400, 'bad_name');
      const kind = KINDS.includes(f.kind) ? f.kind : t.kind;
      await env.DB.prepare('UPDATE users SET email=?, name=?, kind=?, phone=?, store=?, wilaya=? WHERE id=?')
        .bind(email, name, kind, f.phone != null ? str(f.phone, 30) || null : t.phone, f.store != null ? str(f.store, 100) || null : t.store, f.wilaya != null ? str(f.wilaya, 40) || null : t.wilaya, t.id).run();
    } else if (action === 'password') {
      if (me.role !== 'admin') fail(403, 'forbidden');
      const np = String(b.password || ''); if (np.length < 8 || np.length > 200) fail(400, 'weak_password');
      await env.DB.prepare('UPDATE users SET pass=?, fails=0, locked_until=NULL WHERE id=?').bind(await hashPass(np), t.id).run();
      await env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(t.id).run();
    } else if (action === 'delete') {
      if (me.role !== 'admin') fail(403, 'forbidden');
      await env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(t.id).run();
      await env.DB.prepare('DELETE FROM users WHERE id=?').bind(t.id).run();
      await audit(env, me.id, t.id, 'delete', t.email);
      return { deleted: true };
    } else fail(400, 'bad_action');
    await audit(env, me.id, t.id, action, action === 'role' ? b.role : note);
    return { user: pub(await env.DB.prepare('SELECT * FROM users WHERE id=?').bind(t.id).first()) };
  }],
  ['POST', /^\/api\/admin\/users$/, async (req, env) => {
    const me = await need(req, env, ['admin']);
    const b = await body(req);
    const email = cleanEmail(b.email), name = str(b.name, 80), pass = String(b.password || '');
    if (!okEmail(email)) fail(400, 'bad_email');
    if (name.length < 3) fail(400, 'bad_name');
    if (pass.length < 8 || pass.length > 200) fail(400, 'weak_password');
    if (await env.DB.prepare('SELECT id FROM users WHERE email=?').bind(email).first()) fail(409, 'email_taken');
    const role = ROLES.includes(b.role) ? b.role : 'manager', kind = KINDS.includes(b.kind) ? b.kind : 'promoter';
    const perms = Array.isArray(b.perms) ? JSON.stringify(b.perms.filter(x => PERMS.includes(x))) : null;
    const r = await env.DB.prepare(`INSERT INTO users(email,name,kind,phone,store,wilaya,pass,role,status,decided_by,decided_at,perms) VALUES(?,?,?,?,?,?,?,?,'approved',?,datetime('now'),?)`)
      .bind(email, name, kind, str(b.phone, 30) || null, str(b.store, 100) || null, str(b.wilaya, 40) || null, await hashPass(pass), role, me.id, perms).run();
    await audit(env, me.id, r.meta.last_row_id, 'create', role);
    return { user: pub(await env.DB.prepare('SELECT * FROM users WHERE id=?').bind(r.meta.last_row_id).first()) };
  }],

  // Content edited from the admin panel: courses (course:<id>), videos, settings. Public read.
  ['GET', /^\/api\/content$/, async (req, env) => {
    const r = await env.DB.prepare('SELECT k, v, updated_at FROM content').all();
    const out = { courses: [], videos: [], settings: {}, updated: '' };
    for (const x of r.results) {
      const v = JSON.parse(x.v);
      if (x.k.startsWith('course:')) out.courses.push(v); else if (x.k === 'videos') out.videos = v; else if (x.k === 'settings') out.settings = v;
      if (x.updated_at > out.updated) out.updated = x.updated_at;
    }
    return out;
  }],
  ['PUT', /^\/api\/admin\/content\/(course:[a-z0-9_-]{2,40}|videos|settings)$/, async (req, env, m) => {
    const me = await need(req, env, ['manager', 'admin']); if (!can(me, 'content')) fail(403, 'forbidden');
    const b = await body(req);
    const v = JSON.stringify(b.value ?? null);
    if (v.length > 300000) fail(413, 'too_large');
    if (m[1].startsWith('course:') && (!b.value || b.value.id !== m[1].slice(7))) fail(400, 'bad_course');
    await env.DB.prepare(`INSERT INTO content(k,v,updated_at,updated_by) VALUES(?,?,datetime('now'),?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at, updated_by=excluded.updated_by`).bind(m[1], v, me.id).run();
    await audit(env, me.id, null, 'content', m[1]);
    return { ok: true };
  }],
  ['DELETE', /^\/api\/admin\/content\/(course:[a-z0-9_-]{2,40}|videos|settings)$/, async (req, env, m) => {
    const me = await need(req, env, ['manager', 'admin']); if (!can(me, 'content')) fail(403, 'forbidden');
    await env.DB.prepare('DELETE FROM content WHERE k=?').bind(m[1]).run();
    await audit(env, me.id, null, 'content-reset', m[1]);
    return { ok: true };
  }],
  ['POST', /^\/api\/admin\/certs\/([A-Z0-9-]{8,40})\/revoke$/, async (req, env, m) => {
    const me = await need(req, env, ['admin']);
    const r = await env.DB.prepare('UPDATE certs SET revoked=1 WHERE id=?').bind(m[1]).run();
    if (!r.meta.changes) fail(404, 'not_found');
    await audit(env, me.id, null, 'revoke', m[1]);
    return { ok: true };
  }],
];

async function handle(req, env) {
  const h = cors(req, env);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
  const path = new URL(req.url).pathname.replace(/\/+$/, '');
  try {
    for (const [method, re, fn] of routes) {
      const m = re.exec(path);
      if (m && method === req.method) return json(await fn(req, env, m), 200, h);
    }
    return json({ error: 'not_found' }, 404, h);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.code }, e.status, h);
    console.error(e);
    return json({ error: 'server_error' }, 500, h);
  }
}

// Storage: one SQLite-backed Durable Object holds the whole database (strongly consistent,
// deployed with the Worker, no separate D1 database). A small shim gives it the D1 call style.
function sqlShim(sql) {
  const stmt = (q, args = []) => ({
    bind: (...a) => stmt(q, a),
    first: async () => sql.exec(q, ...args).toArray()[0] || null,
    all: async () => ({ results: sql.exec(q, ...args).toArray() }),
    run: async () => {
      const c = sql.exec(q, ...args); c.toArray();
      const id = sql.exec('SELECT last_insert_rowid() AS id').one().id;
      return { meta: { last_row_id: id, changes: c.rowsWritten } };
    },
  });
  return { prepare: q => stmt(q) };
}

export class ShahadatiDB extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.db = sqlShim(ctx.storage.sql);
    ctx.blockConcurrencyWhile(async () => {
      for (const st of SCHEMA.split(';').map(x => x.trim()).filter(Boolean)) ctx.storage.sql.exec(st);
      // migrations for databases created by earlier versions
      const cols = ctx.storage.sql.exec('PRAGMA table_info(users)').toArray().map(c => c.name);
      if (!cols.includes('kind')) ctx.storage.sql.exec("ALTER TABLE users ADD COLUMN kind TEXT NOT NULL DEFAULT 'promoter'");
      if (!cols.includes('perms')) ctx.storage.sql.exec("ALTER TABLE users ADD COLUMN perms TEXT");
    });
  }
  fetch(req) { return handle(req, { ...this.env, DB: this.db }); }
}

// Pages: the static site lives on GitHub Pages; shahadati.app serves it from Cloudflare's cache.
async function pages(req, env, u) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
  const range = req.headers.get('Range');
  const r = await fetch(env.PAGES_ORIGIN + (u.pathname === '/' ? '/' : u.pathname) + u.search, { headers: range ? { Range: range } : {}, cf: { cacheTtl: u.pathname.match(/\.(webp|png|jpg|mp4|woff2?)$/) ? 86400 : 120, cacheEverything: true } });
  const h = new Headers(r.headers);
  h.delete('x-github-request-id'); h.delete('x-proxy-cache'); h.delete('via'); h.delete('x-served-by'); h.delete('x-fastly-request-id');
  h.set('X-Content-Type-Options', 'nosniff'); h.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  return new Response(r.body, { status: r.status, headers: h });
}

// Media (videos, posters) in R2. Upload needs an admin token, checked by the Durable Object.
const MEDIA_TYPES = { mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
async function whoami(req, env, authorization) {
  const who = await env.STORE.get(env.STORE.idFromName('main')).fetch(new Request(new URL('/api/me', req.url), { headers: { Authorization: authorization } }));
  if (who.status >= 500) throw new Error('accounts unavailable');
  return who.ok ? (await who.json()).user : null;
}
async function upload(req, env) {
  const h = cors(req, env);
  const me = await whoami(req, env, req.headers.get('Authorization') || '');
  if (!me || !(me.perms || []).includes('content')) return json({ error: me ? 'forbidden' : 'login_required' }, me ? 403 : 401, h);
  const ext = (new URL(req.url).searchParams.get('name') || '').toLowerCase().split('.').pop();
  if (!MEDIA_TYPES[ext]) return json({ error: 'bad_type' }, 400, h);
  const len = +req.headers.get('Content-Length') || 0;
  if (!len || len > 95 * 1024 * 1024) return json({ error: 'too_large' }, 413, h);
  const key = 'm/' + new Date().toISOString().slice(0, 10) + '-' + rand(9) + '.' + ext;
  await env.MEDIA.put(key, req.body, { httpMetadata: { contentType: MEDIA_TYPES[ext] } });
  return json({ url: '/media/' + key, size: len }, 200, h);
}
async function media(req, env, u) {
  const key = decodeURIComponent(u.pathname.slice(7));
  const range = req.headers.get('Range');
  const obj = await env.MEDIA.get(key, range ? { range: req.headers } : {});
  if (!obj) return new Response('Not found', { status: 404 });
  const h = new Headers(); obj.writeHttpMetadata(h); h.set('etag', obj.httpEtag); h.set('Accept-Ranges', 'bytes'); h.set('Cache-Control', 'public, max-age=31536000, immutable'); h.set('Access-Control-Allow-Origin', '*');
  if (range && obj.range) { const { offset = 0, length = obj.size - offset } = obj.range; h.set('Content-Range', `bytes ${offset}-${offset + length - 1}/${obj.size}`); h.set('Content-Length', String(length)); return new Response(obj.body, { status: 206, headers: h }); }
  h.set('Content-Length', String(obj.size));
  return new Response(obj.body, { headers: h });
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.hostname === 'www.shahadati.app') return Response.redirect('https://shahadati.app' + u.pathname + u.search, 301);
    if (u.pathname.startsWith('/media/') && env.MEDIA) return media(req, env, u);
    if (u.pathname === '/api/admin/media' && req.method === 'POST' && env.MEDIA) return upload(req, env);
    if (/^\/about(\/(en|fr))?$/.test(u.pathname)) return Response.redirect('https://' + u.hostname + u.pathname + '/' + u.search, 301);
    if (isGated(u.pathname)) return gate(req, u, t => whoami(req, env, 'Bearer ' + t), () => pages(req, env, u));
    if (!u.pathname.startsWith('/api/')) return pages(req, env, u);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req, env) });
    return env.STORE.get(env.STORE.idFromName('main')).fetch(req);
  },
};
