import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validatePrelock, extractIntentPreview, pathExists, equippedWeapons, intentOverlayHtml, aoeSpec } from '../prelock.js';

const sheet = (over = {}) => ({
  cls: 'cleric',
  attacks: [
    { uid: 'w1', weapon: 'mace', name: 'Mace', melee: true, reach: 5, slot: 'main' },
    { uid: 'w2', weapon: 'sling', name: 'Sling', melee: false, range: [30, 120], ammo: 'bullet', slot: 'ranged' },
  ],
  spellcasting: { slotsLeft: [2, 0, 0] },
  resources: { action_surge: { left: 0 }, second_wind: { left: 0 }, channel_divinity: { left: 0 }, innate_sorcery: { left: 0 }, bardic_inspiration: { left: 1 } },
  ...over,
});

const view = (over = {}) => ({
  squareFt: 10,
  map: { w: 6, h: 6, terrain: { '2,2': 'wall', '3,3': 'wall' } },
  combatants: [
    { uid: 'hero-p1', cid: 'hero-p1', name: 'Biggus', kind: 'pc', side: 'party', pos: [0, 0], hp: 20, max: 20 },
    { uid: 'hero-p2', cid: 'hero-p2', name: 'Yaest', kind: 'pc', side: 'party', pos: [1, 0], hp: 16, max: 16 },
    { uid: 'f1', name: 'Goblin', kind: 'npc', side: 'foe', pos: [5, 5], hp: 7, max: 7 },
  ],
  ...over,
});

const hero = { id: 'hero-p1', inventory: [{ id: 'bullets', qty: 10 }] };

test('hard block: one slotted spell per turn (Healing Word + spell action)', () => {
  const r = validatePrelock({
    hero, sheet: sheet({ spellcasting: { slotsLeft: [2, 1] }, cls: 'bard' }), battleView: view(), cid: 'hero-p1',
    orders: { thisRound: { action: { do: 'cast', spell: 'phantasmal_force', target: 'f1' }, bonus: { do: 'cast', spell: 'healing_word', target: 'self' } } },
  });
  assert.equal(r.ok, false);
  assert.ok(r.hard.some(x => x.id === 'one_slot'));
});

test('cantrips plus a slotted bonus spell are allowed', () => {
  const r = validatePrelock({
    hero, sheet: sheet({ spellcasting: { slotsLeft: [2] } }), battleView: view(), cid: 'hero-p1',
    orders: { thisRound: { action: { do: 'cast', spell: 'sacred_flame', target: 'f1' }, bonus: { do: 'cast', spell: 'healing_word', target: 'self' } } },
  });
  assert.ok(!r.hard.some(x => x.id === 'one_slot'));
});

test('hard block: empty spell slot at the chosen level', () => {
  const r = validatePrelock({
    hero, sheet: sheet({ spellcasting: { slotsLeft: [0, 0] } }), battleView: view(), cid: 'hero-p1',
    orders: { thisRound: { action: { do: 'cast', spell: 'bless', level: 1, target: 'self' } } },
  });
  assert.ok(r.hard.some(x => x.id === 'empty_slot'));
});

test('hard block: expended Action Surge, Second Wind, Channel Divinity, Innate Sorcery', () => {
  const s = sheet();
  assert.ok(validatePrelock({ hero, sheet: s, battleView: view(), cid: 'hero-p1', orders: { actionSurge: true, thisRound: { action: { do: 'dodge' } } } }).hard.some(x => x.id === 'spent_surge'));
  assert.ok(validatePrelock({ hero, sheet: s, battleView: view(), cid: 'hero-p1', orders: { thisRound: { action: { do: 'dodge' }, bonus: { do: 'second_wind' } } } }).hard.some(x => x.id === 'spent_second_wind'));
  assert.ok(validatePrelock({ hero, sheet: s, battleView: view(), cid: 'hero-p1', orders: { sacredWeapon: true, thisRound: { action: { do: 'attack', target: 'f1', weapon: 'mace' } } } }).hard.some(x => x.id === 'spent_channel'));
  assert.ok(validatePrelock({ hero, sheet: s, battleView: view(), cid: 'hero-p1', orders: { thisRound: { action: { do: 'dodge' }, bonus: { do: 'innate_sorcery' } } } }).hard.some(x => x.id === 'spent_innate'));
});

test('hard block: destination on a wall, off the map, or with no path around walls', () => {
  const v = view();
  assert.equal(pathExists(v.map, [0, 0], [2, 2]).ok, false);
  assert.equal(pathExists(v.map, [0, 0], [9, 0]).ok, false);
  const wall = validatePrelock({ hero, sheet: sheet(), battleView: v, cid: 'hero-p1', orders: { thisRound: { move: [2, 2], action: { do: 'dodge' } } } });
  assert.ok(wall.hard.some(x => x.id === 'wall'));
  const boxed = { w: 3, h: 3, terrain: { '1,0': 'wall', '1,1': 'wall', '1,2': 'wall' } };
  assert.equal(pathExists(boxed, [0, 1], [2, 1]).ok, false);
  const open = validatePrelock({ hero, sheet: sheet(), battleView: v, cid: 'hero-p1', orders: { thisRound: { move: [0, 1], action: { do: 'dodge' } } } });
  assert.ok(!open.hard.some(x => x.id === 'wall'));
});

test('hard block: Attack without a valid weapon or target when enemies exist', () => {
  const noW = validatePrelock({ hero, sheet: sheet(), battleView: view(), cid: 'hero-p1', orders: { thisRound: { action: { do: 'attack', target: 'f1' } } } });
  assert.ok(noW.hard.some(x => x.id === 'no_weapon'));
  const noT = validatePrelock({ hero, sheet: sheet(), battleView: view(), cid: 'hero-p1', orders: { thisRound: { action: { do: 'attack', weapon: 'mace' } } } });
  assert.ok(noT.hard.some(x => x.id === 'no_target'));
  const ok = validatePrelock({ hero, sheet: sheet(), battleView: view(), cid: 'hero-p1', orders: { thisRound: { action: { do: 'attack', target: 'f1', weapon: 'mace' } } } });
  assert.ok(!ok.hard.some(x => x.id === 'no_weapon' || x.id === 'no_target'));
});

test('soft warning: melee target out of reach, softened when a fallback is on', () => {
  const base = { hero, sheet: sheet(), battleView: view(), cid: 'hero-p1' };
  const warn = validatePrelock({ ...base, orders: { thisRound: { move: 'hold', action: { do: 'attack', target: 'f1', weapon: 'mace' } }, fallbackOutOfReach: 'off' } });
  assert.ok(warn.ok);
  assert.ok(warn.soft.some(x => x.id === 'oor'));
  const fb = validatePrelock({ ...base, orders: { thisRound: { move: 'hold', action: { do: 'attack', target: 'f1', weapon: 'mace' } }, fallbackOutOfReach: 'dash' } });
  assert.ok(fb.soft.some(x => x.id === 'oor_fallback'));
});

test('soft warning: AoE overlaps a teammate square or locked destination', () => {
  const v = view();
  v.combatants[1].pos = [5, 4];
  const r = validatePrelock({
    hero, sheet: sheet({ spellcasting: { slotsLeft: [2, 1, 1] } }), battleView: v, cid: 'hero-p1',
    orders: { thisRound: { action: { do: 'cast', spell: 'stinking_cloud', target: 'f1' } } },
    pidOfCid: cid => cid === 'hero-p2' ? 'p2' : 'p1',
  });
  assert.ok(r.soft.some(x => x.id === 'aoe_ally'));
  const dest = validatePrelock({
    hero, sheet: sheet({ spellcasting: { slotsLeft: [2, 1, 1] } }), battleView: view(), cid: 'hero-p1',
    orders: { thisRound: { action: { do: 'cast', spell: 'fireball', target: 'f1' } } },
    teammateLocks: { p2: { state: 'locked' } },
    teammateOrders: { p2: { orders: { thisRound: { move: [5, 4] } } } },
    pidOfCid: cid => cid === 'hero-p2' ? 'p2' : 'p1',
  });
  assert.ok(dest.soft.some(x => x.id === 'aoe_ally'));
});

test('validator never throws on incomplete battleView', () => {
  const r = validatePrelock({ orders: { thisRound: { action: { do: 'attack' } } } });
  assert.equal(typeof r.ok, 'boolean');
  assert.ok(Array.isArray(r.hard));
});

test('intent preview extracts only locked teammates and skips drafts / unlocked', () => {
  const players = [{ pid: 'p1', cid: 'hero-p1', name: 'Biggus' }, { pid: 'p2', cid: 'hero-p2', name: 'Yaest' }];
  const locks = { p1: { state: 'locked' }, p2: { state: 'thinking' } };
  const partyActions = {
    p2: { orders: { thisRound: { move: [2, 0], action: { do: 'attack', target: 'f1', weapon: 'dagger' } } } },
  };
  const hidden = extractIntentPreview({ battleView: view(), locks, partyActions, players, mePid: 'p1' });
  assert.equal(hidden.length, 0);
  locks.p2.state = 'locked';
  const shown = extractIntentPreview({ battleView: view(), locks, partyActions, players, mePid: 'p1' });
  assert.equal(shown.length, 1);
  assert.equal(shown[0].pid, 'p2');
  assert.deepEqual(shown[0].dest, [2, 0]);
  assert.equal(shown[0].target.uid, 'f1');
  const html = intentOverlayHtml(shown, { w: 6, h: 6 });
  assert.match(html, /svg class="intent"/);
  assert.match(html, /stroke-dasharray/);
});

test('intent preview is empty on a missing map and ignores unlocked self', () => {
  assert.deepEqual(extractIntentPreview({ battleView: {}, locks: { p2: { state: 'locked' } }, partyActions: { p2: { orders: {} } }, players: [{ pid: 'p2', cid: 'hero-p2' }], mePid: 'p1' }), []);
});

test('equippedWeapons lists sheet attacks and carried javelins', () => {
  const list = equippedWeapons(sheet(), [{ id: 'javelin', qty: 4 }]);
  assert.ok(list.some(w => w.weapon === 'mace'));
  assert.ok(list.some(w => w.weapon === 'javelin'));
});

test('known AoE radii include the briefed spells', () => {
  for (const id of ['stinking_cloud', 'sleet_storm', 'burning_hands', 'thunderwave', 'fireball']) assert.ok(aoeSpec(id)?.radiusFt > 0, id);
});

test('intent preview and pre-lock AoE use a named square from the write-in', () => {
  const v = view();
  v.map = { w: 12, h: 8, terrain: {} };
  v.combatants[2].pos = [3, 5];
  const players = [{ pid: 'p1', cid: 'hero-p1', name: 'Biggus' }, { pid: 'p2', cid: 'hero-p2', name: 'Yaest' }];
  const locks = { p2: { state: 'locked' } };
  const partyActions = {
    p2: { text: 'Stinking cloud to I6', orders: { thisRound: { move: 'hold', action: { do: 'cast', spell: 'stinking_cloud', target: 'f1' } } } },
  };
  const shown = extractIntentPreview({ battleView: v, locks, partyActions, players, mePid: 'p1' });
  assert.equal(shown.length, 1);
  assert.deepEqual(shown[0].aoe.origin, [8, 5]);
  assert.equal(shown[0].aoe.square, 'I6');
  const warn = validatePrelock({
    hero, sheet: sheet({ spellcasting: { slotsLeft: [2, 1, 1] } }), battleView: v, cid: 'hero-p1',
    orders: { thisRound: { action: { do: 'cast', spell: 'stinking_cloud', target: 'f1' } } },
    text: 'Stinking cloud to I6',
    pidOfCid: cid => cid === 'hero-p2' ? 'p2' : 'p1',
  });
  assert.equal(warn.ok, true);
});
