// The guild-board day scene (Night 60 pattern, same as Night 55): the Guildhall Bazaar is open, the board lists the remaining jobs,
// and nothing is chosen, started, awarded or fought until the table picks and the GM opens that job's prep night.
import test from 'node:test'; import assert from 'node:assert/strict';
import { GUILD_BOARD_DAY_SCENE as S, GUILD_BOARD_SCENES, BOARD_SCENES, currentMissions, startedSideCount, atGuildShop, SIDE_QUEST_CAP } from '../content/missions.js';

const done = { flags: { urn_recovered: true, grain_wagons_done: true }, quests: { spy: { status: 'done' }, grain_wagons: { status: 'done' } } };

test('the board day opens the capital shop and starts nothing', () => {
  assert.equal(S.shop, 'capital'); assert.ok(atGuildShop(S)); assert.equal(S.id, 'a2_board_day');
  assert.ok(!S.battle); assert.ok(!S.after.startBattle); assert.deepEqual(S.after.effects, []); assert.ok(!S.quest);
  assert.ok(!BOARD_SCENES.some(x => x.id === S.id), 'it is not a quest scene'); assert.ok(GUILD_BOARD_SCENES.includes(S));
  assert.doesNotMatch(S.next, /melt|hold-marks|day-book|bazaar cellar/i, 'the scene does not pick a job for the table');
});

test('after the Grain Wagons the board lists the four remaining battle jobs, and no side quest is active', () => {
  const m = currentMissions(done, S);
  assert.equal(m.showBoard, true); assert.equal(m.startedCount, 0); assert.equal(m.atCap, false); assert.equal(m.cap, SIDE_QUEST_CAP);
  assert.deepEqual(m.available.filter(q => q.battle).map(q => q.id).sort(), ['cellar_rats', 'day_book', 'hold_marks', 'melt_day']);
  assert.ok(!m.available.some(q => q.id === 'grain_wagons'), 'the finished job is not offered again');
  assert.equal(startedSideCount(done), 0);
  assert.equal(done.quests.grain_wagons.status, 'done', 'quest-done state is untouched');
});

test('after False Hold-Marks the board lists the three remaining battle jobs (Night 67 board day)', () => {
  const st = { flags: { urn_recovered: true, grain_wagons_done: true, hold_marks_done: true }, quests: { spy: { status: 'done' }, grain_wagons: { status: 'done' }, hold_marks: { status: 'done' } } };
  const m = currentMissions(st, S);
  assert.deepEqual(m.available.filter(q => q.battle).map(q => q.id).sort(), ['cellar_rats', 'day_book', 'melt_day']);
  assert.equal(m.startedCount, 0); assert.match(S.prose[0], /^Previously:/); assert.match(S.prose.join(' '), /Three battle jobs are left/);
});
