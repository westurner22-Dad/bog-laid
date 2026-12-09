// A hero who dropped to 0 and was healed back up is no longer left 'prone' on the sheet once the battle ends.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { startEncounter } from '../src/index.js';
import { endEncounter, heal, applyDamage } from '../src/combat.js';
import { NIGHTS } from '../../app/content/laid.js';
import { solo, quickBuild, A } from './helpers.js';
const tx = (g, fn) => { g.begin('test'); try { return fn(); } finally { g.end(); } };
test('end of battle clears the leftover dying-prone on a healed hero', () => {
  const sb = NIGHTS.find(x => x.n === 22).after.startBattle;
  const b = quickBuild('bard', 4); b.id = 'bard4'; const p = quickBuild('paladin', 4); p.id = 'paladin4';
  const g = solo(b); A.addCharacter(g, p);
  tx(g, () => { g.set(['meta', 'night'], 23); g.set(['meta', 'allRulesOn'], true); });
  startEncounter(g, { name: sb.name, map: sb.map, party: [{ cid: 'bard4', pos: sb.partyPos[0] }, { cid: 'paladin4', pos: sb.partyPos[1] }], foes: sb.foes });
  const c = id => g.state.encounter.combatants[id];
  g.triggers = [];
  tx(g, () => { g.set(['chars', 'paladin4', 'hp', 'cur'], 5); applyDamage(g, null, c('paladin4'), 10, 'bludgeoning'); });
  assert.ok(g.state.chars.paladin4.conditions.some(x => x.id === 'prone'));
  tx(g, () => heal(g, c('paladin4'), 5, 'test'));
  assert.ok(g.state.chars.paladin4.conditions.some(x => x.id === 'prone'), 'stays prone during the fight');
  endEncounter(g);
  assert.equal(g.state.encounter, null);
  assert.ok(!g.state.chars.paladin4.conditions.some(x => x.id === 'prone'));
});
