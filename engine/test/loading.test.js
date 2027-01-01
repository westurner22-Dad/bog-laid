// 2024 Loading: one shot from a Loading weapon per action, bonus action, or reaction.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { Game, rebuild, startEncounter, resolveBattle, deriveSheet, MONSTERS } from '../src/index.js';
import { ITEMS } from '../src/rules/items.js';
import { solo, quickBuild, A } from './helpers.js';

const tx = (g, fn) => { g.begin('test'); try { return fn(); } finally { g.end(); } };
const lines = g => g.log.flatMap(e => e.notes || []);
const rolls = g => g.log.flatMap(e => e.rolls || []);
const ammoQty = (g, cid, id) => g.state.chars[cid].inventory.find(i => i.id === id)?.qty ?? 0;

function fighter(id, weapons) {
  const spec = quickBuild('fighter', 5, { id });
  spec.inventory = weapons;
  return spec;
}
function armed(seed, spec, foes, { night = 0, allRules = false, order } = {}) {
  const g = solo(spec);
  if (night || allRules) tx(g, () => { g.set(['meta', 'night'], night); if (allRules) g.set(['meta', 'allRulesOn'], true); });
  startEncounter(g, { name: 'loading', map: { w: 16, h: 12, terrain: {} }, party: [{ cid: spec.id, pos: [2, 2] }], foes });
  if (order) tx(g, () => g.set(['encounter', 'order'], order));
  return g;
}
const pistolKit = [
  { id: 'chain_mail', slot: 'armor' }, { id: 'longsword', slot: 'main' }, { id: 'pistol', slot: 'ranged' }, { id: 'firearm_bullets', qty: 10 },
];
const bowKit = [
  { id: 'chain_mail', slot: 'armor' }, { id: 'greatsword', slot: 'main' }, { id: 'longbow', slot: 'ranged' }, { id: 'arrows', qty: 20 },
];
const attackOrder = (cid, weapon, target = 'ogre') => ({ [cid]: { thisRound: { move: 'hold', action: { do: 'attack', target, weapon } }, standing: [], preset: 'none', smite: { when: 'never' } } });

test('Loading weapons in item data: blowgun, crossbows, musket, pistol', () => {
  const loading = Object.values(ITEMS).filter(d => d.kind === 'weapon' && (d.properties || []).includes('loading')).map(d => d.id).sort();
  assert.deepEqual(loading, ['blowgun', 'hand_crossbow', 'heavy_crossbow', 'light_crossbow', 'musket', 'pistol']);
  assert.ok(!(ITEMS.longbow.properties || []).includes('loading'));
  assert.ok(!(ITEMS.shortbow.properties || []).includes('loading'));
});

test('SRD monster data has no Loading exemption flag; Multiattack is only a count', () => {
  const flagged = Object.values(MONSTERS).filter(m => m.ignoreLoading || m.multiattack?.ignoreLoading);
  assert.deepEqual(flagged, []);
  const loadingUsers = Object.values(MONSTERS).filter(m => (m.attacks || []).some(a => /crossbow|pistol|musket|blowgun/i.test(a.name)));
  assert.ok(loadingUsers.some(m => m.id === 'bandit_captain' && m.multiattack?.count === 2));
  for (const m of loadingUsers) {
    if (!m.multiattack) continue;
    assert.equal(typeof m.multiattack.count, 'number');
    assert.equal(m.multiattack.ignoreLoading, undefined);
  }
});

test('Extra Attack with a Loading pistol fires once, then the melee weapon when a foe is adjacent', () => {
  const g = armed('load-melee', fighter('gunner', pistolKit), [{ monster: 'ogre', pos: [3, 2], uid: 'ogre' }], { order: ['gunner', 'ogre'] });
  assert.equal(deriveSheet(g.state.chars.gunner).extraAttacks, 2);
  resolveBattle(g, attackOrder('gunner', 'pistol'), { cutoffAfterTurns: 1 });
  const L = lines(g);
  assert.equal(L.filter(l => /\(Pistol\)/.test(l)).length, 1, L.join('\n'));
  assert.equal(L.filter(l => /\(Longsword\)/.test(l)).length, 1, L.join('\n'));
  assert.equal(ammoQty(g, 'gunner', 'firearm_bullets'), 9);
  assert.equal(JSON.stringify(rebuild(g.log, g.initial)), JSON.stringify(g.state));
});

test('Extra Attack with a Loading pistol and no foe in reach forfeits the second shot and spends no extra ammo', () => {
  const g = armed('load-forfeit', fighter('gunner', pistolKit), [{ monster: 'ogre', pos: [8, 2], uid: 'ogre' }], { order: ['gunner', 'ogre'] });
  resolveBattle(g, attackOrder('gunner', 'pistol'), { cutoffAfterTurns: 1 });
  const L = lines(g);
  assert.equal(L.filter(l => /\(Pistol\)/.test(l)).length, 1, L.join('\n'));
  assert.ok(L.some(l => /gunner's pistol needs reloading|Fighter 5's pistol needs reloading/.test(l)), L.join('\n'));
  assert.equal(L.filter(l => /\(Longsword\)/.test(l)).length, 0, L.join('\n'));
  assert.equal(ammoQty(g, 'gunner', 'firearm_bullets'), 9);
  assert.equal(JSON.stringify(rebuild(g.log, g.initial)), JSON.stringify(g.state));
});

test('a non-Loading longbow with Extra Attack still fires twice, with the same rolls as before the Loading fix', () => {
  const spec = fighter('archer', bowKit);
  const g = new Game({ seed: 'loading-bow-baseline' });
  A.addCharacter(g, spec);
  startEncounter(g, { name: 'duel', map: { w: 16, h: 12, terrain: {} }, party: [{ cid: 'archer', pos: [2, 2] }], foes: [{ monster: 'ogre', pos: [8, 2], uid: 'ogre' }] });
  tx(g, () => g.set(['encounter', 'order'], ['archer', 'ogre']));
  resolveBattle(g, attackOrder('archer', 'longbow'), { cutoffAfterTurns: 1 });
  const L = lines(g);
  assert.deepEqual(L.filter(l => /\(Longbow\)/.test(l)), [
    'Fighter 5 → Ogre 1 (Longbow): d20 17 +4 = 21 vs AC 11 — hit. 7 piercing.',
    'Fighter 5 → Ogre 1 (Longbow): d20 3 +4 = 7 vs AC 11 — miss.',
  ]);
  assert.deepEqual(rolls(g).map(r => ({ why: r.why, faces: r.faces, total: r.total, nat: r.nat })), [
    { why: 'Fighter 5 check initiative', faces: [10, 17], total: undefined, nat: 17 },
    { why: 'Ogre 1 check initiative', faces: [19], total: undefined, nat: 19 },
    { why: 'Fighter 5 attack vs Ogre 1', faces: [17], total: undefined, nat: 17 },
    { why: 'Longbow damage', faces: [4], total: 4, nat: undefined },
    { why: 'Savage Attacker reroll', faces: [6], total: 6, nat: undefined },
    { why: 'Fighter 5 attack vs Ogre 1', faces: [3], total: undefined, nat: 3 },
  ]);
  assert.equal(ammoQty(g, 'archer', 'arrows'), 18);
});

test('an enemy Multiattack with a Loading weapon fires once unless its data exempts it', () => {
  const tank = fighter('tank', [{ id: 'chain_mail', slot: 'armor' }, { id: 'greatsword', slot: 'main' }]);
  const setup = exempt => {
    const g = armed('load-npc', tank, [{ monster: 'bandit_captain', pos: [6, 2], uid: 'cap', tactics: { ranged: true } }], { night: 12, allRules: true, order: ['cap', 'tank'] });
    tx(g, () => { g.set(['chars', 'tank', 'hp', 'cur'], 999); if (exempt) g.set(['encounter', 'combatants', 'cap', 'ignoreLoading'], true); });
    resolveBattle(g, { tank: { thisRound: { move: 'hold', action: { do: 'dodge' } }, standing: [], preset: 'none' } }, { cutoffAfterTurns: 1 });
    return g;
  };
  const limited = setup(false);
  const L = lines(limited);
  assert.equal(L.filter(l => /\(Pistol\)/.test(l)).length, 1, L.join('\n'));
  assert.ok(L.some(l => /pistol needs reloading/.test(l)), L.join('\n'));
  const open = setup(true);
  assert.equal(lines(open).filter(l => /\(Pistol\)/.test(l)).length, 2, lines(open).join('\n'));
});
