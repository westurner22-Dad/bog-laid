// Scorching Ray leftover rays (Night 158): when an early ray drops the target, remaining rays redirect
// to the nearest standing foe in range and line of sight, matching Magic Missile's leftover-dart helper.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { startEncounter, rebuild } from '../src/index.js';
import { castSpell } from '../src/combat.js';
import { Rigged, party } from './helpers.js';

const tx = (g, fn) => { g.begin('test'); try { return fn(); } finally { g.end(); } };
const C = (g, u) => g.state.encounter.combatants[u];
const notes = g => g.log.flatMap(e => e.notes || []);
const rolls = g => g.log.flatMap(e => e.rolls || []);
const night = (g, n) => { g.state.meta.night = n; g.initial.meta.night = n; return g; };

function fight({ seed, faces, foes, hp1 = null, map, nightNo = 20 } = {}) {
  const d = new Rigged(); const g = night(party(seed, d), nightNo);
  startEncounter(g, { name: 'x', map: map || { w: 20, h: 8, terrain: {} }, party: [{ cid: 'edgington', pos: [1, 1] }], foes });
  if (hp1 != null) C(g, 'f1').hp.cur = hp1;
  d.push(...faces);
  tx(g, () => castSpell(g, {}, C(g, 'edgington'), 'scorching_ray', 2, [C(g, 'f1')]));
  return g;
}

test('Scorching Ray: ray 1 drops the target and the rest redirect to the nearest foe', () => {
  const g = fight({
    seed: 'sr-redirect',
    hp1: 1,
    foes: [{ monster: 'bandit', pos: [3, 1] }, { monster: 'bandit', pos: [6, 1] }, { monster: 'bandit', pos: [4, 1] }],
    faces: [15, 3, 3, 15, 2, 2, 15, 4, 1],
  });
  const ns = notes(g);
  assert.equal(C(g, 'f1').hp.cur, 0);
  assert.ok(C(g, 'f3').hp.cur < 11, 'nearest remaining foe (Bandit 3) takes the leftover rays');
  assert.equal(C(g, 'f2').hp.cur, 11, 'farther foe is not chosen while a nearer one stands');
  assert.equal(ns.filter(l => /^The next ray turns toward Bandit 3\.$/.test(l)).length, 2);
  assert.equal(ns.filter(l => /Edgington → Bandit 1 \(Scorching Ray\):/.test(l)).length, 1);
  assert.equal(ns.filter(l => /Edgington → Bandit 3 \(Scorching Ray\):/.test(l)).length, 2);
  assert.equal(rolls(g).filter(r => /attack vs /.test(r.why)).length, 3, 'each redirected ray rolls its own attack');
  assert.deepEqual(rebuild(g.log, g.initial), g.state);
});

test('Scorching Ray: ray 1 drops the target and leftover rays fizzle when no other foe is in range', () => {
  const g = fight({
    seed: 'sr-fizzle',
    hp1: 1,
    foes: [{ monster: 'bandit', pos: [4, 1] }, { monster: 'bandit', pos: [15, 1] }],
    faces: [15, 3, 3],
  });
  const ns = notes(g);
  assert.equal(C(g, 'f1').hp.cur, 0);
  assert.equal(C(g, 'f2').hp.cur, 11, 'the out-of-range foe is not a valid redirect');
  assert.match(ns.join('\n'), /2 rays fizzle: no one left to hit\./);
  assert.equal(ns.filter(l => /turns toward/.test(l)).length, 0);
  assert.equal(rolls(g).filter(r => /attack vs /.test(r.why)).length, 1, 'fizzled rays draw no attack rolls');
  assert.deepEqual(rebuild(g.log, g.initial), g.state);
});

test('Scorching Ray: a surviving target keeps every ray and the same rolls', () => {
  const faces = [15, 1, 1, 16, 2, 2, 17, 3, 1];
  const g = fight({
    seed: 'sr-survive',
    foes: [{ monster: 'bandit', pos: [4, 1] }, { monster: 'bandit', pos: [5, 1] }],
    faces,
  });
  const ns = notes(g);
  assert.ok(C(g, 'f1').hp.cur > 0);
  assert.equal(C(g, 'f1').hp.cur, 11 - 2 - 4 - 4);
  assert.equal(C(g, 'f2').hp.cur, 11);
  assert.equal(ns.filter(l => /turns toward|fizzle/.test(l)).length, 0);
  assert.equal(ns.filter(l => /Edgington → Bandit 1 \(Scorching Ray\):/.test(l)).length, 3);
  const atk = rolls(g).filter(r => /attack vs Bandit 1/.test(r.why));
  const dmg = rolls(g).filter(r => r.why === 'Scorching Ray damage');
  assert.deepEqual(atk.map(r => r.nat), [15, 16, 17]);
  assert.deepEqual(dmg.map(r => r.total), [2, 4, 4]);
  assert.deepEqual(rebuild(g.log, g.initial), g.state);
});
