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
import { startEncounter, resolveBattle } from '../src/combat.js';
import { actions as A } from '../src/index.js';
import { complete } from './fixtures.js';
import * as F from '../src/forge.js';
test('Notice Served: two thugs who can reach the door nail it shut', () => {
  const g = at(3, true);
  const spec = complete('fighter', 'human', 'soldier', { name: 'W' });
  A.addCharacter(g, { ...F.toSpec(spec), id: 'hero-p1' });
  startEncounter(g, {
    name: 'Notice Served',
    map: { w: 10, h: 8, terrain: { '0,2':'wall','1,2':'wall','2,2':'wall','0,6':'wall','1,6':'wall','2,6':'wall','0,3':'wall','0,4':'wall','0,5':'wall','2,3':'wall' } },
    party: [{ cid: 'hero-p1', pos: [1, 4] }],
    foes: [
      { monster: 'tough', name: 'Sergeant Brask', pos: [6, 4], uid: 'brask', tier: 'Easy', acAdj: 0 },
      { monster: 'bandit', name: 'Warden Thug', pos: [5, 3], uid: 'thug1', tier: 'Easy', acAdj: -1 },
      { monster: 'bandit', name: 'Warden Thug', pos: [5, 5], uid: 'thug2', tier: 'Easy', acAdj: -1 },
    ],
  });
  g.state.encounter.order = ['thug2', 'thug1', 'brask', 'hero-p1'];
  g.state.encounter.turn = 0;
  resolveBattle(g, { 'hero-p1': { thisRound: { action: { do: 'dodge' }, move: 'hold' } } });
  const e = g.state.encounter;
  assert.equal(e.gimmick.kind, 'nail_notices');
  assert.equal(e.gimmick.landed, 2);
  assert.equal(g.state.story.flags.whistle_shut, true);
  assert.equal(e.combatants.thug1.tactics.nail, true);
  assert.equal(e.combatants.brask.tactics.fleeAt, 0.5);
});
test('Brask flees at half HP when fleeAt is 0.5', () => {
  const g = at(3, true);
  const spec = complete('fighter', 'human', 'soldier', { name: 'W' });
  A.addCharacter(g, { ...F.toSpec(spec), id: 'hero-p1' });
  startEncounter(g, {
    name: 'skirmish',
    map: { w: 8, h: 8, terrain: {} },
    party: [{ cid: 'hero-p1', pos: [1, 4] }],
    foes: [{ monster: 'tough', name: 'Sergeant Brask', pos: [2, 4], uid: 'brask', tier: 'Easy', tactics: { fleeAt: 0.5, fleeFlag: 'brask_fled' } }],
  });
  const b = g.state.encounter.combatants.brask;
  g.event('t', {}, () => g.set(['encounter', 'combatants', 'brask', 'hp'], { cur: Math.floor(b.maxHp / 2), temp: 0 }));
  g.state.encounter.order = ['brask', 'hero-p1'];
  g.state.encounter.turn = 0;
  resolveBattle(g, { 'hero-p1': { thisRound: { action: { do: 'dodge' }, move: 'hold' } } });
  assert.equal(g.state.encounter.combatants.brask.fled, true);
  assert.equal(g.state.story.flags.brask_fled, true);
});

test('Night 5 reskin: silk blindfold is Goggles of Night, head slot, no attunement', () => {
  const b = itemDef({ id: 'goggles_of_night', reskin: 'silk_blindfold_of_night_sight' });
  assert.equal(b.name, 'The Silk Blindfold of Night Sight');
  assert.equal(b.slot, 'head');
  assert.equal(b.attune, false);
  assert.equal(b.base || b.id, 'goggles_of_night');
});

test('Night 6 reskins: paddle is a Light club, buckled jerkin is studded leather', () => {
  const p = itemDef({ id: 'club', reskin: 'paddle_of_gentle_correction' });
  assert.equal(p.name, 'The Paddle of Gentle Correction');
  assert.equal(p.kind, 'weapon'); assert.ok(p.melee); assert.ok(p.properties.includes('light'));
  assert.equal(p.dice, '1d4');
  const a = itemDef({ id: 'studded_leather_armor', reskin: 'studded_leather_of_many_buckles' });
  assert.equal(a.name, 'Studded Leather of Many Buckles');
  assert.equal(a.kind, 'armor'); assert.equal(a.base, 12); assert.equal(a.armorType, 'light'); assert.equal(a.slot, 'armor');
});
test('Night 7 reskins: buzzing dagger is +1, duck ring swims, harness helps Athletics', () => {
  const d = itemDef({ id: 'dagger', reskin: 'good_vibrations' });
  assert.equal(d.name, 'Good Vibrations');
  assert.equal(d.kind, 'weapon'); assert.ok(d.melee); assert.equal(d.plus, 1); assert.equal(d.dice, '1d4');
  const r = itemDef({ id: 'ring_of_swimming', reskin: 'ring_of_slippery_swimming' });
  assert.equal(r.name, 'The Ring of Slippery Swimming');
  assert.equal(r.slot, 'ring'); assert.equal(r.attune, false);
  const h = itemDef({ id: 'laid_harness_of_unshakable_footing', reskin: 'harness_of_unshakable_footing' });
  assert.equal(h.name, 'The Harness of Unshakable Footing');
  assert.equal(h.slot, 'belt'); assert.deepEqual(h.advSkill, ['athletics']); assert.equal(h.attune, false);
});
test('Night 10 reskins: Slingshot of Desire is a sling, Ben Wa Bullets are sling bullets', () => {
  const s = itemDef({ id: 'sling', reskin: 'slingshot_of_desire' });
  assert.equal(s.name, 'The Slingshot of Desire');
  assert.equal(s.kind, 'weapon'); assert.equal(s.melee, false); assert.equal(s.dice, '1d4');
  assert.deepEqual(s.range, [30, 120]); assert.equal(s.ammo, 'bullet'); assert.equal(s.slot, 'ranged');
  const b = itemDef({ id: 'sling_bullets', reskin: 'ben_wa_bullets' });
  assert.equal(b.name, 'Ben Wa Bullets');
  assert.equal(b.kind, 'ammo'); assert.equal(b.ammo, 'bullet');
});

test('itemDef tolerates an unknown reskin and still returns the base item', () => {
  const d = itemDef({ id: 'sling', reskin: 'not_in_this_catalog' });
  assert.equal(d.kind, 'weapon'); assert.equal(d.dice, '1d4'); assert.ok(d.name);
  const bullets = itemDef({ id: 'sling_bullets', reskin: 'also_unknown', qty: 20 });
  assert.equal(bullets.kind, 'ammo');
});
