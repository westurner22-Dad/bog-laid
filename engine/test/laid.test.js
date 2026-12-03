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
