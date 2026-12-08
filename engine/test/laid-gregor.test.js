// BoG: L.A.I.D. Night 22 starts the Gregor the Velvet Rope fight (Gregor + 1 Doorman, Wes Dec 8); Night 23 is its first battle night.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { startEncounter } from '../src/index.js';
import { takeTurn, resolveBattle } from '../src/combat.js';
import { NIGHTS } from '../../app/content/laid.js';
import { solo, quickBuild, A } from './helpers.js';
const tx = (g, fn) => { g.begin('test'); try { return fn(); } finally { g.end(); } };
const sb = NIGHTS.find(x => x.n === 22).after.startBattle;
function fight(night = 23) {
  const b = quickBuild('bard', 4); b.id = 'bard4'; const p = quickBuild('paladin', 4); p.id = 'paladin4';
  const g = solo(b); A.addCharacter(g, p);
  tx(g, () => { g.set(['meta', 'night'], night); g.set(['meta', 'allRulesOn'], true); });
  startEncounter(g, { name: sb.name, map: sb.map, party: [{ cid: 'bard4', pos: sb.partyPos[0] }, { cid: 'paladin4', pos: sb.partyPos[1] }], foes: sb.foes });
  return g;
}
const C = (g, u) => g.state.encounter.combatants[u];

test('content: Night 22 opens the fight, Night 23 is the battle night', () => {
  assert.equal(sb.foes.length, 2);
  assert.deepEqual(sb.foes.map(f => [f.uid, f.monster, f.tier]), [['gregor', 'ogre', 'Hard'], ['doorman1', 'bandit', 'Easy']]);
  assert.equal(NIGHTS.find(x => x.n === 23).battle, true);
  assert.equal(!!NIGHTS.find(x => x.n === 22).battle, false);
});

test('the fight sets up: Gregor AC 14 (Large foe in one square), the Doorman AC 12, everyone on the map', () => {
  const g = fight(); assert.equal(C(g, 'gregor').ac, 14); assert.equal(C(g, 'gregor').size, 1); assert.equal(C(g, 'gregor').boss, true);
  assert.equal(C(g, 'doorman1').ac, 12); assert.equal(C(g, 'doorman2'), undefined);
  for (const c of Object.values(g.state.encounter.combatants)) assert.ok(c.pos[0] >= 0 && c.pos[0] < 10 && c.pos[1] >= 0 && c.pos[1] < 8);
});

test('Gregor fights to the end (no yield); the Doorman still flees at a quarter', () => {
  const g = fight(); tx(g, () => { g.set(['encounter', 'combatants', 'gregor', 'hp', 'cur'], 5); g.set(['encounter', 'combatants', 'doorman1', 'hp', 'cur'], 2); });
  assert.equal(C(g, 'gregor').tactics?.fleeAt, undefined); assert.equal(C(g, 'doorman1').tactics.flee, true);
  for (const uid of ['gregor', 'doorman1']) takeTurn(g, uid, {});
  assert.notEqual(C(g, 'gregor').fled, true); assert.equal(C(g, 'doorman1').fled, true);
  assert.equal(g.state.story?.flags?.gregor_yielded, undefined);
});
