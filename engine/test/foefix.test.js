// Foe fix (Wes, Dec 6 2026 8:33 AM PT: "Yes, fix all enemy attacks ... make sure all attacks spells and movements work for both the
// Enemy and the players"), night-gated. BoG: L.A.I.D. port: FOE_FIX_NIGHT = 12 (the open Velvet Trapdoor round 2), with allRulesOn as on the live table, so Nights 1-11 replay exactly as before.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { startEncounter } from '../src/index.js';
import { takeTurn, resolveBattle, attack, FOE_FIX_NIGHT, foeFixOn, flattenFoe } from '../src/combat.js';
import { monsterTemplate } from '../src/monsters.js';
import { Rigged, solo, quickBuild, A } from './helpers.js';
const tx = (g, fn) => { g.begin('test'); try { return fn(); } finally { g.end(); } };
const C = (g, u) => g.state.encounter.combatants[u];
const lines = g => g.log.flatMap(e => e.notes || []);
// a level-4 bard (Vicious Mockery, Thunderwave) and a fighter, on a 16x9 map, night set before the battle starts
function fight(night, foes, { dice, party = [['bard4', [1, 3]], ['fighter4', [1, 5]]], w = 16 } = {}) {
  const g = solo(quickBuild('bard', 4), dice); A.addCharacter(g, quickBuild('fighter', 4));
  tx(g, () => { g.set(['meta', 'night'], night); g.set(['meta', 'allRulesOn'], true); });
  startEncounter(g, { name: 't', map: { w, h: 9, terrain: {} }, party: party.map(([cid, pos]) => ({ cid, pos })), foes });
  return g;
}
const turn = (g, uid, orders = {}) => takeTurn(g, uid, orders);

test('the gate: the foe fix starts on Night 12', () => {
  assert.equal(FOE_FIX_NIGHT, 12);
  assert.equal(foeFixOn(fight(11, [{ monster: 'bandit', pos: [8, 3] }])), false);
  assert.equal(foeFixOn(fight(12, [{ monster: 'bandit', pos: [8, 3] }])), true);
});

test('attack bonuses keep their SRD value from Night 12 (the Clerk-Armor was +0, guards and goblins +0/+1)', () => {
  const armor = f => C(f, 'a').attacks[0].toHit;
  assert.equal(armor(fight(11, [{ monster: 'animated_armor', uid: 'a', pos: [8, 3], tier: 'Easy' }])), 0, 'old battles: flattened to +0');
  const g = fight(12, [{ monster: 'animated_armor', uid: 'a', pos: [8, 3], tier: 'Easy' }, { monster: 'guard', uid: 'gd', pos: [8, 5], tier: 'Easy' }, { monster: 'goblin_warrior', uid: 'gb', pos: [8, 7], tier: 'Easy', acAdj: -1 }]);
  assert.equal(armor(g), 4); assert.equal(C(g, 'a').ac, 12); assert.equal(C(g, 'a').multi, 2);
  assert.equal(C(g, 'gd').attacks[0].toHit, 3); assert.equal(C(g, 'gd').ac, 12);
  assert.deepEqual(C(g, 'gb').attacks.map(a => a.toHit), [4, 4]); assert.equal(C(g, 'gb').ac, 11);
  // flattenFoe never raises AC and, with keepToHit, never touches the bonus
  const t = flattenFoe(monsterTemplate('animated_armor'), { tier: 'Easy' }, true, true); assert.equal(t.attacks[0].toHit, 4);
});

test('the Homunculus (Pen-Wiper) gets its Bite and fly speed; the Flying Sword flies; weapon ranges are real', () => {
  const old = fight(11, [{ monster: 'homunculus', uid: 'h', pos: [8, 3], tier: 'Easy', acAdj: -1 }]);
  assert.equal(C(old, 'h').attacks.length, 0, 'old battles: no attack');
  const g = fight(12, [{ monster: 'homunculus', uid: 'h', pos: [8, 3], tier: 'Easy', acAdj: -1 }, { monster: 'animated_flying_sword', uid: 's', pos: [8, 5], tier: 'Easy' },
    { monster: 'scout', uid: 'sc', pos: [8, 7], tier: 'Easy', acAdj: -1 }, { monster: 'tough', uid: 'tg', pos: [10, 3], tier: 'Easy' }, { monster: 'bandit', uid: 'bd', pos: [10, 5], tier: 'Easy', acAdj: -1 }]);
  const h = C(g, 'h'); assert.deepEqual(h.attacks.map(a => [a.name, a.toHit, a.dice, a.type, a.melee]), [['Bite', 4, '1', 'piercing', true]]); assert.equal(h.speed, 40); assert.equal(h.ac, 11);
  assert.equal(C(g, 's').speed, 50); assert.equal(C(g, 's').attacks[0].toHit, 4);
  assert.deepEqual(C(g, 'sc').attacks.map(a => [a.name, a.toHit, a.range]), [['Shortsword', 4, 30], ['Longbow', 4, 150]]);
  assert.deepEqual(C(g, 'tg').attacks.map(a => [a.name, a.toHit, a.range]), [['Mace', 4, 30], ['Heavy Crossbow', 3, 100]]);
  assert.deepEqual(C(g, 'bd').attacks.map(a => [a.name, a.toHit, a.range]), [['Scimitar', 3, 30], ['Light Crossbow', 3, 80]]);
});

test('Homunculus Bite: on a hit, a failed DC 12 CON save leaves the hero Poisoned until its next turn', () => {
  const d = new Rigged(); const g = fight(12, [{ monster: 'homunculus', uid: 'h', pos: [2, 3], tier: 'Easy', acAdj: -1 }], { dice: d });
  d.push(20, 1); tx(g, () => attack(g, {}, C(g, 'h'), C(g, 'bard4'), C(g, 'h').attacks[0])); // crit, then save d20 = 1
  assert.ok(g.state.chars.bard4.conditions.some(c => c.id === 'poisoned' && c.src === 'h' && c.untilSrcTurn), 'poisoned');
  assert.ok(lines(g).some(l => /is poisoned \(Homunculus venom/.test(l)));
});

test('an archer foe shoots from where it stands instead of walking into melee', () => {
  const g = fight(12, [{ monster: 'scout', uid: 'sc', pos: [8, 3], tier: 'Easy', acAdj: -1 }]); // 70 ft from the bard, longbow 150 ft
  const before = [...C(g, 'sc').pos]; turn(g, 'sc');
  assert.deepEqual(C(g, 'sc').pos, before, 'did not move'); assert.equal(lines(g).filter(l => /\(Longbow\)/.test(l)).length, 2, 'Multiattack: two longbow shots');
});

test('a melee foe paths around a blocking line instead of getting stuck (the greedy step stopped dead here)', () => {
  const foes = [{ monster: 'animated_armor', uid: 'a', pos: [6, 4], tier: 'Easy' }, ...[3, 4, 5].map((y, i) => ({ monster: 'bandit', uid: 'b' + i, pos: [5, y], tier: 'Easy', tactics: {} }))];
  const old = fight(11, foes, { party: [['bard4', [1, 4]], ['fighter4', [1, 8]]] }); turn(old, 'a'); assert.deepEqual(C(old, 'a').pos, [6, 4], 'old engine: stuck');
  const g = fight(12, foes, { party: [['bard4', [1, 4]], ['fighter4', [1, 8]]] }); turn(g, 'a'); assert.notDeepEqual(C(g, 'a').pos, [6, 4], 'moved around the line');
});

test('a melee-only foe that cannot reach anyone Dashes', () => {
  const g = fight(12, [{ monster: 'animated_armor', uid: 'a', pos: [14, 3], tier: 'Easy' }], { party: [['bard4', [1, 3]], ['fighter4', [1, 4]]] });
  turn(g, 'a'); assert.ok(lines(g).some(l => /dashes/.test(l))); assert.equal(C(g, 'a').pos[0], 8, '25 ft rounds to 3 squares, twice');
});

test('a foe next to a hero attacks in melee; foe hits use margin damage', () => {
  const d = new Rigged(); const g = fight(12, [{ monster: 'bandit', uid: 'b', pos: [2, 3], tier: 'Easy', acAdj: -1 }], { dice: d });
  d.push(20, 6); turn(g, 'b'); // natural 20 on the scimitar: crit, heavy margin
  assert.ok(lines(g).some(l => /\(Scimitar\).*CRITICAL HIT!.*\[heavy, margin/.test(l)), lines(g).join('\n'));
});

test('Vicious Mockery hits one target (not up to 3 within 5 ft) and gives Disadvantage on its next attack', () => {
  const d = new Rigged(); const g = fight(12, [{ monster: 'bandit', uid: 'b1', pos: [3, 3], tier: 'Easy' }, { monster: 'bandit', uid: 'b2', pos: [3, 4], tier: 'Easy' }, { monster: 'bandit', uid: 'b3', pos: [4, 3], tier: 'Easy' }], { dice: d });
  const orders = { bard4: { thisRound: { move: 'hold', action: { do: 'cast', spell: 'vicious_mockery', target: 'b1' } } } };
  tx(g, () => g.set(['encounter', 'batch'], { startRound: 1, startTurn: 0, used: {}, orders }));
  d.push(4, 1); turn(g, 'bard4', orders); // 1d6 = 4 psychic, WIS save d20 = 1
  const saves = lines(g).filter(l => /(saves|fails) \(-?\d+ vs DC/.test(l)); assert.equal(saves.length, 1, lines(g).join('\n')); assert.match(saves[0], /^Bandit 1 fails/);
  assert.equal(C(g, 'b2').hp.cur, C(g, 'b2').maxHp); assert.equal(C(g, 'b3').hp.cur, C(g, 'b3').maxHp);
  assert.ok(C(g, 'b1').effects.some(e => e.id === 'mockery'));
  d.push(15, 3); turn(g, 'b1'); // its crossbow shot rolls with Disadvantage
  assert.ok(lines(g).some(l => /^Bandit 1 → .*d20 15\/3 dis/.test(l)), lines(g).join('\n')); assert.ok(!C(g, 'b1').effects.some(e => e.id === 'mockery'), 'used up');
});

test('Thunderwave (Self, 15-ft cube) needs the target within 15 ft; Dodge no longer roots a hero who ordered a move', () => {
  const g = fight(12, [{ monster: 'bandit', uid: 'b1', pos: [6, 3], tier: 'Easy' }]);
  const orders = { bard4: { thisRound: { move: 'hold', action: { do: 'cast', spell: 'thunderwave', target: 'b1' } } }, fighter4: { thisRound: { move: [3, 5], action: { do: 'dodge' } } } };
  tx(g, () => g.set(['encounter', 'batch'], { startRound: 1, startTurn: 0, used: {}, orders }));
  turn(g, 'bard4', orders); assert.ok(lines(g).some(l => /can't cast Thunderwave \(out of range\)/.test(l)), lines(g).join('\n'));
  turn(g, 'fighter4', orders); assert.deepEqual(C(g, 'fighter4').pos, [3, 5]); assert.ok(g.state.chars.fighter4.effects.some(e => e.id === 'dodge'));
});

test('a full first round at Night 12: every foe moves or attacks, none passes', () => {
  const g = fight(12, [{ monster: 'tough', uid: 'garrow', pos: [7, 4], tier: 'Easy' }, { monster: 'scout', uid: 'lookout', pos: [8, 2], tier: 'Easy', acAdj: -1 },
    { monster: 'bandit', uid: 'hand1', pos: [6, 3], tier: 'Easy', acAdj: -1 }, { monster: 'bandit', uid: 'hand2', pos: [6, 5], tier: 'Easy', acAdj: -1 }], { w: 12 });
  const start = Object.fromEntries(['garrow', 'lookout', 'hand1', 'hand2'].map(u => [u, [...C(g, u).pos]]));
  resolveBattle(g, {}, { maxRounds: 1 });
  for (const u of Object.keys(start)) { const name = C(g, u).name; const acted = lines(g).some(l => l.startsWith(name + ' →')) || JSON.stringify(C(g, u).pos) !== JSON.stringify(start[u]);
    assert.ok(acted, `${u} acted`); }
});
