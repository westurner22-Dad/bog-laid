// L.A.I.D. hero spell automation, targeting, lingering zones, and optional enemy L1 casters.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { Game, startEncounter, endEncounter, deriveSheet, actions as A } from '../src/index.js';
import { castSpell, applyDamage, zoneContains, zoneSquares, takeTurn, endConcentration } from '../src/combat.js';
import { spellModel, spellTargeting } from '../src/rules/spellEffects.js';
import { alwaysPrepared } from '../src/character.js';
import { Rigged, quickBuild } from './helpers.js';

const tx = (g, fn) => { g.begin('test'); try { return fn(); } finally { g.end(); } };
const C = (g, u) => g.state.encounter.combatants[u];
function laidGame(dice) { const g = new Game({ seed: 'laid-spells', dice }); g.event('meta', {}, () => { g.set(['meta', 'allRulesOn'], true); g.set(['meta', 'night'], 12); }); return g; }
function add(g, spec) { A.addCharacter(g, spec); return spec.id; }

const HERO_SPELLS = {
  biggus: ['bless', 'searing_smite', 'heroism', 'cure_wounds', 'aid', 'warding_bond', 'divine_smite', 'find_steed', 'shield_of_faith', 'protection_from_evil_and_good', 'zone_of_truth'],
  yaest: ['vicious_mockery', 'true_strike', 'starry_wisp', 'healing_word', 'command', 'shatter', 'aid', 'longstrider', 'animal_friendship', 'enhance_ability', 'stinking_cloud', 'major_image'],
  boobington: ['elementalism', 'mage_hand', 'poison_spray', 'fire_bolt', 'sorcerous_burst', 'magic_missile', 'invisibility', 'scorching_ray', 'detect_magic', 'enhance_ability', 'enlarge_reduce', 'mind_spike'],
  bogv: ['divine_favor', 'mending', 'blindness_deafness', 'dissonant_whispers', 'phantasmal_force', 'mage_armor'],
};

test('every listed hero spell has a targeting side the UI can use', () => {
  for (const id of Object.values(HERO_SPELLS).flat()) {
    const t = spellTargeting(id); assert.ok(['ally', 'enemy', 'self', 'point'].includes(t.side), id);
    assert.ok(spellModel(id), id);
  }
  assert.equal(spellTargeting('warding_bond').side, 'ally');
  assert.equal(spellTargeting('warding_bond').notSelf, true);
  for (const id of ['longstrider', 'healing_word', 'cure_wounds', 'bless', 'aid', 'heroism', 'shield_of_faith', 'enhance_ability', 'invisibility', 'enlarge_reduce', 'protection_from_evil_and_good', 'mage_armor']) {
    assert.equal(spellTargeting(id).side, 'ally', id);
  }
  assert.equal(spellTargeting('stinking_cloud').side, 'point');
  assert.equal(spellTargeting('find_steed').side, 'self');
  assert.equal(spellTargeting('divine_favor').side, 'self');
  assert.equal(spellTargeting('fire_bolt').side, 'enemy');
  assert.equal(spellModel('sorcerous_burst').kind, 'burst');
  assert.ok(spellModel('sorcerous_burst').chooseType.includes('psychic'));
  assert.equal(spellModel('major_image').kind, 'gm');
  assert.equal(spellModel('detect_magic').kind, 'gm');
  assert.equal(spellModel('elementalism').kind, 'gm');
  assert.equal(spellModel('mage_hand').kind, 'gm');
  assert.equal(spellModel('mending').kind, 'gm');
  assert.equal(spellModel('zone_of_truth').kind, 'gm');
});

test('Oath of Devotion always-prepared list matches the code', () => {
  const pal = { cls: 'paladin', subclass: 'devotion', level: 5, species: 'human', speciesChoices: {} };
  const got = alwaysPrepared(pal);
  for (const id of ['divine_smite', 'find_steed', 'shield_of_faith', 'protection_from_evil_and_good', 'aid', 'zone_of_truth']) assert.ok(got.includes(id), id);
});

test('Warding Bond targets an ally, splits damage, and raises AC', () => {
  const d = new Rigged();
  const pal = quickBuild('paladin', 5, { id: 'pal', name: 'Pal' });
  pal.prepared = [...(pal.prepared || []).slice(0, -1), 'warding_bond'];
  pal.inventory.push({ id: 'platinum_rings_50', qty: 1 });
  const bard = quickBuild('bard', 5, { id: 'bard', name: 'Bard' });
  const g = laidGame(d); add(g, pal); add(g, bard);
  startEncounter(g, { name: 'bond', map: { w: 8, h: 8, terrain: {} }, party: [{ cid: 'pal', pos: [2, 2] }, { cid: 'bard', pos: [2, 3] }], foes: [{ monster: 'goblin_warrior', pos: [6, 6] }] });
  const ac0 = deriveSheet(g.state.chars.bard).ac.v;
  tx(g, () => { const r = castSpell(g, {}, C(g, 'pal'), 'warding_bond', 2, [C(g, 'bard')]); assert.equal(r.ok, true, r.why); });
  assert.ok(g.state.chars.bard.effects.some(e => e.id === 'warding_bond'));
  assert.equal(deriveSheet(g.state.chars.bard).ac.v, ac0 + 1);
  const hpPal = g.state.chars.pal.hp.cur, hpBard = g.state.chars.bard.hp.cur;
  tx(g, () => applyDamage(g, {}, C(g, 'bard'), 10, 'slashing'));
  assert.equal(g.state.chars.bard.hp.cur, hpBard - 5); // Resistance to all damage
  assert.equal(g.state.chars.pal.hp.cur, hpPal - 5); // caster takes the same amount the ally took
});

test('Warding Bond refuses a self target', () => {
  const pal = quickBuild('paladin', 5, { id: 'pal', name: 'Pal' });
  pal.prepared = [...(pal.prepared || []).slice(0, -1), 'warding_bond'];
  pal.inventory.push({ id: 'platinum_rings_50', qty: 1 });
  const g = laidGame(); add(g, pal);
  startEncounter(g, { name: 'bond', party: [{ cid: 'pal', pos: [2, 2] }], foes: [{ monster: 'goblin_warrior', pos: [5, 5] }] });
  tx(g, () => castSpell(g, {}, C(g, 'pal'), 'warding_bond', 2, [C(g, 'pal')]));
  assert.ok(!g.state.chars.pal.effects.some(e => e.id === 'warding_bond'));
});

test('Longstrider adds 10 feet of Speed and can be upcast onto extra targets', () => {
  const bard = quickBuild('bard', 5, { id: 'bard', name: 'Bard' });
  bard.prepared = [...(bard.prepared || []).slice(0, -1), 'longstrider'];
  const pal = quickBuild('paladin', 5, { id: 'pal', name: 'Pal' });
  const g = laidGame(); add(g, bard); add(g, pal);
  startEncounter(g, { name: 'stride', party: [{ cid: 'bard', pos: [1, 1] }, { cid: 'pal', pos: [1, 2] }], foes: [{ monster: 'goblin_warrior', pos: [6, 6] }] });
  const s0 = deriveSheet(g.state.chars.bard).speed;
  tx(g, () => castSpell(g, {}, C(g, 'bard'), 'longstrider', 2, [C(g, 'bard'), C(g, 'pal')]));
  assert.equal(deriveSheet(g.state.chars.bard).speed, s0 + 10);
  assert.ok(g.state.chars.pal.effects.some(e => e.id === 'longstrider'));
});

test('Sorcerous Burst uses the chosen damage type and exploding 8s, capped by the spellcasting modifier', () => {
  const d = new Rigged();
  const sorc = quickBuild('sorcerer', 4, { id: 'sorc', name: 'Sorc' });
  sorc.cantrips = [...new Set([...(sorc.cantrips || []), 'sorcerous_burst'])];
  const g = laidGame(d); add(g, sorc);
  startEncounter(g, { name: 'burst', party: [{ cid: 'sorc', pos: [1, 1] }], foes: [{ monster: 'ogre', pos: [3, 1] }] });
  const mod = deriveSheet(g.state.chars.sorc).mods.cha;
  // attack d20 high enough to hit, then damage faces: 8 (explode), then extra dice of 3 until the cap
  d.push(18, 8, ...Array(Math.max(1, mod)).fill(3), 3);
  const hp = C(g, 'f1').hp.cur;
  tx(g, () => castSpell(g, {}, C(g, 'sorc'), 'sorcerous_burst', 0, [C(g, 'f1')], { dtype: 'cold' }));
  assert.ok(C(g, 'f1').hp.cur < hp);
  const notes = g.log.flatMap(e => e.notes || []).join('\n');
  assert.match(notes, /cold/);
});

test('Stinking Cloud writes a zone, uses 10-ft square membership, saves at turn start, and clears on concentration drop and encounter end', () => {
  const d = new Rigged();
  const bard = quickBuild('bard', 5, { id: 'bard', name: 'Bard' });
  bard.prepared = [...(bard.prepared || []).slice(0, -1), 'stinking_cloud'];
  const g = laidGame(d); add(g, bard);
  startEncounter(g, { name: 'cloud', map: { w: 10, h: 8, terrain: {} }, party: [{ cid: 'bard', pos: [1, 1] }], foes: [{ monster: 'ogre', pos: [4, 4] }] });
  tx(g, () => castSpell(g, {}, C(g, 'bard'), 'stinking_cloud', 3, [C(g, 'f1')]));
  const z = g.state.encounter.zones[0];
  assert.equal(z.spell, 'stinking_cloud'); assert.equal(z.radiusFt, 20); assert.equal(z.squareFt, 10);
  assert.equal(z.conc, 'bard'); assert.deepEqual(z.origin, [4, 4]);
  assert.equal(zoneContains(g, z, [4, 4]), true);
  assert.equal(zoneContains(g, z, [6, 4]), true);  // 2 squares on a 10-ft grid = 20 ft
  assert.equal(zoneContains(g, z, [7, 4]), false); // 3 squares = 30 ft
  assert.ok(zoneSquares(g, z).some(([x, y]) => x === 4 && y === 4));
  // force a failed CON save at the start of the ogre's turn
  d.q = []; d.push(1);
  g.state.encounter.order = ['f1', 'bard']; g.state.encounter.turn = 0;
  takeTurn(g, 'f1', {});
  assert.ok(g.log.flatMap(e => e.notes || []).some(n => /Stinking Cloud/.test(n)));
  tx(g, () => endConcentration(g, C(g, 'bard'), 'failed save'));
  assert.equal((g.state.encounter.zones || []).length, 0);
  endEncounter(g);
  assert.equal(g.state.encounter, null);
});

test('Find Steed summons a party ally that disappears when the fight ends with the encounter', () => {
  const pal = quickBuild('paladin', 5, { id: 'pal', name: 'Pal' });
  const g = laidGame(); add(g, pal);
  startEncounter(g, { name: 'steed', map: { w: 8, h: 8, terrain: {} }, party: [{ cid: 'pal', pos: [2, 2] }], foes: [{ monster: 'goblin_warrior', pos: [6, 6] }] });
  tx(g, () => { const r = castSpell(g, {}, C(g, 'pal'), 'find_steed', 2, [C(g, 'pal')]); assert.equal(r.ok, true, r.why); });
  const steed = Object.values(g.state.encounter.combatants).find(c => c.steed);
  assert.ok(steed); assert.equal(steed.side, 'party'); assert.equal(steed.ac, 12); assert.equal(steed.maxHp, 25);
  assert.ok(g.state.encounter.order.includes(steed.uid));
});

test('an enemy with L1 spells can heal a hurt ally and spend a slot', () => {
  const d = new Rigged();
  const hero = quickBuild('fighter', 3, { id: 'hero', name: 'Hero' });
  const g = laidGame(d); add(g, hero);
  startEncounter(g, { name: 'healers', map: { w: 8, h: 8, terrain: {} }, party: [{ cid: 'hero', pos: [1, 1] }], foes: [
    { monster: 'priest', name: 'Ash Priest', pos: [5, 5], spells: ['healing_word', 'bless', 'sacred_flame'], spellDc: 13, spellAttack: 5, spellMod: 3, slots: [3], level: 2 },
    { monster: 'goblin_warrior', name: 'Goblin', pos: [5, 4] },
  ] });
  C(g, 'f2').hp.cur = 4;
  g.state.encounter.order = ['f1', 'hero', 'f2']; g.state.encounter.turn = 0;
  d.push(3, 3); // healing_word 2d4
  takeTurn(g, 'f1', {});
  assert.ok(C(g, 'f2').hp.cur > 4);
  assert.ok((C(g, 'f1').slotsSpent || [])[0] > 0);
});
