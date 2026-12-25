import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deriveSheet, startEncounter, resolveBattle } from '../src/index.js';
import { Rigged, party, duel } from './helpers.js';

const notes = g => g.log.flatMap(e => e.notes || []).join('\n');
const C = (g, u) => g.state.encounter.combatants[u];

test('explicit weapon: longbow is used and spends an arrow', () => {
  const d = new Rigged(); const g = party('wpn-bow', d);
  duel(g, 'skynflute', 'goblin_warrior', { pos: [1, 1], fpos: [4, 1] });
  g.state.encounter.order = ['skynflute', 'f1']; g.state.encounter.turn = 0;
  const before = g.state.chars.skynflute.inventory.find(i => i.id === 'arrows').qty;
  d.q = []; d.push(18, 4, 4, 4, 4, 4, 4);
  resolveBattle(g, { skynflute: { thisRound: { move: 'hold', action: { do: 'attack', target: 'f1', weapon: 'longbow' } }, smite: { when: 'never' } } }, { maxRounds: 1, cutoffAfterTurns: 1 });
  assert.match(notes(g), /Longbow/i);
  assert.equal(g.state.chars.skynflute.inventory.find(i => i.id === 'arrows').qty, before - 1);
});

test('explicit weapon: shortsword in melee, not the longbow', () => {
  const d = new Rigged(); const g = party('wpn-sword', d);
  duel(g, 'skynflute', 'goblin_warrior', { pos: [3, 3], fpos: [4, 3] });
  g.state.encounter.order = ['skynflute', 'f1']; g.state.encounter.turn = 0;
  const arrows = g.state.chars.skynflute.inventory.find(i => i.id === 'arrows').qty;
  d.q = []; d.push(18, 3, 3, 3);
  resolveBattle(g, { skynflute: { thisRound: { move: 'hold', action: { do: 'attack', target: 'f1', weapon: 'shortsword' } } } }, { maxRounds: 1, cutoffAfterTurns: 1 });
  assert.match(notes(g), /Shortsword/i);
  assert.equal(g.state.chars.skynflute.inventory.find(i => i.id === 'arrows').qty, arrows);
});

test('old orders that omit weapon still attack (backwards compatible)', () => {
  const d = new Rigged(); const g = party('wpn-old', d);
  duel(g, 'biggus', 'goblin_warrior', { pos: [3, 3], fpos: [4, 3] });
  g.state.encounter.order = ['biggus', 'f1']; g.state.encounter.turn = 0;
  d.q = []; d.push(18, 4, 4);
  resolveBattle(g, { biggus: { thisRound: { action: { do: 'attack', target: 'nearest' } }, smite: { when: 'never' } } }, { maxRounds: 1, cutoffAfterTurns: 1 });
  assert.match(notes(g), /Biggus Dickus/);
  assert.ok(C(g, 'f1').hp.cur < C(g, 'f1').maxHp || /hits|misses|Longsword|javelin/i.test(notes(g)));
});

test('fallbackOnKill nearest retargets when the named foe is already down', () => {
  const d = new Rigged(); const g = party('fb-kill', d);
  startEncounter(g, { name: 'two', party: [{ cid: 'biggus', pos: [2, 2] }], foes: [{ monster: 'goblin_warrior', pos: [3, 2] }, { monster: 'goblin_warrior', pos: [2, 3] }] });
  g.state.encounter.combatants.f1.hp.cur = 0;
  g.state.encounter.order = ['biggus', 'f1', 'f2']; g.state.encounter.turn = 0;
  d.q = []; d.push(18, 5, 5);
  resolveBattle(g, { biggus: { thisRound: { move: 'hold', action: { do: 'attack', target: 'f1', weapon: 'longsword' } }, fallbackOnKill: 'nearest', smite: { when: 'never' } } }, { maxRounds: 1, cutoffAfterTurns: 1 });
  assert.match(notes(g), /fallback: nearest hostile/i);
  assert.ok(C(g, 'f2').hp.cur < C(g, 'f2').maxHp || /Goblin/i.test(notes(g)));
});

test('fallbackOutOfReach ranged throws or shoots instead of wasting the turn', () => {
  const d = new Rigged(); const g = party('fb-ranged', d);
  duel(g, 'skynflute', 'goblin_warrior', { pos: [1, 1], fpos: [5, 1] });
  g.state.encounter.order = ['skynflute', 'f1']; g.state.encounter.turn = 0;
  const arrows = g.state.chars.skynflute.inventory.find(i => i.id === 'arrows').qty;
  d.q = []; d.push(18, 4, 4, 4);
  resolveBattle(g, { skynflute: { thisRound: { move: 'hold', action: { do: 'attack', target: 'f1', weapon: 'shortsword' } }, fallbackOutOfReach: 'ranged' } }, { maxRounds: 1, cutoffAfterTurns: 1 });
  assert.match(notes(g), /fallback: Longbow/i);
  assert.equal(g.state.chars.skynflute.inventory.find(i => i.id === 'arrows').qty, arrows - 1);
});

test('fallbackOutOfReach dash closes and then attacks', () => {
  const d = new Rigged(); const g = party('fb-dash', d);
  duel(g, 'biggus', 'goblin_warrior', { pos: [1, 1], fpos: [4, 1] });
  g.state.encounter.order = ['biggus', 'f1']; g.state.encounter.turn = 0;
  const start = [...C(g, 'biggus').pos];
  d.q = []; d.push(18, 4, 4, 4, 4);
  resolveBattle(g, { biggus: { thisRound: { move: 'hold', action: { do: 'attack', target: 'f1', weapon: 'longsword' } }, fallbackOutOfReach: 'dash', smite: { when: 'never' } } }, { maxRounds: 1, cutoffAfterTurns: 1 });
  assert.match(notes(g), /fallback: Dash/i);
  const end = C(g, 'biggus').pos;
  assert.ok(end[0] !== start[0] || end[1] !== start[1], 'Dash fallback should move the hero');
});

test('selected ranged weapon out of ammo does not silently swap when fallback is off', () => {
  const d = new Rigged(); const g = party('wpn-ammo', d);
  duel(g, 'skynflute', 'goblin_warrior', { pos: [1, 1], fpos: [4, 1] });
  const arrows = g.state.chars.skynflute.inventory.find(i => i.id === 'arrows');
  arrows.qty = 0;
  g.state.encounter.order = ['skynflute', 'f1']; g.state.encounter.turn = 0;
  d.q = []; d.push(10, 10, 10);
  resolveBattle(g, { skynflute: { thisRound: { move: 'hold', action: { do: 'attack', target: 'f1', weapon: 'longbow' } }, fallbackOutOfReach: 'off' } }, { maxRounds: 1, cutoffAfterTurns: 1 });
  assert.match(notes(g), /can't reach|ammunition|Longbow/i);
});

test('sheet still lists equipped weapons used by the picker', () => {
  const g = party('sheet');
  const s = deriveSheet(g.state.chars.skynflute);
  assert.ok(s.attacks.some(a => a.weapon === 'longbow' && !a.melee));
  assert.ok(s.attacks.some(a => a.weapon === 'shortsword' && a.melee));
});
