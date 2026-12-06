// BoG: L.A.I.D. combat audit (Wes, Dec 6 2026 8:50 AM PT): Laid-only checks on top of the ported BoG V foe fix (foefix.test.js).
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { startEncounter } from '../src/index.js';
import { takeTurn, resolveBattle, attack, foeFixOn, gridSize, squareFt } from '../src/combat.js';
import { Rigged, solo, quickBuild, A } from './helpers.js';
const tx = (g, fn) => { g.begin('test'); try { return fn(); } finally { g.end(); } };
const C = (g, u) => g.state.encounter.combatants[u];
const lines = g => g.log.flatMap(e => e.notes || []);
function fight(night, foes, { dice, allRules = true, party = [['bard3', [2, 5]], ['paladin3', [3, 3]]], w = 10, h = 8, terrain = {} } = {}) {
  const b = quickBuild('bard', 3); b.id = 'bard3'; const p = quickBuild('paladin', 3); p.id = 'paladin3';
  const g = solo(b, dice); A.addCharacter(g, p);
  tx(g, () => { g.set(['meta', 'night'], night); if (allRules) g.set(['meta', 'allRulesOn'], true); });
  startEncounter(g, { name: 'The Velvet Trapdoor', map: { w, h, terrain }, party: party.map(([cid, pos]) => ({ cid, pos })), foes });
  return g;
}
const VT = [{ monster: 'tough', uid: 'gimp1', name: 'Gimp Guard', pos: [4, 3], tier: 'Medium' }, { monster: 'animated_rug_of_smothering', uid: 'rug', name: 'The Latex Rug', pos: [4, 4], boss: true, tier: 'Medium', acAdj: 1 }];

test('the gate: Laid tables (allRulesOn) get the fix from Night 12; BoG V-style saves keep Night 81', () => {
  assert.equal(foeFixOn(fight(11, VT)), false);
  assert.equal(foeFixOn(fight(12, VT)), true);
  assert.equal(foeFixOn(fight(20, VT, { allRules: false })), false);
});

test('a Large foe fills one 10-ft square from Night 12 (it filled a 2x2 block, 20 ft across, before)', () => {
  const old = fight(11, VT); assert.equal(squareFt(old), 10); assert.equal(C(old, 'rug').size, 2);
  const g = fight(12, VT); assert.equal(C(g, 'rug').size, 1); assert.equal(C(g, 'gimp1').size, 1);
  assert.equal(gridSize(g, 3), 2); assert.equal(gridSize(g, 4), 2); assert.equal(gridSize(old, 2), 2);
});

test('Gimp Guard and Latex Rug keep their SRD to-hit; the heavy crossbow has its 100 ft range', () => {
  const g = fight(12, VT);
  assert.deepEqual(C(g, 'gimp1').attacks.map(a => [a.name, a.toHit, a.dice, a.melee ? a.reach : a.range]), [['Mace', 4, '1d6+2', 5], ['Heavy Crossbow', 3, '1d10+1', 100]]);
  assert.equal(C(g, 'gimp1').ac, 13); assert.equal(C(g, 'rug').ac, 14);
  assert.deepEqual(C(g, 'rug').attacks.map(a => [a.name, a.toHit, a.dice]), [['Smother', 5, '2d6+3']]); assert.equal(C(g, 'rug').speed, 10);
});

test('Velvet Trapdoor round: the adjacent Gimp Guard swings its mace and the rug smothers the nearest hero', () => {
  const g = fight(12, VT);
  resolveBattle(g, { bard3: { thisRound: { move: 'hold', action: { do: 'dodge' } } }, paladin3: { thisRound: { move: 'hold', action: { do: 'dodge' } } } }, { maxRounds: 1 });
  const L = lines(g);
  assert.ok(L.some(l => /^Gimp Guard → .*\(Mace\)/.test(l)), L.join('\n'));
  assert.ok(L.some(l => /^The Latex Rug → .*\(Smother\)/.test(l)), L.join('\n'));
});

test('the spy’s 2d6 poison lands once per turn from the fix night (it was on every hit)', () => {
  const run = night => { const d = new Rigged(); const g = fight(night, [{ monster: 'spy', uid: 's', pos: [3, 5] }], { dice: d }); const T = {};
    d.push(19, 3, 3, 3); tx(g, () => attack(g, T, C(g, 's'), C(g, 'bard3'), C(g, 's').attacks[0]));
    d.push(19, 3, 3, 3); tx(g, () => attack(g, T, C(g, 's'), C(g, 'bard3'), C(g, 's').attacks[0]));
    return lines(g).filter(l => /poison/.test(l)).length; };
  assert.equal(run(11), 2); assert.equal(run(12), 1);
});

test('Thunderwave pushes a foe that fails its save 10 ft (one square) away from Night 14; earlier rounds replay as played', async () => {
  const { Dice } = await import('../src/index.js');
  const GIMP = [{ monster: 'tough', uid: 'gimp1', name: 'Gimp Guard', pos: [4, 3], tier: 'Medium' }];
  const run = (night, seed) => { const g = fight(night, GIMP, { dice: new Dice('tw' + seed), party: [['bard3', [2, 3]], ['paladin3', [3, 5]]] });
    resolveBattle(g, { bard3: { thisRound: { move: 'hold', action: { do: 'cast', spell: 'thunderwave', target: 'gimp1' } } }, paladin3: { thisRound: { move: 'hold', action: { do: 'dodge' } } } }, { maxRounds: 1 });
    return { g, L: lines(g) }; };
  let fails = 0, saves = 0;
  for (let i = 0; i < 24; i++) {
    const a = run(14, i), b = run(13, i);
    const failed = a.L.some(l => /^Gimp Guard fails .*thunder/.test(l));
    assert.equal(b.L.some(l => /pushed/.test(l)), false, 'Night 13 never pushes');
    if (failed) { fails++; assert.ok(a.L.some(l => /Gimp Guard is pushed 10 feet\./.test(l)), a.L.join('\n')); }
    else { saves++; assert.ok(!a.L.some(l => /pushed/.test(l))); }
  }
  assert.ok(fails > 0 && saves > 0, `need both outcomes (fails ${fails}, saves ${saves})`);
});
