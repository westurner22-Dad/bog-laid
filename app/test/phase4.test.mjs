// Phase 4 app-side tests: side-quest content plays through the engine and pays out; quest gating; issue log
// validation and status flow; P3-3 wording.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import * as F from '../../engine/src/forge.js'; import { Game, actions as A } from '../../engine/src/index.js';
import * as N from '../../engine/src/night.js'; import * as SH from '../../engine/src/shop.js'; import { SKILLS } from '../../engine/src/rules/origins.js';
import { partyDrafts } from '../../engine/test/fixtures.js';
import { SCENES, QUESTS, questBoard, sceneById, DYLAN_DEFEAT } from '../content/sidequests.js'; import { NIGHTS, night } from '../content/arc1.js';
import * as I from '../issues.js';
const table = () => { const g = new Game({}); const players = partyDrafts().map(h => { A.addCharacter(g, F.toSpec(h.draft)); const cid = g.state.party.order.at(-1); return { pid: h.pid, name: g.state.chars[cid].name, cid }; }); return { g, players }; };
const play = (g, players, sc, n, moveIds) => { const s = { ...sc, n }; N.openNight(g, s, { seed: 'q' + n, dateISO: '2026-11-2' + n });
  const acts = Object.fromEntries(players.map((p, i) => [p.pid, { locked: true, kind: 'move', moveId: moveIds[i % moveIds.length] }])); return N.resolveNight(g, s, N.planNight(s, acts, players), { seed: 'q' + n, now: 0 }); };

test('side-quest scenes are valid content: SRD skills, DCs on the scale, three scenes per quest with a boss fight, King Elon offstage', () => {
  for (const q of Object.values(QUESTS)) { assert.equal(q.scenes.length, 3); for (const id of q.scenes) assert.ok(sceneById(id), id);
    const boss = sceneById(q.scenes[2]); assert.ok(boss.battle, q.id + ' ends in a boss scene');
    const start = sceneById(q.scenes[1]).after.startBattle; assert.ok(start.foes.some(f => f.boss), q.id + ' startBattle has a boss'); }
  const dylan = sceneById('q_spy_2').after.startBattle.foes.find(f => f.boss);
  assert.equal(dylan.name, 'Dylan Stewart, Director of Subversion');
  assert.match(dylan.defeatText, /poops himself/);
  assert.equal(dylan.defeatText, DYLAN_DEFEAT);
  assert.ok(sceneById('q_spy_3').prose.join(' ').includes('GM must include'));
  for (const sc of SCENES) { assert.ok(['temple', 'tavern', 'city', 'forest', 'underground'].includes(sc.bg), sc.id);
    for (const m of sc.moves) { assert.ok(SKILLS[m.check.skill], `${sc.id}/${m.id} ${m.check.skill}`); assert.ok([9, 14, 19].includes(m.check.dc), `${sc.id}/${m.id} DC`); }
    const txt = JSON.stringify(sc); assert.ok(!/King Elon (says|said|arrives|appears)/.test(txt)); assert.ok(!/soros/i.test(txt)); }
});
test('quest board: locked until the hook is found, then available → started → done', () => {
  assert.deepEqual(questBoard({}).map(q => q.status), ['locked', 'locked']);
  const b = questBoard({ flags: { spy_seen: true } }); assert.equal(b.find(q => q.id === 'spy').status, 'available'); assert.equal(b.find(q => q.id === 'spy').nextScene, 'q_spy_1');
  assert.equal(questBoard({ flags: { relic_hook: true }, quests: { relic: { status: 'started' } } })[0].nextScene, 'q_relic_2');
  assert.equal(questBoard({ flags: { relic_hook: true, relic_showdown: true }, quests: { relic: { status: 'started' } } })[0].nextScene, 'q_relic_3');
  assert.equal(questBoard({ flags: { spy_seen: true, spy_showdown: true }, quests: { spy: { status: 'started' } } }).find(q => q.id === 'spy').nextScene, 'q_spy_3');
});
test('the relic quest pays out: quest done, 150 XP each, 50 gp each, a hoard and the cloak to divide; short rest', () => {
  const { g, players } = table(); const c0 = players.map(p => ({ xp: g.state.chars[p.cid].xp, coin: g.state.chars[p.cid].coin }));
  play(g, players, sceneById('q_relic_1'), 5, ['ledger', 'pray', 'supplies']); assert.equal(g.state.story.quests.relic.status, 'started');
  const r2 = play(g, players, sceneById('q_relic_2'), 6, ['lock', 'count', 'search']);
  assert.equal(g.state.story.quests.relic.status, 'started'); assert.ok(g.state.story.flags.relic_found && g.state.story.flags.relic_showdown);
  assert.ok(g.state.encounter, 'the Counting Thing starts after the vault'); assert.equal(r2.battle?.started, true);
  for (const c of Object.values(g.state.encounter.combatants)) if (c.side === 'foe') c.hp.cur = 0;
  const r = play(g, players, sceneById('q_relic_3'), 7, ['lock', 'count', 'search']);
  assert.equal(g.state.story.quests.relic.status, 'done'); assert.ok(g.state.story.flags.temple_favor);
  players.forEach((p, i) => { assert.ok(g.state.chars[p.cid].xp - c0[i].xp >= 150); });
  assert.ok(r.loot.some(l => /vault/.test(l.why) && l.coin > 0)); assert.ok(g.state.loot.pending.some(x => x.inst.id === 'cloak_of_protection' && x.inst.unid)); assert.equal(r.rest.kind, 'short');
  assert.ok(r.after.some(x => /quest complete/.test(x.what)));
});
test('the spy quest pays a bounty and unlocks 10% off at the capital\u2019s guild stalls; its first scene has the Bazaar', () => {
  const { g, players } = table(); const full = SH.priceOf(g.state, 'capital', 'chain_mail').unit; const p2 = players[1].cid;
  g.event('t', {}, () => g.set(['chars', p2, 'coin'], 20000));
  const s1 = { ...sceneById('q_spy_1'), n: 5 }; N.openNight(g, s1, { seed: 's5', dateISO: '2026-11-25' });
  const acts = { p1: { locked: true, kind: 'move', moveId: 'tail' }, p2: { locked: true, kind: 'move', moveId: 'ask', cart: [{ op: 'buy', key: 'potion_of_healing' }] } };
  const r1 = N.resolveNight(g, s1, N.planNight(s1, acts, players), { seed: 's5', now: 0 }); assert.ok(r1.entries.find(e => e.cid === p2).cart[0].ok, 'bought at the Bazaar');
  const c0 = g.state.chars[p2].coin; play(g, players, sceneById('q_spy_2'), 6, ['press', 'drawer', 'steward']);
  assert.equal(g.state.story.quests.spy.status, 'started'); assert.ok(g.state.encounter, 'Dylan Stewart arrives after the office');
  for (const c of Object.values(g.state.encounter.combatants)) if (c.side === 'foe') c.hp.cur = 0;
  play(g, players, sceneById('q_spy_3'), 7, ['press', 'drawer', 'steward']);
  assert.equal(g.state.story.quests.spy.status, 'done'); assert.ok(g.state.chars[p2].coin - c0 >= 7500);
  assert.equal(SH.priceOf(g.state, 'capital', 'chain_mail').unit, Math.round(full * 0.9)); assert.ok(g.state.loot.pending.some(x => x.inst.id === 'sending_stones'));
});
test('P3-3: night 2 is worded as a bar brawl; the first real battle is promised for the Border March', () => {
  assert.match(night(2).next, /bar brawl/i); assert.match(night(3).prose.join(' '), /bar brawl/i); assert.match(night(4).next, /Border March, where the first real battle/);
  assert.equal(night(2).after.startBattle.kind, 'brawl'); assert.ok(!/first battle/i.test(JSON.stringify(NIGHTS.slice(0, 4)).replace(/first real battle/g, '')));
});
test('issue log: validation, ids, attached context, option rules (2–3, one recommended, reasons), decided status', () => {
  assert.throws(() => I.newIssue({ by: 'p2', cat: 'vibes', text: 'x' }), /category/); assert.throws(() => I.newIssue({ by: 'p2', cat: 'bug', text: 'no' }), /happened/);
  const i = I.newIssue({ by: 'p2', cat: 'ui', text: 'Shop button is small', ctx: { screen: 'gear' }, now: 1000, rand: () => 0.5 }); assert.equal(i.status, 'filed'); assert.equal(typeof i.ctx, 'string'); assert.match(i.id, /^i/);
  for (const c of Object.keys(I.CATS)) { const o = I.templateOptions({ cat: c }); assert.deepEqual(I.checkOptions(o), [], c); }
  assert.ok(I.checkOptions([{ key: 'A', text: 'Do it', why: 'because', rec: true }]).length); assert.ok(I.checkOptions([{ key: 'A', text: 'Do it', why: 'because', rec: true }, { key: 'B', text: 'Or that', why: 'reason', rec: true }]).length);
  const stored = { ...i, status: 'options', options: JSON.stringify(I.templateOptions(i)) }; const v = I.readIssue(stored); assert.ok(Array.isArray(v.options)); assert.ok(I.canDecide(v, 'p1', { host: 'p1' })); assert.ok(!I.canDecide(v, 'p2', { host: 'p1' }));
  assert.equal(I.readIssue({ ...stored, decision: { pick: 'B', by: 'p1', at: 2 } }).status, 'decided'); assert.equal(I.readIssue({ ...stored, decision: { pick: 'reject', by: 'p1', at: 2 } }).status, 'rejected');
  assert.ok(!I.canBuild(v)); assert.ok(I.canBuild({ status: 'decided', decision: { pick: 'A' } })); assert.ok(!I.canBuild({ status: 'decided', decision: { pick: 'reject' } }));
});
