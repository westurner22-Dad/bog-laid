// Decorative G.O.R.L.O.C.K. Mk. IV token: visual only, gated on the existing story flag, never a combatant.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mapHtml, initStripHtml } from '../content/battle-sprites.js';
import {
  GORLOCK_MK4_FLAG, GORLOCK_MK4_NAME, GORLOCK_MK4_IDLE, GORLOCK_MK4_ART, GORLOCK_MK4_CUTIN,
  gorlockMk4Joined, shouldShowGorlockMk4, idleStatus, placeGorlockMk4, gorlockMk4DecorHtml,
} from '../content/gorlock-mk4.js';
import { validatePrelock } from '../prelock.js';

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = join(here, '..');

const view = (over = {}) => ({
  round: 1,
  map: { w: 8, h: 6, terrain: { '0,0': 'wall', '7,5': 'wall' } },
  hazards: [{ id: 'brazier', label: 'Tip Brazier', pos: [2, 2], used: false }],
  combatants: [
    { uid: 'hero-p1', cid: 'hero-p1', name: 'Biggus Dickus', kind: 'pc', side: 'party', pos: [1, 2], hp: 28, max: 28 },
    { uid: 'hero-p2', cid: 'hero-p2', name: 'Yäest of Nutrient', kind: 'pc', side: 'party', pos: [1, 3], hp: 21, max: 21 },
    { uid: 'brask', name: 'Sergeant Brask', kind: 'npc', side: 'foe', pos: [6, 3], hp: 20, max: 20, boss: true },
  ],
  order: ['hero-p1', 'hero-p2', 'brask'],
  turn: 0,
  ...over,
});

const flaggedGame = { state: { story: { flags: { [GORLOCK_MK4_FLAG]: true } } } };
const bareGame = { state: { story: { flags: {} } } };

function renderBattle(v, { game = bareGame, battle = true, tipOpen = false } = {}) {
  const show = shouldShowGorlockMk4({ battle, game });
  const decor = gorlockMk4DecorHtml(v, { show, round: v.round || 1, tipOpen });
  return { html: mapHtml(v, { decorHtml: decor.token }) + (decor.card || ''), decor, show };
}

test('hidden without the gorlock_mk4_joined flag', () => {
  assert.equal(gorlockMk4Joined(bareGame), false);
  assert.equal(shouldShowGorlockMk4({ battle: true, game: bareGame }), false);
  const { html, show } = renderBattle(view());
  assert.equal(show, false);
  assert.doesNotMatch(html, /gorlock-mk4/);
  assert.doesNotMatch(html, /Mk\. IV/);
  assert.doesNotMatch(html, /G\.O\.R\.L\.O\.C\.K/);
});

test('shown with the flag on a battle map, using the Gorlock cut-in still', () => {
  assert.equal(shouldShowGorlockMk4({ battle: true, game: flaggedGame }), true);
  assert.equal(shouldShowGorlockMk4({ battle: false, game: flaggedGame }), false);
  const v = view();
  const { html, decor } = renderBattle(v, { game: flaggedGame, tipOpen: true });
  assert.ok(decor.place);
  assert.match(html, /class="tok gorlock-mk4"/);
  assert.match(html, /Mk\. IV/);
  assert.match(html, /assets\/sprites\/pc\/gorlock-mk4\.webp/);
  assert.equal(GORLOCK_MK4_ART, 'assets/sprites/pc/gorlock-mk4.webp');
  assert.equal(GORLOCK_MK4_CUTIN, 'assets/cutins/gorlock/dash_guard.webp');
  assert.ok(existsSync(join(appRoot, GORLOCK_MK4_ART)));
  assert.ok(existsSync(join(appRoot, GORLOCK_MK4_CUTIN)));
  assert.match(html, /data-t="gorlockmk4"/);
  assert.match(html, new RegExp(`left:${decor.place.x * 44 + 3}px;top:${decor.place.y * 44 + 3}px`));
  assert.match(html, /gorlock-mk4-card/);
  assert.match(html, /G\.O\.R\.L\.O\.C\.K\. Mk\. IV/);
  assert.match(html, /Still calculating optimal first step/);
});

test('flag on a story night still hides him; campaign.flags is read-only fallback', () => {
  assert.equal(shouldShowGorlockMk4({ battle: false, game: flaggedGame }), false);
  assert.equal(shouldShowGorlockMk4({ battle: true, campaign: { flags: { [GORLOCK_MK4_FLAG]: true } } }), true);
  const story = renderBattle(view(), { game: flaggedGame, battle: false });
  assert.doesNotMatch(story.html, /gorlock-mk4/);
});

test('placement is deterministic, near the party, and never overlaps heroes, foes, hazards, or walls', () => {
  const v = view();
  const a = placeGorlockMk4(v);
  const b = placeGorlockMk4(structuredClone(v));
  assert.deepEqual(a, b);
  assert.equal(a.edge, false);
  const taken = new Set([
    ...v.combatants.map(c => `${c.pos[0]},${c.pos[1]}`),
    ...v.hazards.map(h => `${h.pos[0]},${h.pos[1]}`),
    '0,0', '7,5',
  ]);
  assert.equal(taken.has(`${a.x},${a.y}`), false);
  assert.ok(a.x <= 2, 'stands on the party side');
  const moved = view({ combatants: v.combatants.map(c => c.uid === 'hero-p1' ? { ...c, pos: [a.x, a.y] } : c) });
  const next = placeGorlockMk4(moved);
  assert.notDeepEqual([next.x, next.y], [a.x, a.y]);
});

test('packed boards park him on the party-side edge; missing maps skip quietly', () => {
  const packed = {
    map: { w: 2, h: 2, terrain: {} },
    combatants: [
      { uid: 'hero-p1', cid: 'hero-p1', kind: 'pc', side: 'party', pos: [0, 0], hp: 10, max: 10 },
      { uid: 'hero-p2', cid: 'hero-p2', kind: 'pc', side: 'party', pos: [0, 1], hp: 10, max: 10 },
      { uid: 'f1', kind: 'npc', side: 'foe', pos: [1, 0], hp: 5, max: 5 },
      { uid: 'f2', kind: 'npc', side: 'foe', pos: [1, 1], hp: 5, max: 5 },
    ],
  };
  const edge = placeGorlockMk4(packed);
  assert.equal(edge.edge, true);
  assert.equal(edge.x, 0);
  assert.equal(placeGorlockMk4({}), null);
  assert.equal(placeGorlockMk4({ map: { w: 0, h: 0 } }), null);
});

test('never appears in combatant, initiative, or target lists, and prelock still sees the real fight', () => {
  const v = view();
  const before = structuredClone(v);
  const { html } = renderBattle(v, { game: flaggedGame });
  assert.deepEqual(v, before);
  assert.equal(v.combatants.length, 3);
  assert.ok(!v.combatants.some(c => /GORLOCK|Mk\. IV/i.test(c.name || '') || c.uid === 'gorlock-mk4'));
  const init = initStripHtml(v);
  assert.doesNotMatch(init, /Mk\. IV|gorlock-mk4|G\.O\.R\.L\.O\.C\.K/);
  assert.match(html, /gorlock-mk4/);
  const check = validatePrelock({
    hero: { id: 'hero-p1', inventory: [] },
    sheet: { cls: 'paladin', attacks: [{ uid: 'w1', weapon: 'longsword', name: 'Longsword', melee: true, reach: 5, slot: 'main' }], resources: {} },
    battleView: v, cid: 'hero-p1',
    orders: { thisRound: { move: 'hold', action: { do: 'attack', target: 'brask', weapon: 'longsword' } } },
  });
  assert.equal(check.ok, true);
  assert.ok(!JSON.stringify(check).includes('Mk. IV'));
});

test('idle status rotates each round and stays on the published lines', () => {
  assert.equal(idleStatus(1), GORLOCK_MK4_IDLE[0]);
  assert.equal(idleStatus(2), GORLOCK_MK4_IDLE[1]);
  assert.equal(idleStatus(3), GORLOCK_MK4_IDLE[2]);
  assert.equal(idleStatus(4), GORLOCK_MK4_IDLE[3]);
  assert.equal(idleStatus(5), GORLOCK_MK4_IDLE[0]);
  const r2 = renderBattle(view({ round: 2 }), { game: flaggedGame, tipOpen: true });
  assert.match(r2.html, /Buffering/);
});

test('decorative module and table click path never write the database', () => {
  const decor = readFileSync(join(appRoot, 'content/gorlock-mk4.js'), 'utf8');
  const table = readFileSync(join(appRoot, 'table.js'), 'utf8');
  const sprites = readFileSync(join(appRoot, 'content/battle-sprites.js'), 'utf8');
  for (const src of [decor, sprites]) {
    assert.doesNotMatch(src, /fetch\(|RtdbRest|Bog5Store|putAction|store\.(p|set|put)/);
  }
  assert.match(table, /if \(t === 'gorlockmk4'\) \{ T\.gorlockTip = !T\.gorlockTip; render\(\); return; \}/);
  assert.doesNotMatch(table, /gorlockmk4[\s\S]{0,80}store\./);
  assert.match(table, /shouldShowGorlockMk4/);
  assert.equal(GORLOCK_MK4_NAME, 'G.O.R.L.O.C.K. Mk. IV');
});
