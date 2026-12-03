// Two-weapon fighting (Wes, Nov 29): off-hand slot, off-hand bonus-action attack, 2024 rules, night-gated (TWO_WEAPON_NIGHT = 60).
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { deriveSheet, makeItem, rebuild, actions as A, TWO_WEAPON_NIGHT, twoWeaponOn } from '../src/index.js';
import { resolveBattle } from '../src/combat.js';
import { twoWeaponStatus } from '../src/orders.js';
import { party, duel } from './helpers.js';

const gear = (g, ids, { masteries = [], style = null, night = TWO_WEAPON_NIGHT } = {}) => {
  g.begin('t'); const c = g.state.chars.biggus;
  g.set(['meta', 'night'], night); g.set(['chars', 'biggus', 'inventory'], ids.map(([id, slot]) => makeItem({ id, slot })));
  g.set(['chars', 'biggus', 'choices', 'masteries'], masteries); g.set(['chars', 'biggus', 'choices', 'fightingStyle'], style); g.end(); return c;
};
const orders = (extra = {}, bonus) => ({ biggus: { thisRound: { move: 'hold', action: { do: 'attack', target: 'nearest' }, ...(bonus ? { bonus } : {}) }, standing: [], preset: 'none', ...extra } });
const run = (g, o) => { const e = g.state.encounter; g.begin('t'); g.set(['encounter', 'order'], ['biggus', ...e.order.filter(u => u !== 'biggus')]); g.end(); return resolveBattle(g, o, { cutoffAfterTurns: 1 }); };
const lines = g => g.log.flatMap(e => e.notes || []);
const setup = (ids, opt = {}) => { const g = party('tw-' + ids.join('-')); gear(g, ids, opt); duel(g, 'biggus', 'ogre', { pos: [3, 3], fpos: [4, 3] }); return g; };

test('the gate: before the two-weapon night nothing changes', () => {
  assert.equal(TWO_WEAPON_NIGHT, 60);
  const g = setup([['scimitar', 'main'], ['dagger', 'off']], { night: 59 });
  assert.equal(twoWeaponOn(g), false);
  run(g, orders({ offhand: true }));
  assert.ok(!lines(g).some(l => /off-hand/i.test(l)), 'no off-hand attack before the gate');
  assert.throws(() => A.equip(g, 'biggus', g.state.chars.biggus.inventory.find(i => i.id === 'dagger').uid, 'off'), /not on yet/);
});

test('off hand: a Light weapon in each hand attacks as a bonus action, with no ability modifier on its damage', () => {
  const g = setup([['scimitar', 'main'], ['dagger', 'off']]);
  const s = deriveSheet(g.state.chars.biggus); const off = s.attacks.find(a => a.offhand);
  assert.ok(off && off.slot === 'off' && off.light);
  assert.ok(s.attacks.find(a => a.slot === 'main').dmgBonus > off.dmgBonus, 'main hand adds the ability modifier, off hand does not');
  assert.equal(off.dmgBonus, Math.min(0, s.mods.str > s.mods.dex ? s.mods.str : s.mods.dex) + 0);
  assert.deepEqual([twoWeaponStatus(s).show, twoWeaponStatus(s).ready], [true, true]);
  run(g, orders({ offhand: true }));
  const l = lines(g);
  assert.ok(l.some(x => /off-hand Dagger \(bonus action\)/.test(x)), l.join('\n'));
  assert.equal(l.filter(x => /^Biggus Dickus → .*\(Scimitar\)/.test(x)).length >= 1, true);
  assert.ok(l.some(x => /\(Dagger, off hand\)/.test(x)));
});

test('the Two-Weapon Fighting style adds the ability modifier to the off-hand damage', () => {
  const g = setup([['scimitar', 'main'], ['dagger', 'off']], { style: 'two_weapon_fighting' });
  const s = deriveSheet(g.state.chars.biggus); const off = s.attacks.find(a => a.offhand);
  const ab = off.ability; assert.equal(off.dmgBonus, s.mods[ab]);
});

test('Nick mastery makes the off-hand attack part of the Attack action: the bonus action stays free, once per turn', () => {
  const g = setup([['scimitar', 'main'], ['scimitar', 'off']], { masteries: ['scimitar'] });
  run(g, orders({ offhand: true }, { do: 'cast', spell: 'shield_of_faith', target: 'self' }));
  const l = lines(g);
  assert.ok(l.some(x => /off-hand Scimitar \(Nick: part of the Attack action\)/.test(x)), l.join('\n'));
  assert.ok(l.some(x => /Shield of Faith/.test(x)), 'the bonus action was still available for another bonus action');
});

test('without Nick the bonus action is spent: another bonus action blocks the off-hand attack', () => {
  const g = setup([['scimitar', 'main'], ['dagger', 'off']]);
  run(g, orders({ offhand: true }, { do: 'cast', spell: 'shield_of_faith', target: 'self' }));
  const l = lines(g);
  assert.ok(l.some(x => /no bonus action left for the off-hand attack/.test(x)), l.join('\n'));
  assert.ok(!l.some(x => /off hand\)/.test(x)));
});

test('needs the Attack action, a Light main hand and a Light off hand', () => {
  let g = setup([['scimitar', 'main'], ['dagger', 'off']]);
  run(g, { biggus: { thisRound: { move: 'hold', action: { do: 'dodge' } }, standing: [], preset: 'none', offhand: true } });
  assert.ok(lines(g).some(x => /needs the Attack action/.test(x)));
  g = setup([['longsword', 'main'], ['dagger', 'off']]);
  assert.equal(twoWeaponStatus(deriveSheet(g.state.chars.biggus)).show, false);
  run(g, orders({ offhand: true }));
  assert.ok(lines(g).some(x => /takes a Light melee weapon in each hand/.test(x)));
  g = setup([['scimitar', 'main'], ['shield', 'off']]);
  run(g, orders({ offhand: true }));
  assert.ok(lines(g).some(x => /takes a Light melee weapon in each hand/.test(x)));
});

test('equip: only Light melee weapons go in the off hand, and they take the shield\'s place', () => {
  const g = party('tw-equip'); gear(g, [['scimitar', 'main'], ['shield', 'off'], ['dagger', null], ['longsword', null]]);
  const inv = () => g.state.chars.biggus.inventory; const uid = id => inv().find(i => i.id === id).uid;
  assert.throws(() => A.equip(g, 'biggus', uid('longsword'), 'off'), /not a Light melee weapon/);
  A.equip(g, 'biggus', uid('dagger'), 'off');
  assert.equal(inv().find(i => i.id === 'dagger').slot, 'off'); assert.equal(inv().find(i => i.id === 'shield').slot, null);
  assert.equal(deriveSheet(g.state.chars.biggus).ac.parts.some(p => p.src === 'Shield'), false);
});

test('replay: a battle with an off-hand attack rebuilds to the same state', () => {
  const g = setup([['scimitar', 'main'], ['dagger', 'off']]); run(g, orders({ offhand: true }));
  assert.equal(JSON.stringify(rebuild(g.log, g.initial)), JSON.stringify(g.state));
});
