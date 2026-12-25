// Multi-shop scenes: shops: [...] plus legacy shop: '<id>', per-line shop on carts, per-shop discounts and stock.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import * as F from '../src/forge.js';
import { Game, actions as A } from '../src/index.js';
import * as N from '../src/night.js';
import * as SH from '../src/shop.js';
import { partyDrafts } from './fixtures.js';
import { NIGHTS } from '../../app/content/laid.js';

function table() { const g = new Game({}); g.dice = new (g.dice.constructor)('multishop'); const players = partyDrafts().map(h => { A.addCharacter(g, F.toSpec(h.draft)); const cid = g.state.party.order.at(-1); return { pid: h.pid, name: g.state.chars[cid].name, cid }; }); return { g, players }; }
const cidOf = (players, pid) => players.find(p => p.pid === pid).cid;
const rich = (g, cid, gp) => g.event('test_coin', {}, () => g.set(['chars', cid, 'coin'], gp * 100));

test('sceneShops: shops array wins; legacy shop still works', () => {
  assert.deepEqual(SH.sceneShops({ shop: 'mags' }), ['mags']);
  assert.deepEqual(SH.sceneShops({ shop: 'capital', shops: ['capital', 'fabrizio'] }), ['capital', 'fabrizio']);
  assert.deepEqual(SH.sceneShops({ shops: ['capital', 'fabrizio'] }), ['capital', 'fabrizio']);
  assert.deepEqual(SH.sceneShops({}), []);
  assert.deepEqual(SH.sceneShops('tankard'), ['tankard']);
});

test('applyCart: lines default to the primary shop; a named shop must be open; stock and discounts stay per shop', () => {
  const { g, players } = table(); const p1 = cidOf(players, 'p1'); rich(g, p1, 500);
  g.event('flags', {}, () => g.set(['story'], { flags: { guild_discount: true, fabrizio_discount: true } }));
  const shops = ['capital', 'fabrizio'];
  const legacy = SH.applyCart(g, p1, [{ op: 'buy', key: 'platinum_rings_50' }], shops);
  assert.ok(legacy[0].ok, legacy[0].why); assert.equal(legacy[0].shop, 'capital');
  const both = SH.applyCart(g, p1, [
    { op: 'buy', key: 'dagger', shop: 'capital' },
    { op: 'buy', key: 'potion_of_healing', shop: 'fabrizio' },
  ], shops);
  assert.ok(both.every(l => l.ok), both.map(l => l.why).join('; '));
  assert.equal(SH.priceOf(g.state, 'capital', 'chain_mail').discount, true);
  assert.equal(SH.priceOf(g.state, 'fabrizio', 'potion_of_healing').discount, true);
  assert.equal(SH.priceOf(g.state, 'capital', 'potion_of_healing').discount, true);
  const closed = SH.applyCart(g, p1, [{ op: 'buy', key: 'rations', shop: 'mags' }], shops);
  assert.equal(closed[0].ok, false); assert.match(closed[0].why, /not open tonight/);
  for (let i = 0; i < 4; i++) SH.buyFrom(g, p1, 'fabrizio', 'laid_vial_of_arcane_sheen');
  const soldOut = SH.applyCart(g, p1, [{ op: 'buy', key: 'laid_vial_of_arcane_sheen', shop: 'fabrizio' }], shops);
  assert.equal(soldOut[0].ok, false); assert.match(soldOut[0].why, /sold out|only \d+ left/);
  const stillCapital = SH.applyCart(g, p1, [{ op: 'buy', key: 'rations', shop: 'capital' }], shops);
  assert.ok(stillCapital[0].ok, stillCapital[0].why);
});

test('legacy applyCart(shopId string) still buys from that one shop', () => {
  const { g, players } = table(); const p2 = cidOf(players, 'p2'); rich(g, p2, 50);
  const out = SH.applyCart(g, p2, [{ op: 'buy', key: 'rations' }], 'thimbleby');
  assert.ok(out[0].ok, out[0].why); assert.equal(out[0].shop, 'thimbleby');
});

test('resolveNight applies a multi-shop cart and openNight publishes shops', () => {
  const { g, players } = table(); const p1 = cidOf(players, 'p1'); rich(g, p1, 200);
  const scene = { n: 9, id: 't9', title: 'Two stalls', place: 'Teslandia', shop: 'capital', shops: ['capital', 'fabrizio'], moves: [{ id: 'wait', label: 'Browse', check: null, success: { text: 'You browse.', effects: [] } }] };
  const opened = N.openNight(g, scene, { seed: 'ms9', dateISO: '2026-12-01' });
  assert.equal(opened.shop, 'capital'); assert.deepEqual(opened.shops, ['capital', 'fabrizio']);
  const acts = { p1: { locked: true, kind: 'move', moveId: 'wait', cart: [{ op: 'buy', key: 'platinum_rings_50', shop: 'capital' }, { op: 'buy', key: 'arcane_focus', shop: 'fabrizio' }] } };
  for (const p of players) if (!acts[p.pid]) acts[p.pid] = { locked: true, kind: 'move', moveId: 'wait' };
  const r = N.resolveNight(g, scene, N.planNight(scene, acts, players), { seed: 'ms9', now: 0 });
  const cart = r.entries.find(e => e.cid === p1).cart;
  assert.ok(cart.every(l => l.ok), cart.map(l => l.why).join('; '));
  assert.ok(g.state.chars[p1].inventory.some(i => i.id === 'platinum_rings_50'));
  assert.ok(g.state.chars[p1].inventory.some(i => i.id === 'arcane_focus'));
});

test('laid_14_teslandia_payday opens the Guildhall Bazaar and Fabrizio together', () => {
  const sc = NIGHTS.find(s => s.id === 'laid_14_teslandia_payday');
  assert.equal(sc.shop, 'capital');
  assert.deepEqual(sc.shops, ['capital', 'fabrizio']);
  assert.match(sc.playerNote, /Guildhall Bazaar/);
  assert.match(sc.playerNote, /Fabrizio/);
  assert.ok(SH.SHOPS.capital.stock.includes('platinum_rings_50'));
});
