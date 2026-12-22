// Gear tab item details (Wes, Dec 22 2026): bonuses and effects shown on equipped slots and pack items, Details button
// where they don't fit, and unidentified items never reveal hidden properties. Display only.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import * as F from '../../engine/src/forge.js';
import { Game, actions as A } from '../../engine/src/index.js';
import { partyDrafts } from '../../engine/test/fixtures.js';
import { gearDetails } from '../gear-details.js';
import * as G from '../gear.js';

const text = it => { const d = gearDetails(it); return d ? d.lines.join(' ') : ''; };

test('gear details: weapon damage, +N, armor and shield AC come from the item data', () => {
  assert.match(text({ id: 'longsword' }), /Damage 1d8 slashing/);
  assert.match(text({ id: 'dagger', plus: 1, reskin: 'ego_pricker' }), /Damage 1d4\+1 piercing.*\+1 to attack and damage rolls/);
  assert.match(text({ id: 'dagger', plus: 1, reskin: 'ego_pricker' }), /\u22121 penalty on its next attack roll/);
  assert.match(text({ id: 'chain_mail' }), /AC 16.*STR 13 required/);
  assert.match(text({ id: 'shield', plus: 1 }), /\+3 AC/);
});

test('gear details: L.A.I.D. gift notes and SRD magic-item text for reskins', () => {
  const hat = text({ id: 'laid_pointed_hat_of_the_seventeenth', reskin: 'pointed_hat_of_the_seventeenth' });
  const slip = text({ id: 'laid_slippers_of_self_polishing_pride', reskin: 'slippers_of_self_polishing_pride' });
  assert.match(hat, /\+1 bonus to spell attack rolls/);
  assert.match(slip, /Walking speed \+5 ft/);
  const cuffs = text({ id: 'gloves_of_thievery', reskin: 'fuzzy_cuffs_of_slippery_fingers' });
  assert.match(cuffs, /\+5 bonus to Dexterity \(Sleight of Hand\) checks/);
});

test('gear details: unidentified items show only mundane base stats', () => {
  const w = text({ id: 'longsword', plus: 2, unid: true });
  assert.match(w, /Damage 1d8 slashing/); assert.doesNotMatch(w, /\+2|magic bonus|attack and damage rolls/);
  const p = text({ id: 'potion_of_healing_greater', unid: true });
  assert.doesNotMatch(p, /4d4|Hit Points/);
  const r = text({ id: 'ring_of_swimming', reskin: 'ring_of_slippery_swimming', unid: true });
  assert.doesNotMatch(r, /Swim|rubber duck/i);
});

test('gear details: keepsakes and plain items without data show nothing', () => {
  assert.equal(gearDetails({ id: 'keepsake', name: 'a stone' }), null);
});

function boot(inventory) {
  const g = new Game({});
  const players = partyDrafts().map(h => { A.addCharacter(g, F.toSpec(h.draft)); const cid = g.state.party.order.at(-1); return { pid: h.pid, name: g.state.chars[cid].name, cid }; });
  const me = players[0]; const c = g.state.chars[me.cid];
  if (inventory) c.inventory.push(...inventory.map((it, i) => ({ qty: 1, attuned: false, slot: null, uid: 'x' + i, ...it })));
  const T = { me, game: { state: g.state }, players, scene: { n: 44, status: 'open', cutoffMs: Date.now() + 8.64e7 }, cart: [], shopTab: 'foryou', restPick: {}, lootPick: {}, open: {} };
  G.init({ T, esc: s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])), AV: () => '', first: n => String(n || '').split(' ')[0],
    now: () => Date.now(), canAct: (sc, t) => sc && sc.status === 'open' && t < sc.cutoffMs, sgn: n => (n >= 0 ? '+' : '\u2212') + Math.abs(n), store: {}, OWNER: me.pid });
  return { T, c };
}

test('gear view: equipped slots get a Details button that opens a full-width panel; tap-to-unequip stays on the slot', () => {
  const { T, c } = boot();
  let html = G.gearView();
  assert.doesNotMatch(html, /This tab failed/);
  const eq = c.inventory.find(i => i.slot && gearDetails(i));
  assert.ok(eq, 'some equipped item has details');
  assert.match(html, new RegExp(`class="gdet" data-t="toggle" data-v="gd:${eq.uid}"`));
  assert.match(html, new RegExp(`data-t="cart" data-v="unequip" data-k="${eq.uid}"`));
  assert.doesNotMatch(html, /class="gpanel"/);
  T.open['gd:' + eq.uid] = true; html = G.gearView();
  assert.match(html, /class="gpanel"/);
  assert.match(html, new RegExp(`data-v="gd:${eq.uid}" aria-expanded="true">Hide`));
});

test('gear view: pack items show their description, long ones clamped with Details', () => {
  const { T } = boot([{ id: 'potion_of_climbing' }, { id: 'ring_of_swimming', unid: true }]);
  const html = G.gearView();
  assert.match(html, /Climb Speed equal to your Speed/);
  assert.match(html, /class="gdesc clamp"/);
  assert.doesNotMatch(html, /Swim Speed/);
});
