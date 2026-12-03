// Guild battle jobs (Nov 28 2026): five board quests with a prep night and a fight, +50% battle XP from Night 55, and the
// low-level enchanted gear table. Content and rules only: no save-structure change.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { startEncounter, resolveBattle } from '../../engine/src/index.js';
import { party } from '../../engine/test/helpers.js';
import { BOARD_QUESTS, BOARD_SCENES, BATTLE_JOBS, BATTLE_JOB_BOARD_ROLLS, BATTLE_JOB_ROUNDS, battleXpEach, currentMissions, startedSideCount, SIDE_QUEST_CAP } from '../content/missions.js';
import { BATTLE_XP_BOOST_NIGHT, battleXpBoostOn } from '../../engine/src/combat.js';
import { BOARD_TABLE } from '../../engine/src/loot.js';
import { itemDef } from '../../engine/src/rules/items.js';
import SRD from '../../engine/srd/data/srd.js';

const JOBS = ['melt_day', 'hold_marks', 'day_book', 'cellar_rats', 'grain_wagons'];
const CIDS = ['biggus', 'cumbeard', 'edgington', 'skynflute'];
const guild = { place: 'Teslandia \u00b7 the guild hall', title: 'The Guild Hall', shop: 'capital' };

test('five battle jobs are on the capital board, each with a prep night then a fight', () => {
  const battle = BOARD_QUESTS.filter(q => q.battle);
  assert.deepEqual(battle.map(q => q.id), JOBS);
  for (const q of battle) {
    assert.match(q.place, /Teslandia/);
    assert.equal(q.scenes.length, 1 + BATTLE_JOB_ROUNDS);
    for (const id of q.scenes) assert.ok(BOARD_SCENES.some(s => s.id === id), id);
    const prep = BOARD_SCENES.find(s => s.id === q.scenes[0]);
    assert.equal(prep.battle, undefined, 'prep night is a skill night');
    assert.equal(prep.moves.length, 3);
    assert.ok(prep.after.startBattle.foes.length >= 3);
    assert.equal(prep.after.startBattle.loot.board, BATTLE_JOB_BOARD_ROLLS);
    assert.ok(!prep.after.startBattle.foes.some(f => f.boss), 'board fights are not boss fights (no boss reel)');
    assert.equal(prep.after.effects[0].quest.status, 'started');
    for (const id of q.scenes.slice(1)) {
      const sc = BOARD_SCENES.find(s => s.id === id);
      assert.equal(sc.battle, true); assert.deepEqual(sc.moves, []);
      const done = sc.after.victory.effects.find(e => e.quest);
      assert.equal(done.quest.id, q.id); assert.equal(done.quest.status, 'done');
      assert.ok(sc.after.victory.effects.some(e => e.coin === q.bountyCp && e.who === 'party'));
    }
  }
});

test('all five are available together at the capital board, none anywhere else, and the cap of two active still holds', () => {
  const m = currentMissions({ quests: { spy: { status: 'done' } }, flags: {} }, guild);
  for (const id of JOBS) assert.ok(m.available.some(q => q.id === id && q.battle), id + ' is available');
  assert.equal(m.cap, SIDE_QUEST_CAP);
  const two = { quests: { melt_day: { status: 'started' }, cellar_rats: { status: 'started' } }, flags: {} };
  assert.equal(startedSideCount(two), 2);
  assert.equal(currentMissions(two, guild).atCap, true);
  assert.equal(currentMissions({ flags: {} }, { place: 'Thimbleby \u00b7 the Pump Stall', shop: 'thimbleby' }).available.length, 0);
});

test('each job XP matches the SRD XP of its foes, and the advertised reward is the boosted per-hero share', () => {
  for (const id of JOBS) {
    const j = BATTLE_JOBS[id]; const sum = j.fight.foes.reduce((a, f) => a + SRD.monsters[f.monster].xp, 0) + (j.fight.script || []).flatMap(s => s.add || []).reduce((a, f) => a + SRD.monsters[f.monster].xp, 0);
    assert.equal(sum, j.xp, id);
    assert.match(BOARD_QUESTS.find(q => q.id === id).reward, new RegExp(`${battleXpEach(j.xp)} XP each`));
  }
});

const POS = [{ cid: 'biggus', pos: PARTY_POS(0) }, { cid: 'cumbeard', pos: PARTY_POS(1) }, { cid: 'edgington', pos: PARTY_POS(2) }, { cid: 'skynflute', pos: PARTY_POS(3) }];
function PARTY_POS(i) { return [[2, 3], [2, 4], [2, 5], [1, 4]][i]; }
function fight(id, seed, night) {
  const j = BATTLE_JOBS[id]; const g = party(seed); g.state.meta.night = night;
  startEncounter(g, { name: j.fight.name, map: j.fight.map, party: POS, foes: j.fight.foes, script: j.fight.script || [], location: j.fight.place });
  const xp0 = g.state.chars.biggus.xp; let calls = 0;
  for (let i = 0; i < 10; i++) { calls++; const orders = {}; for (const c of CIDS) orders[c] = { thisRound: { action: { do: 'attack', target: 'nearest' } }, standing: [], preset: 'none' };
    resolveBattle(g, orders, { maxRounds: 1 }); if (['victory', 'defeat'].includes(g.state.encounter.status)) break; }
  return { g, status: g.state.encounter.status, calls, gained: g.state.chars.biggus.xp - xp0, each: g.state.encounter.xpAwarded };
}

test('sim: every board fight is winnable for the party and short (about 2 to 4 rounds)', () => {
  for (const id of JOBS) {
    let wins = 0, rounds = 0; const N = 12;
    for (let i = 0; i < N; i++) { const r = fight(id, `bj-${id}-${i}`, 56); if (r.status === 'victory') wins++; rounds += r.calls; }
    assert.ok(wins >= 10, `${id}: won ${wins}/${N}`);
    assert.ok(rounds / N <= 4.5, `${id}: avg rounds ${rounds / N}`);
  }
});

test('battle XP: Night 55 on pays +50%; Night 54 and earlier (and an unset night) pay the plain total', () => {
  assert.equal(BATTLE_XP_BOOST_NIGHT, 55);
  const j = BATTLE_JOBS.melt_day;
  for (const night of [0, 20, 52, 54]) { const r = fight('melt_day', 'xp-old-' + night, night); assert.equal(r.status, 'victory'); assert.equal(r.each, Math.floor(j.xp / 4), `night ${night}`); }
  for (const night of [55, 56, 60]) { const r = fight('melt_day', 'xp-new-' + night, night); assert.equal(r.status, 'victory'); assert.equal(r.each, battleXpEach(j.xp), `night ${night}`); assert.equal(r.gained, r.each); }
  assert.equal(battleXpBoostOn({ state: { meta: { night: 54 } } }), false);
  assert.equal(battleXpBoostOn({ state: { meta: { night: 55 } } }), true);
});

test('the gear table is common and uncommon only, nothing above Cloak of Protection tier, and sums to d100', () => {
  assert.equal(BOARD_TABLE.at(-1)[0], 100);
  for (let i = 1; i < BOARD_TABLE.length; i++) assert.ok(BOARD_TABLE[i][0] > BOARD_TABLE[i - 1][0]);
  for (const [, k] of BOARD_TABLE) {
    if (k === 'scroll:*' || /\+/.test(k)) continue;
    const d = itemDef({ id: k }); assert.ok(['common', 'uncommon'].includes(d.rarity), k);
  }
  assert.ok(BOARD_TABLE.some(([, k]) => k === 'cloak_of_protection'));
  assert.ok(BOARD_TABLE.some(([, k]) => k === 'weapon+1'));
});

test('night flow: prep night starts the fight, rounds play out, the win closes the quest, pays the bounty and the +50% XP, and rolls the gear table', async () => {
  const F = await import('../../engine/src/forge.js'); const { Game, actions: A } = await import('../../engine/src/index.js');
  const N = await import('../../engine/src/night.js'); const { partyDrafts } = await import('../../engine/test/fixtures.js');
  const g = new Game({}); const players = partyDrafts().map(h => { A.addCharacter(g, F.toSpec(h.draft)); const cid = g.state.party.order.at(-1); return { pid: h.pid, name: g.state.chars[cid].name, cid }; });
  const q = BOARD_QUESTS.find(x => x.id === 'hold_marks'); const j = BATTLE_JOBS.hold_marks;
  const sceneOf = (id, n) => ({ ...BOARD_SCENES.find(s => s.id === id), n });
  const open = (sc, seed) => N.openNight(g, sc, { seed, dateISO: '2026-12-01' });
  let n = 56; const prep = sceneOf(q.scenes[0], n); open(prep, 'bj-e2e-' + n);
  const r0 = N.resolveNight(g, prep, N.planNight(prep, { p1: { locked: true, kind: 'move', moveId: 'hand' } }, players), { seed: 'bj-e2e-' + n });
  assert.equal(r0.battle.started, true); assert.equal(g.state.story.quests.hold_marks.status, 'started');
  assert.deepEqual(g.state.encounter.loot, { board: BATTLE_JOB_BOARD_ROLLS });
  const xp0 = Object.fromEntries(players.map(p => [p.cid, g.state.chars[p.cid].xp])); const coin0 = Object.fromEntries(players.map(p => [p.cid, g.state.chars[p.cid].coin]));
  let last = null;
  for (let r = 1; r <= BATTLE_JOB_ROUNDS; r++) {
    n++; const sc = sceneOf(q.scenes[r], n); open(sc, 'bj-e2e-' + n);
    const acts = Object.fromEntries(players.map(p => [p.pid, { locked: true, kind: 'orders', orders: { thisRound: { action: { do: 'attack', target: 'nearest' } } } }]));
    last = N.resolveNight(g, sc, N.planNight(sc, acts, players), { seed: 'bj-e2e-' + n });
    if (last.battle.cleared === 'victory') break;
  }
  assert.equal(last.battle.cleared, 'victory', 'the fight ends inside the scenes provided');
  assert.equal(g.state.story.quests.hold_marks.status, 'done'); assert.ok(g.state.story.flags.hold_marks_done);
  for (const p of players) {
    assert.equal(g.state.chars[p.cid].xp - xp0[p.cid], battleXpEach(j.xp, players.length) + 0, 'boosted XP each (quest fight XP only)');
    assert.equal(g.state.chars[p.cid].coin - coin0[p.cid] >= j.bountyCp, true, 'bounty paid');
  }
  const names = (g.state.loot.pending || []).map(x => x.from); assert.ok(names.length >= BATTLE_JOB_BOARD_ROLLS, 'gear rolls arrived as pending loot');
});

test('rolling the gear table: stated odds, valid item shapes, magic arrives unidentified, and {board:n} hands out n items', async () => {
  const L = await import('../../engine/src/loot.js'); const { isMagic } = await import('../../engine/src/rules/items.js'); const { makeItem } = await import('../../engine/src/character.js');
  const g = party('odds'); const N = 6000; const seen = {}; let unid = 0;
  g.event('rolls', {}, () => { for (let i = 0; i < N; i++) { const it = L.rollBoardItem(g); const k = it.plus ? `${it.id}+${it.plus}` : it.scroll ? 'scroll' : it.id; seen[k] = (seen[k] || 0) + 1; const d = itemDef(it); assert.ok(d, k); makeItem(it);
      if (it.unid) unid++; assert.ok(!isMagic(d) || it.unid || d.kind === 'scroll', k + ' arrives unidentified'); assert.ok(!d.rarity || ['common', 'uncommon'].includes(d.rarity), k + ' is not above uncommon');
      if (it.plus) assert.equal(it.plus, 1); } });
  let lo = 0; for (const [max, key] of BOARD_TABLE) { const want = (max - lo) / 100; lo = max; const k = key === 'weapon+1' ? null : key === 'shield+1' ? 'shield+1' : key === 'scroll:*' ? 'scroll' : key;
    const got = k === null ? Object.entries(seen).filter(([x]) => /\+1$/.test(x) && x !== 'shield+1').reduce((a, [, v]) => a + v, 0) / N : (seen[k] || 0) / N; assert.ok(Math.abs(got - want) < 0.03, `${key}: ${got.toFixed(3)} vs ${want}`); }
  assert.ok(unid > 0);
  const { Game } = await import('../../engine/src/index.js');
  const spec = L.rollLoot(g, { board: 3 }); assert.equal(spec.items.length, 3);
});
