import { test } from 'node:test'; import assert from 'node:assert/strict';
import { normalizeDraft, draftAction, FREE_TEXT_MAX, capFreeText } from '../draft.js';

// The pre-fix saveDraft body from table.js (d.say.trim / d.text.trim with no guard).
function saveDraftOld(d) {
  return { kind: d.kind, moveId: d.kind === 'move' ? d.moveId : null, text: d.kind === 'free' ? d.text.trim() : '', say: d.say.trim(), sayMode: d.sayMode, locked: false };
}
function initDraftOld(mine) { return mine ? { ...mine } : { kind: null, moveId: null, text: '', say: '', sayMode: 'say' }; }

test('pre-fix: picking a move after a say-less saved action throws (Safari d.say.trim)', () => {
  // Night 7 has a shop. saveExtras writes { kind: null, locked: false, cart } with no say/text/sayMode.
  // load() then did T.draft = { ...T.mine }. Tapping "Lift the folded form" (move id pick) called saveDraft.
  const mine = { kind: null, locked: false, cart: [{ id: 'arrows', qty: 1 }] };
  const d = { ...initDraftOld(mine), kind: 'move', moveId: 'pick' };
  assert.equal(d.say, undefined);
  assert.throws(() => saveDraftOld(d), { name: 'TypeError', message: /trim/ });
});

test('pre-fix: empty draft object (no T.mine fields) also throws on saveDraft', () => {
  assert.throws(() => saveDraftOld({ kind: 'move', moveId: 'pick' }), { name: 'TypeError', message: /trim/ });
});

test('normalizeDraft fills say/text/sayMode on a cart-only saved action', () => {
  const d = normalizeDraft({ kind: null, locked: false, cart: [{ id: 'arrows', qty: 1 }] });
  assert.equal(d.say, '');
  assert.equal(d.text, '');
  assert.equal(d.sayMode, 'say');
  assert.equal(d.kind, null);
  assert.equal(d.moveId, null);
  assert.deepEqual(d.cart, [{ id: 'arrows', qty: 1 }]);
  assert.equal(d.locked, false);
});

test('normalizeDraft on null/undefined uses defaults', () => {
  assert.deepEqual(normalizeDraft(null), { kind: null, moveId: null, text: '', say: '', sayMode: 'say' });
  assert.deepEqual(normalizeDraft(undefined), { kind: null, moveId: null, text: '', say: '', sayMode: 'say' });
});

test('draftAction: Lift the folded form (move id pick) after a say-less action', () => {
  const mine = { kind: null, locked: false, cart: [{ id: 'arrows', qty: 1 }] };
  const d = normalizeDraft({ ...mine, kind: 'move', moveId: 'pick' });
  const a = draftAction(d, false);
  assert.deepEqual(a, { kind: 'move', moveId: 'pick', text: '', say: '', sayMode: 'say', locked: false });
});

test('draftAction: unlock merge of a say-less T.mine does not throw', () => {
  const draft = normalizeDraft({ kind: 'move', moveId: 'tail' });
  const mine = { kind: 'move', moveId: 'pick', locked: true, at: 1 };
  const a = draftAction(normalizeDraft({ ...draft, ...mine }), false);
  assert.equal(a.moveId, 'pick');
  assert.equal(a.say, '');
  assert.equal(a.locked, false);
});

test('draftAction: free-text trims and missing text is empty, not a throw', () => {
  const a = draftAction({ kind: 'free' }, true);
  assert.equal(a.text, '');
  assert.equal(a.moveId, null);
  assert.equal(a.locked, true);
  const b = draftAction({ kind: 'free', text: '  climb the stall  ', say: '  excuse me  ', sayMode: 'whisper' }, false);
  assert.equal(b.text, 'climb the stall');
  assert.equal(b.say, 'excuse me');
  assert.equal(b.sayMode, 'whisper');
});

test('normalizeDraft keeps an existing I-say line', () => {
  const d = normalizeDraft({ kind: 'move', moveId: 'pick', say: 'Quick hands.', sayMode: 'say', text: '' });
  assert.equal(d.say, 'Quick hands.');
  assert.equal(draftAction(d, true).say, 'Quick hands.');
});

test('orders path: (draft.say || "").trim() is safe when say is missing', () => {
  const d = normalizeDraft({ kind: 'orders' });
  assert.equal((d.say || '').trim(), '');
});

test('movesCard ok-compute does not throw when text is missing', () => {
  const d = normalizeDraft({ kind: null });
  const ok = d.kind === 'move' ? !!d.moveId : d.kind === 'free' ? (d.text || '').trim().length >= 3 : false;
  assert.equal(ok, false);
  const free = { kind: 'free' }; // not normalized
  const okFree = free.kind === 'move' ? !!free.moveId : free.kind === 'free' ? (free.text || '').trim().length >= 3 : false;
  assert.equal(okFree, false);
});

test('free-text write-ins share a short character cap', () => {
  assert.equal(FREE_TEXT_MAX, 280);
  assert.equal(capFreeText('x'.repeat(300)).length, 280);
  assert.equal(normalizeDraft({ text: 'y'.repeat(400) }).text.length, 280);
  const a = draftAction({ kind: 'free', text: 'z'.repeat(500) }, true);
  assert.equal(a.text.length, 280);
  const o = draftAction({ kind: 'orders', text: 'w'.repeat(500) }, true);
  assert.equal(o.text.length, 280);
  assert.equal(o.kind, 'orders');
});
