// Chahadati server: central certificate record, Ed25519 signatures, server-side grading.
// No dependencies: Node 18+ only. Run: node build.js && node server.js
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { SOURCE } = require('./source.js');

const PASS = 70;
const SECS = 45;          // seconds per question
const GRACE = 10;         // network grace after the deadline, seconds
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function rid(n) {
  const b = crypto.randomBytes(n);
  let s = '';
  for (let i = 0; i < n; i++) s += ALPHA[b[i] % ALPHA.length];
  return s;
}
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');

// Fixed field order so the signed text is always the same.
function canonical(c) {
  return JSON.stringify({ id: c.id, name: c.name, latin: c.latin || '', avg: c.avg, date: c.date, dateEn: c.dateEn, issuedAt: c.issuedAt, mods: c.mods.map(m => ({ c: m.c, t: m.t, s: m.s })) });
}

function createApp(opts = {}) {
  const DATA = opts.dataDir || process.env.DATA_DIR || path.join(__dirname, 'data');
  const PUBLIC = opts.publicDir || path.join(__dirname, 'public');
  const ADMIN = opts.adminToken || process.env.ADMIN_TOKEN || '';
  fs.mkdirSync(DATA, { recursive: true });

  // Signing key: created once, kept in DATA. Back this file up; never publish it.
  const keyFile = path.join(DATA, 'signing-key.pem');
  let priv;
  if (fs.existsSync(keyFile)) priv = crypto.createPrivateKey(fs.readFileSync(keyFile));
  else {
    const kp = crypto.generateKeyPairSync('ed25519');
    priv = kp.privateKey;
    fs.writeFileSync(keyFile, priv.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  }
  const pub = crypto.createPublicKey(priv);
  const pubPem = pub.export({ type: 'spki', format: 'pem' });
  const sign = c => crypto.sign(null, Buffer.from(canonical(c)), priv).toString('base64url');
  const verifySig = c => { try { return crypto.verify(null, Buffer.from(canonical(c)), pub, Buffer.from(c.sig, 'base64url')); } catch (e) { return false; } };

  // Small JSON store. Swap for a real database when traffic grows.
  const dbFile = path.join(DATA, 'db.json');
  let db = { learners: {}, certs: {}, log: [] };
  if (fs.existsSync(dbFile)) db = Object.assign(db, JSON.parse(fs.readFileSync(dbFile, 'utf8')));
  let saveTimer = null;
  const persist = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const tmp = dbFile + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(db));
      fs.renameSync(tmp, dbFile);
    }, 50);
  };
  const flush = () => { clearTimeout(saveTimer); const tmp = dbFile + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(db)); fs.renameSync(tmp, dbFile); };

  const attempts = new Map(); // in memory: an unfinished attempt is lost on restart, which is fine
  const learner = lid => {
    if (typeof lid !== 'string' || lid.length < 16 || lid.length > 128) return null;
    const h = sha(lid);
    return db.learners[h] || (db.learners[h] = { res: {}, created: new Date().toISOString() });
  };
  const publicCourses = SOURCE.map(c => ({ id: c.id, code: c.code, tr: c.tr || '', t: c.t, d: c.d, min: c.min, cover: c.cover, L: c.L, n: c.Q.length, types: [...new Set(c.Q.map(q => q.t))] }));
  const keyOf = (q, perm) => q.t === 'multi' ? q.c.map(k => perm.indexOf(k)).sort() : perm.indexOf(q.c);

  // simple per-IP rate limit
  const hits = new Map();
  const limited = ip => {
    const now = Date.now(), w = hits.get(ip) || { t: now, n: 0 };
    if (now - w.t > 60000) { w.t = now; w.n = 0; }
    w.n++; hits.set(ip, w);
    return w.n > (opts.rateLimit || 240);
  };
  setInterval(() => {
    const now = Date.now();
    for (const [k, a] of attempts) if (now > a.deadline + 3600e3) attempts.delete(k);
    for (const [k, w] of hits) if (now - w.t > 120000) hits.delete(k);
  }, 600e3).unref();

  const api = {
    'GET /api/courses': () => publicCourses,
    'GET /api/pubkey': () => ({ alg: 'Ed25519', pem: pubPem }),
    'GET /api/me': (b, q) => { const L = learner(q.get('lid')); if (!L) throw err(400, 'bad_lid'); return { res: L.res }; },
    'POST /api/attempt': b => {
      const L = learner(b.lid); if (!L) throw err(400, 'bad_lid');
      const c = SOURCE.find(x => x.id === b.course); if (!c) throw err(404, 'no_course');
      const qs = shuffle(c.Q.slice()).map(q => ({ q, perm: q.t === 'tf' ? [0, 1] : shuffle([...q.a.keys()]) }));
      const aid = rid(24), limit = SECS * qs.length;
      attempts.set(aid, { lid: sha(b.lid), cid: c.id, qs, ans: {}, deadline: Date.now() + limit * 1000, done: false });
      return { aid, limit, qs: qs.map(({ q, perm }) => ({ id: q.id, t: q.t, q: q.q, who: q.who || '', img: q.img || '', a: q.t === 'tf' ? null : perm.map(j => q.a[j]) })) };
    },
    'POST /api/answer': b => {
      const A = attempts.get(b.aid); if (!A || A.done) throw err(404, 'no_attempt');
      const x = A.qs.find(o => o.q.id === b.qid); if (!x) throw err(404, 'no_question');
      if (A.ans[b.qid]) return A.ans[b.qid];           // locked: first answer counts
      const c = keyOf(x.q, x.perm), late = Date.now() > A.deadline + GRACE * 1000;
      let ok;
      if (Array.isArray(c)) ok = Array.isArray(b.sel) && b.sel.length <= 6 && [...new Set(b.sel.map(Number))].sort().join() === c.join();
      else ok = Number.isInteger(b.sel) && b.sel === c;
      return (A.ans[b.qid] = { ok: ok && !late, late, c, w: x.q.w });
    },
    'POST /api/finish': b => {
      const A = attempts.get(b.aid); if (!A) throw err(404, 'no_attempt');
      if (!A.done) {
        A.done = true;
        const correct = A.qs.filter(o => A.ans[o.q.id] && A.ans[o.q.id].ok).length;
        A.score = Math.round(correct / A.qs.length * 100); A.correct = correct;
        const L = db.learners[A.lid], prev = L.res[A.cid];
        if (!prev || A.score >= prev.score) L.res[A.cid] = { score: A.score, date: new Date().toLocaleDateString('ar-DZ', { year: 'numeric', month: 'long', day: 'numeric' }), at: new Date().toISOString() };
        persist();
      }
      const keys = {};
      A.qs.forEach(o => { if (!A.ans[o.q.id]) keys[o.q.id] = { c: keyOf(o.q, o.perm), w: o.q.w }; });
      return { score: A.score, correct: A.correct, total: A.qs.length, keys };
    },
    'POST /api/certificate': b => {
      const L = learner(b.lid); if (!L) throw err(400, 'bad_lid');
      // core courses (no track) are required; passed electives (tr: tech/sales) are added to the certificate
      const ok = x => L.res[x.id] && L.res[x.id].score >= PASS;
      if (!SOURCE.filter(c => !c.tr).every(ok)) throw err(403, 'not_passed');
      const list = SOURCE.filter(x => !x.tr || ok(x));
      const prev = L.cert && db.certs[L.cert];
      if (prev && !prev.revoked && list.every(x => prev.mods.some(m => m.c === x.code))) return prev;
      const name = String(b.name || '').trim().replace(/\s+/g, ' ').slice(0, 80), latin = String(b.latin || '').trim().replace(/\s+/g, ' ').slice(0, 80);
      if (name.length < 3) throw err(400, 'bad_name');
      let id; do id = 'CND-' + new Date().getFullYear() + '-' + rid(10); while (db.certs[id]);
      const now = new Date();
      const c = {
        id, name, latin,
        avg: Math.round(list.reduce((a, x) => a + L.res[x.id].score, 0) / list.length),
        date: now.toLocaleDateString('ar-DZ', { year: 'numeric', month: 'long', day: 'numeric' }),
        dateEn: now.toLocaleDateString('en-GB', { year: 'numeric', month: 'long', day: 'numeric' }).toUpperCase(),
        issuedAt: now.toISOString(),
        mods: list.map(x => ({ c: x.code, t: x.t, s: L.res[x.id].score }))
      };
      c.sig = sign(c);
      db.certs[id] = c; L.cert = id; db.log.push({ at: c.issuedAt, ev: 'issue', id });
      persist();
      return c;
    },
    'GET /api/verify': (b, q, rest) => {
      const id = String(rest || '').toUpperCase();
      const c = db.certs[id];
      if (!c) return { status: 'notfound' };
      return { status: c.revoked ? 'revoked' : 'valid', sigValid: verifySig(c), cert: c };
    },
    'GET /api/admin/certs': (b, q, rest, req) => { admin(req); return Object.values(db.certs).map(c => ({ id: c.id, name: c.name, avg: c.avg, issuedAt: c.issuedAt, revoked: !!c.revoked, reason: c.reason || '' })); },
    'POST /api/admin/revoke': (b, q, rest, req) => {
      admin(req);
      const c = db.certs[String(b.id || '').toUpperCase()]; if (!c) throw err(404, 'no_cert');
      c.revoked = true; c.reason = String(b.reason || '').slice(0, 200); c.revokedAt = new Date().toISOString();
      db.log.push({ at: c.revokedAt, ev: 'revoke', id: c.id, reason: c.reason });
      persist();
      return { ok: true, id: c.id };
    }
  };
  function admin(req) {
    const h = req.headers.authorization || '';
    const t = h.startsWith('Bearer ') ? h.slice(7) : '';
    if (!ADMIN || t.length !== ADMIN.length || !crypto.timingSafeEqual(Buffer.from(t), Buffer.from(ADMIN))) throw err(401, 'unauthorized');
  }
  function err(code, msg) { return Object.assign(new Error(msg), { status: code }); }

  const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json', '.mp4': 'video/mp4' };
  const send = (res, code, body, type) => {
    res.writeHead(code, { 'content-type': type || 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin', 'cache-control': type ? 'public, max-age=300' : 'no-store' });
    res.end(type ? body : JSON.stringify(body));
  };

  return http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress;
    if (u.pathname.startsWith('/api/')) {
      if (limited(ip)) return send(res, 429, { error: 'rate_limited' });
      const parts = u.pathname.split('/');            // ['', 'api', name, rest]
      const base = parts.slice(0, parts[2] === 'admin' ? 4 : 3).join('/');
      const rest = parts.slice(parts[2] === 'admin' ? 4 : 3).join('/');
      const fn = api[req.method + ' ' + base];
      if (!fn || (rest && base !== '/api/verify')) return send(res, 404, { error: 'not_found' });
      let raw = '';
      req.on('data', d => { raw += d; if (raw.length > 16384) req.destroy(); });
      req.on('end', () => {
        try {
          const body = req.method === 'POST' ? JSON.parse(raw || '{}') : {};
          send(res, 200, fn(body, u.searchParams, decodeURIComponent(rest), req));
        } catch (e) { send(res, e.status || 400, { error: e.status ? e.message : 'bad_request' }); }
      });
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'method' });
    let p = decodeURIComponent(u.pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = path.normalize(path.join(PUBLIC, p));
    if (!f.startsWith(PUBLIC + path.sep)) return send(res, 403, { error: 'forbidden' });
    fs.readFile(f, (e, data) => {
      if (e) return send(res, 404, 'Not found', 'text/plain; charset=utf-8');
      send(res, 200, data, TYPES[path.extname(f)] || 'application/octet-stream');
    });
  }).on('close', flush);
}

module.exports = { createApp, canonical };
if (require.main === module) {
  const port = Number(process.env.PORT || 8080);
  if (!process.env.ADMIN_TOKEN) console.warn('ADMIN_TOKEN is not set: admin endpoints are disabled.');
  createApp().listen(port, () => console.log('Chahadati on http://localhost:' + port));
}
