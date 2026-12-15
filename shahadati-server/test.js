// End-to-end API test, in process: node test.js
'use strict';
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { createApp, canonical } = require('./server.js');
const { SOURCE } = require('./source.js');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chahadati-'));
const srv = createApp({ dataDir: dir, adminToken: 'test-admin-token-123', rateLimit: 100000 });
srv.listen(0, async () => {
  const base = 'http://127.0.0.1:' + srv.address().port;
  const call = async (p, body, hdr) => { const r = await fetch(base + p, body ? { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, hdr), body: JSON.stringify(body) } : { headers: hdr }); return { s: r.status, j: await r.json().catch(() => null) }; };
  try {
    const page = await (await fetch(base + '/')).text();
    assert(page.includes('SHAHADATI_API') && !/,c:\[?\d[\d,]*\]?,w:'/.test(page), 'page served without keys');
    const courses = (await call('/api/courses')).j;
    assert.strictEqual(courses.length, SOURCE.length);
    assert(!JSON.stringify(courses).includes('"c":'), 'no keys in courses');
    const lid = crypto.randomBytes(24).toString('hex');
    assert.strictEqual((await call('/api/certificate', { lid, name: 'Test' })).s, 403, 'no cert before passing');
    const pass = async c => {
      const a = (await call('/api/attempt', { lid, course: c.id })).j;
      assert(!JSON.stringify(a).includes('"c":'), 'no keys in attempt');
      for (const q of a.qs) {
        const src = c.Q.find(x => x.id === q.id);
        // map the right answers onto the shuffled options the server sent
        const idx = i => q.t === 'tf' ? i : q.t === 'pick' ? q.a.findIndex(o => o.img === src.a[i].img) : q.a.indexOf(src.a[i]);
        const sel = q.t === 'multi' ? src.c.map(idx) : idx(src.c);
        const r = (await call('/api/answer', { aid: a.aid, qid: q.id, sel })).j;
        assert.strictEqual(r.ok, true, 'answer ' + q.id);
        const again = (await call('/api/answer', { aid: a.aid, qid: q.id, sel: 99 })).j;
        assert.strictEqual(again.ok, true, 'answers are locked');
      }
      const f = (await call('/api/finish', { aid: a.aid })).j;
      assert.strictEqual(f.score, 100);
    };
    const core = SOURCE.filter(c => !c.tr), electives = SOURCE.filter(c => c.tr);
    assert(core.length >= 5 && electives.length >= 1, 'core and elective courses exist');
    for (const c of core) await pass(c);
    // a failed attempt does not lower the best score
    const a2 = (await call('/api/attempt', { lid, course: SOURCE[0].id })).j;
    assert.strictEqual((await call('/api/finish', { aid: a2.aid })).j.score, 0);
    assert.strictEqual((await call('/api/me?lid=' + lid)).j.res[SOURCE[0].id].score, 100);
    const cert = (await call('/api/certificate', { lid, name: 'أمين بن علي', latin: 'Amine Benali' })).j;
    assert(/^CND-\d{4}-[A-Z2-9]{10}$/.test(cert.id), 'long random id');
    assert.strictEqual((await call('/api/certificate', { lid, name: 'x x x' })).j.id, cert.id, 'one cert per learner');
    assert.strictEqual(cert.mods.length, core.length, 'certificate lists the core courses');
    // passing electives allows an updated certificate that lists them; the first one stays valid
    for (const c of electives) await pass(c);
    const cert2 = (await call('/api/certificate', { lid, name: 'أمين بن علي', latin: 'Amine Benali' })).j;
    assert.notStrictEqual(cert2.id, cert.id, 'updated certificate gets a new number');
    assert.strictEqual(cert2.mods.length, SOURCE.length, 'updated certificate lists the electives');
    assert.strictEqual((await call('/api/certificate', { lid, name: 'y' })).j.id, cert2.id, 'no duplicate when nothing new');
    assert.strictEqual((await call('/api/verify/' + cert2.id)).j.sigValid, true);
    let v = (await call('/api/verify/' + cert.id.toLowerCase())).j;
    assert.strictEqual(v.status, 'valid'); assert.strictEqual(v.sigValid, true);
    // signature can be checked offline with the public key
    const pem = (await call('/api/pubkey')).j.pem;
    assert(crypto.verify(null, Buffer.from(canonical(cert)), crypto.createPublicKey(pem), Buffer.from(cert.sig, 'base64url')));
    const forged = Object.assign({}, cert, { name: 'Someone Else' });
    assert(!crypto.verify(null, Buffer.from(canonical(forged)), crypto.createPublicKey(pem), Buffer.from(cert.sig, 'base64url')), 'forged name fails');
    assert.strictEqual((await call('/api/verify/CND-2026-AAAAAAAAAA')).j.status, 'notfound');
    assert.strictEqual((await call('/api/admin/certs')).s, 401);
    assert.strictEqual((await call('/api/admin/revoke', { id: cert.id }, { authorization: 'Bearer wrong-token-xxxxxxx' })).s, 401);
    const auth = { authorization: 'Bearer test-admin-token-123' };
    assert.strictEqual((await call('/api/admin/certs', null, auth)).j.length, 2);
    assert.strictEqual((await call('/api/admin/revoke', { id: cert.id, reason: 'test' }, auth)).j.ok, true);
    v = (await call('/api/verify/' + cert.id)).j;
    assert.strictEqual(v.status, 'revoked');
    assert.strictEqual((await fetch(base + '/../data/signing-key.pem')).status !== 200, true, 'key not served');
    assert.strictEqual((await fetch(base + '/source.js')).status, 404, 'source not served');
    console.log('all tests passed');
  } catch (e) { console.error(e); process.exitCode = 1; }
  srv.close(() => fs.rmSync(dir, { recursive: true, force: true }));
});
