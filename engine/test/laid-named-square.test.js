// Named grid squares for area spells. Board labels match the battle map:
// column A = x 0, row 1 = y 0, so I7 = [8, 6] and I6 = [8, 5].
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { Game, startEncounter, resolveBattle, rebuild, actions as A } from '../src/index.js';
import { zoneContains } from '../src/combat.js';
import { parseNamedSquare, squareLabel } from '../src/squares.js';
import * as N from '../src/night.js';
import { Rigged, quickBuild } from './helpers.js';

const C = (g, u) => g.state.encounter.combatants[u];
const notes = g => g.log.flatMap(e => e.notes || []);
const rolls = g => g.log.flatMap(e => e.rolls || []);

function laidGame(dice, seed = 'laid-named-square') {
  const g = new Game({ seed, dice });
  g.event('meta', {}, () => { g.set(['meta', 'allRulesOn'], true); g.set(['meta', 'night'], 12); });
  return g;
}
function bardSpec() {
  const bard = quickBuild('bard', 5, { id: 'bard', name: 'Bard' });
  const prep = [...(bard.prepared || [])];
  if (!prep.includes('stinking_cloud')) prep[prep.length - 1] = 'stinking_cloud';
  if (!prep.includes('shatter')) prep[Math.max(0, prep.length - 2)] = 'shatter';
  bard.prepared = prep;
  return bard;
}
function night166Fight(dice) {
  const d = dice || new Rigged();
  const g = laidGame(d);
  A.addCharacter(g, bardSpec());
  startEncounter(g, {
    name: 'night-166',
    map: { w: 12, h: 8, terrain: {} },
    party: [{ cid: 'bard', pos: [2, 5] }],
    foes: [
      { monster: 'goblin_warrior', pos: [3, 5], name: 'Near clerk' },
      { monster: 'goblin_warrior', pos: [10, 5], name: 'Far clerk' },
    ],
  });
  g.state.encounter.order = ['bard', 'f1', 'f2'];
  g.state.encounter.turn = 0;
  return { g, d };
}
function castCloud(g, orders) {
  g.state.encounter.status = 'awaiting_orders';
  resolveBattle(g, { bard: orders }, { maxRounds: 1, cutoffAfterTurns: 1 });
}

test('board labels: I7 is [8,6] and I6 is [8,5]', () => {
  assert.equal(squareLabel([8, 6]), 'I7');
  assert.equal(squareLabel([8, 5]), 'I6');
  assert.deepEqual(parseNamedSquare('I7').pos, [8, 6]);
  assert.deepEqual(parseNamedSquare('I6').pos, [8, 5]);
});

test('Night 166: Stinking Cloud named on I6 catches the foe at [10,5]', () => {
  const { g } = night166Fight();
  const orders = N.applyCombatWriteIn(
    { thisRound: { move: 'hold', action: { do: 'cast', spell: 'stinking_cloud', target: 'nearest' } } },
    { text: 'Stinking cloud to I6', mapped: N.mapCombatWriteIn('Stinking cloud to I6') },
  );
  assert.equal(orders.thisRound.action.square, 'I6');
  castCloud(g, orders);
  const z = g.state.encounter.zones[0];
  assert.ok(z, 'cloud is placed');
  assert.deepEqual(z.origin, [8, 5]);
  assert.equal(zoneContains(g, z, [10, 5]), true, 'foe at [10,5] is inside a cloud centered on I6');
  assert.equal(zoneContains(g, z, [3, 5]), false, 'the nearer clerk is outside a cloud centered on I6');
  assert.ok(notes(g).some(l => /places Stinking Cloud on I6/.test(l)));
  assert.deepEqual(rebuild(g.log, g.initial), g.state);
});

test('a named square is used from planner intent without a write-in', () => {
  const { g } = night166Fight();
  castCloud(g, { thisRound: { move: 'hold', action: { do: 'cast', spell: 'stinking_cloud', target: 'nearest', square: 'I6' } } });
  assert.deepEqual(g.state.encounter.zones[0].origin, [8, 5]);
  assert.equal(zoneContains(g, g.state.encounter.zones[0], [10, 5]), true);
});

test('an out-of-range named square falls back to the nearest foe', () => {
  const { g } = night166Fight();
  // Shatter range is 60 ft. L8 = [11, 7] is 90+ ft from the bard at [2,5] on 10-ft squares.
  castCloud(g, { thisRound: { move: 'hold', action: { do: 'cast', spell: 'shatter', target: 'nearest', square: 'L8' } } });
  assert.ok(notes(g).some(l => /named square L8 is out of range/.test(l) && /falls back to the nearest foe/.test(l)));
  assert.ok(C(g, 'f1').hp.cur < C(g, 'f1').maxHp || C(g, 'f1').hp.cur === 0, 'nearest foe is still the Shatter center');
});

test('an off-map named square falls back to the nearest foe', () => {
  const { g } = night166Fight();
  castCloud(g, { thisRound: { move: 'hold', action: { do: 'cast', spell: 'stinking_cloud', target: 'nearest', square: 'Z9' } } });
  const z = g.state.encounter.zones[0];
  assert.deepEqual(z.origin, [3, 5], 'fallback centers the cloud on the nearest foe');
  assert.ok(notes(g).some(l => /named square Z9 is off the map/.test(l) && /falls back to the nearest foe/.test(l)));
});

test('lowercase and spacing variants parse to the same square', () => {
  for (const text of ['I7', 'i7', 'on I7', 'to I7', 'at square I7', 'on i7', 'to i 7', 'at square I 7', 'Cast stinking cloud on I7']) {
    const sq = parseNamedSquare(text);
    assert.ok(sq, text);
    assert.equal(sq.label, 'I7', text);
    assert.deepEqual(sq.pos, [8, 6], text);
  }
  const { g } = night166Fight();
  const mapped = N.mapCombatWriteIn('cast stinking cloud on i 6');
  assert.equal(mapped.do, 'cast');
  assert.equal(mapped.spell, 'stinking_cloud');
  assert.equal(mapped.square, 'I6');
  const orders = N.applyCombatWriteIn(
    { thisRound: { move: 'hold', action: { do: 'attack', target: 'nearest' } } },
    { text: 'cast stinking cloud on i 6', mapped },
  );
  castCloud(g, orders);
  assert.deepEqual(g.state.encounter.zones[0].origin, [8, 5]);
});

test('a write-in with no square behaves exactly as before, with identical rolls', () => {
  const run = text => {
    const d = new Rigged('named-square-baseline');
    const { g } = night166Fight(d);
    let orders = { thisRound: { move: 'hold', action: { do: 'cast', spell: 'stinking_cloud', target: 'nearest' } } };
    if (text) orders = N.applyCombatWriteIn(orders, { text, mapped: N.mapCombatWriteIn(text) });
    castCloud(g, orders);
    return { origin: g.state.encounter.zones[0]?.origin, rolls: rolls(g).map(r => ({ why: r.why, nat: r.nat, total: r.total, faces: r.faces })), notes: notes(g) };
  };
  const plain = run(null);
  const writeIn = run('Cast stinking cloud');
  assert.deepEqual(plain.origin, [3, 5], 'no square still centers on the nearest foe');
  assert.deepEqual(writeIn.origin, plain.origin);
  assert.deepEqual(writeIn.rolls, plain.rolls);
  assert.equal(writeIn.notes.some(l => /named square/.test(l)), false);
});

test('Shatter named on a square recomputes who is inside, allies included', () => {
  const d = new Rigged();
  const g = laidGame(d, 'laid-named-shatter');
  A.addCharacter(g, bardSpec());
  A.addCharacter(g, quickBuild('paladin', 5, { id: 'pal', name: 'Pal' }));
  startEncounter(g, {
    name: 'shatter-square',
    map: { w: 12, h: 8, terrain: {} },
    party: [{ cid: 'bard', pos: [6, 6] }, { cid: 'pal', pos: [8, 6] }],
    foes: [{ monster: 'goblin_warrior', pos: [4, 1], name: 'Clerk' }],
  });
  g.state.encounter.order = ['bard', 'pal', 'f1'];
  g.state.encounter.turn = 0;
  const palHp = g.state.chars.pal.hp.cur;
  d.q = []; d.push(4, 4, 4, 1, 2);
  g.state.encounter.status = 'awaiting_orders';
  resolveBattle(g, {
    bard: { thisRound: { move: 'hold', action: { do: 'cast', spell: 'shatter', target: 'nearest', square: 'I7' } } },
    pal: { thisRound: { move: 'hold', action: { do: 'dodge' } } },
  }, { maxRounds: 1, cutoffAfterTurns: 1 });
  assert.ok(notes(g).some(l => /places Shatter on I7/.test(l)));
  assert.ok(g.state.chars.pal.hp.cur < palHp, 'ally on I7 is inside the named Shatter');
  assert.ok(notes(g).some(l => /^Pal is caught in the Shatter\.$/.test(l)));
  assert.equal(C(g, 'f1').hp.cur, C(g, 'f1').maxHp, 'the nearer clerk is outside the named square');
  assert.deepEqual(rebuild(g.log, g.initial), g.state);
});
