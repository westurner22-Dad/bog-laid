import { test } from 'node:test';
import assert from 'node:assert/strict';
import { itemDef, RESKINS } from '../src/rules/items.js';
import { deriveSheet, makeItem } from '../src/character.js';
test('Bulwark of the Open Market is a +1 Shield reskin (+3 AC when held in the off hand), not awarded yet', async () => {
  const r = RESKINS.bulwark_of_the_open_market;
  assert.equal(r.name, 'The Bulwark of the Open Market'); assert.equal(r.base, 'shield'); assert.equal(r.plus, 1);
  const d = itemDef({ id: 'shield', reskin: 'bulwark_of_the_open_market' });
  assert.equal(d.name, 'The Bulwark of the Open Market'); assert.equal(d.kind, 'shield'); assert.equal(d.slot, 'off');
  assert.equal(d.plus, 1); assert.equal(d.rarity, 'uncommon'); assert.ok(!d.attune);
  const { complete } = await import('./fixtures.js');
  const F = await import('../src/forge.js');
  const { Game, actions: A } = await import('../src/index.js');
  const g = new Game({}); A.addCharacter(g, F.toSpec(complete('fighter', 'human', 'soldier', { name: 'B' })));
  const ch = g.state.chars[g.state.party.order[0]];
  ch.inventory = ch.inventory.filter(i => i.slot !== 'off');
  const none = deriveSheet(ch).ac.v;
  ch.inventory.push({ ...makeItem({ id: 'shield' }), slot: 'off', qty: 1, attuned: false, banked: false });
  const plain = deriveSheet(ch).ac.v; assert.equal(plain, none + 2);
  ch.inventory = ch.inventory.filter(i => i.slot !== 'off');
  ch.inventory.push({ ...makeItem({ id: 'shield', reskin: 'bulwark_of_the_open_market' }), slot: 'off', qty: 1, attuned: false, banked: false });
  assert.equal(deriveSheet(ch).ac.v, plain + 1);
});
test('an unknown reskin still falls back, so older clients keep loading', () => {
  assert.equal(itemDef({ id: 'shield', reskin: 'not_a_real_reskin' }).kind, 'shield');
});
