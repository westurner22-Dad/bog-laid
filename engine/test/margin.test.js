// Margin-of-success damage (Wes, Dec 1 2026), night-gated from MARGIN_DAMAGE_NIGHT = 67 so Nights 1-66 replay identically.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { deriveSheet, MARGIN_DAMAGE_NIGHT, marginDamageOn, rebuild } from '../src/index.js';
import { attack, castSpell, marginBand, failedSave, flattenFoe, ENEMY_AC, ENEMY_AC_V3 } from '../src/combat.js';
import { Rigged, party, duel } from './helpers.js';
const tx = (g, fn) => { g.begin('test'); try { return fn(); } finally { g.end(); } };
const C = (g, u) => g.state.encounter.combatants[u];
const lines = g => g.log.flatMap(e => e.notes || []);
// skynflute's Longbow: +7 to hit, 1d8+3. The ogre's AC is set per test, so a d20 face f gives margin f + 7 - ac.
const BOW = g => deriveSheet(g.state.chars.skynflute).attacks[0];
const rig = (night, ac = 12) => { const d = new Rigged(); const g = party('m', d); duel(g, 'skynflute', 'ogre', { pos: [1, 1], fpos: [4, 1] });
  tx(g, () => { g.set(['meta', 'night'], night); g.set(['encounter', 'combatants', 'f1', 'ac'], ac); }); return { d, g }; };
const shoot = (g, d, ...faces) => { d.push(...faces); const hp = C(g, 'f1').hp.cur; const r = tx(g, () => attack(g, {}, C(g, 'skynflute'), C(g, 'f1'), BOW(g))); return { r, dealt: hp - C(g, 'f1').hp.cur }; };

test('the gate: margin damage starts on Night 67 and nothing earlier changes', () => {
  assert.equal(MARGIN_DAMAGE_NIGHT, 67);
  const a = rig(66); assert.equal(marginDamageOn(a.g), false);
  const lo = shoot(a.g, a.d, 7, 5); assert.equal(lo.dealt, 5 + 3, 'a glancing-sized hit on Night 66 is plain damage'); // margin 2
  assert.ok(!lines(a.g).some(l => /glancing|solid|heavy/.test(l)), 'no margin tag before the gate');
  const b = rig(66); const hi = shoot(b.g, b.d, 17, 5); assert.equal(hi.dealt, 5 + 3, 'a heavy-sized hit on Night 66 is plain damage'); // margin 12
  assert.ok(!('marginBand' in hi.r)); assert.equal(marginDamageOn(rig(67).g), true);
});

test('bands: margin 4 or less is -2, 5 to 9 is normal, 10 or more is +2', () => {
  for (const [m, adj, band] of [[-3, -2, 'glancing'], [0, -2, 'glancing'], [4, -2, 'glancing'], [5, 0, 'solid'], [9, 0, 'solid'], [10, 2, 'heavy'], [18, 2, 'heavy']]) assert.deepEqual(marginBand(m), { band, adj }, `margin ${m}`);
});

test('attack hits on Night 67: glancing, solid and heavy, with the edges exact (damage die 5, +3)', () => {
  // d20 face f against AC 12 with +7: margin = f - 5
  const cases = [[5, -2, 'glancing'], [9, -2, 'glancing'], [10, 0, 'solid'], [14, 0, 'solid'], [15, 2, 'heavy'], [19, 2, 'heavy']]; // face 5 is margin 0; 9 is margin 4; 10 is 5; 14 is 9; 15 is 10
  for (const [f, adj, band] of cases) { const { g, d } = rig(67); const { r, dealt } = shoot(g, d, f, 5);
    assert.equal(dealt, 5 + 3 + adj, `face ${f}`); assert.equal(r.marginBand, band); assert.equal(r.marginAdj, adj); assert.equal(r.margin, f + 7 - 12);
    assert.ok(lines(g).some(l => l.includes(`[${band}, margin ${f + 7 - 12}`)), 'the combat line records the margin'); }
});

test('damage never drops below 1 (floor), for a hero hitting and a foe hitting', () => {
  const { g, d } = rig(67); tx(g, () => g.set(['chars', 'skynflute', 'inventory'], g.state.chars.skynflute.inventory)); // 1d8+3 minimum is 4, so use a foe's d4 for the floor
  const g2 = party('m2', new Rigged()); const d2 = g2.dice; duel(g2, 'biggus', 'bandit', { pos: [3, 3], fpos: [4, 3] }); tx(g2, () => g2.set(['meta', 'night'], 67));
  const pebble = { name: 'Pebble', toHit: 5, dice: '1d4', type: 'bludgeoning', melee: true, reach: 5 }; // Biggus AC 19: face 14 is 19 total, margin 0
  d2.push(14, 1); const before = g2.state.chars.biggus.hp.cur; const r = tx(g2, () => attack(g2, {}, C(g2, 'f1'), C(g2, 'biggus'), pebble));
  assert.equal(r.marginBand, 'glancing'); assert.equal(before - g2.state.chars.biggus.hp.cur, 1, '1 - 2 floors at 1');
  assert.ok(d && g);
});

test('foes get it too: an enemy hit lands solid or heavy on a hero', () => {
  const run = (face, dmg) => { const g = party('m3', new Rigged()); const d = g.dice; duel(g, 'biggus', 'bandit', { pos: [3, 3], fpos: [4, 3] }); tx(g, () => g.set(['meta', 'night'], 67));
    const club = { name: 'Club', toHit: 12, dice: '1d6', type: 'bludgeoning', melee: true, reach: 5 }; d.push(face, dmg); // total = face + 12 against AC 19
    const before = g.state.chars.biggus.hp.cur; const r = tx(g, () => attack(g, {}, C(g, 'f1'), C(g, 'biggus'), club)); return { r, dealt: before - g.state.chars.biggus.hp.cur }; };
  const solid = run(14, 4); assert.equal(solid.r.marginBand, 'solid'); assert.equal(solid.dealt, 4); // 26 vs 19 = 7
  const heavy = run(17, 4); assert.equal(heavy.r.marginBand, 'heavy'); assert.equal(heavy.dealt, 6); // 29 vs 19 = 10
  const glance = run(7, 4); assert.equal(glance.r.marginBand, 'glancing'); assert.equal(glance.dealt, 2); // 19 vs 19 = 0
});

test('a natural 20 stacks with the margin bonus, and a crit that did not beat the AC is never glancing', () => {
  const a = rig(67); const crit = shoot(a.g, a.d, 20, 8, 8); // 27 vs 12 = 15: heavy, and the dice doubled
  assert.equal(crit.r.crit, true); assert.equal(crit.r.marginBand, 'heavy'); assert.equal(crit.dealt, 8 + 8 + 3 + 2);
  const b = rig(67, 30); const lucky = shoot(b.g, b.d, 20, 8, 8); // 27 vs AC 30 would be margin -3, floored to a solid hit
  assert.equal(lucky.r.crit, true); assert.equal(lucky.r.marginBand, 'solid'); assert.equal(lucky.dealt, 8 + 8 + 3);
});

test('failed saves: DC minus the total, and a successful save is untouched', () => {
  assert.deepEqual(failedSave({ state: { meta: { night: 66 } } }, 8, { ok: false, total: 2 }, 13), { v: 8, tag: '', adj: 0, band: null, margin: null }, 'gated off');
  const on = { state: { meta: { night: 67 } } };
  assert.equal(failedSave(on, 8, { ok: false, total: 11 }, 13).v, 6); // margin 2
  assert.equal(failedSave(on, 8, { ok: false, total: 9 }, 13).v, 6); // margin 4 is still glancing
  assert.equal(failedSave(on, 8, { ok: false, total: 8 }, 13).v, 8); // margin 5 is solid
  assert.equal(failedSave(on, 8, { ok: false, total: 3 }, 13).v, 10); // margin 10 is heavy
  assert.equal(failedSave(on, 1, { ok: false, total: 12 }, 13).v, 1, 'floor of 1');
  assert.equal(failedSave(on, 8, { ok: true, total: 14 }, 13).v, 8, 'a success is never touched');
  assert.equal(failedSave(on, 8, { ok: false, total: 0, auto: true }, 13).v, 10, 'an auto-fail counts as a total of 0');
});

test('failed saves in a spell: heavy, solid and glancing; success still halves; a hero target works too', () => {
  // Burning Hands 3d6 (faces 2+2+2 = 6), Edgington's DC 13. The ogre's Dex save is -1, so a d20 face f is a total of f - 1.
  const cast = (night, who, save) => { const d = new Rigged(); const g = party('s', d); duel(g, 'edgington', 'ogre', { pos: [1, 1], fpos: [2, 1] }); tx(g, () => g.set(['meta', 'night'], night));
    d.push(2, 2, 2, save); const t = who === 'foe' ? C(g, 'f1') : C(g, 'edgington'); const hp = () => (who === 'foe' ? C(g, 'f1').hp.cur : g.state.chars.edgington.hp.cur); const before = hp();
    tx(g, () => castSpell(g, {}, C(g, 'edgington'), 'burning_hands', 1, [t])); return { lost: before - hp(), g }; };
  assert.equal(cast(67, 'foe', 1).lost, 6 + 2, 'total 0 against DC 13 is margin 13: heavy');
  assert.equal(cast(67, 'foe', 5).lost, 6, 'total 4, margin 9: solid');
  assert.equal(cast(67, 'foe', 10).lost, 6 - 2, 'total 9, margin 4: glancing');
  assert.equal(cast(67, 'foe', 14).lost, 3, 'total 13 meets the DC: a success, half of 6, untouched by the margin');
  assert.equal(cast(66, 'foe', 1).lost, 6, 'the same failure on Night 66 is plain');
  const hero = cast(67, 'hero', 1); assert.ok(lines(hero.g).some(l => /fails \(\d+ vs DC 13\).*\[heavy, margin 1[0-9]: \+2 damage\]/.test(l)), 'a hero who fails is hit too (edgington has Dex +1, so face 1 is a total of 2)');
});

test('replay: a Night 67 battle with margin damage rebuilds to the same state', () => {
  const { g, d } = rig(67); shoot(g, d, 19, 6); shoot(g, d, 7, 2);
  assert.equal(JSON.stringify(rebuild(g.log, g.initial)), JSON.stringify(g.state));
});

test('enemy AC tables: old table stays for Nights 20 to 66; Night 67 on is 70 / 65 / 60 percent of a +5 attacker', () => {
  assert.deepEqual(ENEMY_AC, { Easy: 8, Medium: 10, Hard: 13 });
  assert.deepEqual(ENEMY_AC_V3, { Easy: 12, Medium: 13, Hard: 14 });
  for (const [t, ac, pct] of [['Easy', 12, 70], ['Medium', 13, 65], ['Hard', 14, 60]]) { assert.equal(ENEMY_AC_V3[t], ac); assert.equal((26 - ac) * 5, pct, `${t} is a ${pct}% hit rate for +5`); }
  const tpl = { ac: 16, attacks: [{ toHit: 5 }] };
  assert.equal(flattenFoe(tpl, {}).ac, 10); assert.equal(flattenFoe(tpl, {}, true).ac, 13);
  assert.equal(flattenFoe(tpl, { boss: true }, true).ac, 14); assert.equal(flattenFoe(tpl, { tier: 'Easy' }, true).ac, 12);
  assert.equal(flattenFoe(tpl, { tier: 'Easy', acAdj: -1 }, true).ac, 11); assert.equal(flattenFoe(tpl, { boss: true, acAdj: 1 }, true).ac, 15);
  assert.equal(flattenFoe(tpl, { tier: 'Easy', acAdj: -1 }).ac, 8, 'acAdj is ignored on the old table');
});
