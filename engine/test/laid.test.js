// BoG: L.A.I.D. · every current BoG V rule is on from Night 1 when the game meta carries allRulesOn: true.
import test from 'node:test'; import assert from 'node:assert/strict';
import { Game } from '../src/index.js';
import { allRulesOn, twoWeaponOn, marginDamageOn } from '../src/character.js';
import { rulesV2, battleXpBoostOn, flattenFoe, ENEMY_AC_V3 } from '../src/combat.js';
import { monsterTemplate } from '../src/monsters.js';
const at = (night, on) => { const g = new Game({}); g.event('t', {}, () => { g.set(['meta', 'night'], night); if (on) g.set(['meta', 'allRulesOn'], true); }); return g; };
test('allRulesOn: every night gate is open on Night 1', () => {
  const g = at(1, true);
  assert.equal(allRulesOn(g), true); assert.equal(twoWeaponOn(g), true); assert.equal(marginDamageOn(g), true);
  assert.equal(rulesV2(g), true); assert.equal(battleXpBoostOn(g), true);
});
test('without the flag the BoG V gates are unchanged', () => {
  const g = at(1, false);
  assert.equal(allRulesOn(g), false); assert.equal(twoWeaponOn(g), false); assert.equal(marginDamageOn(g), false); assert.equal(rulesV2(g), false);
});
test('v3 enemy AC table is what a L.A.I.D. fight uses', () => {
  const f = flattenFoe(monsterTemplate('ogre'), { tier: 'Hard' }, true); assert.equal(f.ac, ENEMY_AC_V3.Hard);
});
import { itemDef } from '../src/rules/items.js';
import { deriveSheet, makeItem } from '../src/character.js';
test('Night 1 reskins: Fuzzy Cuffs are Gloves of Thievery, boots are Boots of Elvenkind', () => {
  const cuffs = itemDef({ id: 'gloves_of_thievery', reskin: 'fuzzy_cuffs_of_slippery_fingers' });
  assert.equal(cuffs.name, 'The Fuzzy Cuffs of Slippery Fingers');
  assert.equal(cuffs.skillBonus.sleight_of_hand, 5);
  assert.equal(cuffs.slot, 'hands'); assert.equal(cuffs.attune, false);
  const boots = itemDef({ id: 'boots_of_elvenkind', reskin: 'thigh_high_boots_of_silent_seduction' });
  assert.equal(boots.name, 'Thigh-High Boots of Silent Seduction');
  assert.deepEqual(boots.advSkill, ['stealth']); assert.equal(boots.slot, 'feet');
});
test('Gloves of Thievery add +5 to Sleight of Hand when worn', async () => {
  const { complete } = await import('./fixtures.js');
  const F = await import('../src/forge.js');
  const { Game, actions: A } = await import('../src/index.js');
  const g = new Game({}); A.addCharacter(g, F.toSpec(complete('rogue', 'human', 'criminal', { name: 'T' })));
  const ch = g.state.chars[g.state.party.order[0]];
  const before = deriveSheet(ch).skills.sleight_of_hand.v;
  ch.inventory.push({ ...makeItem({ id: 'gloves_of_thievery', reskin: 'fuzzy_cuffs_of_slippery_fingers' }), slot: 'hands', qty: 1, attuned: false, banked: false });
  const after = deriveSheet(ch).skills.sleight_of_hand;
  assert.equal(after.v, before + 5);
  assert.ok(after.parts.some(p => p.v === 5 && /Fuzzy Cuffs/.test(p.src)));
});
test('Night 2 reskins: boa is Cloak of Protection, ring and choker have their slots', () => {
  const boa = itemDef({ id: 'cloak_of_protection', reskin: 'feather_boa_of_protection' });
  assert.equal(boa.name, 'The Feather Boa of Protection');
  assert.equal(boa.bonus.ac, 1); assert.equal(boa.bonus.saves, 1); assert.equal(boa.attune, true); assert.equal(boa.slot, 'cloak');
  const ring = itemDef({ id: 'laid_ring_of_ample_lubrication', reskin: 'ring_of_ample_lubrication' });
  assert.equal(ring.name, 'The Ring of Ample Lubrication'); assert.equal(ring.slot, 'ring'); assert.equal(ring.attune, false);
  const choker = itemDef({ id: 'laid_choker_of_sweet_nothings', reskin: 'choker_of_sweet_nothings' });
  assert.equal(choker.name, 'The Choker of Sweet Nothings'); assert.deepEqual(choker.advSkill, ['performance']); assert.equal(choker.slot, 'neck');
});
