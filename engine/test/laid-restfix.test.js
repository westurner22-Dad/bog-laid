// BoG: L.A.I.D. rest-after-fight fix (Wes approved, Dec 7 2026 3:55 PM PT): from Night 20 a scripted long rest that follows
// a fight is no longer refused by the 16-hour gap between long rests. Earlier nights and BoG V-style saves are unchanged.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import * as A from '../src/actions.js';
import { restAfterFightOn, restAfterFightWait, fightSinceLastLongRest } from '../src/actions.js';
import { rebuild } from '../src/game.js';
import { solo, quickBuild } from './helpers.js';
const tx = (g, fn) => { g.begin('test'); try { return fn(); } finally { g.end(); } };

function setup(night, { fight = true, allRules = true } = {}) {
  const g = solo(quickBuild('paladin', 3));
  tx(g, () => { g.set(['meta', 'night'], night); if (allRules) g.set(['meta', 'allRulesOn'], true); g.set(['clock'], { day: 2, hour: 2, lastLongRestHour: 26 }); });
  g.event('long_rest', { water: 'inn', food: 'inn' }, () => {});
  if (fight) g.event('battle_start', { name: 'A fight' }, () => {});
  return g;
}
const clockH = g => (g.state.clock.day - 1) * 24 + g.state.clock.hour;
const tryRest = g => { try { A.restScene(g, { kind: 'long', water: 'inn', food: 'inn' }); return 'done'; } catch (e) { return e.message; } };

test('the gate: only Laid tables (allRulesOn) from Night 20', () => {
  assert.equal(restAfterFightOn(setup(19)), false);
  assert.equal(restAfterFightOn(setup(20)), true);
  assert.equal(restAfterFightOn(setup(25, { allRules: false })), false);
});

test('a fight after the last long rest is detected; a fight before it is not', () => {
  assert.equal(fightSinceLastLongRest(setup(20)), true);
  assert.equal(fightSinceLastLongRest(setup(20, { fight: false })), false);
  const g = setup(20); g.event('long_rest', {}, () => {});
  assert.equal(fightSinceLastLongRest(g), false);
});

test('before Night 20 the long rest after a fight is still refused (earlier nights replay the same)', () => {
  const g = setup(19); const n0 = g.log.length;
  assert.equal(restAfterFightWait(g, { kind: 'long' }), 0);
  assert.equal(g.log.length, n0);
  assert.match(tryRest(g), /within 16 hours/);
});

test('from Night 20 the hours pass (logged travel, no dice) and the long rest runs', () => {
  const g = setup(20);
  assert.equal(restAfterFightWait(g, { kind: 'long' }), 16);
  const ev = g.log.at(-1); assert.equal(ev.t, 'travel'); assert.equal(ev.hours, 16); assert.equal(ev.restAfterFight, true); assert.equal((ev.rolls || []).length, 0);
  assert.equal(clockH(g) - g.state.clock.lastLongRestHour, 16);
  assert.equal(tryRest(g), 'done');
  assert.equal(g.log.at(-1).t, 'long_rest');
});

test('no fight since the last long rest: nothing changes, the 16-hour rule still holds', () => {
  const g = setup(20, { fight: false });
  assert.equal(restAfterFightWait(g, { kind: 'long' }), 0);
  assert.match(tryRest(g), /within 16 hours/);
});

test('short rests and scripted interruptions are left alone', () => {
  const g = setup(20);
  assert.equal(restAfterFightWait(g, { kind: 'short' }), 0);
  assert.equal(restAfterFightWait(g, { kind: 'long', interrupt: { by: 'damage' } }), 0);
  assert.equal(clockH(g) - g.state.clock.lastLongRestHour, 0);
});

test('when the gap has already passed, the clock is untouched', () => {
  const g = setup(20); tx(g, () => g.set(['clock', 'hour'], 20));
  assert.equal(restAfterFightWait(g, { kind: 'long' }), 0);
  assert.equal(clockH(g), 44);
});

test('the new travel event replays to the same state', () => {
  const g = setup(20); restAfterFightWait(g, { kind: 'long' }); A.restScene(g, { kind: 'long', water: 'inn', food: 'inn' });
  assert.deepEqual(rebuild(g.log, g.initial), g.state);
});
