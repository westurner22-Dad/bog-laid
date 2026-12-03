// Wes (Nov 29): a night completes only when Wes says so. No auto-resolve at the cutoff or when all players lock.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import { spawnSync } from 'node:child_process';
import * as N from '../../engine/src/night.js';
const GM = new URL('../gm/gm.mjs', import.meta.url).pathname; const TABLE = fs.readFileSync(new URL('../table.js', import.meta.url), 'utf8');
test('engine: auto-resolve is off and status only reports readiness', () => {
  assert.equal(N.AUTO_RESOLVE, false);
  const players = [{ pid: 'p1' }, { pid: 'p2' }]; const scene = { cutoffMs: 2000, status: 'open' };
  assert.equal(N.tableStatus(scene, { p1: { locked: true }, p2: { locked: true } }, players, 1000).autoResolve, false);
  assert.equal(N.tableStatus(scene, {}, players, 3000).autoResolve, false);
});
test('players can still lock and unlock before the cutoff, and not after (unchanged)', () => {
  assert.equal(N.canAct({ status: 'open', cutoffMs: 2000 }, 1000), true);
  assert.equal(N.canAct({ status: 'open', cutoffMs: 2000 }, 2000), false);
});
test('gm resolve refuses without an explicit go', () => {
  for (const extra of [[], ['--wes-said-so'], ['--wes-said-so', '--dry-run']]) {
    const r = spawnSync(process.execPath, [GM, 'resolve', '1', ...extra], { encoding: 'utf8', env: (() => { const e = { ...process.env }; delete e.BOG5_SA_JSON; delete e.BOG4_SA_JSON; delete e.BOG5_ALLOW_LIVE; return e; })() });
    assert.notEqual(r.status, 0); assert.match(r.stdout + r.stderr, /only when Wes says so/);
  }
});
test('table text no longer promises an automatic resolve', () => {
  for (const bad of ['or as soon as all', 'The GM can resolve early', "'9:00 PM'}", 'miss the 9:00 PM PT cutoff', 'Locked at the 9:00 PM PT cutoff']) assert.ok(!TABLE.includes(bad), bad);
  assert.ok(TABLE.includes('The GM resolves the night'));
});
test('no deadline: sentinel cutoff keeps players able to act; table text says orders stay open until everyone locks', () => {
  const sc = { status: 'open', cutoffMs: N.NO_CUTOFF_MS };
  assert.equal(N.noDeadline(sc), true); assert.equal(N.canAct(sc, Date.now()), true); assert.equal(N.canAct(sc, Date.now() + 50 * 365 * 864e5), true);
  assert.equal(N.noDeadline({ cutoffMs: Date.parse('2026-12-10T21:00:00-08:00') }), false);
  assert.equal(N.tableStatus(sc, {}, [{ pid: 'p1' }], Date.now()).open, true);
  assert.ok(TABLE.includes('Orders stay open until everyone locks')); assert.ok(!TABLE.includes("'With the GM'"));
  for (const f of ['arc1', 'missions', 'testadv', 'sidequests']) assert.ok(!/9:00 PM PT/.test(fs.readFileSync(new URL(`../content/${f}.js`, import.meta.url), 'utf8')), f);
});
