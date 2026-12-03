// Quest-completion XP (Wes, Dec 1 2026): +100 XP to each hero when a guild-board battle job is finished, from Night 67 only.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { QUEST_XP_NIGHT, GUILD_QUEST_XP, rebuild } from '../src/index.js';
import { applyEffect } from '../src/night.js';
import { BOARD_SCENES, BATTLE_JOBS } from '../../app/content/missions.js';
import { party } from './helpers.js';

const complete = (night, scene) => { const g = party('qx' + night); g.begin('t'); g.set(['meta', 'night'], night); g.end();
  const xp0 = Object.fromEntries(Object.entries(g.state.chars).map(([k, c]) => [k, c.xp])); const out = [];
  g.event('story_init', {}, () => g.set(['story'], { flags: {}, adventure: 'a1' }));
  const coin0 = g.state.chars.biggus.coin; for (const ef of scene.after.victory.effects) applyEffect(g, 'biggus', ef, out);
  return { g, out, coin: g.state.chars.biggus.coin - coin0, gain: Object.fromEntries(Object.entries(g.state.chars).map(([k, c]) => [k, c.xp - xp0[k]])) };
};
const ids = ['melt_day', 'hold_marks', 'day_book', 'cellar_rats', 'grain_wagons'];

test('the constants: +100 XP each from Night 67', () => { assert.equal(QUEST_XP_NIGHT, 67); assert.equal(GUILD_QUEST_XP, 100); });

test('finishing a guild-board battle job pays +100 XP to every hero on Night 67 and later, on top of the quest, flag and bounty', () => {
  for (const id of ids) { const scene = BOARD_SCENES.find(s => s.id === `q_board_${id}_f2`);
    for (const night of [67, 68, 90]) { const { g, gain, out, coin } = complete(night, scene);
      assert.deepEqual(Object.values(gain), [100, 100, 100, 100], `${id} night ${night}`);
      assert.equal(g.state.story.quests[id].status, 'done'); assert.ok(g.state.story.flags[id + '_done'], 'the quest and flag still apply');
      assert.ok(out.some(o => /\+100 XP each/.test(o.what))); assert.equal(coin, BATTLE_JOBS[id].bountyCp, 'the bounty still pays'); } }
});

test('before Night 67 nothing changes: no quest XP, and the rest of the pay-out is untouched (False Hold-Marks stays as played)', () => {
  const scene = BOARD_SCENES.find(s => s.id === 'q_board_hold_marks_f5');
  for (const night of [55, 66]) { const { g, gain, out } = complete(night, scene);
    assert.deepEqual(Object.values(gain), [0, 0, 0, 0], `night ${night}`); assert.ok(!out.some(o => /XP/.test(o.what)));
    assert.equal(g.state.story.quests.hold_marks.status, 'done'); assert.ok(g.state.story.flags.hold_marks_done); }
});

test('every board battle job carries the gated effect on every round scene, and the XP effect only pays from the gate', () => {
  for (const id of ids) for (let r = 1; r <= 6; r++) { const sc = BOARD_SCENES.find(s => s.id === `q_board_${id}_f${r}`); const x = sc.after.victory.effects.filter(e => e.xp);
    assert.equal(x.length, 1); assert.deepEqual([x[0].xp, x[0].who, x[0].fromNight], [100, 'party', 67]); }
  assert.ok(BATTLE_JOBS.hold_marks.xp > 0);
});

test('replay: a Night 67 quest-completion XP award rebuilds to the same state', () => {
  const scene = BOARD_SCENES.find(s => s.id === 'q_board_melt_day_f1'); const { g } = complete(67, scene);
  assert.equal(JSON.stringify(rebuild(g.log, g.initial)), JSON.stringify(g.state));
});
