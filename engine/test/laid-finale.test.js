// L.A.I.D. final stretch (Wes approved, Dec 14 2026 4:01 PM PT): the Restraint Vault battle, the short rest after it,
// and the forced de Shade finale. Content and the auto-Hit-Dice short rest only; no save structure changes.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { NIGHTS } from '../../app/content/laid.js';
import { resolveNight, commit } from '../src/night.js';
import { deriveSheet } from '../src/character.js';
import { solo, quickBuild } from './helpers.js';

const byN = n => NIGHTS.find(x => x.n === n);
const byId = id => NIGHTS.find(x => x.id === id);

test('N62 is unchanged in shape and leads to N63, the way down to the Restraint Vault', () => {
  assert.equal(byN(62).title, 'The Fish-Hook G');
  const n63 = byN(63); assert.equal(n63.battle, false); assert.equal(n63.after.startBattle.name, 'The Restraint Vault');
  assert.deepEqual(n63.after.startBattle.foes.map(f => f.name), ['Mistress Manacle', 'The Iron Maiden', 'The Vault Ghoul', 'Vault Attendant']);
});

test('every vault round carries the short rest on victory, and Manacle names de Shade and the short rest', () => {
  for (let n = 64; n <= 73; n++) { const s = byN(n); assert.equal(s.battle, true, 'N' + n); assert.deepEqual(s.after.victory.rest, { kind: 'short', autoHitDice: true }, 'N' + n); }
  const line = byN(63).after.startBattle.foes[0].defeatText;
  assert.match(line, /de Shade is close to finishing his master plan/); assert.match(line, /no time for a long rest/);
});

test('the finale scenes exist, start the de Shade battle, and offer no way to leave', () => {
  const f0 = byId('laid1finale0'); assert.equal(f0.after.startBattle.name, 'The Marquis de Shade');
  assert.deepEqual(f0.after.startBattle.foes.map(f => f.name), ['The Marquis Lucien de Shade', 'Masked Member']);
  for (const m of f0.moves) assert.doesNotMatch(m.label, /leave|go back|retreat|withdraw/i);
  for (let k = 1; k <= 10; k++) assert.equal(byId('laid1finale' + k).battle, true);
});

test('night numbers are unique', () => { const ns = NIGHTS.map(x => x.n); assert.equal(new Set(ns).size, ns.length); });

function hurtPaladin() {
  const g = solo(quickBuild('paladin', 4));
  g.begin('t'); g.set(['chars', g.state.party.order[0], 'hp', 'cur'], 5); g.set(['chars', g.state.party.order[0], 'resSpent', 'channel_divinity'], 2); g.end();
  return g;
}
function runRest(g, rest) {
  const seed = 'finale-test-seed'; g.openNight(70, seed);
  const scene = { n: 70, id: 'x', title: 'rest', prose: [], moves: [], battle: false, freeDc: 11, after: { rest, effects: [] } };
  g.state.nights['70'] = { ...(g.state.nights['70'] || {}), commit: commit(seed) };
  return resolveNight(g, scene, { night: 70, entries: [] }, { seed, now: 1, early: true });
}

test('a short rest with autoHitDice spends Hit Dice until the hero is healed, and gives back one Channel Divinity', () => {
  const g = hurtPaladin(); const cid = g.state.party.order[0];
  runRest(g, { kind: 'short', autoHitDice: true });
  const c = g.state.chars[cid]; assert.ok(c.hp.cur > 5, 'healed'); assert.ok(c.hdSpent > 0, 'hit dice spent');
  assert.equal(deriveSheet(c).resources.channel_divinity.left, 1, 'one Channel Divinity back');
});

test('a plain short rest without the flag still spends no Hit Dice unless the player chose some', () => {
  const g = hurtPaladin(); const cid = g.state.party.order[0];
  runRest(g, { kind: 'short' });
  assert.equal(g.state.chars[cid].hp.cur, 5); assert.equal(g.state.chars[cid].hdSpent, 0);
});
