// L.A.I.D. (Wes, Dec 15 2026): a hero dropping to 0 HP is a NOTICE, not a stop. The round plays on, and a downed hero stays under the 5e rules.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { Game, startEncounter, resolveBattle, rebuild } from '../src/index.js';
import { applyDamage, heal, NOTICE_ONLY, STOP } from '../src/combat.js';
import { Rigged, party, solo, quickBuild, PARTY_POS, A } from './helpers.js';
const tx = (g, fn) => { g.begin('test'); try { return fn(); } finally { g.end(); } };
const C = (g, u) => g.state.encounter.combatants[u];

test('ally_down is a notice: the round runs to the end when a hero drops', () => {
  assert.ok(NOTICE_ONLY.includes('ally_down')); let proved = 0;
  for (let s = 0; s < 80 && proved < 2; s++) {
    const g = party('down' + s); startEncounter(g, { name: 'x', party: PARTY_POS, foes: [{ monster: 'ogre', pos: [4, 5] }, { monster: 'ogre', pos: [4, 7] }] });
    tx(g, () => { for (const cid of Object.keys(g.state.chars)) g.set(['chars', cid, 'hp', 'cur'], 3); });
    const n = g.state.encounter.order.length; const i0 = g.log.length; const r = resolveBattle(g, {});
    const turns = g.log.slice(i0).filter(e => e.t === 'turn');
    if (!g.log.slice(i0).some(e => e.t === 'battle_notice' && e.notices?.some(x => x.id === 'ally_down'))) continue;
    proved++;
    assert.notEqual(r.stop?.reason, 'ally_down'); assert.ok(['round_limit', 'defeat', 'victory'].includes(r.stop?.reason || g.state.encounter.status), r.stop?.reason);
    if (r.stop?.reason === 'round_limit') assert.equal(turns.length, n, 'every combatant still took its turn after the hero dropped');
    assert.deepEqual(rebuild(g.log, g.initial), g.state);
  }
  assert.ok(proved >= 1, 'saw a hero drop in at least one seed');
});
test('legacy mode (notices: []) still stops when a hero drops', () => {
  let seen = false;
  for (let s = 0; s < 80 && !seen; s++) { const g = party('legacy' + s); startEncounter(g, { name: 'x', party: PARTY_POS, foes: [{ monster: 'ogre', pos: [4, 5] }, { monster: 'ogre', pos: [4, 7] }] });
    for (const cid of Object.keys(g.state.chars)) g.state.chars[cid].hp.cur = 3; const r = resolveBattle(g, {}, { notices: ['boss_phase', 'concentration_broken'] }); if (r.stop?.reason === 'ally_down') seen = true; }
  assert.ok(seen); assert.equal(STOP.ally_down, 'An ally dropped to 0 HP');
});
test('downed hero, 5e: a hit is one failed death save, a hit within 5 ft is a crit (two), healing brings the hero up', () => {
  const g = solo({ ...quickBuild('fighter', 3), id: 'a' }); startEncounter(g, { name: 'x', party: [{ cid: 'a', pos: [3, 3] }], foes: [{ monster: 'ogre', pos: [9, 9] }] });
  tx(g, () => applyDamage(g, {}, C(g, 'a'), 999 * 0 + g.state.chars.a.hp.cur + 1, 'bludgeoning')); assert.equal(g.state.chars.a.hp.cur, 0); assert.ok(g.state.chars.a.conditions.some(c => c.id === 'unconscious'));
  tx(g, () => applyDamage(g, {}, C(g, 'a'), 2, 'bludgeoning')); assert.equal(g.state.chars.a.death.f, 1);
  tx(g, () => applyDamage(g, {}, C(g, 'a'), 2, 'bludgeoning', { crit: true })); assert.equal(g.state.chars.a.death.f, 3); assert.ok(g.state.chars.a.death.dead, 'a crit on a hero with one failure is three failures: dead');
  const h = solo({ ...quickBuild('fighter', 3), id: 'b' }); startEncounter(h, { name: 'x', party: [{ cid: 'b', pos: [3, 3] }], foes: [{ monster: 'ogre', pos: [9, 9] }] });
  tx(h, () => applyDamage(h, {}, C(h, 'b'), h.state.chars.b.hp.cur + 1, 'bludgeoning')); tx(h, () => applyDamage(h, {}, C(h, 'b'), 2, 'bludgeoning')); tx(h, () => heal(h, C(h, 'b'), 4, 'test'));
  assert.equal(h.state.chars.b.hp.cur, 4); assert.deepEqual(h.state.chars.b.death, { s: 0, f: 0, stable: false, dead: false }); assert.ok(!h.state.chars.b.conditions.some(c => c.id === 'unconscious'));
});
test('downed hero, 5e: an adjacent foe that goes for him and hits is a crit (two failures); he rolls a death save on his own turn (only foes with tactics.finisher pick a downed hero)', () => {
  const d = new Rigged(); const g = solo({ ...quickBuild('fighter', 3), id: 'a' }, d); A.addCharacter(g, { ...quickBuild('fighter', 3), id: 'b' }); startEncounter(g, { name: 'x', party: [{ cid: 'a', pos: [3, 3] }, { cid: 'b', pos: [1, 1] }], foes: [{ monster: 'ogre', pos: [4, 3], tactics: { finisher: true } }] });
  tx(g, () => applyDamage(g, {}, C(g, 'a'), g.state.chars.a.hp.cur + 1, 'bludgeoning')); g.state.encounter.order = ['f1', 'a']; g.state.encounter.turn = 0;
  d.push(18, 18, 3, 3, 3, 3); resolveBattle(g, { a: { thisRound: { action: { do: 'dodge' } } } }, { cutoffAfterTurns: 1 });
  assert.equal(g.state.chars.a.death.f, 2, 'adjacent hit on a downed hero = crit = two failures');
  d.push(14); resolveBattle(g, { a: { thisRound: { action: { do: 'dodge' } } } }, { cutoffAfterTurns: 1 });
  assert.equal(g.state.chars.a.death.s, 1, 'death save on his own turn');
});
