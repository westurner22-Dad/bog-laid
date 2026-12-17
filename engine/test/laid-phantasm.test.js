// L.A.I.D. (Wes, Dec 16 2026): Phantasmal Force holds a foe that failed its save for as long as the caster concentrates.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { startEncounter, resolveBattle, rebuild } from '../src/index.js';
import { endConcentration } from '../src/combat.js';
import { Rigged, solo, party, quickBuild } from './helpers.js';
const tx = (g, fn) => { g.begin('test'); try { return fn(); } finally { g.end(); } };
const C = (g, u) => g.state.encounter.combatants[u];
const setup = d => { const g = solo({ ...quickBuild('fighter', 3), id: 'a' }, d); startEncounter(g, { name: 'x', party: [{ cid: 'a', pos: [3, 3] }], foes: [{ monster: 'ogre', pos: [4, 3] }] });
  tx(g, () => { g.set(['chars', 'a', 'conc'], { spell: 'phantasmal_force', rounds: 10 }); g.set(['encounter', 'combatants', 'f1', 'conditions'], [{ id: 'phantasm', src: 'a', conc: 'a', dc: 14, spell: 'phantasmal_force' }]); });
  g.state.encounter.order = ['f1', 'a']; g.state.encounter.turn = 0; return g; };
test('a foe under the illusion spends its turn on it (failed Investigation) and attacks no one', () => {
  const d = new Rigged(); const g = setup(d); const hp0 = g.state.chars.a.hp.cur;
  d.push(2); resolveBattle(g, { a: { thisRound: { action: { do: 'dodge' }, move: 'hold' } } }, { cutoffAfterTurns: 1 });
  assert.equal(g.state.chars.a.hp.cur, hp0); assert.ok(C(g, 'f1').conditions.some(x => x.id === 'phantasm'));
  assert.ok(g.log.at(-2).notes.some(l => /spends its turn fighting it/.test(l)) || g.log.some(e => (e.notes || []).some(l => /spends its turn fighting it/.test(l))));
  });
test('a successful Investigation ends the illusion for that foe', () => {
  const d = new Rigged(); const g = setup(d); d.push(20); resolveBattle(g, { a: { thisRound: { action: { do: 'dodge' }, move: 'hold' } } }, { cutoffAfterTurns: 1 });
  assert.ok(!C(g, 'f1').conditions.some(x => x.id === 'phantasm')); });
test('the illusion ends when the caster loses concentration', () => {
  const g = setup(new Rigged()); tx(g, () => endConcentration(g, C(g, 'a'), 'dropped')); assert.ok(!C(g, 'f1').conditions.some(x => x.id === 'phantasm')); });
test('a foe under the illusion makes no opportunity attack (the same move draws one without it)', () => {
  const mk = held => { const g = party('oa'); startEncounter(g, { name: 'x', party: [{ cid: 'edgington', pos: [5, 5] }], foes: [{ monster: 'ogre', pos: [6, 5] }] });
    if (held) tx(g, () => { g.set(['chars', 'edgington', 'conc'], { spell: 'phantasmal_force', rounds: 10 }); g.set(['encounter', 'combatants', 'f1', 'conditions'], [{ id: 'phantasm', src: 'edgington', conc: 'edgington', dc: 14, spell: 'phantasmal_force' }]); });
    g.state.encounter.order = ['edgington', 'f1']; g.state.encounter.turn = 0; resolveBattle(g, { edgington: { thisRound: { move: [0, 5], action: { do: 'dash' } } } }, { cutoffAfterTurns: 1 });
    return g.log.some(e => (e.notes || []).some(l => /opportunity attack/.test(l))); };
  assert.equal(mk(false), true); assert.equal(mk(true), false); });
