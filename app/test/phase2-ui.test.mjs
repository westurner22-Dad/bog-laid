import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validatePrelock, availableHazards, liveTelegraphs } from '../prelock.js';
import { mapHtml, hazardMarkerHtml, telegraphOverlayHtml } from '../content/battle-sprites.js';

const sheet = () => ({
  cls: 'cleric',
  attacks: [{ uid: 'w1', weapon: 'mace', name: 'Mace', melee: true, reach: 5, slot: 'main' }],
  spellcasting: { slotsLeft: [2, 0, 0] },
  resources: {},
  skills: { athletics: { v: 3 } },
});
const hero = { id: 'hero-p1', inventory: [] };

const view = (over = {}) => ({
  squareFt: 10,
  map: { w: 8, h: 6, terrain: {} },
  hazards: [
    { id: 'brazier', label: 'Tip Brazier', pos: [2, 2], range: 1, used: false, target: 'aoe', radiusFt: 10, effect: { kind: 'damage', dice: '1d6' } },
    { id: 'spent', label: 'Spent Press', pos: [1, 0], range: 1, used: true },
  ],
  telegraphs: [{ id: 'slam', bossUid: 'boss', sourceName: 'Gregor', name: 'Sweeping Hammer Slam', note: 'Step aside.', tiles: [[0, 0], [1, 0], [0, 1]] }],
  combatants: [
    { uid: 'hero-p1', cid: 'hero-p1', name: 'Biggus', kind: 'pc', side: 'party', pos: [0, 0], hp: 20, max: 20 },
    { uid: 'hero-p2', cid: 'hero-p2', name: 'Yaest', kind: 'pc', side: 'party', pos: [2, 3], hp: 16, max: 16 },
    { uid: 'boss', name: 'Gregor', kind: 'npc', side: 'foe', pos: [6, 4], hp: 30, max: 30, boss: true },
  ],
  ...over,
});

test('hazard buttons appear when the hero is in range of an unused hazard, including a planned move', () => {
  const v = view();
  assert.deepEqual(availableHazards(v, [0, 0], 'hold').map(h => h.id), []);
  assert.deepEqual(availableHazards(v, [0, 0], [2, 1]).map(h => h.id), ['brazier']);
  assert.deepEqual(availableHazards(v, [2, 2], 'hold').map(h => h.id), ['brazier']);
  assert.ok(!availableHazards(v, [1, 0], 'hold').some(h => h.id === 'spent'));
});

test('prelock hard-blocks a used or out-of-range hazard', () => {
  const used = validatePrelock({ hero, sheet: sheet(), battleView: view(), cid: 'hero-p1', orders: { thisRound: { move: 'hold', action: { do: 'hazard', hazardId: 'spent' } } } });
  assert.ok(used.hard.some(x => x.id === 'hazard_used'));
  const far = validatePrelock({ hero, sheet: sheet(), battleView: view(), cid: 'hero-p1', orders: { thisRound: { move: 'hold', action: { do: 'hazard', hazardId: 'brazier' } } } });
  assert.ok(far.hard.some(x => x.id === 'hazard_range'));
  const ok = validatePrelock({ hero, sheet: sheet(), battleView: view(), cid: 'hero-p1', orders: { thisRound: { move: [2, 1], action: { do: 'hazard', hazardId: 'brazier' } } } });
  assert.ok(!ok.hard.some(x => x.id === 'hazard_range' || x.id === 'hazard_used'));
});

test('prelock soft-warns when a hazard AoE overlaps a teammate', () => {
  const v = view();
  v.combatants[1].pos = [2, 2];
  const r = validatePrelock({ hero, sheet: sheet(), battleView: v, cid: 'hero-p1', orders: { thisRound: { move: [2, 1], action: { do: 'hazard', hazardId: 'brazier' } } } });
  assert.ok(r.soft.some(x => x.id === 'hazard_aoe_ally'));
});

test('prelock soft-warns on a telegraphed tile unless the hero Dodges', () => {
  const warn = validatePrelock({ hero, sheet: sheet(), battleView: view(), cid: 'hero-p1', orders: { thisRound: { move: 'hold', action: { do: 'attack', target: 'boss', weapon: 'mace' } } } });
  assert.ok(warn.soft.some(x => x.id === 'telegraph_tile'));
  const dodge = validatePrelock({ hero, sheet: sheet(), battleView: view(), cid: 'hero-p1', orders: { thisRound: { move: 'hold', action: { do: 'dodge' } } } });
  assert.ok(!dodge.soft.some(x => x.id === 'telegraph_tile'));
  const safe = view();
  safe.combatants[0].pos = [3, 3];
  const step = validatePrelock({ hero, sheet: sheet(), battleView: safe, cid: 'hero-p1', orders: { thisRound: { move: [4, 3], action: { do: 'attack', target: 'boss', weapon: 'mace' } } } });
  assert.ok(!step.soft.some(x => x.id === 'telegraph_tile'));
  const destHit = validatePrelock({ hero, sheet: sheet(), battleView: safe, cid: 'hero-p1', orders: { thisRound: { move: [1, 0], action: { do: 'attack', target: 'boss', weapon: 'mace' } } } });
  assert.ok(destHit.soft.some(x => x.id === 'telegraph_tile'));
});

test('map renders unused hazard markers and telegraph hatching', () => {
  const html = mapHtml(view());
  assert.match(html, /class="hazard "/);
  assert.match(html, /Tip Brazier/);
  assert.match(html, /class="hazard spent"/);
  assert.match(html, /class="telegraph"/);
  assert.match(hazardMarkerHtml(view()), /Tip Brazier/);
  assert.match(telegraphOverlayHtml(view()), /class="telegraph"/);
  assert.equal(liveTelegraphs(view()).length, 1);
});

test('scenes without hazards or telegraphs render the old map', () => {
  const html = mapHtml({ map: { w: 4, h: 4, terrain: {} }, combatants: [{ uid: 'f1', side: 'foe', kind: 'npc', name: 'Goblin', pos: [1, 1], hp: 7, max: 7 }] });
  assert.doesNotMatch(html, /class="hazard/);
  assert.doesNotMatch(html, /class="telegraph"/);
});
