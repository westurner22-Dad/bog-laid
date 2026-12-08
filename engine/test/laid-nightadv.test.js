// Night 22 only (Wes, Dec 7 2026 6:15 PM PT): Biggus's natural 20 on Night 21 gives him advantage on his door roll in Night 22.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { nightAdvantage } from '../src/night.js';
import { NIGHTS } from '../../app/content/laid.js';
const s22 = NIGHTS.find(x => x.n === 22);

test('only Night 22 carries the rule, and only for p1 at the door', () => {
  assert.deepEqual(NIGHTS.filter(s => s.nightAdvantage).map(s => s.n), [22]);
  assert.equal(nightAdvantage(s22, { pid: 'p1', kind: 'move', moveId: 'say' }), true);
  assert.equal(nightAdvantage(s22, { pid: 'p2', kind: 'move', moveId: 'say' }), false);
  assert.equal(nightAdvantage(s22, { pid: 'p1', kind: 'move', moveId: 'slot' }), false);
  assert.equal(nightAdvantage(s22, { pid: 'p1', kind: 'move', moveId: 'clerk' }), false);
});

test('write-ins: a door attempt counts, asking the clerk or studying the slot does not', () => {
  const f = (pid, text) => nightAdvantage(s22, { pid, kind: 'free', text });
  assert.equal(f('p1', 'Say the word softly into the brass slot'), true);
  assert.equal(f('p1', 'Whisper the word at the door'), true);
  assert.equal(f('p1', 'Try to open the inner door'), true);
  assert.equal(f('p2', 'Say the word softly into the brass slot'), false);
  assert.equal(f('p1', 'Ask the clerk at the membership desk how members get through the inner door'), false);
  assert.equal(f('p1', 'Study the brass slot on the inner door'), false);
});

test('scenes without the rule never grant it', () => {
  assert.equal(nightAdvantage(NIGHTS.find(s => s.n === 21), { pid: 'p1', kind: 'move', moveId: 'say' }), false);
  assert.equal(nightAdvantage(null, { pid: 'p1', kind: 'move', moveId: 'say' }), false);
});
