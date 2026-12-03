// Runs the bog5 rules matrix against the real Firebase RTDB emulator (project demo-c-thug, offline) and checks
// that the dev-server evaluator agreed on every case. Started by app/test/run-emulator.sh via emulators:exec.
import fs from 'node:fs'; import path from 'node:path';
import { RtdbRest } from '../storage.js'; import { runMatrix } from './rules-matrix.mjs';
const HERE = path.dirname(new URL(import.meta.url).pathname);
const host = process.env.FIREBASE_DATABASE_EMULATOR_HOST || '127.0.0.1:9000'; const base = `http://${host}`; const ns = 'c-thug-default-rtdb';
// unsigned ID tokens are accepted by the emulator only (alg "none"); production rejects them
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const idToken = uid => `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ iss: 'https://securetoken.google.com/demo-c-thug', aud: 'demo-c-thug', sub: uid, user_id: uid, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600, auth_time: Math.floor(Date.now() / 1000), firebase: { sign_in_provider: 'custom', identities: {} } })}.`;
const client = who => new RtdbRest({ base, ns, auth: async () => who === 'admin' ? { headers: { Authorization: 'Bearer owner' } } : who ? { query: { auth: idToken(who) } } : null });
const res = await runMatrix(client, { log: s => console.log('  ' + s) });
// sibling root untouched by bog5 rules (placeholder bog4 node in the test rules denies everything)
const sib = await fetch(`${base}/bog4.json?ns=${ns}&auth=${idToken('p1')}`); res.push({ name: 'member reads sibling bog4/', want: 'deny', got: sib.status === 401 ? 'deny' : 'allow' }); res.at(-1).ok = res.at(-1).want === res.at(-1).got;
const dev = fs.existsSync(path.join(HERE, 'rules-matrix.dev.json')) ? JSON.parse(fs.readFileSync(path.join(HERE, 'rules-matrix.dev.json'))) : [];
const disagree = dev.filter(d => { const e = res.find(r => r.name === d.name); return e && e.got !== d.got; });
fs.writeFileSync(path.join(HERE, 'rules-matrix.emulator.json'), JSON.stringify(res, null, 1));
const bad = res.filter(r => !r.ok);
console.log(`\nemulator: ${res.length - bad.length}/${res.length} cases as expected; dev evaluator disagrees on ${disagree.length}${disagree.length ? ': ' + disagree.map(d => d.name).join('; ') : ''}`);
process.exit(bad.length || disagree.length ? 1 : 0);
