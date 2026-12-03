// P3-4 on the emulators only: a player signs in with the Google provider (Auth emulator, fake Google account),
// is refused until the GM links the uid to a seat, then acts as that seat and only that seat. Token refresh too.
import { GoogleAuth, EMULATOR } from '../auth.js'; import { RtdbRest, Bog5Store } from '../storage.js';
const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) }; };
const admin = new RtdbRest({ base: EMULATOR.rtdb, ns: EMULATOR.ns, auth: async () => ({ headers: { Authorization: 'Bearer owner' } }) });
const out = []; const ok = (name, cond) => { out.push({ name, ok: !!cond }); console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${name}`); };
const denied = async fn => { try { await fn(); return false; } catch (e) { return e.status === 401 || e.status === 403 || /denied/i.test(e.message); } };
await admin.set('', null); await admin.set('campaign', { adventureStarted: false, host: 'p1', players: { p1: { name: 'Wes' }, p2: { name: 'Player 2' } } });
const A = new GoogleAuth({ emulator: EMULATOR, storage: mem() });
let err = null; try { await A.signInWithGoogle({ email: 'not-an-email' }); } catch (e) { err = e; } ok('bad email refused before any request', err);
const u = await A.signInWithGoogle({ email: 'player2@example.com', name: 'Player Two' });
ok('Google sign-in through the Auth emulator returns a uid + ID token', u.uid && u.idToken && u.provider === 'google.com');
const B = new GoogleAuth({ emulator: EMULATOR, storage: mem() }); const u2 = await B.signInWithGoogle({ email: 'player2@example.com' }); ok('same Google account → same uid', u2.uid === u.uid);
const rest = new RtdbRest({ base: EMULATOR.rtdb, ns: EMULATOR.ns, auth: A.restAuth() });
ok('unlinked account has no seat', (await A.seat(rest)) === null);
ok('unlinked account cannot read the campaign', await denied(() => rest.get('campaign')));
await admin.set(['members', u.uid], { pid: 'p2', role: 'player', email: 'player2@example.com' }); // what `gm link <uid> p2` writes
ok('after gm link the account is seat p2', (await A.seat(rest)) === 'p2');
const store = new Bog5Store(rest, { owner: 'p2' });
ok('linked account reads the campaign', (await store.campaign()).host === 'p1');
await store.putStance('support'); ok('linked account sets its own stance', (await admin.get(['stances', 'p2'])) === 'support');
ok('linked account cannot set seat p1\u2019s stance', await denied(() => store.putStance('aggressive', 'p1')));
ok('linked account cannot file an issue as p1', await denied(() => rest.set(['issues', 'gx'], { id: 'gx', by: 'p1', cat: 'bug', text: 'not me', status: 'filed', at: 1 })));
await rest.set(['issues', 'g1'], { id: 'g1', by: 'p2', cat: 'ui', text: 'Shop button is small', status: 'filed', at: 1 }); ok('linked account files an issue as p2', (await admin.get(['issues', 'g1', 'by'])) === 'p2');
A.user.exp = Date.now() - 1; const t0 = A.user.idToken; const t1 = await A.token(); ok('expired ID token refreshes', t1 && A.user.exp > Date.now());
void t0; ok('refreshed token still works', (await store.campaign()).host === 'p1');
A.signOut(); ok('signed out: no token', !A.signedIn && (await A.token()) === null);
const bad = out.filter(x => !x.ok); console.log(`\ngoogle sign-in (emulator): ${out.length - bad.length}/${out.length} ok`); process.exit(bad.length ? 1 : 0);
