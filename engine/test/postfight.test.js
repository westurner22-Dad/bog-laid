// Post-Dylan-fight list (Wes, Nov 19 2026): rules that start at Night 20 (RULES_V2_NIGHT). Nights 1-19 keep the old rules.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { startEncounter, resolveBattle, deriveSheet } from '../src/index.js';
import { castSpell, combatant, squareFt, rulesV2, RULES_V2_NIGHT, castRounds, castTimeLabel, flattenFoe, isMetalBody } from '../src/combat.js';
import SRD from '../srd/data/srd.js';
import { Rigged, party } from './helpers.js';
const tx = (g, fn) => { g.begin('test'); try { return fn(); } finally { g.end(); } };
const C = (g, u) => g.state.encounter.combatants[u];
const notes = g => g.log.flatMap(e => e.notes || []).join('\n');
const night = (g, n) => { g.state.meta.night = n; g.initial.meta.night = n; return g; };
const learn = (g, cid, { cantrips = [], prepared = [] }) => { const c = g.state.chars[cid]; c.cantrips = [...new Set([...(c.cantrips || []), ...cantrips])]; c.prepared = [...new Set([...(c.prepared || []), ...prepared])]; };

test('gate: Night 20 on uses the new rules; earlier nights do not', () => {
  const g0 = night(party('gate0'), 19); startEncounter(g0, { name: 'x', party: [{ cid: 'biggus', pos: [1, 1] }], foes: [{ monster: 'guard', pos: [6, 1] }] });
  assert.equal(rulesV2(g0), false); assert.equal(squareFt(g0), 5); assert.equal(C(g0, 'f1').ac, 16);
  const g1 = night(party('gate1'), RULES_V2_NIGHT); startEncounter(g1, { name: 'x', party: [{ cid: 'biggus', pos: [1, 1] }], foes: [{ monster: 'guard', pos: [6, 1] }] });
  assert.equal(rulesV2(g1), true); assert.equal(squareFt(g1), 10);
});

test('item 3: 10 ft squares, a 30 ft speed moves 3 squares (5-ft battles still move 6)', () => {
  for (const [n, want] of [[19, 7], [20, 4]]) {
    const g = night(party('sq' + n), n); startEncounter(g, { name: 'x', map: { w: 16, h: 6, terrain: {} }, party: [{ cid: 'biggus', pos: [1, 1] }], foes: [{ monster: 'guard', pos: [15, 5] }] });
    g.state.encounter.order = ['biggus', 'f1']; g.state.encounter.turn = 0; g.initial = JSON.parse(JSON.stringify(g.state)); g.log = [];
    resolveBattle(g, { biggus: { thisRound: { move: [15, 1], action: { do: 'attack', target: 'nearest' } } } }, { maxRounds: 1, cutoffAfterTurns: 1 });
    assert.equal(C(g, 'biggus').pos[0], want, `night ${n}`);
  }
});

test('item 4: enemy AC by difficulty (Medium 10 / Easy 8 / Hard 13); attack bonus drops by the same amount, never below +0', () => {
  const g = night(party('ac'), 20);
  startEncounter(g, { name: 'x', party: [{ cid: 'biggus', pos: [1, 1] }], foes: [{ monster: 'guard', pos: [6, 1] }, { monster: 'bandit_captain', pos: [7, 1], boss: true, uid: 'boss' }, { monster: 'bandit', pos: [8, 1], tier: 'Easy' }, { monster: 'zombie', pos: [9, 1] }, { monster: 'animated_armor', pos: [10, 1], boss: true, uid: 'armor' }] });
  assert.equal(C(g, 'f1').ac, 10); assert.equal(C(g, 'f1').attacks[0].toHit, 0);               // guard AC 16 → 10, +3 → +0 (not -3)
  assert.equal(C(g, 'boss').ac, 13); assert.deepEqual(C(g, 'boss').attacks.map(a => a.toHit), [5 - 2, 5 - 2]); // captain 15 → 13
  assert.equal(C(g, 'f3').ac, 8); assert.equal(C(g, 'f3').attacks[0].toHit, 0);                // bandit 12 → 8, +3 → +0 (not -1)
  assert.equal(C(g, 'f4').ac, 10); assert.equal(C(g, 'f4').attacks[0].toHit, 3);               // zombie 8 → 10: AC up, attack never raised
  assert.equal(C(g, 'armor').ac, 13); assert.ok(C(g, 'armor').attacks.every(a => a.toHit === 0)); // animated armor 18 → 13, +4 → +0 (not -1)
  const f = flattenFoe({ ac: 16, attacks: [{ toHit: 0 }, { toHit: -1 }, { toHit: 2 }, { toHit: 9 }] });
  assert.deepEqual(f.attacks.map(a => a.toHit), [0, -1, 0, 3]);                                  // +0 or lower stays; never below +0
  const g19 = night(party('ac19'), 19); startEncounter(g19, { name: 'x', party: [{ cid: 'biggus', pos: [1, 1] }], foes: [{ monster: 'guard', pos: [6, 1] }] });
  assert.equal(C(g19, 'f1').ac, 16); assert.equal(C(g19, 'f1').attacks[0].toHit, 3);           // Night 19 battles untouched
});

test('item 8: Poison Spray is a CON save everywhere from Night 20, never an attack roll', () => {
  const d = new Rigged(); const g = night(party('ps', d), 20); learn(g, 'edgington', { cantrips: ['poison_spray'] });
  startEncounter(g, { name: 'x', party: [{ cid: 'edgington', pos: [3, 3] }], foes: [{ monster: 'bandit', pos: [4, 3] }] });
  const hp = C(g, 'f1').hp.cur; d.push(9, 1); tx(g, () => castSpell(g, {}, C(g, 'edgington'), 'poison_spray', 0, [C(g, 'f1')]));
  const n = notes(g); assert.doesNotMatch(n, /vs AC /); assert.match(n, /fails \(\d+ vs DC \d+\): 9 poison/); assert.equal(C(g, 'f1').hp.cur, Math.max(0, hp - 9));
});

test('item 6: Magic Missile sends leftover darts to the next foe, or holds them', () => {
  const g = night(party('mm'), 20);
  startEncounter(g, { name: 'x', party: [{ cid: 'edgington', pos: [1, 1] }], foes: [{ monster: 'bandit', pos: [5, 1] }, { monster: 'bandit', pos: [6, 1] }] });
  C(g, 'f1').hp.cur = 1; const hp2 = C(g, 'f2').hp.cur;
  tx(g, () => castSpell(g, {}, C(g, 'edgington'), 'magic_missile', 1, [C(g, 'f1')]));
  assert.equal(C(g, 'f1').hp.cur, 0); assert.ok(C(g, 'f2').hp.cur < hp2); assert.match(notes(g), /next dart turns toward/);
  const g2 = night(party('mm2'), 20); startEncounter(g2, { name: 'x', party: [{ cid: 'edgington', pos: [1, 1] }], foes: [{ monster: 'bandit', pos: [5, 1] }] });
  C(g2, 'f1').hp.cur = 1; tx(g2, () => castSpell(g2, {}, C(g2, 'edgington'), 'magic_missile', 1, [C(g2, 'f1')]));
  assert.match(notes(g2), /2 darts stay unfired/);
});

test('item 6: Heat Metal always burns; the CON save only decides whether the target drops the object', () => {
  for (const [save, keeps] of [[20, true], [1, false]]) {
    const d = new Rigged(); const g = night(party('hm' + save, d), 20); learn(g, 'edgington', { prepared: ['heat_metal'] });
    startEncounter(g, { name: 'x', party: [{ cid: 'edgington', pos: [1, 1] }], foes: [{ monster: 'ogre', pos: [5, 1] }] });
    const hp = C(g, 'f1').hp.cur; d.push(4, 5, save);
    const r = tx(g, () => castSpell(g, {}, C(g, 'edgington'), 'heat_metal', 2, [C(g, 'f1')])); assert.ok(r.ok);
    assert.equal(C(g, 'f1').hp.cur, hp - 9, `save ${save}: damage applies either way`);
    assert.equal(C(g, 'f1').effects.some(e => e.id === 'heat_metal'), keeps); assert.equal(C(g, 'f1').effects.some(e => e.id === 'heat_metal_dis'), keeps);
    assert.match(notes(g), keeps ? /keeps hold of it/ : /drops it/);
  }
});

test('item 6: Heat Metal on a creature that is the metal: it cannot drop itself, so a failed save keeps the burn going', () => {
  const d = new Rigged(); const g = night(party('hmm', d), 20); learn(g, 'edgington', { prepared: ['heat_metal'] });
  startEncounter(g, { name: 'x', party: [{ cid: 'edgington', pos: [1, 1] }], foes: [{ monster: 'animated_armor', pos: [8, 1] }, { monster: 'ogre', pos: [8, 4], metal: true, uid: 'iron' }] });
  assert.ok(isMetalBody(C(g, 'f1'))); assert.ok(isMetalBody(C(g, 'iron')));
  const hp0 = C(g, 'f1').hp.cur; d.push(4, 5, 1); tx(g, () => castSpell(g, {}, C(g, 'edgington'), 'heat_metal', 2, [C(g, 'f1')]));
  assert.equal(C(g, 'f1').hp.cur, hp0 - 9); assert.match(notes(g), /is the metal and can't drop itself/); assert.doesNotMatch(notes(g), /drops it|no longer touching/);
  assert.ok(C(g, 'f1').effects.some(e => e.id === 'heat_metal')); assert.ok(C(g, 'f1').effects.some(e => e.id === 'heat_metal_dis'));
  const hp = C(g, 'f1').hp.cur; g.state.encounter.order = ['edgington', 'f1']; g.state.encounter.turn = 0; g.initial = JSON.parse(JSON.stringify(g.state)); g.log = [];
  d.push(3, 3, 1); resolveBattle(g, { edgington: { thisRound: { move: 'hold', action: { do: 'dodge' } } } }, { maxRounds: 1, cutoffAfterTurns: 1 });
  assert.equal(C(g, 'f1').hp.cur, hp - 6); assert.ok(C(g, 'f1').effects.some(e => e.id === 'heat_metal')); // failed again, still burning
});

test('item 6: a held Heat Metal burns again as a bonus action next turn unless the caster lets it end', () => {
  for (const keep of [undefined, false]) {
    const d = new Rigged(); const g = night(party('hmk' + keep, d), 20); learn(g, 'edgington', { prepared: ['heat_metal'] });
    startEncounter(g, { name: 'x', party: [{ cid: 'edgington', pos: [1, 1] }], foes: [{ monster: 'ogre', pos: [8, 1] }] });
    d.push(4, 5, 20); tx(g, () => castSpell(g, {}, C(g, 'edgington'), 'heat_metal', 2, [C(g, 'f1')])); const hp = C(g, 'f1').hp.cur;
    g.state.encounter.order = ['edgington', 'f1']; g.state.encounter.turn = 0; g.initial = JSON.parse(JSON.stringify(g.state)); g.log = [];
    d.push(3, 3, 20); resolveBattle(g, { edgington: { thisRound: { move: 'hold', action: { do: 'dodge' }, ...(keep === false ? { keep: false } : {}) } } }, { maxRounds: 1, cutoffAfterTurns: 1 });
    if (keep === false) { assert.equal(g.state.chars.edgington.conc, null); assert.equal(C(g, 'f1').hp.cur, hp); assert.match(notes(g), /lets Heat Metal end/); }
    else { assert.equal(C(g, 'f1').hp.cur, hp - 6); assert.match(notes(g), /keeps Heat Metal going \(bonus action\)/); }
  }
});

test('item 5: True Strike makes one weapon attack with the spellcasting modifier, Radiant damage', () => {
  const d = new Rigged(); const g = night(party('ts', d), 20); learn(g, 'biggus', { cantrips: ['true_strike'] });
  startEncounter(g, { name: 'x', party: [{ cid: 'biggus', pos: [3, 3] }], foes: [{ monster: 'ogre', pos: [4, 3] }] });
  const s = deriveSheet(g.state.chars.biggus); const w = s.attacks.find(a => a.melee && a.weapon !== 'unarmed'); const spell = s.mods[s.spellcasting.ability];
  d.push(15); tx(g, () => castSpell(g, { orders: { biggus: { smite: { when: 'never' } } } }, C(g, 'biggus'), 'true_strike', 0, [C(g, 'f1')]));
  const n = notes(g); const hit = w.toHit - s.mods[w.ability] + spell;
  assert.match(n, new RegExp(`${w.name}, True Strike\\): d20 15 \\+${hit} = ${15 + hit} vs AC 10`)); assert.match(n, /radiant/);
  // before Night 20 it stays a GM call (Yäest's lost Night 10 turn stays lost)
  const g0 = night(party('ts0'), 19); learn(g0, 'edgington', { cantrips: ['true_strike'] }); startEncounter(g0, { name: 'x', party: [{ cid: 'edgington', pos: [3, 3] }], foes: [{ monster: 'ogre', pos: [4, 3] }] });
  tx(g0, () => castSpell(g0, {}, C(g0, 'edgington'), 'true_strike', 0, [C(g0, 'f1')])); assert.match(notes(g0), /GM adjudicates/);
});

test('item 7: casting times; a 1-minute spell takes 10 rounds, continues on orders, and is lost (no slot) if dropped', () => {
  assert.equal(castRounds(SRD.spells.fire_bolt), 1); assert.equal(castRounds(SRD.spells.mending), 10); assert.equal(castTimeLabel(SRD.spells.mending), '1 minute: 10 rounds'); assert.equal(castTimeLabel(SRD.spells.healing_word), 'bonus action');
  const g = night(party('lc'), 20); learn(g, 'edgington', { cantrips: ['mending'] });
  startEncounter(g, { name: 'x', party: [{ cid: 'edgington', pos: [1, 1] }], foes: [{ monster: 'ogre', pos: [14, 10] }] });
  const one = (orders) => { const e = g.state.encounter; e.order = ['edgington', 'f1']; e.turn = 0; e.status = 'awaiting_orders'; resolveBattle(g, { edgington: { thisRound: orders } }, { maxRounds: 1, cutoffAfterTurns: 1 }); };
  one({ move: 'hold', action: { do: 'cast', spell: 'mending', target: 'self' } });
  let k = g.state.chars.edgington.effects.find(e => e.id === 'casting'); assert.equal(k.left, 9); assert.equal(g.state.chars.edgington.conc.casting, true);
  one({ move: 'hold', action: { do: 'continue_cast' } }); k = g.state.chars.edgington.effects.find(e => e.id === 'casting'); assert.equal(k.left, 8);
  one({ move: 'hold', action: { do: 'dodge' } }); assert.ok(!g.state.chars.edgington.effects.some(e => e.id === 'casting')); assert.equal(g.state.chars.edgington.conc, null);
  assert.match(notes(g), /stops casting Mending; the spell is lost/);
});
