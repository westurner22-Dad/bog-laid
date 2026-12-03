// Live Google sign-in path (P3-4): mocked Firebase JS SDK, no network, no live RTDB.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { GoogleAuth, LIVE_CONFIG, FIREBASE_JS, loadFirebaseSdk, EMULATOR } from '../auth.js';
import { RtdbRest, LiveWriteBlocked } from '../storage.js';

const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) }; };

function fakeUser({ uid = 'uid-wes', email = 'wes@example.com', name = 'Wes', token = 'id-token-1', exp = Date.now() + 3600e3, refreshToken = 'rt-1' } = {}) {
  return {
    uid, email, displayName: name, refreshToken,
    getIdToken: async () => token,
    getIdTokenResult: async () => ({ expirationTime: new Date(exp).toISOString() }),
  };
}

function mockSdk({ user = null, popupError = null, redirectUser = null, redirectError = null } = {}) {
  const state = { currentUser: user, redirected: false, popupCalls: 0, redirectCalls: 0, signOuts: 0, apps: [], inited: [] };
  const auth = { get currentUser() { return state.currentUser; } };
  const err = (code) => { const e = new Error(code); e.code = code; return e; };
  const sdk = {
    initializeApp: (cfg) => { state.inited.push(cfg); const app = { cfg }; state.apps.push(app); return app; },
    getApps: () => state.apps,
    getApp: () => state.apps[0],
    getAuth: () => auth,
    GoogleAuthProvider: class {},
    signInWithPopup: async () => {
      state.popupCalls++;
      if (popupError) throw typeof popupError === 'string' ? err(popupError) : popupError;
      state.currentUser = user || fakeUser();
      return { user: state.currentUser };
    },
    signInWithRedirect: async () => { state.redirectCalls++; state.redirected = true; },
    getRedirectResult: async () => { if (redirectError) throw redirectError; return redirectUser ? { user: redirectUser } : null; },
    signOut: async () => { state.signOuts++; state.currentUser = null; },
    onAuthStateChanged: (_a, cb) => { queueMicrotask(() => cb(state.currentUser)); return () => {}; },
    _state: state,
  };
  return { sdk, state, loadSdk: async () => sdk };
}

test('LIVE_CONFIG is the c-thug web app and does not include Analytics', () => {
  assert.equal(LIVE_CONFIG.projectId, 'c-thug');
  assert.equal(LIVE_CONFIG.authDomain, 'c-thug.firebaseapp.com');
  assert.equal(LIVE_CONFIG.databaseURL, 'https://c-thug-default-rtdb.firebaseio.com');
  assert.equal(LIVE_CONFIG.appId, '1:710564417946:web:2ac9686eef82f235d62a23');
  assert.equal('measurementId' in LIVE_CONFIG, false);
  assert.equal(FIREBASE_JS, '13.4.0');
  assert.equal(typeof loadFirebaseSdk, 'function');
});

test('live popup sign-in returns the same token shape as the emulator path', async () => {
  const u = fakeUser();
  const { loadSdk, state } = mockSdk({ user: u });
  const A = new GoogleAuth({ live: LIVE_CONFIG, emulator: null, storage: mem(), loadSdk });
  const out = await A.signInWithGoogle();
  assert.equal(out.uid, 'uid-wes');
  assert.equal(out.email, 'wes@example.com');
  assert.equal(out.name, 'Wes');
  assert.equal(out.idToken, 'id-token-1');
  assert.equal(out.provider, 'google.com');
  assert.ok(out.exp > Date.now());
  assert.equal(A.signedIn, true);
  assert.equal((await A.token()), 'id-token-1');
  const hook = await A.restAuth()();
  assert.deepEqual(hook, { query: { auth: 'id-token-1' } });
  assert.equal(state.popupCalls, 1);
  assert.equal(state.redirectCalls, 0);
  assert.deepEqual(state.inited[0], LIVE_CONFIG);
  assert.ok(!('measurementId' in state.inited[0]));
});

test('popup-blocked falls back to signInWithRedirect and does not throw', async () => {
  const { loadSdk, state } = mockSdk({ popupError: 'auth/popup-blocked' });
  const A = new GoogleAuth({ live: LIVE_CONFIG, emulator: null, storage: mem(), loadSdk });
  const out = await A.signInWithGoogle();
  assert.equal(out, null);
  assert.equal(A.signedIn, false);
  assert.equal(state.popupCalls, 1);
  assert.equal(state.redirectCalls, 1);
});

test('redirect result is picked up in ready()', async () => {
  const u = fakeUser({ uid: 'from-redirect' });
  const { loadSdk } = mockSdk({ redirectUser: u, user: u });
  const A = new GoogleAuth({ live: LIVE_CONFIG, emulator: null, storage: mem(), loadSdk });
  await A.ready();
  assert.equal(A.signedIn, true);
  assert.equal(A.user.uid, 'from-redirect');
});

test('sign-out clears the session and token()', async () => {
  const u = fakeUser();
  const { loadSdk, state } = mockSdk({ user: u });
  const A = new GoogleAuth({ live: LIVE_CONFIG, emulator: null, storage: mem(), loadSdk });
  await A.signInWithGoogle();
  await A.signOut();
  assert.equal(A.signedIn, false);
  assert.equal(await A.token(), null);
  assert.equal(state.signOuts, 1);
});

test('a non-blocked popup error is not swallowed', async () => {
  const { loadSdk, state } = mockSdk({ popupError: 'auth/popup-closed-by-user' });
  const A = new GoogleAuth({ live: LIVE_CONFIG, emulator: null, storage: mem(), loadSdk });
  await assert.rejects(() => A.signInWithGoogle(), /popup-closed-by-user/);
  assert.equal(state.redirectCalls, 0);
});

test('emulator path is unchanged when live is not set', async () => {
  const calls = [];
  const f = async (url, o) => {
    calls.push(url);
    if (String(url).includes('signInWithIdp')) {
      return new Response(JSON.stringify({ localId: 'emu-1', email: 'p@example.com', displayName: '', idToken: 't', refreshToken: 'r', expiresIn: '3600' }));
    }
    throw new Error('unexpected ' + url);
  };
  const A = new GoogleAuth({ emulator: EMULATOR, storage: mem(), fetch: f });
  let err = null; try { await A.signInWithGoogle({ email: 'bad' }); } catch (e) { err = e; }
  assert.ok(err);
  const u = await A.signInWithGoogle({ email: 'p@example.com' });
  assert.equal(u.uid, 'emu-1');
  assert.equal(u.provider, 'google.com');
  assert.ok(calls.every(c => String(c).startsWith('http://127.0.0.1:9099/')));
});

test('live GoogleAuth never constructs an unblocked live RtdbRest (switch stays off)', () => {
  delete process.env.BOG5_ALLOW_LIVE;
  const r = new RtdbRest({ base: LIVE_CONFIG.databaseURL });
  assert.equal(r.blocked, true);
  assert.equal(r.live, true);
});

test('a live RtdbRest still throws LiveWriteBlocked with no fetch', async () => {
  let called = 0; const f = async () => { called++; return new Response('{}'); };
  delete process.env.BOG5_ALLOW_LIVE;
  const r = new RtdbRest({ base: LIVE_CONFIG.databaseURL, fetch: f, allowLive: null });
  await assert.rejects(() => r.get('members/uid-wes'), LiveWriteBlocked);
  await assert.rejects(() => r.set('campaign', { a: 1 }), LiveWriteBlocked);
  assert.equal(called, 0);
});
