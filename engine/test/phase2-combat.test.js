import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startEncounter, resolveBattle, evaluateMopUp } from '../src/index.js';
import { mapView } from '../src/night.js';
import { Rigged, party, duel } from './helpers.js';

const notes = g => g.log.flatMap(e => e.notes || []).join('\n');
const C = (g, u) => g.state.encounter.combatants[u];
const slotsSpent = g => JSON.stringify(Object.fromEntries(Object.entries(g.state.chars).map(([id, c]) => [id, { slots: c.slotsSpent, res: c.resSpent, ammo: (c.inventory || []).filter(i => /arrow|bolt|bullet/.test(i.id)).map(i => [i.id, i.qty]) }])));

const BRAZIER = { id: 'brazier', label: 'Tip Brazier', pos: [3, 3], range: 1, oneUse: true, target: 'nearest', effect: { kind: 'damage', damage: 4, type: 'fire', flag: 'brazier_tipped' } };

test('hazard: in range, one-use, damage + flag, used state stays on battleView', () => {
  const d = new Rigged(); const g = party('hz-ok', d);
  startEncounter(g, { name: 'haz', party: [{ cid: 'biggus', pos: [3, 2] }], foes: [{ monster: 'goblin_warrior', pos: [4, 3] }], hazards: [BRAZIER] });
  g.state.encounter.order = ['biggus', 'f1']; g.state.encounter.turn = 0;
  const hp0 = C(g, 'f1').hp.cur;
  d.q = []; d.push(4, 4, 4, 4, 4, 4);
  resolveBattle(g, { biggus: { thisRound: { move: 'hold', action: { do: 'hazard', hazardId: 'brazier' } }, smite: { when: 'never' } } }, { maxRounds: 1, cutoffAfterTurns: 1 });
  assert.equal(g.state.encounter.hazards[0].used, true);
  assert.ok(C(g, 'f1').hp.cur <= hp0 - 4 || C(g, 'f1').hp.cur === 0);
  assert.equal(g.state.story?.flags?.brazier_tipped, true);
  assert.match(notes(g), /Tip Brazier/);
  assert.ok(g.log.some(e => e.hazard?.type === 'hazard' || e.type === 'hazard' || e.t === 'turn' && e.hazard));
  const view = mapView(g);
  assert.equal(view.hazards[0].used, true);
});

test('hazard: out of range does not spend the hazard', () => {
  const d = new Rigged(); const g = party('hz-far', d);
  startEncounter(g, { name: 'haz', party: [{ cid: 'biggus', pos: [0, 0] }], foes: [{ monster: 'goblin_warrior', pos: [8, 8] }], hazards: [{ ...BRAZIER, pos: [6, 6] }] });
  g.state.encounter.order = ['biggus', 'f1']; g.state.encounter.turn = 0;
  d.q = []; d.push(4, 4, 4, 4);
  resolveBattle(g, { biggus: { thisRound: { move: 'hold', action: { do: 'hazard', hazardId: 'brazier' } }, smite: { when: 'never' } } }, { maxRounds: 1, cutoffAfterTurns: 1 });
  assert.equal(g.state.encounter.hazards[0].used, false);
  assert.match(notes(g), /can't reach|out of range|Tip Brazier/i);
});

test('hazard: already used stays spent and cannot fire twice', () => {
  const d = new Rigged(); const g = party('hz-used', d);
  startEncounter(g, { name: 'haz', party: [{ cid: 'biggus', pos: [3, 2] }], foes: [{ monster: 'goblin_warrior', pos: [5, 5] }], hazards: [{ ...BRAZIER, used: true }] });
  g.state.encounter.order = ['biggus', 'f1']; g.state.encounter.turn = 0;
  const hp0 = C(g, 'f1').hp.cur;
  resolveBattle(g, { biggus: { thisRound: { move: 'hold', action: { do: 'hazard', hazardId: 'brazier' } }, smite: { when: 'never' } } }, { maxRounds: 1, cutoffAfterTurns: 1 });
  assert.equal(g.state.encounter.hazards[0].used, true);
  assert.equal(C(g, 'f1').hp.cur, hp0);
  assert.match(notes(g), /already spent|already used/i);
});

test('scenes without hazards behave as before', () => {
  const d = new Rigged(); const g = party('hz-none', d);
  duel(g, 'biggus', 'goblin_warrior', { pos: [3, 3], fpos: [4, 3] });
  assert.deepEqual(g.state.encounter.hazards, []);
  assert.deepEqual(mapView(g).hazards, []);
});

test('telegraphs stay on battleView and clear when the boss hits 0 HP', () => {
  const g = party('tg');
  startEncounter(g, {
    name: 'boss', party: [{ cid: 'biggus', pos: [1, 1] }],
    foes: [{ monster: 'ogre', pos: [6, 4], uid: 'boss', boss: true, name: 'Gregor' }],
    telegraphs: [{ id: 'slam', bossUid: 'boss', sourceName: 'Gregor', name: 'Sweeping Hammer Slam', note: 'Step aside.', tiles: [[3, 3], [3, 4], [4, 4]] }],
    isBoss: true,
  });
  const view = mapView(g);
  assert.equal(view.telegraphs.length, 1);
  assert.equal(view.telegraphs[0].name, 'Sweeping Hammer Slam');
  assert.deepEqual(view.telegraph.tiles[0], [3, 3]);
  g.state.encounter.combatants.boss.hp.cur = 0;
  const after = mapView(g);
  assert.equal(after.telegraphs.length, 0);
  assert.equal(after.telegraph, null);
});

test('mop-up helper blocks boss fights, two foes, healthy foe, and down/critical heroes', () => {
  const base = {
    isBoss: false,
    combatants: [
      { uid: 'h1', cid: 'h1', kind: 'pc', side: 'party', name: 'Biggus', pos: [1, 1], hp: 20, maxHp: 20 },
      { uid: 'f1', kind: 'npc', side: 'foe', name: 'Goblin', pos: [2, 1], hp: 4, maxHp: 10 },
    ],
  };
  assert.equal(evaluateMopUp({ ...base, isBoss: true }), null);
  assert.equal(evaluateMopUp({ ...base, combatants: [...base.combatants, { uid: 'boss', kind: 'npc', side: 'foe', boss: true, hp: 0, maxHp: 40, name: 'Boss' }] }), null);
  assert.equal(evaluateMopUp({ ...base, combatants: [...base.combatants, { uid: 'f2', kind: 'npc', side: 'foe', hp: 3, maxHp: 10, name: 'Goblin 2', pos: [3, 1] }] }), null);
  assert.equal(evaluateMopUp({ ...base, combatants: base.combatants.map(c => c.uid === 'f1' ? { ...c, hp: 6 } : c) }), null);
  assert.equal(evaluateMopUp({ ...base, combatants: base.combatants.map(c => c.uid === 'h1' ? { ...c, hp: 0 } : c) }), null);
  assert.equal(evaluateMopUp({ ...base, combatants: base.combatants.map(c => c.uid === 'h1' ? { ...c, hp: 5 } : c) }), null);
  const ok = evaluateMopUp(base);
  assert.ok(ok);
  assert.equal(ok.resourcesSpent, false);
  assert.equal(ok.foeHpBefore, 4);
});

test('mop-up triggers at ≤5 HP and at ≤15% HP, spends nothing, covers all three modes', () => {
  const solo = evaluateMopUp({
    combatants: [
      { uid: 'h1', kind: 'pc', side: 'party', name: 'Biggus', pos: [5, 5], hp: 18, maxHp: 20 },
      { uid: 'f1', kind: 'npc', side: 'foe', name: 'Ooze', monster: 'ochre_jelly', type: 'Ooze', pos: [8, 8], hp: 5, maxHp: 45 },
    ],
  }, { damageBy: { h1: 9 } });
  assert.equal(solo.mode, 'solo_mvp');
  assert.equal(solo.mvpUid, 'h1');

  const pile = evaluateMopUp({
    combatants: [
      { uid: 'h1', kind: 'pc', side: 'party', name: 'Biggus', pos: [2, 2], hp: 18, maxHp: 20 },
      { uid: 'h2', kind: 'pc', side: 'party', name: 'Yaest', pos: [3, 2], hp: 16, maxHp: 16 },
      { uid: 'f1', kind: 'npc', side: 'foe', name: 'Ooze', type: 'Ooze', pos: [3, 3], hp: 3, maxHp: 40 },
    ],
  });
  assert.equal(pile.mode, 'party_pile_on');
  assert.deepEqual(pile.participants.sort(), ['h1', 'h2']);

  const quit = evaluateMopUp({
    combatants: [
      { uid: 'h1', kind: 'pc', side: 'party', name: 'Biggus', pos: [2, 2], hp: 18, maxHp: 20 },
      { uid: 'f1', kind: 'npc', side: 'foe', name: 'Dockside Guard', type: 'Humanoid', pos: [4, 2], hp: 2, maxHp: 11, sentient: true },
    ],
  });
  assert.equal(quit.mode, 'comedic_surrender');
  assert.equal(quit.label, 'I QUIT!');
});

test('resolveBattle mop-up closes a non-boss fight with zero slots/ammo/charges spent in the finisher', () => {
  const d = new Rigged(); const g = party('mop', d);
  duel(g, 'biggus', 'goblin_warrior', { pos: [3, 3], fpos: [4, 3] });
  g.state.encounter.combatants.f1.hp.cur = 4;
  g.state.chars.biggus.hp.cur = 20;
  g.state.encounter.order = ['biggus', 'f1']; g.state.encounter.turn = 0;
  const before = slotsSpent(g);
  d.q = []; d.push(1, 1, 1, 1, 1, 1);
  const r = resolveBattle(g, { biggus: { thisRound: { move: 'hold', action: { do: 'dodge' } }, smite: { when: 'never' } } }, { maxRounds: 1 });
  assert.equal(r.outcome, 'victory');
  assert.equal(g.state.encounter.status, 'victory');
  assert.equal(g.state.encounter.combatants.f1.hp.cur, 0);
  assert.ok(g.state.encounter.mopUp);
  assert.equal(g.state.encounter.mopUp.resourcesSpent, false);
  assert.equal(slotsSpent(g), before);
  assert.equal(mapView(g).mopUp.mode, g.state.encounter.mopUp.mode);
});

test('resolveBattle mop-up stays off when the last foe is still healthy', () => {
  const d = new Rigged(); const g = party('mop-no', d);
  duel(g, 'biggus', 'goblin_warrior', { pos: [3, 3], fpos: [4, 3] });
  g.state.encounter.combatants.f1.hp.cur = 8;
  g.state.encounter.order = ['biggus', 'f1']; g.state.encounter.turn = 0;
  d.q = []; d.push(1, 1, 1, 1);
  const r = resolveBattle(g, { biggus: { thisRound: { move: 'hold', action: { do: 'dodge' } }, smite: { when: 'never' } } }, { maxRounds: 1 });
  assert.notEqual(r.outcome, 'victory');
  assert.equal(g.state.encounter.mopUp, null);
  assert.ok(g.state.encounter.combatants.f1.hp.cur > 0);
});
