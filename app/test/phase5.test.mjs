// Phase 5 app-side tests: the whole test adventure headless (playtest --auto), GM --dry-run writes nothing,
// Ask the GM through the rules (dev server), the painted-portrait layers and their offline fallback.
//   node --test app/test/phase5.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
import { RtdbRest, Bog5Store } from '../storage.js';
import * as A from '../portrait-art.js'; import * as F from '../../engine/src/forge.js'; import { simParty } from '../../engine/test/fixtures.js'; import { repSet } from '../tools/portrait-set.js';
const HERE = path.dirname(fileURLToPath(import.meta.url)); const ROOT = path.resolve(HERE, '..', '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function devServer(port) { const k = spawn('node', [path.join(ROOT, 'app', 'dev-server.mjs'), '--port', String(port), '--fresh'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  for (let i = 0; i < 60; i++) { try { const r = await fetch(`http://127.0.0.1:${port}/app/index.html`); if (r.ok) return k; } catch {} await sleep(150); } k.kill(); throw new Error('dev server did not start'); }
const gm = (port, ...a) => { const r = spawnSync('node', [path.join(ROOT, 'app', 'gm', 'gm.mjs'), ...a, '--target', 'dev', '--base', `http://127.0.0.1:${port}/rtdb`], { cwd: ROOT, encoding: 'utf8' }); return { code: r.status, out: r.stdout + r.stderr }; };
const as = (port, pid) => new Bog5Store(new RtdbRest({ base: `http://127.0.0.1:${port}/rtdb`, auth: async () => ({ query: { auth: 'dev:' + pid } }) }), { owner: pid });

test('playtest --auto plays the test adventure: fight, short rest, level 4, interrupted long rest, verified', { timeout: 240000 }, () => {
  const r = spawnSync('node', [path.join(ROOT, 'app', 'playtest.mjs'), '--auto', '--port', '8779'], { cwd: ROOT, encoding: 'utf8', timeout: 230000 }); const out = (r.stdout + r.stderr).replace(/\x1b\[[0-9;]*m/g, '');
  assert.equal(r.status, 0, out.slice(-3000));
  assert.match(out, /battle victory/); assert.match(out, /rest: short → short benefits/); assert.match(out, /rest: long, interrupted and resumed → long benefits/);
  assert.equal((out.match(/Level 4: done/g) || []).length, 4, 'all four heroes reach level 4 through the engine');
  assert.doesNotMatch(out, /replays to the same state: false/); assert.match(out, /The test adventure is over after [3-9] nights/);
  const last = out.split('\n').filter(l => l.includes('party:')).at(-1); assert.match(last, /L4 31\/31 HP.*L4 40\/40 HP.*L4 30\/30 HP.*L4 31\/31 HP/, 'fixed-average HP at level 4, healed by the long rest');
});

test('gm --dry-run prints every path and value and writes nothing', { timeout: 60000 }, async () => {
  const port = 8778; const k = await devServer(port); const work = path.join(ROOT, 'app', 'gm', 'work', 'dev');
  try { fs.rmSync(work, { recursive: true, force: true });
    const d = gm(port, 'init', '--adventure', 'test', '--dry-run'); assert.equal(d.code, 0, d.out);
    assert.match(d.out, /\[dry-run\] would SET bog_laid\/members\/p1 = \{"pid":"p1","role":"player"\}/); assert.match(d.out, /\[dry-run\] would SET bog_laid\/campaign = .*"adventure":"t1"/); assert.match(d.out, /\[dry-run\] would write file .*adventure\.txt/);
    assert.equal(await as(port, 'p1').campaign().then(c => c.adventure ?? null).catch(() => null), null, 'no campaign was written');
    assert.ok(!fs.existsSync(path.join(work, 'adventure.txt')), 'no work file was written');
    // the real thing, then a dry-run open that must not open the night
    assert.equal(gm(port, 'init', '--adventure', 'test').code, 0);
    const seed = spawnSync('node', [path.join(ROOT, 'app', 'test', 'seed_heroes.mjs'), '--base', `http://127.0.0.1:${port}/rtdb`], { cwd: ROOT, encoding: 'utf8' }); assert.equal(seed.status, 0, seed.stderr);
    const o = gm(port, 'open', '1', '--date', '2026-11-20', '--dry-run'); assert.equal(o.code, 0, o.out); assert.match(o.out, /would SET bog_laid\/nights\/1\/scene = /); assert.match(o.out, /would SET bog_laid\/campaign\/currentNight = 1/);
    assert.equal(await as(port, 'p1').scene(1), null, 'night 1 is still not open'); assert.ok(!fs.existsSync(path.join(work, 'secrets', '1.json')), 'no seed secret written');
  } finally { k.kill(); }
});

test('Ask the GM: players ask as themselves, everyone reads, only the GM answers (words only)', { timeout: 60000 }, async () => {
  const port = 8777; const k = await devServer(port);
  try { assert.equal(gm(port, 'init', '--adventure', 'test').code, 0);
    const q = await as(port, 'p2').ask({ id: 'q1', by: 'p2', night: 1, text: 'Can I shove the Toll Sergeant off the bridge?', about: 'Shove' });
    assert.equal(q.status, 'asked');
    await assert.rejects(() => as(port, 'p2').ask({ id: 'q2', by: 'p3', night: 1, text: 'pretending to be Vex' }), /yourself/);
    await assert.rejects(() => as(port, 'p3').p.set(['asks', 'q3'], { id: 'q3', by: 'p2', night: 1, text: 'forged by p3', at: Date.now(), status: 'asked' }), /401|403|denied|Permission/i);
    await assert.rejects(() => as(port, 'p2').p.update(['asks', 'q1'], { status: 'answered', answer: { text: 'yes!', at: Date.now() } }), /401|403|denied|Permission/i);
    assert.equal((await as(port, 'p4').listAsks()).length, 1, 'the whole table reads the questions');
    const g = gm(port, 'answer', 'q1', '--text', 'Yes: a Shove (Unarmed Strike option) can push it 5 feet; the river is difficult terrain, not a drop.', '--srd', 'Rules Glossary: Unarmed Strike');
    assert.equal(g.code, 0, g.out); assert.match(g.out, /words only/);
    const a = (await as(port, 'p3').listAsks())[0]; assert.equal(a.status, 'answered'); assert.match(a.answer.text, /Shove/); assert.equal(a.answer.srd, 'Rules Glossary: Unarmed Strike');
    assert.match(gm(port, 'asks', '--all').out, /\?q1 answered/);
  } finally { k.kill(); }
});

test('painted portraits: the representative 12 are all in the library; gear is live; a missing painting falls back to the SVG', async () => {
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'app', 'assets', 'portraits', 'manifest.json'), 'utf8')); A.setManifest(m, 'assets/');
  const set = repSet(F, simParty); assert.ok(set.length >= 12); const classes = new Set(set.map(h => h.d.cls)); assert.equal(classes.size, 12, 'every class'); assert.ok(new Set(set.map(h => h.d.species)).size >= 9, 'varied species');
  for (const h of set) { const L = A.lookOf(h.d, h.ch); assert.ok(A.paintingFor(L), `${h.d.name} has a painting`); assert.ok(fs.existsSync(path.join(ROOT, 'app', 'assets', 'portraits', m.portraits[A.lookKey(L)].file)));
    const p = A.promptFor(L); assert.match(p, /never comic/); assert.match(p, /no weapons/i); }
  const p1 = set[0]; const before = A.layers(p1.d, p1.ch); assert.ok(before.painted); assert.match(before.style, /gear\/w-mace\.webp/); assert.match(before.style, /gear\/shield\.webp/); assert.match(before.style, /gear\/armor-chain\.webp/);
  // an upgrade shows: plate armor + a magic weapon swap the overlay, the painting stays
  const ch2 = structuredClone(p1.ch); ch2.inventory.find(i => i.slot === 'armor').id = 'plate_armor'; ch2.inventory.find(i => i.slot === 'main').magic = true;
  const after = A.layers(p1.d, ch2); assert.equal(after.paint, before.paint); assert.match(after.style, /armor-plate\.webp/); assert.match(after.style, /radial-gradient/);
  // a look with no painting (new hair colour) = the procedural SVG alone, which already draws the gear
  const d3 = { ...p1.d, look: { ...p1.d.look, hair: '#F2F2F2' } }; const none = A.layers(d3, p1.ch); assert.equal(none.painted, false); assert.doesNotMatch(none.style, /gear\//); assert.match(none.style, /data:image\/svg\+xml/);
  // a painting that fails to load (offline) is dropped the same way
  A.markBad(before.paint); assert.equal(A.layers(p1.d, p1.ch).painted, false);
  for (const [n, d] of Object.entries(m.gear)) assert.ok(d[0] > 50 && d[1] > 50, n);
});
