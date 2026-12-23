import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { spriteFor, foeLabel, isPc, mapHtml, tokenHtml, FALLBACK_SPRITE, PC_SPRITES, FOE_SPRITES, woundTier, zoneOverlayHtml } from '../content/battle-sprites.js';

const here = dirname(fileURLToPath(import.meta.url));
const taps = JSON.parse(readFileSync(join(here, 'fixtures/battle-taps-n4.json'), 'utf8'));
const dylan = JSON.parse(readFileSync(join(here, 'fixtures/battle-dylan-n12.json'), 'utf8'));

test('the four party members map to their own sprites by cid and by name', () => {
  assert.equal(spriteFor({ kind: 'pc', cid: 'hero-p1', name: 'Biggus Dickus' }).id, 'biggus');
  // L.A.I.D.: hero-p2 is Yäest (Wes, Dec 20 2026: "You can switch the table avatar."); Gorlock still maps by name.
  assert.equal(spriteFor({ kind: 'pc', cid: 'hero-p2', name: 'Yäest of Nutrient' }).id, 'yaest');
  assert.equal(spriteFor({ kind: 'pc', cid: 'hero-p2' }).id, 'yaest');
  assert.equal(spriteFor({ kind: 'pc', cid: 'hero-p2', name: 'Gorlock the Queerslayer' }).id, 'gorlock');
  assert.equal(spriteFor({ kind: 'pc', cid: 'hero-p3', name: 'Boobington' }).id, 'boobington');
  assert.equal(spriteFor({ kind: 'pc', name: 'Yäest of Nutrient' }).id, 'yaest');
  assert.equal(spriteFor({ kind: 'pc', cid: 'hero-p1' }).src, 'assets/sprites/pc/biggus.webp');
  assert.equal(Object.keys(PC_SPRITES).length, 5); // three seats + hero-p4 + Gorlock by name
});

test('unknown heroes get no party sprite (old bust token can still be used)', () => {
  assert.equal(spriteFor({ kind: 'pc', cid: 'hero-p9', name: 'Edgington' }), null);
  const html = tokenHtml({ kind: 'pc', cid: 'hero-p9', name: 'Edgington', pos: [0, 0], hp: 10, max: 10 }, { left: 3, top: 3, pcFallback: '<span class="av"></span>' });
  assert.match(html, /class="av"/);
  assert.doesNotMatch(html, /assets\/sprites\/pc\//);
});

test('foes map by uid, name, or type, with a silhouette fallback', () => {
  assert.equal(spriteFor({ kind: 'npc', uid: 'dylan', name: 'Dylan Stewart, Director of Subversion' }).id, 'dylan');
  assert.equal(spriteFor({ kind: 'npc', type: 'bandit_captain', name: 'Someone Else' }).id, 'dylan');
  assert.equal(spriteFor({ kind: 'npc', uid: 'guard2', name: 'Office Guard 2' }).id, 'guard');
  assert.equal(spriteFor({ kind: 'npc', type: 'guard', name: 'Watchman' }).id, 'guard');
  assert.equal(spriteFor({ kind: 'npc', name: 'Stamp Clerk 3' }).id, 'clerk');
  assert.equal(spriteFor({ kind: 'npc', uid: 'sgt', name: 'Requisition Sergeant', boss: true }).id, 'sergeant');
  assert.equal(spriteFor({ kind: 'npc', type: 'tough', name: 'Toll Sergeant' }).id, 'sergeant');
  assert.equal(spriteFor({ kind: 'npc', name: 'Committee Rider 1' }).id, 'rider');
  assert.equal(spriteFor({ kind: 'npc', name: 'The Counting Thing', uid: 'counting' }).id, 'armor');
  assert.equal(spriteFor({ kind: 'npc', type: 'animated_flying_sword', name: 'Counting Blade 1' }).id, 'sword');
  assert.equal(spriteFor({ kind: 'npc', name: 'Mysterious Stranger', uid: 'x1' }).id, 'fallback');
  assert.equal(spriteFor({ kind: 'npc', name: 'Mysterious Stranger' }).src, FALLBACK_SPRITE.src);
  assert.ok(FOE_SPRITES.every(f => f.src && (f.types?.length || f.uids?.length || f.nameRe)));
});

test('foeLabel is unchanged: initials plus number, boss uses last initial', () => {
  assert.equal(foeLabel({ name: 'Office Guard 2' }), 'OG2');
  assert.equal(foeLabel({ name: 'Stamp Clerk 1' }), 'SC1');
  assert.equal(foeLabel({ name: 'Dylan Stewart, Director of Subversion', boss: true }), 'S');
  assert.equal(foeLabel({ name: 'Requisition Sergeant', boss: true }), 'S');
});

test('Night 4 bar brawl (pre-Night-20) still renders, with tokens at the same square positions', () => {
  const html = mapHtml(taps, { clickable: true });
  assert.match(html, /class="map"/);
  assert.match(html, /grid-template-columns:repeat\(8,44px\)/);
  // every combatant keeps pos * 44 + 3
  for (const c of taps.combatants) {
    const left = c.pos[0] * 44 + 3, top = c.pos[1] * 44 + 3;
    assert.match(html, new RegExp(`left:${left}px;top:${top}px`));
  }
  assert.match(html, /assets\/sprites\/pc\/biggus\.webp/);
  assert.match(html, /assets\/sprites\/foe\/sergeant\.webp/);
  assert.match(html, /assets\/sprites\/foe\/clerk\.webp/);
  assert.match(html, /data-t="cell"/); // clicks still sit on squares
  assert.match(html, /tok-lbl/);
  // a clerk at 2/11 (18%) is on its last legs and gets the w4 ring class
  const clerk3 = taps.combatants.find(c => c.uid === 'clerk3');
  assert.equal(woundTier(clerk3.hp, clerk3.max).cls, 'w4');
  assert.match(html, /tok sprite foe w4/);
  assert.doesNotMatch(html, /\bbl\b/);
});

test('Night 12 Dylan fight still renders: down tokens, selection, destination, and a 10-ft-era map size', () => {
  const html = mapHtml(dylan, { dest: [4, 4], paused: 'Saved' });
  assert.match(html, /assets\/sprites\/foe\/dylan\.webp/);
  assert.match(html, /assets\/sprites\/foe\/guard\.webp/);
  assert.match(html, /class="dest"/);
  assert.match(html, /left:179px;top:179px/); // dest 4,4
  assert.match(html, /Saved/);
  // hero-p2 is at 0 hp: greyed sprite, not omitted
  const gor = dylan.combatants.find(c => c.cid === 'hero-p2');
  assert.equal(gor.hp, 0);
  assert.match(html, /yaest\.webp/); // L.A.I.D. hero-p2 is Yäest
  assert.match(html, /tok sprite pc down/);
  // down guards still show a sprite plus an X
  assert.match(html, /tok-x/);
  // clickable off: no cell handlers
  assert.doesNotMatch(html, /data-t="cell"/);
});

test('isPc treats both side=pc and the published side=party shape', () => {
  assert.equal(isPc({ kind: 'pc', side: 'party' }), true);
  assert.equal(isPc({ kind: 'pc', side: 'pc' }), true);
  assert.equal(isPc({ kind: 'npc', side: 'foe' }), false);
});

test('the map is wrapped so it can be fitted to the screen and panned; columns past J are labelled', () => {
  const view = { map: { w: 12, h: 9, terrain: {} }, combatants: [{ uid: 'f1', side: 'foe', kind: 'npc', name: 'Boss', pos: [11, 4], hp: 10, max: 10, boss: true }] };
  const html = mapHtml(view, { clickable: true });
  assert.match(html, /class="mapfit" data-mw="528" data-mh="396"/);
  assert.match(html, /class="mapscale"><div class="map" style="grid-template-columns:repeat\(12,44px\)/);
  assert.match(html, /left:487px;top:179px/); // the boss at column L keeps pos * 44 + 3: the grid is scaled as a whole, never re-laid out
  for (const col of 'KL') assert.ok(html.includes(`<i>${col}</i>`), `column ${col} label`);
  assert.ok(!html.includes('undefined'));
  assert.match(html, /data-t="mapzoom"/);
  assert.equal((html.match(/data-t="cell"/g) || []).length, 108);
});

test('lingering zones tint every square inside the radius without covering token positions', () => {
  const view = { map: { w: 8, h: 6, terrain: {} }, squareFt: 10, zones: [{ spell: 'stinking_cloud', label: 'Stinking Cloud', origin: [3, 2], radiusFt: 20, color: '#c9b44a', squareFt: 10 }], combatants: [{ uid: 'f1', side: 'foe', kind: 'npc', name: 'Ogre', pos: [3, 2], hp: 10, max: 10 }] };
  const html = mapHtml(view);
  assert.match(html, /class="zone"/);
  assert.match(html, /Stinking Cloud/);
  assert.match(html, /left:132px;top:88px/); // origin 3,2 at 44px
  const overlay = zoneOverlayHtml(view);
  // 20 ft on 10-ft squares: Chebyshev 0..2 → 5x5 = 25 squares, clipped by the 8x6 map
  assert.equal((overlay.match(/class="zone"/g) || []).length, 25);
  assert.match(html, /left:135px;top:91px/); // token still at pos * 44 + 3
});

test('wound tiers use clean boundaries: full unhurt, >=75% light, >=50% wounded, >=25% bloodied, >0 last legs, 0 down', () => {
  const t = (hp, max) => { const w = woundTier(hp, max); return `${w.label}|${w.cls}|${w.color}`; };
  assert.equal(t(100, 100), 'unhurt||');
  assert.equal(t(99, 100), 'light wounds|w1|#f2d13b');
  assert.equal(t(75, 100), 'light wounds|w1|#f2d13b');
  assert.equal(t(74, 100), 'wounded|w2|#f08a24');
  assert.equal(t(50, 100), 'wounded|w2|#f08a24');
  assert.equal(t(49, 100), 'bloodied|w3|#e35d4f');
  assert.equal(t(25, 100), 'bloodied|w3|#e35d4f');
  assert.equal(t(24, 100), 'last legs|w4|#f0306a');
  assert.equal(t(1, 100), 'last legs|w4|#f0306a');
  assert.equal(t(0, 100), 'down||');
  assert.equal(t(undefined, 30), 'unhurt||');
  // heroes and foes both get the tier class on their token
  assert.match(tokenHtml({ kind: 'pc', cid: 'hero-p1', name: 'Biggus Dickus', hp: 30, max: 36 }, { left: 0, top: 0 }), /tok sprite pc w1/);
  assert.match(tokenHtml({ kind: 'pc', cid: 'hero-p1', name: 'Biggus Dickus', hp: 20, max: 36 }, { left: 0, top: 0, isMe: true }), /tok sprite pc me w2/);
  assert.match(tokenHtml({ kind: 'npc', side: 'foe', name: 'Stamp Clerk 1', hp: 8, max: 22 }, { left: 0, top: 0 }), /tok sprite foe w3/);
  assert.doesNotMatch(tokenHtml({ kind: 'npc', side: 'foe', name: 'Stamp Clerk 1', hp: 22, max: 22 }, { left: 0, top: 0 }), / w\d/);
  assert.doesNotMatch(tokenHtml({ kind: 'npc', side: 'foe', name: 'Stamp Clerk 1', hp: 0, max: 22 }, { left: 0, top: 0 }), / w\d/);
});
