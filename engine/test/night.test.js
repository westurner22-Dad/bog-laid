// Phase 3 loop tests: cutoff, early resolve, absentee stance, seed hash, battle resume across nights, narration validator.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import * as F from '../src/forge.js';
import { Game, actions as A } from '../src/index.js';
import * as N from '../src/night.js';
import { partyDrafts } from './fixtures.js';
import { NIGHTS, night } from '../../app/content/arc1.js';

function table() { const g = new Game({}); const players = partyDrafts().map(h => { A.addCharacter(g, F.toSpec(h.draft)); const cid = g.state.party.order.at(-1); return { pid: h.pid, name: g.state.chars[cid].name, cid }; }); return { g, players }; }
const N1 = { p1: { locked: true, kind: 'move', moveId: 'sigil', say: 'Is that a second coin?' }, p2: { locked: true, kind: 'move', moveId: 'haggle' }, p3: { locked: true, kind: 'free', text: 'I examine the bill for math errors' } };
const N2 = { p1: { locked: true, kind: 'move', moveId: 'mags' }, p2: { locked: true, kind: 'move', moveId: 'shelf' }, p3: { locked: true, kind: 'move', moveId: 'board' }, p4: { locked: true, kind: 'move', moveId: 'stranger' } };
const N3 = { p1: { locked: true, orders: { thisRound: { move: 'hold', action: { do: 'cast', spell: 'sacred_flame', target: 'boss' } } } }, p2: { locked: true, orders: { thisRound: { move: [3, 7], action: { do: 'attack', target: 'boss' } } } }, p3: { locked: true, orders: { thisRound: { move: 'hold', action: { do: 'cast', spell: 'fire_bolt', target: 'weakest' } } } } };
function play(g, players, n, acts, stances = {}) { const sc = night(n); const seed = 'test-seed-' + n; N.openNight(g, sc, { seed, dateISO: `2026-11-${10 + n}` }); return N.resolveNight(g, sc, N.planNight(sc, acts, players, stances), { seed }); }

test('cutoff is 9:00 PM Pacific on the night\u2019s date, DST-aware', () => {
  assert.equal(new Date(N.cutoffMs('2026-11-10')).toISOString(), '2026-11-11T05:00:00.000Z'); // PST (UTC-8)
  assert.equal(new Date(N.cutoffMs('2026-07-04')).toISOString(), '2026-07-05T04:00:00.000Z'); // PDT (UTC-7)
  assert.equal(new Date(N.cutoffMs('2026-03-08')).toISOString(), '2026-03-09T04:00:00.000Z'); // DST starts that morning
  assert.equal(new Date(N.cutoffMs('2026-11-01')).toISOString(), '2026-11-02T05:00:00.000Z'); // DST ends that morning
  assert.equal(N.fmtLA(N.cutoffMs('2026-11-10')), 'Tue 9:00 PM PT');
  const scene = { status: 'open', cutoffMs: N.cutoffMs('2026-11-10') };
  assert.ok(N.canAct(scene, scene.cutoffMs - 1)); assert.ok(!N.canAct(scene, scene.cutoffMs)); assert.ok(!N.canAct({ ...scene, status: 'resolved' }, 0));
});
test('table status: waiting / thinking / locked, early resolve when all four are in, resolve at cutoff otherwise', () => {
  const players = ['p1', 'p2', 'p3', 'p4'].map(pid => ({ pid, name: pid })); const scene = { status: 'open', cutoffMs: N.cutoffMs('2026-11-10') }; const before = scene.cutoffMs - 3600e3;
  let s = N.tableStatus(scene, { p1: { locked: true }, p2: { locked: false, text: 'hmm' } }, players, before);
  assert.deepEqual(s.rows.map(r => r.state), ['locked', 'thinking', 'waiting', 'waiting']); assert.equal(s.canResolve, false); assert.equal(s.msLeft, 3600e3); assert.ok(s.open);
  s = N.tableStatus(scene, { p1: { locked: true } }, players, scene.cutoffMs); assert.ok(s.canResolve && !s.early && s.pastCutoff && !s.open);
  s = N.tableStatus(scene, Object.fromEntries(players.map(p => [p.pid, { locked: true }])), players, before); assert.ok(s.allIn && s.early && s.canResolve);
  s = N.tableStatus({ ...scene, status: 'resolved' }, {}, players, scene.cutoffMs + 1); assert.equal(s.canResolve, false);
});
test('Reforge lock: free until the first adventure starts', () => {
  assert.equal(N.heroesLocked({}), false); assert.equal(N.heroesLocked({ adventureStarted: false }), false); assert.equal(N.heroesLocked({ adventureStarted: true }), true);
});
test('free text maps to a suggested check; unknown text leaves it to the GM', () => {
  assert.equal(N.mapFreeText('I flex at the goose. Menacingly.').skill, 'intimidation');
  assert.equal(N.mapFreeText('I sneak behind the bar').skill, 'stealth'); assert.equal(N.mapFreeText('pick the lock on the cash box').skill, 'sleight_of_hand');
  assert.equal(N.mapFreeText('I examine the ledger').skill, 'investigation'); assert.equal(N.mapFreeText('I order a sandwich').skill, null);
});
test('planner keywords use word boundaries and do not fire on freight, concentration, catchy, or narrative force', () => {
  assert.equal(N.mapFreeText('slip along the stacked freight crates').skill, null);
  assert.equal(N.mapFreeText('keep concentration').skill, null);
  assert.notEqual(N.mapFreeText('keep concentration on the spell').skill, 'animal_handling');
  assert.equal(N.mapFreeText('a catchy street ballad').skill, null);
  assert.equal(N.mapFreeText('force the smugglers to come to you').skill, null);
  assert.equal(N.mapFreeText('force open the warehouse door').skill, 'athletics');
  assert.equal(N.mapFreeText('calm the rat in the crate').skill, 'animal_handling');
  assert.equal(N.mapCombatWriteIn('True strike ranged on nearest').do, 'cast');
  assert.equal(N.mapCombatWriteIn('True strike ranged on nearest').spell, 'true_strike');
  assert.equal(N.mapCombatWriteIn('True strike ranged on nearest').ranged, true);
});
test('scene night: absentee follows safely with no roll; every check shows word before and DC after; seed hash verifies', () => {
  const { g, players } = table(); const r = play(g, players, 1, N1);
  const pip = r.entries.find(e => e.pid === 'p4'); assert.equal(pip.kind, 'absent'); assert.equal(pip.check, undefined);
  for (const e of r.entries.filter(x => x.kind !== 'absent')) { assert.ok(e.check, e.name); assert.equal(e.check.word, A.difficultyWord(e.check.dc)); assert.equal(e.check.total, e.check.parts.reduce((s, p) => s + p.v, 0) + e.check.nat); }
  assert.equal(r.entries.find(e => e.pid === 'p3').check.skill, 'investigation');
  assert.ok(N.verifyCommit(r.seed, r.commit)); assert.equal(g.state.nights['1'].revealed, r.seed);
  // the same seed + the same actions replay to the same dice
  const t2 = table(); const r2 = play(t2.g, t2.players, 1, N1); assert.deepEqual(r2.entries.map(e => e.check?.nat), r.entries.map(e => e.check?.nat));
});
test('resolving with any seed other than the published one is refused', () => {
  const { g, players } = table(); const sc = night(1); N.openNight(g, sc, { seed: 'real', dateISO: '2026-11-11' });
  assert.throws(() => N.resolveNight(g, sc, N.planNight(sc, N1, players), { seed: 'swapped' }), /does not match/);
});
test('sheet changes come from the engine (XP, coin, inspiration, items) and are listed per hero', () => {
  const { g, players } = table(); const c0 = Object.fromEntries(Object.entries(g.state.chars).map(([k, c]) => [k, c.coin])); const r = play(g, players, 1, N1);
  for (const ch of r.sheetChanges.filter(x => x.what === 'Coin')) { const c = g.state.chars[ch.cid]; assert.notEqual(c.coin, c0[ch.cid]); }
  const r2 = play(g, players, 2, N2); assert.ok(r2.battle?.started, 'night 2 ends with the requisition squad bursting in'); assert.equal(g.state.encounter.status, 'active');
  assert.ok(r2.sheetChanges.length >= 1);
});
test('absentee in battle fights on preset stance (Cautious by default)', () => {
  const { g, players } = table(); play(g, players, 1, N1); play(g, players, 2, N2);
  const r3 = play(g, players, 3, N3); assert.ok(r3.battle.lines.some(l => /^Pip Underfoot \(Cautious stance\)/.test(l)), 'default stance is Cautious');
  const t = table(); play(t.g, t.players, 1, N1); play(t.g, t.players, 2, N2); const r = play(t.g, t.players, 3, N3, { p4: 'aggressive' });
  assert.ok(r.battle.lines.some(l => /^Pip Underfoot \(Aggressive stance\)/.test(l)), 'a preset stance is honored');
});
test('battle orders run one round, may stop on a new enemy, save exactly and resume the next night', () => {
  const { g, players } = table(); play(g, players, 1, N1); play(g, players, 2, N2); const r3 = play(g, players, 3, N3);
  assert.ok(r3.battle.unfinished); assert.ok(['awaiting_orders', 'paused'].includes(r3.battle.status)); assert.ok(r3.battle.round <= 2);
  if (r3.battle.stop) assert.ok(['new_enemy', 'ally_down', 'round_limit'].includes(r3.battle.stop.reason));
  // save to JSON (what the GM tool writes), reload, continue: identical to continuing in memory
  const saved = JSON.parse(JSON.stringify(N.saveGame(g))); const g2 = N.loadGame(saved); assert.deepEqual(g2.state, g.state); assert.deepEqual(g2.dice.toJSON(), g.dice.toJSON());
  const N4 = { p1: { locked: true, orders: { thisRound: { move: 'hold', action: { do: 'cast', spell: 'sacred_flame', target: 'nearest' } } } }, p2: { locked: true, orders: { thisRound: { move: 'hold', action: { do: 'attack', target: 'nearest' } } } }, p3: { locked: true, orders: {} }, p4: { locked: true, orders: { stance: 'aggressive' } } };
  const a = play(g, players, 4, N4); const b = play(g2, players, 4, N4);
  assert.deepEqual(a.battle.lines, b.battle.lines); assert.deepEqual(g.state, g2.state); assert.ok(a.battle.round >= r3.battle.round);
});
test('narration validator: color is fine, contradictions are errors', () => {
  // On this seed Thorga's haggle totals 14, which now meets Medium (14). Leave that one check
  // at the old Medium (15) so the validator still has a success and a failure to contradict.
  const { g, players } = table(); const sc = night(1); const seed = 'test-seed-1';
  N.openNight(g, sc, { seed, dateISO: '2026-11-11' });
  const plan = N.planNight(sc, N1, players);
  const haggle = plan.entries.find(e => e.moveId === 'haggle'); if (haggle?.check) haggle.check.dc = 15;
  const r = N.resolveNight(g, sc, plan, { seed }); r.party = N.partyFacts(g);
  const won = r.entries.find(e => e.check?.ok), lost = r.entries.find(e => e.check && !e.check.ok); assert.ok(won && lost, 'seeded night has a success and a failure');
  const fn = e => N.shortName(e.name);
  const good = r.entries.map(e => e.kind === 'absent' ? `${fn(e)} snores on the altar.` : e.check.ok ? `${fn(e)} pulls it off.` : `${fn(e)} fails, loudly.`).join(' ');
  assert.deepEqual(N.validateNarration(good, r).errors, []);
  let v = N.validateNarration(`${fn(lost)} succeeds brilliantly. ${fn(won)} pulls it off.`, r); assert.ok(!v.ok); assert.match(v.errors[0], /FAILED/);
  v = N.validateNarration(`${fn(won)} fails miserably.`, r); assert.ok(v.errors.some(e => /SUCCEEDED/.test(e)));
  v = N.validateNarration(`${fn(won)} pulls it off and loots 900 gp.`, r); assert.ok(v.errors.some(e => /900 gp/.test(e)));
  v = N.validateNarration(`Then ${fn(won)} dies.`, r); assert.ok(v.errors.some(e => /alive/.test(e)));
  v = N.validateNarration(`${fn(won)} pulls it off.`, r); assert.ok(v.warnings.some(w => /isn't mentioned/.test(w)));
});
test('narration validator: an unfinished battle cannot be narrated as over, and a standing foe cannot fall', () => {
  const { g, players } = table(); play(g, players, 1, N1); play(g, players, 2, N2); const r = play(g, players, 3, N3); r.party = N.partyFacts(g);
  const up = r.battle.combatants.find(c => c.kind !== 'pc' && c.hp > 0);
  assert.ok(N.validateNarration('The brawl is over. Victory!', r).errors.some(e => /still going/.test(e)));
  assert.ok(N.validateNarration(`${up.name} falls.`, r).errors.some(e => /still standing/.test(e)));
});
test('Arc 1 opening content is well formed (SRD checks, known effects, battle data)', () => {
  assert.ok(NIGHTS.length >= 3); for (const sc of NIGHTS) { assert.ok(sc.title && sc.bg && sc.prose.length); for (const m of sc.moves) { assert.ok([9, 14, 19].includes(m.check.dc), m.id + " dc " + m.check.dc); assert.ok(A.difficultyWord(m.check.dc)); assert.ok(m.success.text && m.failure.text); } }
  assert.ok(night(2).after.startBattle.foes.length >= 3); assert.ok(night(3).battle);
  assert.ok(NIGHTS.some(sc => sc.moves.some(m => m.success.effects.some(e => e.flag === 'relic_hook')))); assert.ok(NIGHTS.some(sc => sc.moves.some(m => m.success.effects.some(e => e.flag === 'spy_hook'))));
});
