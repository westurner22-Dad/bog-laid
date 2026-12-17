// Magic Missile dart lines (Wes, Dec 17 2026: "Fix darts going forward"): from Night 77 each dart writes its target and damage to the log notes.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { startEncounter, rebuild } from '../src/index.js';
import { castSpell, MM_DART_LINES_NIGHT } from '../src/combat.js';
import { Rigged, party } from './helpers.js';
const tx = (g, fn) => { g.begin('test'); try { return fn(); } finally { g.end(); } };
const C = (g, u) => g.state.encounter.combatants[u];
const notes = g => g.log.flatMap(e => e.notes || []);
const night = (g, n) => { g.state.meta.night = n; g.initial.meta.night = n; return g; };
function cast(n, seed, faces, hp1 = null) {
  const d = new Rigged(); const g = night(party(seed, d), n);
  startEncounter(g, { name: 'x', party: [{ cid: 'edgington', pos: [1, 1] }], foes: [{ monster: 'bandit', pos: [5, 1] }, { monster: 'bandit', pos: [6, 1] }] });
  if (hp1 != null) C(g, 'f1').hp.cur = hp1;
  d.push(...faces);
  tx(g, () => castSpell(g, {}, C(g, 'edgington'), 'magic_missile', 1, [C(g, 'f1')]));
  return g;
}

test('Night 77 on: each Magic Missile dart writes a line with its target and damage', () => {
  assert.equal(MM_DART_LINES_NIGHT, 77);
  const g = cast(77, 'mm-lines-77', [4, 2, 3]);
  const darts = notes(g).filter(l => /^Magic Missile dart → /.test(l));
  assert.equal(darts.length, 3);
  const rolls = g.log.flatMap(e => e.rolls || []).filter(r => r.why === 'dart').map(r => r.total);
  assert.deepEqual(darts, rolls.map(v => `Magic Missile dart → ${C(g, 'f1').name}: ${v} force.`));
  assert.deepEqual(rolls, [5, 3, 4]);
});

test('Night 77 on: a dart that drops a foe is followed by the usual fall line', () => {
  const g = cast(77, 'mm-lines-drop', [4, 2, 3], 1);
  const ns = notes(g); const i = ns.findIndex(l => /^Magic Missile dart → /.test(l));
  assert.ok(i >= 0); assert.match(ns[i + 1], /falls\.|settles|stops/);
  assert.ok(ns.some(l => /next dart turns toward/.test(l)), 'leftover darts still turn to the next foe');
  assert.ok(ns.filter(l => /^Magic Missile dart → /.test(l)).length >= 2);
});

test('Nights before 77 keep the old notes (no dart lines), and the log still replays to the same state', () => {
  for (const n of [20, 74, 76]) {
    const g = cast(n, 'mm-lines-' + n, [4, 2, 3]);
    assert.equal(notes(g).filter(l => /Magic Missile dart/.test(l)).length, 0, 'night ' + n);
  }
  const g = cast(77, 'mm-lines-replay', [4, 2, 3]);
  assert.deepEqual(rebuild(g.log, g.initial), g.state);
});
