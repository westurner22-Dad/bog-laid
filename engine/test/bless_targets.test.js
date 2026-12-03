// Bless takes up to three creatures from a battle order's target list; old single-target orders still work.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { startEncounter, resolveBattle } from '../src/index.js';
import { party } from './helpers.js';
const blessed = g => Object.keys(g.state.chars).filter(k => (g.state.chars[k].effects || []).some(e => e.id === 'bless')).sort();
const fight = (pos = {}) => { const g = party('bless'); startEncounter(g, { name: 'b', party: [{ cid: 'biggus', pos: [2, 5] }, { cid: 'cumbeard', pos: [2, 6] }, { cid: 'edgington', pos: pos.edgington || [1, 4] }, { cid: 'skynflute', pos: [1, 7] }], foes: [{ monster: 'ogre', pos: [9, 9] }] });
  const e = g.state.encounter; e.order = ['biggus', ...e.order.filter(u => u !== 'biggus')]; e.turn = 0; return g; };
const hold = { thisRound: { move: 'hold', action: { do: 'dodge' } } };
test('Bless order with three targets blesses all three, one concentration', () => { const g = fight();
  resolveBattle(g, { biggus: { thisRound: { move: 'hold', action: { do: 'cast', spell: 'bless', target: 'self', targets: ['biggus', 'cumbeard', 'edgington'] } } }, cumbeard: hold, edgington: hold, skynflute: hold }, { cutoffAfterTurns: 1 });
  assert.deepEqual(blessed(g), ['biggus', 'cumbeard', 'edgington']); assert.equal(g.state.chars.biggus.conc.spell, 'bless'); });
test('Bless list is capped at three and skips anyone out of 30 ft', () => { const g = fight({ edgington: [9, 0] });
  resolveBattle(g, { biggus: { thisRound: { move: 'hold', action: { do: 'cast', spell: 'bless', target: 'cumbeard', targets: ['cumbeard', 'edgington', 'skynflute', 'biggus'] } } }, cumbeard: hold, edgington: hold, skynflute: hold }, { cutoffAfterTurns: 1 });
  assert.deepEqual(blessed(g), ['biggus', 'cumbeard', 'skynflute']); });
test('old single-target Bless order still parses and blesses one ally', () => { const g = fight();
  resolveBattle(g, { biggus: { thisRound: { move: 'hold', action: { do: 'cast', spell: 'bless', target: 'cumbeard' } } }, cumbeard: hold, edgington: hold, skynflute: hold }, { cutoffAfterTurns: 1 });
  assert.deepEqual(blessed(g), ['cumbeard']); });
// Heroism: one willing ally the caster touches; an enemy picked by the old picker falls back to the caster
const heroOf = g => Object.keys(g.state.chars).filter(k => (g.state.chars[k].effects || []).some(e => e.id === 'heroism')).sort();
test('Heroism lands on the chosen ally', () => { const g = fight();
  resolveBattle(g, { biggus: { thisRound: { move: 'hold', action: { do: 'cast', spell: 'heroism', target: 'cumbeard' } } }, cumbeard: hold, edgington: hold, skynflute: hold }, { cutoffAfterTurns: 1 });
  assert.deepEqual(heroOf(g), ['cumbeard']); });
test('Heroism aimed at an enemy (old order) goes to the caster', () => { const g = fight();
  resolveBattle(g, { biggus: { thisRound: { move: 'hold', action: { do: 'cast', spell: 'heroism', target: 'f1' } } }, cumbeard: hold, edgington: hold, skynflute: hold }, { cutoffAfterTurns: 1 });
  assert.deepEqual(heroOf(g), ['biggus']); });
