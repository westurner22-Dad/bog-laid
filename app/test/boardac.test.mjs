// From Night 67 enemy AC follows hit rate (70 / 65 / 60 percent for a +5 attacker). The three unplayed Guild Board jobs are 'Easy' (70%, AC 12),
// varied by enemy type with acAdj; the jobs already played keep their old tiers.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { startEncounter } from '../../engine/src/index.js';
import { party } from '../../engine/test/helpers.js';
import { BATTLE_JOBS } from '../content/missions.js';

const acs = (job, night) => { const g = party('ac' + job + night); g.begin('t'); g.set(['meta', 'night'], night); g.end();
  const f = BATTLE_JOBS[job].fight; startEncounter(g, { name: f.name, map: f.map, party: [{ cid: 'biggus', pos: [2, 3] }], foes: f.foes });
  return Object.fromEntries(f.foes.map(x => [x.uid, g.state.encounter.combatants[x.uid].ac])); };
const hitRate = ac => (26 - ac) * 5;

test('unplayed board jobs on Night 67: AC 11 to 12, a 70 to 75 percent band, varied by enemy type', () => {
  assert.deepEqual(acs('melt_day', 67), { garrow: 12, lookout: 11, hand1: 11, hand2: 11 });
  assert.deepEqual(acs('day_book', 67), { clerkarmor: 12, opener: 12, penwiper: 11 });
  assert.deepEqual(acs('cellar_rats', 67), { spider: 12, rat1: 11, rat2: 11, rat3: 11 });
  for (const job of ['melt_day', 'day_book', 'cellar_rats']) for (const ac of Object.values(acs(job, 67))) { assert.ok(ac >= 11 && ac <= 12); assert.ok(hitRate(ac) >= 70 && hitRate(ac) <= 75); }
});

test('the same foes started before Night 67 keep the old flattened AC', () => {
  for (const job of ['melt_day', 'day_book', 'cellar_rats']) for (const ac of Object.values(acs(job, 66))) assert.equal(ac, 8, 'old Easy tier');
});

test('played jobs carry no new tier tags, so their content cannot change (Nights 1 to 66 stay as played)', () => {
  for (const job of ['hold_marks']) for (const foe of BATTLE_JOBS[job].fight.foes) { assert.equal(foe.tier, undefined); assert.equal(foe.acAdj, undefined); }
});
