import { test } from 'node:test'; import assert from 'node:assert/strict';
import { createCharacter, deriveSheet, makeItem } from '../src/character.js';
import { CLASSES, XP_TABLE, levelForXp, slotsFor, PB } from '../src/rules/classes.js';
import { itemDef, ITEMS } from '../src/rules/items.js';
import { HEROES, quickBuild } from './helpers.js';
const sheet = s => deriveSheet(createCharacter(s));
const withItems = (spec, inv) => ({ ...spec, inventory: inv });

test('Biggus: Aasimar(flavor) Paladin 3 of Waukeen — numbers', () => { const d = sheet(HEROES.biggus);
  assert.equal(d.className, 'Paladin'); assert.equal(d.subclass, 'Oath of Devotion'); assert.equal(d.ac.v, 19); assert.deepEqual(d.ac.parts.map(p => p.v), [16, 2, 1]);
  assert.equal(d.hpMax, 28); assert.equal(d.attacks[0].name, 'Longsword of Massive Girth'); assert.equal(d.attacks[0].toHit, 6); assert.equal(d.attacks[0].dmgBonus, 4); assert.equal(d.attacks[0].dice, '1d8'); assert.equal(d.attacks[0].mastery, 'sap');
  assert.deepEqual(d.spellcasting.slots, [3]); assert.equal(d.spellcasting.dc, 12); assert.ok(d.spellcasting.always.includes('shield_of_faith')); assert.equal(d.resources.lay_on_hands.max, 15); assert.equal(d.resources.channel_divinity.max, 2); });
test('Edgington, Cumbeard, Skynflüte sheets', () => { const e = sheet(HEROES.edgington), c = sheet(HEROES.cumbeard), s = sheet(HEROES.skynflute);
  assert.equal(e.ac.v, 14); assert.equal(e.hpMax, 26); assert.deepEqual(e.spellcasting.slots, [4, 2]); assert.equal(e.spellcasting.dc, 13); assert.equal(e.resources.sorcery_points.max, 3); assert.ok(e.resist.includes('poison'));
  assert.equal(c.ac.v, 18); assert.equal(c.hpMax, 24); assert.equal(c.spellcasting.dc, 13); assert.ok(c.spellcasting.always.includes('bless'));
  assert.equal(s.ac.v, 15); assert.equal(s.hpMax, 28); assert.equal(s.speed, 35); assert.equal(s.initiative.v, 5); assert.equal(s.attacks[0].toHit, 7); assert.ok(s.skills.survival.expertise); });
test('every class builds legally at every level 1-20, HP/PB/slots sane', () => {
  for (const cls of Object.keys(CLASSES)) for (let L = 1; L <= 20; L++) { const d = sheet(quickBuild(cls, L)); assert.equal(d.pb, PB(L)); assert.ok(d.hpMax >= L * 2, `${cls} ${L} hp`); if (L >= 3) assert.ok(d.subclass, `${cls} ${L} subclass`);
    if (CLASSES[cls].caster) assert.ok(d.spellcasting.maxSpellLevel >= 1 || (cls === 'paladin' || cls === 'ranger') && L >= 1); } });
test('Extra Attack and class features by level (1-8)', () => {
  for (const cls of ['barbarian', 'fighter', 'monk', 'paladin', 'ranger']) { assert.equal(sheet(quickBuild(cls, 4)).extraAttacks, 1); assert.equal(sheet(quickBuild(cls, 5)).extraAttacks, 2); }
  assert.equal(sheet(quickBuild('fighter', 11)).extraAttacks, 3); assert.equal(sheet(quickBuild('rogue', 5)).sneakAttack, '3d6'); assert.equal(sheet(quickBuild('rogue', 8)).sneakAttack, '4d6');
  assert.equal(sheet(quickBuild('barbarian', 5)).speed, 40); assert.equal(sheet(quickBuild('fighter', 3)).critRange, 19); assert.equal(sheet(quickBuild('monk', 6)).speed, 45);
  assert.equal(sheet(quickBuild('paladin', 6)).saves.wis.parts.find(p => p.src === 'Aura of Protection').v, 2);
  for (const cls of Object.keys(CLASSES)) for (let L = 1; L <= 8; L++) { const d = sheet(quickBuild(cls, L)); assert.ok(d.features.length >= 1); for (const f of d.features) assert.ok(['engine', 'tracked', 'gm'].includes(f.support)); } });
test('spell slot tables (full, half, pact)', () => {
  assert.deepEqual(slotsFor('wizard', 5).slots, [4, 3, 2]); assert.deepEqual(slotsFor('cleric', 20).slots, [4, 3, 3, 3, 3, 2, 2, 1, 1]); assert.deepEqual(slotsFor('paladin', 9).slots, [4, 3, 2]); assert.deepEqual(slotsFor('ranger', 2).slots, [2]);
  assert.deepEqual(slotsFor('warlock', 5).pact, { count: 2, level: 3 }); assert.deepEqual(slotsFor('warlock', 11).pact, { count: 3, level: 5 }); });
test('XP table and level from XP (3-20)', () => { assert.equal(XP_TABLE[2], 900); assert.equal(XP_TABLE[19], 355000); assert.equal(levelForXp(899), 2); assert.equal(levelForXp(900), 3); assert.equal(levelForXp(354999), 19); assert.equal(levelForXp(1e9), 20); });
test('validation rejects illegal builds', () => {
  const b = HEROES.biggus;
  assert.throws(() => createCharacter({ ...b, scores: { ...b.scores, str: 16 } }), /standard array/);
  assert.throws(() => createCharacter({ ...b, method: 'pointbuy', scores: { str: 15, dex: 15, con: 15, int: 10, wis: 8, cha: 8 } }), /point buy costs 29/);
  assert.ok(createCharacter({ ...b, method: 'pointbuy', scores: { str: 15, dex: 15, con: 15, int: 8, wis: 8, cha: 8 } })); // exactly 27
  assert.throws(() => createCharacter({ ...b, skills: ['stealth', 'arcana'] }), /not a Paladin skill/);
  assert.throws(() => createCharacter({ ...b, bgBonus: { cha: 2, con: 1 } }), /background bonuses/);
  assert.throws(() => createCharacter({ ...b, subclass: 'vengeance' }), /only SRD subclass/);
  assert.throws(() => createCharacter({ ...b, species: 'half_orc' }), /unknown species/); assert.ok(createCharacter({ ...b, species: 'aasimar', speciesChoices: {} })); /* house rule, approved Nov 10 */
  assert.throws(() => createCharacter({ ...b, prepared: ['fireball'] }), /can't be prepared/);
  assert.throws(() => createCharacter({ ...b, fightingStyle: null }), /fighting style/);
  assert.throws(() => createCharacter({ ...b, masteries: ['longsword', 'javelin', 'maul'] }), /masteries/);
  assert.ok(createCharacter({ ...b, method: 'pointbuy', scores: { str: 15, dex: 10, con: 13, int: 8, wis: 10, cha: 14 } })); /* 25 points */ });
test('AC by source: armor, DEX cap, shield, +X, Defense, rings/cloak need attunement, unarmored defense, mage armor', () => {
  const f = quickBuild('fighter', 1);
  const ac = inv => sheet(withItems(f, inv)).ac.v;
  assert.equal(ac([]), 11); // 10 + DEX 1
  assert.equal(ac([{ id: 'chain_mail', slot: 'armor' }]), 16); assert.equal(ac([{ id: 'chain_mail', slot: 'armor', plus: 1 }]), 17); assert.equal(ac([{ id: 'plate_armor', slot: 'armor', plus: 3 }]), 21);
  assert.equal(ac([{ id: 'breastplate', slot: 'armor' }]), 15); assert.equal(ac([{ id: 'leather_armor', slot: 'armor' }]), 12);
  assert.equal(ac([{ id: 'chain_mail', slot: 'armor' }, { id: 'shield', slot: 'off', plus: 2 }]), 20);
  assert.equal(ac([{ id: 'chain_mail', slot: 'armor' }, { id: 'ring_of_protection', slot: 'ring1' }]), 16); assert.equal(ac([{ id: 'chain_mail', slot: 'armor' }, { id: 'ring_of_protection', slot: 'ring1', attuned: true }, { id: 'cloak_of_protection', slot: 'cloak', attuned: true }]), 18);
  const d = sheet({ ...withItems(f, [{ id: 'cloak_of_protection', slot: 'cloak', attuned: true }]) }); assert.equal(d.saves.str.v, 3 + 2 + 1);
  const p = sheet(HEROES.biggus); assert.equal(p.ac.v, 19);
  assert.equal(sheet(quickBuild('barbarian', 1)).ac.v, 13); assert.equal(sheet(quickBuild('monk', 1)).ac.v, 15);
  const w = createCharacter(quickBuild('wizard', 1)); w.effects.push({ id: 'mage_armor' }); assert.equal(deriveSheet(w).ac.v, 14); // 13 + DEX 1
  const sf = createCharacter(HEROES.cumbeard); sf.effects.push({ id: 'shield_of_faith' }); assert.equal(deriveSheet(sf).ac.v, 20);
  const bd = createCharacter(quickBuild('monk', 1)); bd.inventory.push(makeItem({ id: 'bracers_of_defense', slot: 'hands', attuned: true })); assert.equal(deriveSheet(bd).ac.v, 17); });
test('armor without training: no shield bonus, no spellcasting', () => { const w = quickBuild('wizard', 3); const d = sheet(withItems(w, [{ id: 'chain_mail', slot: 'armor' }, { id: 'shield', slot: 'off' }])); assert.equal(d.spellcasting.canCast, false); assert.ok(d.ac.parts.some(p => /no training/.test(p.src))); });
test('+X weapons add to hit and damage; versatile two-handed; finesse uses DEX', () => {
  const f = quickBuild('fighter', 1); const d = sheet(withItems(f, [{ id: 'longsword', slot: 'main', plus: 2 }]));
  assert.equal(d.attacks[0].toHit, 3 + 2 + 2); assert.equal(d.attacks[0].dmgBonus, 3 + 2); assert.equal(d.attacks[0].dice, '1d10'); assert.ok(d.attacks[0].magical);
  const d2 = sheet(withItems(f, [{ id: 'longsword', slot: 'main' }, { id: 'shield', slot: 'off' }])); assert.equal(d2.attacks[0].dice, '1d8');
  const r = sheet(quickBuild('rogue', 1)); assert.equal(r.attacks.find(a => a.weapon === 'rapier').ability, 'dex');
  assert.equal(itemDef({ id: 'longsword', plus: 1 }).rarity, 'uncommon'); assert.equal(itemDef({ id: 'chain_mail', plus: 1 }).rarity, 'rare'); assert.equal(itemDef({ reskin: 'longsword_of_massive_girth' }).plus, 1); });
test('magic item values (SRD 2024) and scrolls', () => { assert.equal(itemDef({ id: 'potion_of_healing' }).cost, 5000); assert.equal(itemDef({ id: 'shield', plus: 1 }).cost, 1000 + 40000); assert.equal(itemDef({ id: 'spell_scroll', scroll: 'shatter' }).cost, 20000); assert.equal(itemDef({ id: 'spell_scroll', scroll: 'cure_wounds' }).cost, 5000); assert.equal(itemDef({ id: 'cloak_of_protection' }).cost, 40000); assert.equal(itemDef({ id: 'ring_of_protection' }).cost, 400000); });
test('Gauntlets of Ogre Power set STR 19 only when attuned', () => { const w = quickBuild('wizard', 1); assert.equal(sheet(withItems(w, [{ id: 'gauntlets_of_ogre_power', slot: 'hands', attuned: true }])).scores.str, 19); assert.equal(sheet(withItems(w, [{ id: 'gauntlets_of_ogre_power', slot: 'hands' }])).scores.str, 12); });
test('encumbrance: over capacity → speed 5; exhaustion −5 ft/level', () => { const w = quickBuild('wizard', 1); const d = sheet(withItems(w, [{ id: 'plate_armor', qty: 3 }])); assert.equal(d.speed, 5); const c = createCharacter(w); c.exhaustion = 2; assert.equal(deriveSheet(c).speed, 20); });
test('heavy armor STR requirement −10 ft', () => { const w = quickBuild('cleric', 1); const c = createCharacter({ ...w, inventory: [{ id: 'plate_armor', slot: 'armor' }] }); assert.equal(deriveSheet(c).speed, 20); });
test('resistances: dwarf poison, dragonborn, tiefling, rage', () => { assert.ok(sheet(HEROES.cumbeard).resist.includes('poison')); const t = sheet({ ...quickBuild('warlock', 1), species: 'tiefling', speciesChoices: { legacy: 'infernal', spell_ability: 'cha' } }); assert.ok(t.resist.includes('fire')); const b = createCharacter(quickBuild('barbarian', 1)); b.effects.push({ id: 'rage' }); assert.deepEqual(deriveSheet(b).resist.sort(), ['bludgeoning', 'piercing', 'slashing']); });
test('item catalogue covers SRD weapons/armor', () => { assert.ok(Object.values(ITEMS).filter(i => i.kind === 'weapon').length >= 38); assert.ok(Object.values(ITEMS).filter(i => i.kind === 'armor').length >= 12); });
