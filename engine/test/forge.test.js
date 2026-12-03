// Phase 2 builder tests: the Forge rules layer (engine/src/forge.js) and starting equipment.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import * as F from '../src/forge.js';
import { classGearOptions, startingInventory, PACKS } from '../src/startingGear.js';
import { SPECIES, BACKGROUNDS } from '../src/rules/origins.js';
import { CLASSES } from '../src/rules/classes.js';
import { itemDef } from '../src/rules/items.js';
import SRD from '../srd/data/srd.js';
import { Game } from '../src/game.js';

const CLS = Object.keys(CLASSES);
import { complete } from './fixtures.js';
export { complete };

test('all 12 classes x every species x every background build a valid level-3 sheet', () => {
  let n = 0;
  for (const c of CLS) for (const s of Object.keys(SPECIES)) for (const b of Object.keys(BACKGROUNDS)) {
    const d = complete(c, s, b); const r = F.evaluate(d);
    assert.ok(r.ok, `${c}/${s}/${b}: ${[...r.errors, ...r.ruleErrors].join('; ')}`);
    assert.equal(r.sheet.level, 3); assert.equal(r.sheet.subclass, CLASSES[c].subclass.name); assert.ok(r.sheet.hpMax > 0); n++;
  }
  assert.equal(n, 12 * Object.keys(SPECIES).length * 4);
});
test('each class sheet: subclass, HP, AC, gear equipped, keepsake carried with no stats', () => {
  for (const c of CLS) { const r = F.evaluate(complete(c, 'human', 'soldier')); const ks = r.ch.inventory.find(i => i.id === 'keepsake');
    assert.ok(ks && ks.name.includes('tankard')); const kd = itemDef(ks); assert.equal(kd.weight, 0); assert.equal(kd.cost, 0);
    assert.ok(r.sheet.ac.v >= 10); assert.ok(r.ch.inventory.some(i => i.slot === 'main') || c === 'wizard' || c === 'sorcerer' || c === 'warlock' || c === 'monk' || r.ch.inventory.some(i => i.slot === 'main'), c); }
});
test('the forged character drops straight into an event-sourced Game', () => {
  const g = new Game({ seed: 'forge' }); const ch = F.evaluate(complete('paladin', 'aasimar', 'acolyte')).ch;
  g.begin('create', { by: 'gm' }); g.set(['characters', ch.id], ch); g.end(); assert.equal(g.state.characters[ch.id].name, ch.name);
});
test('point buy: 27 points, 8-15, illegal raises are impossible', () => {
  let d = F.setField(F.newDraft(), 'method', 'pointbuy'); assert.equal(F.pointBuyCost({ ...d.scores }), 0);
  for (let i = 0; i < 20; i++) d = F.bump(d, 'str', 1); assert.equal(d.scores.str, 15, 'capped at 15');
  for (let i = 0; i < 20; i++) d = F.bump(d, 'dex', 1); assert.equal(d.scores.dex, 15);
  for (let i = 0; i < 20; i++) d = F.bump(d, 'con', 1); assert.equal(F.pointBuyCost(d.scores), 27); assert.equal(d.scores.con, 15, '9+9+9 = 27');
  assert.equal(F.canRaise(d, 'int'), false); d = F.bump(d, 'int', 1); assert.equal(d.scores.int, 8, 'over budget blocked');
  for (let i = 0; i < 5; i++) d = F.bump(d, 'wis', -1); assert.equal(d.scores.wis, 8, 'floor 8');
  const r = F.evaluate(complete('fighter', 'orc', 'soldier', { method: 'pointbuy' })); assert.ok(r.ok, r.errors.join(';')); assert.equal(F.pointBuyCost(r.ch.scores), 27);
  let u = complete('fighter', 'orc', 'soldier'); u = F.setField(u, 'method', 'pointbuy'); assert.match(F.stepErrors(u, 'abilities').join(), /27 points left/);
});
test('standard array: each value used once; reassigning moves it', () => {
  let d = F.newDraft(); d = F.assignArray(d, 'str', 15); d = F.assignArray(d, 'dex', 15); assert.equal(d.scores.str, undefined); assert.equal(d.scores.dex, 15);
});
test('2024 background bonuses: +2/+1 or +1/+1/+1, only to the background abilities', () => {
  const d = complete('wizard', 'elf', 'sage'); d.plus2 = 'int'; d.plus1 = 'con'; let r = F.evaluate(d); assert.ok(r.ok); assert.equal(r.sheet.scores.int, 17);
  d.bonusMode = '1-1-1'; r = F.evaluate(d); assert.ok(r.ok); assert.equal(r.sheet.scores.int, 16); assert.equal(r.sheet.scores.wis, 11);
  d.bonusMode = '2-1'; d.plus2 = 'str'; d.plus1 = 'int'; r = F.evaluate(d); assert.ok(!r.ok); assert.match(r.ruleErrors.join(), /background bonuses must go to con\/int\/wis/);
});
test('Aasimar house rule through the Forge: resistances, Light, Healing Hands, Celestial Revelation', () => {
  const r = F.evaluate(complete('cleric', 'aasimar', 'acolyte')); assert.ok(r.ok);
  assert.deepEqual([...r.sheet.resist].sort(), ['necrotic', 'radiant']); assert.equal(r.sheet.spellcasting.species.cantrips[0], 'light');
  assert.ok(r.sheet.resources.healing_hands && r.sheet.resources.celestial_revelation); assert.ok(F.speciesList().find(s => s.id === 'aasimar').houseRule);
});
test('spell counts match the level-3 class tables (and the forge blocks extras)', () => {
  const want = { bard: [2, 6], cleric: [3, 6], druid: [2, 6], paladin: [0, 4], ranger: [0, 4], sorcerer: [4, 6], warlock: [2, 4], wizard: [3, 6] };
  for (const [c, [k, p]] of Object.entries(want)) { const d = complete(c, 'dwarf', 'soldier'); if (c === 'druid') { d.choices.primalOrder = 'warden'; Object.assign(d, F.prune(d)); } const r = F.evaluate(d); assert.ok(r.ok, c);
    assert.equal(r.ch.cantrips.length, k, c + ' cantrips'); assert.equal(r.ch.prepared.length, p, c + ' prepared');
    const g = F.choiceGroups(d).find(x => x.key === 'prepared'); const extra = g.options.find(o => !g.value.includes(o.id)); assert.equal(F.pick(d, 'prepared', extra.id).prepared.length, p, 'cannot exceed'); }
  const cl = complete('cleric', 'dwarf', 'soldier'); cl.choices.divineOrder = 'thaumaturge'; assert.equal(F.choiceGroups(cl).find(g => g.key === 'cantrips').n, 4);
  const wz = complete('wizard', 'human', 'sage'); assert.equal(wz.spellbook.length, 10); assert.ok(wz.prepared.every(s => wz.spellbook.includes(s)));
  assert.ok(F.choiceGroups(wz).find(g => g.key === 'prepared').options.every(o => wz.spellbook.includes(o.id)));
  for (const c of ['paladin', 'ranger', 'warlock', 'wizard']) for (const id of complete(c, 'human', 'soldier').prepared) assert.ok(SRD.spells[id].level <= 2, `${c} ${id}`);
  const pal = complete('paladin', 'human', 'soldier'); assert.ok(!F.choiceGroups(pal).find(g => g.key === 'prepared').options.some(o => o.id === 'protection_from_evil_and_good'), 'oath spells are always prepared, not picked');
});
test('illegal choices are impossible: off-list picks ignored, class change prunes, duplicate origin feats blocked', () => {
  let d = complete('rogue', 'human', 'criminal'); const before = JSON.stringify(d);
  d = F.pick(d, 'skills', 'arcana'); assert.equal(JSON.stringify(d), before, 'arcana is not a rogue skill');
  assert.ok(!F.choiceGroups(d).find(g => g.key === 'sc.versatile_feat').options.some(o => o.id === 'alert'), 'criminal already gives Alert');
  const s = complete('fighter', 'human', 'sage'); assert.ok(!F.choiceGroups(s).find(g => g.key === 'sc.versatile_feat').options.some(o => o.id === 'magic_initiate'));
  const sw = F.setField(complete('wizard', 'elf', 'sage'), 'cls', 'barbarian'); assert.equal(sw.cantrips.length, 0); assert.equal(sw.skills.length, 0);
  const ex = complete('rogue', 'halfling', 'criminal'); assert.equal(ex.expertise.length, 2); assert.ok(ex.expertise.every(e => [...ex.skills, 'sleight_of_hand', 'stealth'].includes(e)));
  const fs = complete('fighter', 'goliath', 'soldier'); assert.ok(fs.choices.fightingStyle); assert.equal(fs.choices.masteries.length, 3);
});
test('human Skilled / bard Lore / Magic Initiate choices flow into the sheet', () => {
  const h = complete('bard', 'human', 'acolyte'); h.speciesChoices.versatile_feat = 'skilled'; const h2 = F.prune(h);
  let d = h2; for (let p = 0; p < 3; p++) for (const g of F.choiceGroups(d)) for (const o of g.options) if (F.choiceGroups(d).find(x => x.key === g.key).value.length < g.n) d = F.pick(d, g.key, o.id);
  const r = F.evaluate(d); assert.ok(r.ok, [...r.errors, ...r.ruleErrors].join(';')); assert.equal(d.skilled.length, 3); assert.equal(d.bonusSkills.length, 3);
  assert.equal(r.ch.choices.magicInitiate.list, 'cleric'); assert.equal(r.ch.choices.magicInitiate.cantrips.length, 2);
  const profs = Object.values(r.sheet.skills).filter(s => s.prof).length; assert.ok(profs >= 2 + 3 + 1 + 3 + 3, 'bg 2 + bard 3 + skillful 1 + skilled 3 + lore 3 = ' + profs);
});
test('starting equipment: every class option parses to real items; packs unpack; gold option gives coin', () => {
  for (const c of CLS) { const o = classGearOptions(c); assert.ok(o.length >= 2, c); const gold = o[o.length - 1]; assert.equal(gold.items.length, 0); assert.ok(gold.gp > 0);
    for (const k of o.map(x => x.key)) for (const b of ['A', 'B']) { const inv = startingInventory(c, k, 'sage', b); for (const it of inv.inventory) itemDef(it); } }
  const f = startingInventory('fighter', 'A', 'soldier', 'A'); assert.equal(f.coin, (4 + 14) * 100); assert.equal(f.inventory.find(i => i.id === 'rations').qty, 10);
  assert.equal(f.inventory.find(i => i.id === 'chain_mail').slot, 'armor'); assert.equal(f.inventory.filter(i => i.id === 'javelin').length, 8);
  const p = startingInventory('paladin', 'A', 'acolyte', 'A'); assert.equal(p.inventory.find(i => i.id === 'shield').slot, 'off'); assert.equal(p.inventory.find(i => i.slot === 'main').id, 'longsword');
  for (const [k, list] of Object.entries(PACKS)) for (const [id] of list) itemDef({ id }), k;
  const g = complete('rogue', 'elf', 'criminal', { gearCls: 'B', gearBg: 'B' }); g.gear.bought = [{ id: 'shortsword', qty: 1 }, { id: 'leather_armor', qty: 1 }]; const r = F.evaluate(g); assert.ok(r.ok); assert.equal(r.ch.coin, 15000 - 1000 - 1000);
  g.gear.bought = [{ id: 'plate_armor', qty: 1 }]; assert.match(F.stepErrors(g, 'equipment').join(), /Not enough gold/);
});
test('party gap hint names missing roles', () => {
  const a = F.evaluate(complete('fighter', 'dwarf', 'soldier')); const b = F.evaluate(complete('wizard', 'elf', 'sage'));
  const gaps = F.partyGaps([{ name: 'A', roles: F.rolesOf(a.sheet, a.ch) }, { name: 'B', roles: F.rolesOf(b.sheet, b.ch) }]);
  assert.deepEqual(gaps.find(x => x.role === 'frontline').who, ['A']); assert.ok(gaps.find(x => x.role === 'blaster').who.includes('B'));
});
test('live preview works from the class step on, and marks what is still pending', () => {
  let d = F.setField(F.newDraft(), 'cls', 'monk'); const p = F.preview(d); assert.ok(p.sheet); assert.ok(p.pending.includes('species')); assert.equal(F.preview(F.newDraft()), null);
});
test('species magic on the sheet: lineage cantrips and spells (tiefling, elf) and Aasimar Light', () => {
  const t = complete('fighter', 'tiefling', 'soldier'); t.speciesChoices.legacy = 'infernal'; t.speciesChoices.spell_ability = 'cha'; const r = F.evaluate(F.prune(t)); assert.ok(r.ok);
  assert.deepEqual(r.sheet.spellcasting.species.cantrips, ['fire_bolt']); assert.deepEqual(r.sheet.spellcasting.species.spells, ['hellish_rebuke']);
  const w = complete('wizard', 'tiefling', 'sage'); w.speciesChoices.legacy = 'infernal'; assert.ok(!F.choiceGroups(F.prune(w)).find(g => g.key === 'cantrips').options.some(o => o.id === 'fire_bolt'), 'species cantrip not offered twice');
});

// Phase 5 note 6 (Wes, Nov 13 2026): King Elon's stipend tops every hero up to exactly 75 gp after Forge gear
test('starting gold: 75 gp in hand after gear for every class kit; shopping budget is still the kit gold', async () => {
  const { simParty } = await import('./fixtures.js');
  for (const h of simParty()) { const s = F.toSpec(h.draft); assert.equal(s.coin, F.STIPEND_CP, h.pid); assert.ok(F.purseAfterGear(h.draft) < F.STIPEND_CP); }
  for (const cls of CLS) for (const gearCls of classGearOptions(cls).map(o => o.key)) { const d = complete(cls, 'human', 'soldier', { gearCls }); const purse = F.purseAfterGear(d);
    assert.equal(F.toSpec(d).coin, Math.max(purse, 7500), `${cls} ${gearCls}`); }
  // taking the gold and shopping: the kit gold is the budget; whatever is left, the stipend makes it 75 gp
  const d = complete('fighter', 'human', 'soldier', { gearCls: 'C', gearBg: 'B' }); const before = F.purseAfterGear(d); d.gear.bought = [{ id: 'longsword', qty: 1 }];
  assert.equal(F.purseAfterGear(d), before - itemDef({ id: 'longsword' }).cost); assert.equal(F.toSpec(d).coin, Math.max(7500, before - itemDef({ id: 'longsword' }).cost));
  d.gear.bought = [{ id: 'chain_mail', qty: 1 }, { id: 'shield', qty: 1 }, { id: 'longsword', qty: 1 }, { id: 'longbow', qty: 1 }, { id: 'explorers_pack', qty: 1 }];
  assert.ok(F.purseAfterGear(d) >= 0 && F.purseAfterGear(d) < 7500, String(F.purseAfterGear(d))); assert.equal(F.toSpec(d).coin, 7500); assert.equal(F.evaluate(d).ch.coin, 7500);
  d.gear.bought = [{ id: 'plate_armor', qty: 1 }]; assert.ok(F.stepErrors(d, 'equipment').some(e => /Not enough gold/.test(e)));
  // a purse already over 75 gp is never reduced
  assert.equal(F.stipendFor(9000), 0); assert.equal(F.stipendFor(1500), 6000); assert.equal(F.stipendFor(-100), 0);
});
