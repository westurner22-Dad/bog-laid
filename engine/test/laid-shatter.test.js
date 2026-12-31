// Shatter (SRD 5.2.1): each creature in the 10-ft sphere makes a CON save, allies included.
// Area geometry and center-point targeting stay as they were; only who is in the sphere changes.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { Game, startEncounter, resolveBattle, rebuild, deriveSheet, actions as A } from '../src/index.js';
import { castSpell } from '../src/combat.js';
import { Rigged, quickBuild } from './helpers.js';

const tx = (g, fn) => { g.begin('test'); try { return fn(); } finally { g.end(); } };
const C = (g, u) => g.state.encounter.combatants[u];
const notes = g => g.log.flatMap(e => e.notes || []);
const rolls = g => g.log.flatMap(e => e.rolls || []);

function laidGame(dice, seed = 'laid-shatter') {
  const g = new Game({ seed, dice });
  g.event('meta', {}, () => { g.set(['meta', 'allRulesOn'], true); g.set(['meta', 'night'], 12); });
  return g;
}
function bardSpec() {
  const bard = quickBuild('bard', 5, { id: 'bard', name: 'Bard' });
  bard.prepared = [...(bard.prepared || []).slice(0, -1), 'shatter'];
  return bard;
}
function palSpec() { return quickBuild('paladin', 5, { id: 'pal', name: 'Pal' }); }

function fight({ dice, party, foes, map } = {}) {
  const d = dice || new Rigged();
  const g = laidGame(d);
  A.addCharacter(g, bardSpec());
  A.addCharacter(g, palSpec());
  startEncounter(g, {
    name: 'shatter',
    map: map || { w: 12, h: 8, terrain: {} },
    party: party || [{ cid: 'bard', pos: [1, 1] }, { cid: 'pal', pos: [1, 6] }],
    foes: foes || [{ monster: 'goblin_warrior', pos: [4, 1], name: 'Clerk' }],
  });
  return { g, d };
}

function castShatter(g, d, faces) {
  tx(g, () => {
    g.set(['encounter', 'order'], ['bard', ...g.state.encounter.order.filter(u => u !== 'bard')]);
    g.set(['encounter', 'turn'], 0);
  });
  d.q = []; d.push(...faces);
  resolveBattle(g, {
    bard: { thisRound: { move: 'hold', action: { do: 'cast', spell: 'shatter', target: 'f1' } } },
    pal: { thisRound: { move: 'hold', action: { do: 'dodge' } } },
  }, { maxRounds: 1, cutoffAfterTurns: 1 });
}

test('Shatter: an ally inside the radius takes damage and rolls its own CON save', () => {
  const { g, d } = fight({
    party: [{ cid: 'bard', pos: [1, 1] }, { cid: 'pal', pos: [4, 2] }],
    foes: [{ monster: 'goblin_warrior', pos: [4, 1], name: 'Clerk' }],
  });
  const palHp = g.state.chars.pal.hp.cur;
  const clerkHp = C(g, 'f1').hp.cur;
  const palSave = deriveSheet(g.state.chars.pal).saves.con.v;
  // 3d8 = 12; Pal fails CON (face 1); Clerk fails CON (face 2)
  castShatter(g, d, [4, 4, 4, 1, 2]);
  assert.ok(g.state.chars.pal.hp.cur < palHp, 'ally inside the sphere takes thunder damage');
  assert.ok(C(g, 'f1').hp.cur < clerkHp, 'the targeted enemy still takes damage');
  const ns = notes(g);
  assert.ok(ns.some(l => /^Pal is caught in the Shatter\.$/.test(l)), 'ally hit is logged clearly');
  assert.ok(ns.some(l => /^Pal (saves|fails) \(/.test(l)), 'ally save is logged');
  const palSaves = rolls(g).filter(r => /Pal save CON save vs DC .* \(Shatter\)/.test(r.why));
  assert.equal(palSaves.length, 1);
  assert.equal(palSaves[0].nat, 1);
  assert.equal(palSaves[0].nat + palSave, 1 + palSave);
  assert.deepEqual(rebuild(g.log, g.initial), g.state);
});

test('Shatter: an ally outside the radius is unaffected', () => {
  const { g, d } = fight({
    party: [{ cid: 'bard', pos: [1, 1] }, { cid: 'pal', pos: [1, 6] }],
    foes: [{ monster: 'goblin_warrior', pos: [4, 1], name: 'Clerk' }],
  });
  const palHp = g.state.chars.pal.hp.cur;
  const bardHp = g.state.chars.bard.hp.cur;
  castShatter(g, d, [4, 4, 4, 2]);
  assert.equal(g.state.chars.pal.hp.cur, palHp);
  assert.equal(g.state.chars.bard.hp.cur, bardHp);
  assert.equal(notes(g).filter(l => /caught in the Shatter/.test(l)).length, 0);
  assert.equal(rolls(g).filter(r => /Pal save CON save vs DC .* \(Shatter\)/.test(r.why)).length, 0);
  assert.ok(C(g, 'f1').hp.cur < 10);
  assert.deepEqual(rebuild(g.log, g.initial), g.state);
});

test('Shatter: an enemy-only case keeps the same rolls and outcomes', () => {
  const { g, d } = fight({
    party: [{ cid: 'bard', pos: [1, 1] }, { cid: 'pal', pos: [1, 6] }],
    foes: [{ monster: 'goblin_warrior', pos: [4, 1], name: 'Clerk' }],
  });
  const palHp = g.state.chars.pal.hp.cur;
  const bardHp = g.state.chars.bard.hp.cur;
  // Baseline recorded on main before the fix: 3d8 faces 4+4+4 = 12, Clerk CON +0 face 2 vs DC 15,
  // fail, margin 13 heavy +2 → 14 thunder, Clerk falls. Pal and Bard take nothing.
  castShatter(g, d, [4, 4, 4, 2]);
  assert.equal(C(g, 'f1').hp.cur, 0);
  assert.equal(g.state.chars.pal.hp.cur, palHp);
  assert.equal(g.state.chars.bard.hp.cur, bardHp);
  const dmg = rolls(g).filter(r => r.why === 'Shatter damage');
  const saves = rolls(g).filter(r => /save CON save vs DC 15 \(Shatter\)/.test(r.why));
  assert.deepEqual(dmg.map(r => r.total), [12]);
  assert.equal(saves.length, 1);
  assert.equal(saves[0].nat, 2);
  assert.match(notes(g).join('\n'), /Clerk fails \(2 vs DC 15\): 14 thunder\. \[heavy, margin 13: \+2 damage\]/);
  assert.match(notes(g).join('\n'), /Clerk falls\./);
  assert.deepEqual(rebuild(g.log, g.initial), g.state);
});

test('Shatter: a damaged ally caster makes a concentration save', () => {
  const { g, d } = fight({
    party: [{ cid: 'bard', pos: [1, 1] }, { cid: 'pal', pos: [4, 2] }],
    foes: [{ monster: 'goblin_warrior', pos: [4, 1], name: 'Clerk' }],
  });
  tx(g, () => g.set(['chars', 'pal', 'conc'], { spell: 'bless', rounds: 10 }));
  const palHp = g.state.chars.pal.hp.cur;
  // 3d8 = 12; Pal fails Shatter CON (face 1) and takes 14; concentration DC = max(10, floor(14/2)) = 10
  // Pal CON +2, concentration face 1 → total 3, fail, Bless drops. Clerk then fails its own save.
  castShatter(g, d, [4, 4, 4, 1, 1, 2]);
  assert.ok(g.state.chars.pal.hp.cur < palHp);
  const ns = notes(g).join('\n');
  assert.match(ns, /Pal is caught in the Shatter\./);
  assert.match(ns, /Pal loses concentration on bless \(CON /);
  assert.equal(g.state.chars.pal.conc, null);
  const conc = rolls(g).filter(r => /Pal save CON save vs DC 10 \(concentration\)/.test(r.why));
  assert.equal(conc.length, 1);
  assert.equal(conc[0].nat, 1);
  assert.deepEqual(rebuild(g.log, g.initial), g.state);
});

test('Shatter: a summoned Otherworldly Steed inside the radius takes damage and saves', () => {
  const { g, d } = fight({
    party: [{ cid: 'bard', pos: [1, 1] }, { cid: 'pal', pos: [1, 6] }],
    foes: [{ monster: 'goblin_warrior', pos: [4, 1], name: 'Clerk' }],
  });
  tx(g, () => { const r = castSpell(g, {}, C(g, 'pal'), 'find_steed', 2, [C(g, 'pal')]); assert.equal(r.ok, true, r.why); });
  const steed = Object.values(g.state.encounter.combatants).find(c => c.steed);
  assert.ok(steed);
  tx(g, () => g.set(['encounter', 'combatants', steed.uid, 'pos'], [4, 2]));
  const hp0 = C(g, steed.uid).hp.cur;
  // 3d8 = 12; steed CON +2, face 1 fails; Clerk face 2 fails
  castShatter(g, d, [4, 4, 4, 1, 2]);
  assert.ok(C(g, steed.uid).hp.cur < hp0, 'the steed is a creature in the sphere');
  assert.ok(notes(g).some(l => l === `${steed.name} is caught in the Shatter.`));
  assert.equal(rolls(g).filter(r => new RegExp(`${steed.name} save CON save vs DC .* \\(Shatter\\)`).test(r.why)).length, 1);
  assert.deepEqual(rebuild(g.log, g.initial), g.state);
});
