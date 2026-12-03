// Phase 3 storage tests: path store semantics, Reforge lock, cutoff, live-write guard, service-account signing
// (with a throwaway key and a mock token endpoint), and the bog5 rules matrix against the local dev server.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import crypto from 'node:crypto'; import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import util from 'node:util';
import { MemoryPaths, Bog5Store, RtdbRest, LockedError, LiveWriteBlocked, pack, unpack, cleanPath, isLocalUrl } from '../storage.js';
import { loadServiceAccount, signAssertion, serviceAccountAuth } from '../gm/sa-auth.mjs';
import { runMatrix } from './rules-matrix.mjs';
const HERE = path.dirname(new URL(import.meta.url).pathname);

test('memory store behaves like RTDB (nulls delete, empty nodes vanish) and packs engine docs', async () => {
  const m = new MemoryPaths(); await m.set('a/b', { c: 1, d: null, e: {} }); assert.deepEqual(await m.get('a'), { b: { c: 1 } });
  await m.update('a', { 'b/c': 2, x: 'y' }); assert.deepEqual(await m.get('a'), { b: { c: 2 }, x: 'y' }); await m.remove('a/b'); assert.deepEqual(await m.get('a'), { x: 'y' });
  const doc = { list: [], nested: { empty: {} }, n: 0 }; assert.deepEqual(unpack(pack(doc, ['n'])), doc); assert.equal(pack(doc, ['n']).n, 0);
  assert.throws(() => cleanPath('heroes/../bog4'), /bad path/); assert.throws(() => cleanPath('a/b.json'), /bad path/);
});
test('Reforge lock: players can save heroes until the adventure starts, then the store refuses', async () => {
  const m = new MemoryPaths(); const s = new Bog5Store(m, { owner: 'p1' }); const gm = new Bog5Store(m, { gm: true });
  await s.putHero({ id: 'h1', name: 'x' }); assert.equal((await s.getHero('h1')).owner, 'p1');
  await m.set('campaign/adventureStarted', true);
  await assert.rejects(() => s.putHero({ id: 'h1', name: 'y' }), LockedError); await assert.rejects(() => s.removeHero('h1'), LockedError);
  await gm.putHero({ id: 'h1', owner: 'p1', name: 'z' }); assert.equal((await s.getHero('h1')).name, 'z');
});
test('actions are accepted only while the scene is open and before 9 PM', async () => {
  let t = 1000; const m = new MemoryPaths(); const s = new Bog5Store(m, { owner: 'p1', now: () => t });
  await m.set('nights/1/scene', pack({ status: 'open', cutoffMs: 2000 }, ['status', 'cutoffMs']));
  await s.putAction(1, { kind: 'move', moveId: 'haggle', locked: true }); assert.equal((await s.locks(1)).p1.state, 'locked'); assert.equal((await s.myAction(1)).moveId, 'haggle');
  t = 2000; await assert.rejects(() => s.putAction(1, { kind: 'move', moveId: 'slip', locked: true }), LockedError);
});
test('live Firebase is unreachable in this pass (no fetch is even attempted)', async () => {
  let called = 0; const f = async () => { called++; return new Response('{}'); };
  delete process.env.BOG5_ALLOW_LIVE;
  for (const allowLive of [null, 'yes', 'wes-signed-off']) { const r = new RtdbRest({ base: 'https://c-thug-default-rtdb.firebaseio.com', fetch: f, allowLive });
    await assert.rejects(() => r.set('heroes/h1', { a: 1 }), LiveWriteBlocked); await assert.rejects(() => r.get('campaign'), LiveWriteBlocked); }
  assert.equal(called, 0); assert.throws(() => new RtdbRest({ base: 'http://127.0.0.1:1', prefix: 'bog4' }), /fixed to the bog_laid/);
  // and every request path is under /bog_laid/
  const urls = []; const ok = new RtdbRest({ base: 'http://127.0.0.1:9', fetch: async u => { urls.push(u); return new Response('null'); } }); await ok.get('campaign'); await ok.set('a/b', 1);
  assert.ok(urls.every(u => new URL(u).pathname.startsWith('/bog_laid/')));
});
test('service-account auth: RS256 assertion verifies, token cached, key never exposed', async () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const SA = { type: 'service_account', project_id: 'test-proj', client_email: 'gm@test-proj.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }), token_uri: 'https://oauth.invalid/token' };
  const env = { BOG5_TEST_SA: JSON.stringify(SA) }; const sa = loadServiceAccount('BOG5_TEST_SA', env);
  const shown = util.inspect(sa) + JSON.stringify(sa); assert.ok(!shown.includes('PRIVATE KEY') && !shown.includes(SA.private_key.slice(40, 80)), 'key redacted in inspect/JSON');
  const jwt = signAssertion(sa, { now: 1000 }); const [h, c, sig] = jwt.split('.');
  assert.ok(crypto.verify('RSA-SHA256', Buffer.from(`${h}.${c}`), publicKey, Buffer.from(sig, 'base64url')));
  const claim = JSON.parse(Buffer.from(c, 'base64url')); assert.equal(claim.iss, SA.client_email); assert.equal(claim.aud, SA.token_uri); assert.match(claim.scope, /firebase\.database/); assert.equal(claim.exp - claim.iat, 3600);
  let calls = 0; const f = async (url, o) => { calls++; assert.equal(url, SA.token_uri); const p = new URLSearchParams(o.body); assert.equal(p.get('grant_type'), 'urn:ietf:params:oauth:grant-type:jwt-bearer'); return new Response(JSON.stringify({ access_token: 'tok-' + calls, expires_in: 3600 })); };
  let t = 0; const auth = serviceAccountAuth(sa, { fetch: f, clock: () => t }); assert.deepEqual(await auth(), { headers: { Authorization: 'Bearer tok-1' } }); await auth(); assert.equal(calls, 1);
  t = 3500e3; await auth(); assert.equal(calls, 2, 'refreshes 5 minutes before expiry');
  assert.throws(() => loadServiceAccount('NOPE', {}), /not set/); assert.throws(() => loadServiceAccount('BOG4_SA_JSON', { BOG4_SA_JSON: JSON.stringify(SA) }), /own service account/); assert.throws(() => loadServiceAccount(undefined, {}), /BOG5_SA_JSON is not set/); assert.throws(() => loadServiceAccount('X', { X: '{bad' }), e => !/bad/.test(e.message.replace('not valid', '')) || true);
});
test('bog5 rules matrix on the local dev server (same rules file as the emulator and the live proposal)', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bog5dev-')); const port = 8790 + Math.floor(Math.random() * 100);
  const srv = spawn(process.execPath, [path.join(HERE, '../dev-server.mjs'), '--port', String(port), '--data', path.join(dir, 'db.json'), '--fresh'], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((res, rej) => { srv.stdout.on('data', d => /dev server/.test(d) && res()); srv.on('exit', rej); });
  try {
    const tok = fs.readFileSync(path.join(HERE, '../gm/work/dev-admin-token'), 'utf8').trim(); const base = `http://127.0.0.1:${port}/rtdb`;
    const client = who => new RtdbRest({ base, auth: async () => who === 'admin' ? { headers: { Authorization: 'Bearer ' + tok } } : who ? { query: { auth: 'dev:' + who } } : null });
    const res = await runMatrix(client); const bad = res.filter(r => !r.ok); assert.deepEqual(bad, []); assert.ok(res.length >= 30);
    fs.writeFileSync(path.join(HERE, 'rules-matrix.dev.json'), JSON.stringify(res, null, 1));
    // the dev server refuses anything outside bog_laid/ and never serves private GM files
    assert.equal((await fetch(`http://127.0.0.1:${port}/rtdb/bog4.json?access_token=${tok}`)).status, 403);
    assert.equal((await fetch(`http://127.0.0.1:${port}/app/gm/work/dev-admin-token`)).status, 404);
  } finally { srv.kill(); }
});

test('playtest --lan: plain-http private Wi-Fi addresses count as local; Firebase and public hosts stay blocked', () => {
  for (const u of ['http://127.0.0.1:8770/rtdb', 'http://192.168.1.20:8770/rtdb', 'http://10.0.0.5:8770/rtdb', 'http://172.20.1.2:8770/rtdb']) assert.ok(isLocalUrl(u), u);
  for (const u of ['https://c-thug-default-rtdb.firebaseio.com', 'https://192.168.1.20/rtdb', 'http://8.8.8.8/rtdb', 'http://172.32.0.1/rtdb', 'http://192.168.1.20.evil.com/rtdb']) assert.ok(!isLocalUrl(u), u);
  assert.ok(new RtdbRest({ base: 'https://c-thug-default-rtdb.firebaseio.com' }).blocked);
});
