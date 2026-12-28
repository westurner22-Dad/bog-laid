import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  heroSlug, resolveCutin, compilePlayback, finisherBeats, hasFinisher, playbackControlsHtml,
  manifestAssetFiles, collectBeatAssetUrls, listedAssetPath, CUTIN_ASSET_ROOT,
  normalizeActionKey, slotForAction,
  recapNarrationOf, splitRecapCaptions, distributeCaptions, captionHoldMs, canAutoPlayBattleRecap,
  recapOutcomeLabel, TIMING, buildSlideshowSlides, slideshowNavHtml, slideshowNextLabel,
  selectRecapBeats, packCaptions, RECAP_SLIDE_MIN, RECAP_SLIDE_MAX,
} from '../playback.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const manifest = JSON.parse(readFileSync(join(root, 'assets/cutins/manifest.json'), 'utf8'));

const partyBattle = (over = {}) => ({
  name: 'Wet Whistle scrap',
  round: 1,
  status: 'awaiting_orders',
  combatants: [
    { uid: 'hero-p1', cid: 'hero-p1', name: 'Biggus Dickus', kind: 'pc', side: 'party', hp: 22, max: 28 },
    { uid: 'hero-p2', cid: 'hero-p2', name: 'Yäest of Nutrient', kind: 'pc', side: 'party', hp: 18, max: 21 },
    { uid: 'hero-p3', cid: 'hero-p3', name: 'Boobington', kind: 'pc', side: 'party', hp: 20, max: 26 },
    { uid: 'hero-p4', cid: 'hero-p4', name: 'Gorlock the Queerslayer', kind: 'pc', side: 'party', hp: 24, max: 28 },
    { uid: 'f1', name: 'Sergeant Brask', kind: 'npc', side: 'foe', hp: 8, max: 22 },
  ],
  lines: [],
  ...over,
});

test('hero slug mapping works for L.A.I.D. and BoG V names, independent of seat id', () => {
  assert.equal(heroSlug('Biggus Dickus'), 'biggus');
  assert.equal(heroSlug('Biggus'), 'biggus');
  assert.equal(heroSlug('Boobington'), 'boobington');
  assert.equal(heroSlug('Gorlock'), 'gorlock');
  assert.equal(heroSlug('Gorlock the Queerslayer'), 'gorlock');
  assert.equal(heroSlug('G.O.R.L.O.C.K. Mk. IV'), 'gorlock');
  assert.equal(heroSlug('Yäest of Nutrient'), 'yaest');
  assert.equal(heroSlug('Yaest of Nutrient'), 'yaest');
  assert.equal(heroSlug('Yaest'), 'yaest');
  assert.equal(heroSlug('Edgington'), null);
  assert.equal(heroSlug('hero-p2'), null);
});

test('asset resolution prefers listed clips, then signature still, then the matching still, else null', () => {
  const melee = resolveCutin(manifest, 'Biggus Dickus', 'melee_primary');
  assert.equal(melee.kind, 'still');
  assert.equal(melee.src, 'assets/cutins/biggus/melee_primary.webp');

  const highlightNoClip = resolveCutin(manifest, 'Biggus Dickus', 'signature_crit_finisher', { highlight: true, clipSlot: 'signature_crit_finisher' });
  assert.equal(highlightNoClip.kind, 'still');
  assert.equal(highlightNoClip.src, 'assets/cutins/biggus/signature_crit_finisher.webp');

  const yaestHi = resolveCutin(manifest, 'Yäest of Nutrient', 'signature_lute_drop', { highlight: true, clipSlot: 'signature_lute_drop' });
  assert.equal(yaestHi.src, 'assets/cutins/yaest/signature_lute_drop.webp');

  const withClip = {
    heroes: {
      biggus: {
        stills: { ...manifest.heroes.biggus.stills },
        clips: { signature_crit_finisher: 'signature_crit_finisher.mp4' },
      },
    },
  };
  const clip = resolveCutin(withClip, 'biggus', 'signature_crit_finisher', { highlight: true, clipSlot: 'signature_crit_finisher' });
  assert.equal(clip.kind, 'clip');
  assert.equal(clip.src, 'assets/cutins/biggus/signature_crit_finisher.mp4');
  assert.equal(clip.poster, 'assets/cutins/biggus/signature_crit_finisher.webp');

  const missing = resolveCutin(manifest, 'Edgington', 'melee_primary');
  assert.equal(missing.kind, 'badge');
  assert.equal(missing.src, null);

  assert.equal(listedAssetPath(manifest, 'biggus', 'not-in-manifest.webp'), null);
  assert.equal(listedAssetPath(manifest, 'nobody', 'melee_primary.webp'), null);
});

test('every file path referenced by the real cut-in manifest exists on disk', () => {
  const files = manifestAssetFiles(manifest);
  assert.equal(files.filter(f => f.kind === 'still').length, 32);
  assert.equal(manifest.version, 2);
  for (const row of files) {
    const disk = join(root, 'assets/cutins', row.slug, row.file);
    assert.ok(existsSync(disk), disk);
  }
  assert.deepEqual(Object.keys(manifest.heroes).sort(), ['biggus', 'boobington', 'gorlock', 'yaest']);
  for (const hero of Object.values(manifest.heroes)) assert.deepEqual(hero.clips, {});
});

test('compile melee, spell/ranged, speech bubble, enemy HP drop, crit/signature, and hero KO', () => {
  const result = {
    entries: [
      { name: 'Biggus Dickus', say: 'For Waukeen and the tab!' },
      { name: 'Yäest of Nutrient', say: 'Hear this chorus!' },
    ],
    battle: partyBattle({
      lines: [
        'Biggus Dickus (this round): hold position; attack → Sergeant Brask',
        'Biggus Dickus → Sergeant Brask (Longsword of Massive Girth): d20 20 +6 = 26 vs AC 15 — CRITICAL HIT! 12 slashing + 18 radiant (Divine Smite).',
        'Sergeant Brask → Biggus Dickus (Mace): d20 18 +5 = 23 vs AC 19 — hit. 11 bludgeoning.',
        'Yäest of Nutrient casts Vicious Mockery.',
        'Yäest of Nutrient → Sergeant Brask (Vicious Mockery): d20 16 +5 = 21 vs AC 15 — hit. 6 psychic.',
        'Boobington → Sergeant Brask (Fire Bolt): d20 14 +5 = 19 vs AC 15 — hit. 7 fire.',
        'Gorlock the Queerslayer → Sergeant Brask (Club): d20 4 +5 = 9 vs AC 15 — miss.',
        'Ogre 1 → Yäest of Nutrient (Greatclub): d20 19 +6 = 25 vs AC 13 — CRITICAL HIT! 22 bludgeoning.',
        'Yäest of Nutrient drops to 0 HP and is dying!',
      ],
    }),
  };
  const compiled = compilePlayback(result, manifest);
  const kinds = compiled.beats.map(b => b.kind);
  assert.ok(kinds.includes('highlight'), kinds.join(','));
  assert.ok(compiled.beats.some(b => b.signature === 'Divine Smite' && b.stamp === 'DIVINE SMITE!'));
  assert.ok(compiled.beats.some(b => b.say === 'For Waukeen and the tab!'));
  assert.ok(compiled.beats.some(b => b.kind === 'hero_spell' && b.actor === 'Yäest of Nutrient' && b.say === 'Hear this chorus!'));
  assert.ok(compiled.beats.some(b => b.kind === 'hero_spell' && b.actor === 'Boobington' && b.slot === 'spell_ranged'));
  assert.ok(compiled.beats.some(b => b.kind === 'hero_attack' && b.actor.startsWith('Gorlock')));
  const hit = compiled.beats.find(b => b.kind === 'hero_hit' && b.actor === 'Biggus Dickus');
  assert.ok(hit);
  assert.equal(hit.damage, 11);
  assert.equal(hit.asset.src, 'assets/cutins/biggus/taking_hit.webp');
  const drop = compiled.beats.find(b => b.kind === 'enemy_impact' && b.damage === 12 + 18);
  assert.ok(drop);
  assert.ok(drop.hpBefore > drop.hpAfter);
  const ko = compiled.beats.find(b => b.kind === 'hero_ko');
  assert.ok(ko);
  assert.equal(ko.asset.src, 'assets/cutins/yaest/knocked_out.webp');
  assert.equal(ko.stamp, 'KO!');
  for (const url of collectBeatAssetUrls(compiled.beats)) {
    if (url.startsWith(CUTIN_ASSET_ROOT)) {
      const rel = url.slice(CUTIN_ASSET_ROOT.length + 1);
      const [slug, file] = rel.split('/');
      assert.ok(listedAssetPath(manifest, slug, file), url);
    }
  }
});

test('unknown heroes compile to badge beats with no cut-in URL', () => {
  const compiled = compilePlayback({
    battle: {
      combatants: [
        { uid: 'hero-p9', name: 'Edgington', kind: 'pc', side: 'party', hp: 12, max: 16 },
        { uid: 'f1', name: 'Goblin', kind: 'npc', side: 'foe', hp: 4, max: 7 },
      ],
      lines: ['Edgington → Goblin (Fire Bolt): d20 15 +5 = 20 vs AC 12 — hit. 5 fire.'],
    },
  }, manifest);
  const beat = compiled.beats.find(b => b.actor === 'Edgington');
  assert.equal(beat.kind, 'badge');
  assert.equal(beat.asset.src, null);
  assert.ok(!collectBeatAssetUrls(compiled.beats).some(u => String(u).includes('/cutins/edgington')));
});

test('mop-up modes compile solo MVP, party pile-on, and comedic surrender', () => {
  const base = partyBattle({
    status: 'victory',
    combatants: [
      { uid: 'hero-p1', cid: 'hero-p1', name: 'Biggus Dickus', kind: 'pc', side: 'party', hp: 22, max: 28 },
      { uid: 'hero-p2', cid: 'hero-p2', name: 'Yäest of Nutrient', kind: 'pc', side: 'party', hp: 18, max: 21 },
      { uid: 'f1', name: 'Grey-Sash Thug', kind: 'npc', side: 'foe', hp: 0, max: 16 },
    ],
    lines: ['Biggus Dickus takes the Dodge action.'],
  });

  const solo = compilePlayback({
    battle: {
      ...base,
      mopUp: { mode: 'solo_mvp', label: 'Finisher', foeUid: 'f1', foeName: 'Grey-Sash Thug', foeHpBefore: 3, foeMaxHp: 16, mvpUid: 'hero-p1', mvpName: 'Biggus Dickus', participants: ['hero-p1'], summary: 'Biggus Dickus finishes Grey-Sash Thug with a clean mop-up.' },
    },
  }, manifest);
  assert.ok(solo.beats.some(b => b.kind === 'mopup_solo' && b.asset.src === 'assets/cutins/biggus/signature_crit_finisher.webp'));
  assert.ok(solo.beats.some(b => b.kind === 'enemy_impact' && b.stamp === 'KO!' && b.hpAfter === 0));
  assert.equal(hasFinisher({ battle: { ...base, mopUp: solo.mopUp } }, solo), true);
  assert.ok(finisherBeats(solo).some(b => b.kind === 'mopup_solo'));

  const pile = compilePlayback({
    battle: {
      ...base,
      mopUp: { mode: 'party_pile_on', label: 'Pile on!', foeUid: 'f1', foeName: 'Grey-Sash Thug', foeHpBefore: 4, foeMaxHp: 16, mvpUid: 'hero-p1', mvpName: 'Biggus Dickus', participants: ['hero-p1', 'hero-p2'], summary: 'The party piles on Grey-Sash Thug and ends the fight.' },
    },
  }, manifest);
  const pileBeat = pile.beats.find(b => b.kind === 'mopup_pile');
  assert.ok(pileBeat);
  assert.equal(pileBeat.pile.length, 2);
  assert.equal(pileBeat.stamp, 'KO!');
  assert.ok(pile.beats.some(b => b.stamp === 'KO!' && b.kind === 'enemy_impact'));

  const quit = compilePlayback({
    battle: {
      ...base,
      mopUp: { mode: 'comedic_surrender', label: 'I QUIT!', foeUid: 'f1', foeName: 'Grey-Sash Thug', foeHpBefore: 2, foeMaxHp: 16, mvpUid: 'hero-p1', mvpName: 'Biggus Dickus', participants: ['hero-p1'], summary: 'Grey-Sash Thug throws down arms and yells "I QUIT!"' },
    },
  }, manifest);
  const surrender = quit.beats.find(b => b.kind === 'mopup_quit');
  assert.ok(surrender);
  assert.equal(surrender.stamp, 'I QUIT!');
  assert.equal(surrender.flee, true);
});

test('playback controls appear on resolved battles and stay off the initiative splash', () => {
  const html = playbackControlsHtml({ battle: partyBattle({ mopUp: { mode: 'solo_mvp' } }) });
  assert.match(html, /Replay Round/);
  assert.match(html, /Play Finisher/);
  const plain = playbackControlsHtml({ battle: partyBattle() });
  assert.match(plain, /Replay Round/);
  assert.doesNotMatch(plain, /Play Finisher/);
  assert.equal(playbackControlsHtml({ battle: { started: true, lines: [] } }), '');
});

test('compiled beats never point at a cut-in file missing from the manifest', () => {
  const compiled = compilePlayback({
    entries: [{ name: 'Boobington', say: 'Taste lightning!' }],
    battle: partyBattle({
      lines: [
        'Boobington casts Sorcerous Burst.',
        'Boobington → Sergeant Brask (Sorcerous Burst): d20 20 +5 = 25 vs AC 15 — CRITICAL HIT! 14 fire (Sorcerous Burst).',
        'Sergeant Brask falls.',
      ],
    }),
  }, manifest);
  assert.ok(compiled.beats.some(b => b.highlight && /SORCEROUS BURST/.test(b.stamp || '')));
  for (const url of collectBeatAssetUrls(compiled.beats).filter(u => String(u).includes('/cutins/'))) {
    const [, slug, file] = url.match(/cutins\/([^/]+)\/([^/?]+)/) || [];
    assert.ok(listedAssetPath(manifest, slug, file), url);
    assert.ok(existsSync(join(root, 'assets/cutins', slug, file)), url);
  }
});

test('splitRecapCaptions keeps whole sentences instead of comma fragments', () => {
  const text = 'Biggus held the Wet Whistle door. Yäest mocked Sergeant Brask, and the mace missed. The grey sashes left one notice on the wood.';
  const caps = splitRecapCaptions(text);
  assert.equal(caps.length, 3);
  assert.match(caps[0], /Wet Whistle door/);
  assert.match(caps[1], /mocked Sergeant Brask, and the mace missed/);
  assert.match(caps[2], /one notice/);
  const long = 'Yäest of Nutrient lifted a hand, and Starry Wisp burst across the chamber, a pale spark that clung to the ogre hide while the clerk bells kept ringing over the Wet Whistle boards.';
  assert.deepEqual(splitRecapCaptions(long), [long]);
  assert.deepEqual(splitRecapCaptions(''), []);
  assert.equal(recapNarrationOf({ recap: 'Fallback recap line.' }), 'Fallback recap line.');
  assert.equal(recapNarrationOf({ narration: 'Published GM prose.', recap: 'ignored' }), 'Published GM prose.');
});

test('splitRecapCaptions keeps a Previously lead-in on the opening caption', () => {
  const caps = splitRecapCaptions('Previously: Biggus set Shield of Faith on Yäest. The south sash was already down.');
  assert.equal(caps.length, 2);
  assert.match(caps[0], /^Previously: Biggus set Shield of Faith/);
  assert.doesNotMatch(caps[1], /^Previously:/);
});

test('buildSlideshowSlides packs leftover narration onto 4–6 visual slides without dropping text', () => {
  const compiled = compilePlayback({
    entries: [{ name: 'Biggus Dickus', say: 'Hold the door!' }],
    battle: partyBattle({
      lines: [
        'Biggus Dickus → Sergeant Brask (Longsword): d20 18 +6 = 24 vs AC 15 — hit. 8 slashing.',
        'Sergeant Brask → Biggus Dickus (Mace): d20 12 +5 = 17 vs AC 19 — miss.',
        'Yäest of Nutrient casts Starry Wisp.',
        'Yäest of Nutrient → Sergeant Brask (Starry Wisp): d20 16 +5 = 21 vs AC 15 — hit. 6 radiant.',
        'Boobington → Sergeant Brask (Fire Bolt): d20 14 +5 = 19 vs AC 15 — hit. 7 fire.',
        'Gorlock the Queerslayer → Sergeant Brask (Club): d20 18 +5 = 23 vs AC 15 — hit. 5 bludgeoning.',
      ],
    }),
  }, manifest);
  assert.ok(compiled.beats.length >= 6);
  const many = [
    'Biggus cut Brask at the door.',
    'The sergeant swung and missed.',
    'Yäest lit the sergeant with Starry Wisp.',
    'Boobington answered with a fire bolt.',
    'Gorlock cracked the club across a grey sash.',
    'Sawdust hung in the Wet Whistle light.',
    'Someone knocked over a stool.',
    'The notice stayed nailed to the wood.',
  ];
  const extra = buildSlideshowSlides(compiled.beats, many);
  assert.ok(extra.length >= RECAP_SLIDE_MIN && extra.length <= RECAP_SLIDE_MAX, extra.length);
  assert.ok(extra.every(s => !s.holdFrame));
  assert.ok(extra.some(s => s.slug === 'yaest' && String(s.asset?.src || '').includes('/cutins/yaest/')));
  const joined = extra.map(s => s.caption || '').join(' ');
  for (const cap of many) assert.ok(joined.includes(cap), cap);
  assert.ok(extra.some(s => (s.caption || '').split(/(?<=[.!?])\s+/).filter(Boolean).length >= 2));

  const few = buildSlideshowSlides(compiled.beats, many.slice(0, 1));
  assert.ok(few.length <= RECAP_SLIDE_MAX);
  assert.equal(few[0].caption, many[0]);

  const none = buildSlideshowSlides(compiled.beats, []);
  assert.equal(none.length, compiled.beats.length);
  const captionOnly = buildSlideshowSlides([], many.slice(0, 2));
  assert.equal(captionOnly.length, 2);
  assert.equal(captionOnly[0].kind, 'caption_hold');
  assert.equal(captionOnly[1].caption, many[1]);
});

test('slideshow nav labels Back, Next, Summary, and the slide counter', () => {
  const first = slideshowNavHtml({ index: 0, total: 5, recapMode: true });
  assert.match(first, /← Back/);
  assert.match(first, /disabled/);
  assert.match(first, /1 \/ 5/);
  assert.match(first, /Next →/);
  const last = slideshowNavHtml({ index: 4, total: 5, recapMode: true });
  assert.match(last, /5 \/ 5/);
  assert.match(last, /Summary →/);
  assert.doesNotMatch(last, /disabled/);
  assert.equal(slideshowNextLabel(0, 3, true), 'Next →');
  assert.equal(slideshowNextLabel(2, 3, true), 'Summary →');
  assert.equal(slideshowNextLabel(2, 3, false), 'Done →');
});

test('distributeCaptions rotates narration across playback beats and lengthens hold time', () => {
  const compiled = compilePlayback({
    entries: [{ name: 'Biggus Dickus', say: 'Hold the door!' }],
    battle: partyBattle({
      lines: [
        'Biggus Dickus → Sergeant Brask (Longsword): d20 18 +6 = 24 vs AC 15 — hit. 8 slashing.',
        'Sergeant Brask → Biggus Dickus (Mace): d20 12 +5 = 17 vs AC 19 — miss.',
        'Yäest of Nutrient → Sergeant Brask (Vicious Mockery): d20 16 +5 = 21 vs AC 15 — hit. 6 psychic.',
      ],
    }),
  }, manifest);
  assert.ok(compiled.beats.length >= 3);
  const captions = splitRecapCaptions('Biggus cut Brask at the door. The sergeant swung and missed. Yäest mocked the last grey sash.');
  const mapped = distributeCaptions(compiled.beats, captions);
  assert.equal(mapped.length, compiled.beats.length);
  assert.ok(mapped.every(b => b.caption));
  assert.equal(mapped[0].caption, captions[0]);
  assert.ok(mapped.some(b => b.caption === captions[captions.length - 1]));
  assert.ok(mapped[0].durationMs >= TIMING.captionMin);
  assert.ok(captionHoldMs(captions[0], TIMING.standard) >= compiled.beats[0].durationMs);
  const joined = mapped.map(b => b.caption).join(' ');
  for (const cap of captions) assert.ok(joined.includes(cap), cap);
});

test('Yäest gets a yaest cut-in on Starry Wisp, Major Image, Shatter, and Vicious Mockery', () => {
  const compiled = compilePlayback({
    entries: [{ name: 'Yäest of Nutrient', say: 'Hear this chorus!' }],
    battle: partyBattle({
      lines: [
        'Yäest of Nutrient casts Starry Wisp.',
        'Yäest of Nutrient → Sergeant Brask (Starry Wisp): d20 16 +5 = 21 vs AC 15 — hit. 6 radiant. [solid, margin 6: +2 damage]',
        "Sergeant Brask can't benefit from Invisible (Starry Wisp).",
        'Yäest of Nutrient casts Major Image.',
        '(Major Image: GM adjudicates the effect.)',
        'Yäest of Nutrient casts Shatter.',
        'Sergeant Brask fails (8 vs DC 14): 12 thunder. [solid, margin 6: +2 damage]',
        'Yäest of Nutrient casts Vicious Mockery.',
        'Sergeant Brask fails (5 vs DC 13): 4 psychic.',
        'Yäest of Nutrient casts Magic Missile.',
        'Magic Missile dart → Sergeant Brask: 4 force.',
      ],
    }),
  }, manifest);
  const yaest = compiled.beats.filter(b => b.slug === 'yaest' && b.kind === 'hero_spell');
  assert.ok(yaest.length >= 4, compiled.beats.map(b => `${b.kind}:${b.actor}:${b.slot}`).join(' | '));
  assert.ok(yaest.some(b => b.asset.src === 'assets/cutins/yaest/spell_ranged.webp'));
  assert.ok(compiled.beats.some(b => b.slug === 'yaest' && b.asset.src === 'assets/cutins/yaest/signature_lute_drop.webp'));
  assert.ok(compiled.beats.some(b => b.actor === 'Yäest of Nutrient' && b.say === 'Hear this chorus!'));
});

test('every acting hero gets a cut-in on buffs, illusions, and save spells', () => {
  const compiled = compilePlayback({
    battle: partyBattle({
      lines: [
        'Biggus Dickus casts Bless.',
        'Yäest of Nutrient casts Major Image.',
        '(Major Image: GM adjudicates the effect.)',
        'Boobington casts Fog Cloud.',
        'Fog Cloud fills a 20-foot area.',
        'Gorlock the Queerslayer casts Shatter.',
        'Sergeant Brask saves (16 vs DC 13): 0 thunder.',
        'Biggus Dickus → Sergeant Brask (Longsword): d20 18 +6 = 24 vs AC 15 — hit. 8 slashing.',
      ],
    }),
  }, manifest);
  for (const slug of ['biggus', 'yaest', 'boobington', 'gorlock']) {
    const beat = compiled.beats.find(b => b.slug === slug && (b.kind === 'hero_spell' || b.kind === 'hero_attack' || b.kind === 'highlight'));
    assert.ok(beat, slug);
    assert.match(beat.asset.src, new RegExp(`/cutins/${slug}/[a-z0-9_]+\\.webp`));
  }
  const bless = compiled.beats.find(b => b.slug === 'biggus' && b.kind === 'hero_spell');
  assert.equal(bless.asset.src, 'assets/cutins/biggus/buff_sacred_aura.webp');
  const blessThenSword = compiled.beats.find(b => b.slug === 'biggus' && b.kind === 'hero_attack');
  assert.ok(blessThenSword);
  assert.equal(blessThenSword.slot, 'melee_primary');
});

test('full multi-paragraph recaps produce 4–6 slides and keep every sentence', () => {
  const narration = `Previously: The party pushed into the vault.

Yäest of Nutrient lifted a hand and Starry Wisp burst across the chamber, a pale spark that clung to the ogre hide. The brute swung wild and missed Biggus by a hair. Sawdust and old incense hung in the lamplight while the clerk bells kept ringing.

Major Image unfolded like a second doorway, and the stamp clerks hesitated. Shatter rolled through the floorboards in a thunderclap that rattled teeth. Biggus Dickus set Bless on the line and stepped in with the longsword.

The ogre staggered. Someone knocked over a stool. Boobington lit a fire bolt across the stacks. Gorlock answered with the club. The notice stayed nailed to the wood, and the fight was not yet finished.`;
  const compiled = compilePlayback({
    narration,
    battle: partyBattle({
      lines: [
        'Yäest of Nutrient casts Starry Wisp.',
        'Yäest of Nutrient → Sergeant Brask (Starry Wisp): d20 16 +5 = 21 vs AC 15 — hit. 6 radiant.',
        'Sergeant Brask → Biggus Dickus (Mace): d20 4 +5 = 9 vs AC 19 — miss.',
        'Yäest of Nutrient casts Major Image.',
        '(Major Image: GM adjudicates the effect.)',
        'Yäest of Nutrient casts Shatter.',
        'Sergeant Brask fails (8 vs DC 14): 12 thunder.',
        'Biggus Dickus casts Bless.',
        'Biggus Dickus → Sergeant Brask (Longsword): d20 18 +6 = 24 vs AC 15 — hit. 8 slashing.',
        'Boobington → Sergeant Brask (Fire Bolt): d20 14 +5 = 19 vs AC 15 — hit. 7 fire.',
        'Gorlock the Queerslayer → Sergeant Brask (Club): d20 18 +5 = 23 vs AC 15 — hit. 5 bludgeoning.',
        'Sergeant Brask falls.',
      ],
    }),
  }, manifest);
  const caps = splitRecapCaptions(narration);
  assert.ok(caps.length >= 8);
  const slides = buildSlideshowSlides(compiled.beats, caps);
  assert.ok(slides.length >= RECAP_SLIDE_MIN && slides.length <= RECAP_SLIDE_MAX, `slide count ${slides.length}`);
  assert.ok(slides.every(s => s.kind !== 'caption_hold' && !s.holdFrame));
  assert.ok(slides.some(s => s.slug === 'yaest' && String(s.asset?.src || '').includes('/cutins/yaest/')));
  for (const slug of ['biggus', 'boobington', 'gorlock']) {
    assert.ok(slides.some(s => s.slug === slug), slug);
  }
  const joined = slides.map(s => s.caption || '').join(' ');
  for (const cap of caps) assert.ok(joined.includes(cap), cap);
  const packed = packCaptions(caps, slides.length);
  assert.equal(packed.join(' '), caps.join(' '));
  const selected = selectRecapBeats(compiled.beats, RECAP_SLIDE_MAX);
  assert.ok(selected.length <= RECAP_SLIDE_MAX);
  assert.ok(selected.some(b => b.slug === 'yaest'));
});

test('actionMap normalizes spell names and resolves hero-specific still slots', () => {
  assert.equal(normalizeActionKey("Tasha's Hideous Laughter"), 'tashas_hideous_laughter');
  assert.equal(normalizeActionKey('Healing Word'), 'healing_word');
  assert.equal(normalizeActionKey('Lay on Hands'), 'lay_on_hands');
  assert.equal(normalizeActionKey('Fire Bolt'), 'fire_bolt');
  assert.equal(slotForAction(manifest, 'Yäest of Nutrient', 'Healing Word', { spell: true }), 'spell_heal_inspire');
  assert.equal(slotForAction(manifest, 'Yäest of Nutrient', 'Bardic Inspiration', { spell: true }), 'spell_heal_inspire');
  assert.equal(slotForAction(manifest, 'Yäest of Nutrient', "Tasha's Hideous Laughter", { spell: true }), 'spell_psychic_hex');
  assert.equal(slotForAction(manifest, 'Yäest of Nutrient', 'Phantasmal Force', { spell: true }), 'spell_psychic_hex');
  assert.equal(slotForAction(manifest, 'Yäest of Nutrient', 'Shatter', { spell: true }), 'signature_lute_drop');
  assert.equal(slotForAction(manifest, 'Biggus Dickus', 'Bless', { spell: true }), 'buff_sacred_aura');
  assert.equal(slotForAction(manifest, 'Biggus Dickus', 'Lay on Hands', { spell: true }), 'heal_lay_on_hands');
  assert.equal(slotForAction(manifest, 'Biggus Dickus', 'Longsword of Massive Girth', { attack: true }), 'melee_primary');
  assert.equal(slotForAction(manifest, 'Boobington', 'Burning Hands', { spell: true }), 'spell_aoe_fire');
  assert.equal(slotForAction(manifest, 'Boobington', 'Shield', { spell: true }), 'defend_shield_ward');
  assert.equal(slotForAction(manifest, 'Boobington', 'Misty Step', { spell: true }), 'dash_misty_hazard');
  assert.equal(slotForAction(manifest, 'Gorlock the Queerslayer', 'Action Surge'), 'signature_action_surge');
  assert.equal(slotForAction(manifest, 'Gorlock the Queerslayer', 'Second Wind'), 'heal_second_wind');
  assert.equal(slotForAction(manifest, 'Gorlock the Queerslayer', 'Shove'), 'shove_hazard');
  assert.equal(slotForAction(manifest, 'Yäest of Nutrient', 'Major Image', { spell: true, fallback: 'spell_ranged' }), 'spell_ranged');
  assert.equal(slotForAction(manifest, 'Biggus Dickus', 'Mysterious Relic', { attack: true, fallback: 'melee_primary' }), 'melee_primary');
  assert.equal(slotForAction(manifest, 'Yäest of Nutrient', 'crit', { crit: true }), 'signature_lute_drop');
  assert.equal(slotForAction(manifest, 'Boobington', 'mop_up', { mopUp: true }), 'spell_aoe_fire');
});

test('compiled beats use action-specific stills for heal, inspire, hex, lute drop, and ally signatures', () => {
  const compiled = compilePlayback({
    battle: partyBattle({
      lines: [
        'Yäest of Nutrient casts Healing Word.',
        'Biggus Dickus regains 7 HP (Healing Word).',
        'Yäest of Nutrient inspires Biggus Dickus (1d6).',
        'Yäest of Nutrient casts Phantasmal Force.',
        'Sergeant Brask fails (6 vs DC 13): 5 psychic.',
        'Yäest of Nutrient casts Shatter.',
        'Sergeant Brask fails (8 vs DC 14): 12 thunder.',
        'Biggus Dickus regains 8 HP (Lay on Hands).',
        'Biggus Dickus casts Bless.',
        'Boobington casts Burning Hands.',
        'Sergeant Brask fails (7 vs DC 13): 9 fire.',
        'Boobington casts Shield.',
        'Gorlock the Queerslayer uses Action Surge!',
        'Gorlock the Queerslayer regains 6 HP (Second Wind).',
        'Yäest of Nutrient casts Major Image.',
        '(Major Image: GM adjudicates the effect.)',
        'Biggus Dickus → Sergeant Brask (Mysterious Relic): d20 15 +6 = 21 vs AC 15 — hit. 4 bludgeoning.',
      ],
    }),
  }, manifest);
  const src = (slug, file) => compiled.beats.some(b => b.slug === slug && b.asset?.src === `assets/cutins/${slug}/${file}`);
  assert.ok(src('yaest', 'spell_heal_inspire.webp'), compiled.beats.map(b => `${b.slug}:${b.slot}:${b.asset?.src}`).join(' | '));
  assert.ok(src('yaest', 'spell_psychic_hex.webp'));
  assert.ok(src('yaest', 'signature_lute_drop.webp'));
  assert.ok(src('yaest', 'spell_ranged.webp'));
  assert.ok(src('biggus', 'heal_lay_on_hands.webp'));
  assert.ok(src('biggus', 'buff_sacred_aura.webp'));
  assert.ok(src('biggus', 'melee_primary.webp'));
  assert.ok(src('boobington', 'spell_aoe_fire.webp'));
  assert.ok(src('boobington', 'defend_shield_ward.webp'));
  assert.ok(src('gorlock', 'signature_action_surge.webp'));
  assert.ok(src('gorlock', 'heal_second_wind.webp'));
  for (const url of collectBeatAssetUrls(compiled.beats).filter(u => String(u).includes('/cutins/'))) {
    const [, slug, file] = url.match(/cutins\/([^/]+)\/([^/?]+)/) || [];
    assert.ok(listedAssetPath(manifest, slug, file), url);
    assert.ok(existsSync(join(root, 'assets/cutins', slug, file)), url);
  }
});

test('battle-night auto-recap eligibility requires a resolved fight with beats and skips reduced motion', () => {
  const battle = partyBattle({
    lines: ['Biggus Dickus → Sergeant Brask (Longsword): d20 18 +6 = 24 vs AC 15 — hit. 8 slashing.'],
  });
  const result = { narration: 'Biggus held the door.', battle };
  const compiled = compilePlayback(result, manifest);
  assert.equal(canAutoPlayBattleRecap(result, compiled), true);
  assert.equal(canAutoPlayBattleRecap(result, compiled, { reducedMotion: true }), false);
  assert.equal(canAutoPlayBattleRecap(result, compiled, { norecap: true }), false);
  assert.equal(canAutoPlayBattleRecap({ narration: 'A quiet night at the bar.' }, { beats: [] }), false);
  assert.equal(canAutoPlayBattleRecap({ battle: { started: true, lines: [] } }, { beats: [{ kind: 'hero_attack' }] }), false);
  assert.equal(canAutoPlayBattleRecap({ battle }, { beats: [] }), false);
  assert.equal(recapOutcomeLabel({ battle: { status: 'victory', round: 3 } }), 'Victory');
  assert.equal(recapOutcomeLabel({ battle: { unfinished: true, round: 2, status: 'awaiting_orders' } }), 'Round 2 complete');
});
