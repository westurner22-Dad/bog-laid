// Phase 3: compile a resolved battle night into anime-style playback beats, then play them in the browser.
// Pure compile/resolve helpers run in Node. Overlay playback uses only files listed in manifest.json (zero 404s).
// Combat stays 1 round per lock; this module never writes Firebase or the save.
// Recap and Replay overlays are a manual slideshow: each beat animates, then holds until Next.

import { spriteFor } from './content/battle-sprites.js';

export const CUTIN_MANIFEST_URL = 'assets/cutins/manifest.json';
export const CUTIN_ASSET_ROOT = 'assets/cutins';

export const TIMING = {
  standard: 1400,
  highlight: 2500,
  pile: 780,
  finisher: 2600,
  reduced: 450,
  minStandard: 1000,
  maxStandard: 1800,
  minHighlight: 2200,
  maxHighlight: 2800,
  budgetMs: 12000,
  captionMin: 2200,
  captionMax: 4200,
  captionWordMs: 170,
};

const SIGNATURE_RE = /\b(Divine Smite|Searing Smite|Thunderous Smite|Wrathful Smite|Branding Smite|Banishing Smite|Sorcerous Burst|Lute Shockwave|Club Smash|Stunning Strike|Sneak Attack)\b/i;
const RANGED_RE = /\b(bow|crossbow|javelin|sling|dart|musket|pistol|firearm|bolt|arrow|fire bolt|eldritch blast|ray of|guiding bolt|scorching ray|magic missile|vicious mockery|sacred flame|chill touch|toll the dead|acid splash|poison spray|produce flame|starry wisp|true strike)\b/i;
const SPELL_RE = /\b(bolt|blast|burst|missile|mockery|flame|touch|smite|ray|word|wave|sphere|storm|cloud|glyph|hex|curse|bless|shield|armor|armour|ward|heal|cure|prayer)\b/i;

const ATTACK_RE = /^(.+?) → (.+?) \((.+?)\): d20 ([0-9/]+)(?: (adv|dis))? ([+\-−]\d+) = (\d+) vs AC (\d+) — (miss\.|hit\.|CRITICAL HIT!)(?:\s+(.+))?$/;
const CAST_RE = /^(.+?) casts (.+?)(?: at level \d+)?\.$/;
const DART_RE = /^Magic Missile dart → (.+?): (\d+) (\w+)\.?$/;
const HEAL_RE = /^(.+?) regains (\d+) HP(?: \((.+)\))?/;
const DODGE_RE = /^(.+?) takes the Dodge action\.$/;
const SURGE_RE = /^(.+?) uses Action Surge!$/;
const INSPIRE_RE = /^(.+?) inspires (.+?) \(/;
const SACRED_RE = /^(.+?) invokes Sacred Weapon\b/;
const HAZARD_USE_RE = /^(.+?) (?:uses|tries) (?!up\b)(.+?)(?: \(|\.$)/;
const HERO_DOWN_RE = /^(.+?) drops to 0 HP\b/;
const DIES_RE = /^(.+?) DIES\b/;
const FALLS_RE = /^(.+?) falls\.$/;
const HAZARD_RE = /^(.+?) takes (\d+) (\w+) from (.+)\.$/;
const SAVE_RE = /^(.+?) (saves|fails) \((\d+) vs DC (\d+)\): (\d+) (\w+)/;
const ORDER_RE = /\((this round|standing order|Cautious stance|Support stance|Aggressive stance|repeating orders)\)/;
export const RECAP_SLIDE_MIN = 4;
export const RECAP_SLIDE_MAX = 6;

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function foldName(s) {
  return String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function heroSlug(nameOrId) {
  const raw = String(nameOrId || '').trim();
  if (!raw) return null;
  const folded = foldName(raw);
  if (!folded) return null;
  if (folded === 'biggus' || folded.startsWith('biggus ')) return 'biggus';
  if (folded === 'boobington' || folded.startsWith('boobington ')) return 'boobington';
  if (folded === 'gorlock' || folded.startsWith('gorlock ') || /\bgorlock\b/.test(folded) || folded.replace(/\s+/g, '').includes('gorlock')) return 'gorlock';
  if (folded === 'yaest' || folded.startsWith('yaest ')) return 'yaest';
  if (['biggus', 'boobington', 'gorlock', 'yaest'].includes(folded)) return folded;
  return null;
}

export function listedAssetPath(manifest, slug, file) {
  if (!slug || !file || !manifest?.heroes?.[slug]) return null;
  const hero = manifest.heroes[slug];
  const stills = hero.stills || {};
  const clips = hero.clips || {};
  const listed = [...Object.values(stills), ...Object.values(clips)].filter(Boolean);
  if (!listed.includes(file)) return null;
  return `${CUTIN_ASSET_ROOT}/${slug}/${file}`;
}

export function normalizeActionKey(name) {
  return String(name || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function heroManifest(manifest, heroNameOrId) {
  const slug = heroSlug(heroNameOrId) || (manifest?.heroes?.[heroNameOrId] ? heroNameOrId : null);
  return slug && manifest?.heroes?.[slug] ? { slug, hero: manifest.heroes[slug] } : { slug, hero: null };
}

function lookupActionMap(map, key) {
  if (!map || !key) return null;
  if (map[key]) return map[key];
  const keys = Object.keys(map).sort((a, b) => b.length - a.length);
  for (const candidate of keys) {
    if (key === candidate || key.startsWith(`${candidate}_`) || key.endsWith(`_${candidate}`) || key.includes(`_${candidate}_`)) {
      return map[candidate];
    }
  }
  return null;
}

function slotListed(hero, slot) {
  return !!(slot && (hero?.stills?.[slot] || hero?.clips?.[slot]));
}

export function slotForAction(manifest, heroNameOrId, actionName, opts = {}) {
  const { hero } = heroManifest(manifest, heroNameOrId);
  const map = hero?.actionMap || {};
  const keys = [];
  if (opts.knockedOut) keys.push('knocked_out', 'ko');
  if (opts.takingHit) keys.push('taking_hit', 'damaged');
  if (opts.mopUp) keys.push('mop_up');
  if (opts.finisher) keys.push('finisher');
  if (opts.crit) keys.push('crit');
  const normalized = normalizeActionKey(actionName);
  if (normalized) keys.push(normalized);
  if (opts.spell) keys.push('spell', 'cantrip');
  if (opts.ranged) keys.push('ranged');
  if (opts.attack && !opts.spell && !opts.ranged) keys.push('attack', 'melee');
  for (const key of keys) {
    const slot = lookupActionMap(map, key);
    if (slotListed(hero, slot)) return slot;
  }
  const fallback = opts.fallback || ((opts.spell || opts.ranged) ? 'spell_ranged' : 'melee_primary');
  if (slotListed(hero, fallback)) return fallback;
  if (slotListed(hero, 'spell_ranged') && (opts.spell || opts.ranged)) return 'spell_ranged';
  if (slotListed(hero, 'melee_primary')) return 'melee_primary';
  return fallback;
}

function stillFile(hero, slot) {
  const file = hero?.stills?.[slot];
  return file || null;
}

function clipFile(hero, slot) {
  const file = hero?.clips?.[slot];
  return file || null;
}

// Resolution order: listed clip for the slot → matching still → fallback still → null (badge, no fetch).
export function resolveCutin(manifest, heroNameOrId, slot, { highlight = false, clipSlot = null, fallback = null } = {}) {
  const slug = heroSlug(heroNameOrId) || (manifest?.heroes?.[heroNameOrId] ? heroNameOrId : null);
  if (!slug || !manifest?.heroes?.[slug]) {
    return { slug: slug || null, kind: 'badge', src: null, poster: null, slot: slot || null, clipSlot: clipSlot || null };
  }
  const hero = manifest.heroes[slug];
  const wantClip = clipSlot || slot;
  if (wantClip) {
    const clip = clipFile(hero, wantClip) || (clipSlot ? clipFile(hero, slot) : null);
    const clipSrc = listedAssetPath(manifest, slug, clip);
    if (clipSrc) {
      const posterFile = stillFile(hero, slot) || stillFile(hero, wantClip);
      return { slug, kind: 'clip', src: clipSrc, poster: listedAssetPath(manifest, slug, posterFile), slot: slot || wantClip, clipSlot: wantClip };
    }
  }
  const file = stillFile(hero, slot);
  const src = listedAssetPath(manifest, slug, file);
  if (src) return { slug, kind: 'still', src, poster: src, slot, clipSlot: wantClip };
  const fallbackSlot = fallback || (highlight ? 'signature_crit_finisher' : null);
  if (fallbackSlot && fallbackSlot !== slot) {
    const fallbackFile = stillFile(hero, fallbackSlot);
    const fallbackSrc = listedAssetPath(manifest, slug, fallbackFile);
    if (fallbackSrc) return { slug, kind: 'still', src: fallbackSrc, poster: fallbackSrc, slot: fallbackSlot, clipSlot: wantClip };
  }
  return { slug, kind: 'badge', src: null, poster: null, slot: slot || null, clipSlot: wantClip };
}

export function manifestAssetFiles(manifest) {
  const out = [];
  for (const [slug, hero] of Object.entries(manifest?.heroes || {})) {
    for (const file of Object.values(hero?.stills || {})) if (file) out.push({ slug, file, kind: 'still' });
    for (const file of Object.values(hero?.clips || {})) if (file) out.push({ slug, file, kind: 'clip' });
  }
  return out;
}

export function collectBeatAssetUrls(beats) {
  const urls = [];
  for (const b of beats || []) {
    if (b?.asset?.src) urls.push(b.asset.src);
    if (b?.asset?.poster && b.asset.poster !== b.asset.src) urls.push(b.asset.poster);
    if (b?.enemySprite) urls.push(b.enemySprite);
    for (const p of b?.pile || []) {
      if (p?.asset?.src) urls.push(p.asset.src);
      if (p?.asset?.poster && p.asset.poster !== p.asset.src) urls.push(p.asset.poster);
    }
  }
  return urls;
}

function combatantsOf(battle) {
  const raw = battle?.combatants;
  if (!raw) return [];
  return Array.isArray(raw) ? raw : Object.values(raw);
}

function isPc(c) {
  return !!(c && (c.kind === 'pc' || c.side === 'pc' || (c.side === 'party' && c.kind !== 'npc')));
}

function hpNum(c) {
  if (!c) return 0;
  if (typeof c.hp === 'number') return c.hp;
  return c.hp?.cur ?? 0;
}

function maxNum(c) {
  return c?.max ?? c?.maxHp ?? hpNum(c);
}

function indexRoster(battle, entries) {
  const byName = new Map();
  const byUid = new Map();
  const add = c => {
    if (!c) return;
    const row = {
      uid: c.uid || c.cid || c.name,
      cid: c.cid || null,
      name: c.name || c.uid,
      kind: c.kind || (c.side === 'party' ? 'pc' : 'npc'),
      side: c.side || (c.kind === 'pc' ? 'party' : 'foe'),
      hp: hpNum(c),
      max: maxNum(c),
      type: c.type || null,
      monster: c.monster || null,
      boss: !!c.boss,
    };
    byUid.set(row.uid, row);
    if (row.cid) byUid.set(row.cid, row);
    byName.set(foldName(row.name), row);
    const first = foldName(String(row.name).split(/\s+/)[0]);
    if (first && !byName.has(first)) byName.set(first, row);
  };
  for (const c of combatantsOf(battle)) add(c);
  for (const e of entries || []) add({ uid: e.cid, cid: e.cid, name: e.name, kind: 'pc', side: 'party', hp: 1, max: 1 });
  return { byName, byUid, list: [...byUid.values()].filter((v, i, a) => a.findIndex(x => x.uid === v.uid) === i) };
}

function findWho(roster, name) {
  if (!name) return null;
  const folded = foldName(name);
  if (roster.byName.has(folded)) return roster.byName.get(folded);
  for (const [k, v] of roster.byName) if (k.startsWith(folded) || folded.startsWith(k)) return v;
  const slug = heroSlug(name);
  if (slug) {
    for (const c of roster.list) if (heroSlug(c.name) === slug) return c;
  }
  return { uid: name, name, kind: heroSlug(name) ? 'pc' : 'npc', side: heroSlug(name) ? 'party' : 'foe', hp: 0, max: 0 };
}

function parseDamageBlob(blob) {
  if (!blob) return { total: 0, types: [], extras: [], signature: null };
  const extras = [];
  const paren = blob.match(/\(([^)]+)\)/);
  if (paren) extras.push(...paren[1].split(',').map(s => s.trim()).filter(Boolean));
  const signature = extras.find(x => SIGNATURE_RE.test(x)) || (SIGNATURE_RE.test(blob) ? blob.match(SIGNATURE_RE)[1] : null);
  const cleaned = blob.replace(/\([^)]*\)/g, ' ').replace(/\.$/, '');
  const parts = [...cleaned.matchAll(/(\d+)\s+([a-z]+)/gi)];
  const total = parts.reduce((s, m) => s + (+m[1]), 0);
  return { total, types: parts.map(m => m[2].toLowerCase()), extras, signature };
}

function looksRanged(atkName, pendingSpell) {
  if (pendingSpell) return true;
  const n = String(atkName || '');
  return RANGED_RE.test(n) || SPELL_RE.test(n);
}

function pendingKey(name) {
  return heroSlug(name) || foldName(name);
}

function takePendingSpell(pendingSpell, name) {
  const keys = [pendingKey(name), foldName(name)].filter(Boolean);
  for (const k of keys) {
    if (pendingSpell.has(k)) {
      const row = pendingSpell.get(k);
      pendingSpell.delete(k);
      return row;
    }
  }
  return null;
}

function sayMap(entries) {
  const m = new Map();
  for (const e of entries || []) {
    const line = String(e?.say || '').trim();
    if (!line) continue;
    if (e.name) m.set(foldName(e.name), line);
    const slug = heroSlug(e.name);
    if (slug) m.set(slug, line);
  }
  return m;
}

function takeSay(says, used, who) {
  if (!who) return null;
  const keys = [foldName(who.name), heroSlug(who.name)].filter(Boolean);
  for (const k of keys) {
    if (used.has(k)) continue;
    if (says.has(k)) { used.add(k); return says.get(k); }
  }
  return null;
}

function foeSprite(who) {
  try { return spriteFor(who)?.src || 'assets/sprites/foe/fallback.webp'; } catch { return 'assets/sprites/foe/fallback.webp'; }
}

function stampFor(signature, crit) {
  if (signature) return String(signature).toUpperCase() + '!';
  if (crit) return 'CRIT!';
  return null;
}

function reconstructHp(roster, events) {
  const start = {};
  for (const c of roster.list) start[c.uid] = { hp: c.hp, max: c.max || c.hp };
  for (let i = events.length - 1; i >= 0; i--) {
    const ev = events[i];
    const row = start[ev.uid];
    if (!row) continue;
    if (ev.dmg) row.hp = Math.min(row.max || ev.dmg + row.hp, row.hp + ev.dmg);
    if (ev.heal) row.hp = Math.max(0, row.hp - ev.heal);
    if (ev.ko) row.hp = Math.max(row.hp, 1);
  }
  return start;
}

function battleOf(input) {
  if (!input) return { battle: null, entries: [], mopUp: null };
  if (input.battle) return { battle: input.battle, entries: input.entries || [], mopUp: input.mopUp || input.battle.mopUp || null, result: input };
  return { battle: input, entries: input.entries || [], mopUp: input.mopUp || null, result: input };
}

function pushBeat(beats, beat) {
  beats.push(beat);
}

function heroBeat({ manifest, who, slot, highlight, clipSlot, fallback, say, damage, heal, crit, signature, stamp, durationMs, kind, target }) {
  const asset = resolveCutin(manifest, who?.name || who?.uid, slot, { highlight, clipSlot, fallback });
  return {
    kind: asset.kind === 'badge' ? 'badge' : kind,
    actor: who?.name || 'Hero',
    actorUid: who?.uid || null,
    slug: asset.slug,
    target: target?.name || null,
    slot: asset.slot || slot,
    highlight: !!highlight,
    asset,
    say: say || null,
    damage: damage ?? null,
    heal: heal ?? null,
    crit: !!crit,
    signature: signature || null,
    stamp: stamp || null,
    durationMs,
    fx: highlight ? ['speedlines', 'zoom', 'slash', 'shake'] : (damage ? ['slash', 'shake'] : ['speedlines']),
  };
}

function enemyBeat({ who, damage, hpBefore, hpAfter, hpMax, dtype, durationMs, stamp, flee }) {
  return {
    kind: flee ? 'mopup_quit' : 'enemy_impact',
    actor: who?.name || 'Foe',
    actorUid: who?.uid || null,
    enemySprite: foeSprite(who || {}),
    damage: damage ?? null,
    hpBefore: hpBefore ?? null,
    hpAfter: hpAfter ?? null,
    hpMax: hpMax ?? null,
    dtype: dtype || 'impact',
    stamp: stamp || null,
    flee: !!flee,
    durationMs,
    fx: ['slash', 'shake'],
    asset: { kind: 'sprite', src: foeSprite(who || {}), poster: null },
  };
}

function mopUpBeats(mopUp, roster, manifest, says, usedSay) {
  if (!mopUp?.mode) return [];
  const foe = roster.byUid.get(mopUp.foeUid) || findWho(roster, mopUp.foeName) || { name: mopUp.foeName || 'Foe', uid: mopUp.foeUid, max: mopUp.foeMaxHp, hp: 0 };
  const hpMax = mopUp.foeMaxHp || foe.max || 1;
  const hpBefore = mopUp.foeHpBefore ?? foe.hp ?? 0;
  const participants = (mopUp.participants || []).map(id => roster.byUid.get(id) || findWho(roster, id)).filter(Boolean);
  const mvp = roster.byUid.get(mopUp.mvpUid) || findWho(roster, mopUp.mvpName) || participants[0];
  const beats = [];
  if (mopUp.mode === 'solo_mvp') {
    const say = takeSay(says, usedSay, mvp);
    const mopSlot = slotForAction(manifest, mvp?.name, 'mop_up', { mopUp: true, finisher: true, fallback: 'melee_primary' });
    pushBeat(beats, heroBeat({
      manifest, who: mvp, slot: mopSlot, highlight: true, clipSlot: mopSlot,
      say, damage: hpBefore, crit: true, signature: 'Finisher', stamp: 'KO!', durationMs: TIMING.finisher, kind: 'mopup_solo', target: foe,
    }));
    pushBeat(beats, enemyBeat({ who: foe, damage: hpBefore, hpBefore, hpAfter: 0, hpMax, dtype: 'impact', durationMs: TIMING.highlight, stamp: 'KO!' }));
  } else if (mopUp.mode === 'party_pile_on') {
    const pile = (participants.length ? participants : roster.list.filter(isPc)).map(who => {
      const useSlot = slotForAction(manifest, who.name, 'mop_up', { mopUp: true, fallback: /yaest|boobington/.test(heroSlug(who.name) || '') ? 'spell_ranged' : 'melee_primary' });
      return {
        actor: who.name,
        slug: heroSlug(who.name),
        slot: useSlot,
        say: takeSay(says, usedSay, who),
        asset: resolveCutin(manifest, who.name, useSlot, { highlight: false }),
      };
    });
    pushBeat(beats, {
      kind: 'mopup_pile',
      actor: 'Party',
      pile,
      stamp: 'KO!',
      durationMs: TIMING.pile * Math.max(1, pile.length) + 900,
      fx: ['speedlines', 'shake'],
      asset: pile[0]?.asset || { kind: 'badge', src: null },
    });
    pushBeat(beats, enemyBeat({ who: foe, damage: hpBefore, hpBefore, hpAfter: 0, hpMax, dtype: 'impact', durationMs: TIMING.highlight, stamp: 'KO!' }));
  } else if (mopUp.mode === 'comedic_surrender') {
    const say = takeSay(says, usedSay, mvp);
    if (mvp) {
      pushBeat(beats, heroBeat({
        manifest, who: mvp, slot: slotForAction(manifest, mvp.name, 'attack', { attack: true, fallback: 'melee_primary' }), highlight: false, say, durationMs: TIMING.standard, kind: 'hero_attack', target: foe,
      }));
    }
    pushBeat(beats, {
      ...enemyBeat({ who: foe, damage: 0, hpBefore, hpAfter: hpBefore, hpMax, dtype: 'surrender', durationMs: TIMING.finisher, stamp: 'I QUIT!', flee: true }),
      kind: 'mopup_quit',
      stamp: mopUp.label || 'I QUIT!',
    });
  }
  return beats;
}

function tighten(beats) {
  let total = beats.reduce((s, b) => s + (b.durationMs || 0), 0);
  if (total <= TIMING.budgetMs) return beats;
  return beats.map(b => {
    if (b.highlight || String(b.kind).startsWith('mopup')) return b;
    const next = Math.max(TIMING.minStandard, Math.round((b.durationMs || TIMING.standard) * TIMING.budgetMs / total));
    return { ...b, durationMs: Math.min(TIMING.maxStandard, next) };
  });
}

export function compilePlayback(input, manifest = { heroes: {} }) {
  const { battle, entries, mopUp } = battleOf(input);
  if (!battle || battle.started) return { beats: [], finisherFrom: 0, durationMs: 0, mopUp: mopUp || null };
  const roster = indexRoster(battle, entries);
  const says = sayMap(entries);
  const usedSay = new Set();
  const lines = Array.isArray(battle.lines) ? battle.lines : [];
  const pendingSpell = new Map();
  const events = [];
  const raw = [];

  const flushPendingSpells = (exceptName = null) => {
    const skip = exceptName ? pendingKey(exceptName) : null;
    for (const [key, pending] of [...pendingSpell.entries()]) {
      if (skip && (key === skip || pendingKey(pending.name) === skip)) continue;
      pendingSpell.delete(key);
      const actor = pending.who || findWho(roster, pending.name);
      if (!(isPc(actor) || heroSlug(actor?.name) || heroSlug(pending.name))) continue;
      raw.push({ type: 'spell', actor, spell: pending.spell, line: pending.line });
    }
  };

  for (const line of lines) {
    const text = String(line || '').trim();
    if (!text || ORDER_RE.test(text)) continue;
    if (mopUp?.summary && text === mopUp.summary) continue;
    if (/^Victory:|^Battle stops:|^Initiative:/.test(text)) continue;

    const cast = text.match(CAST_RE);
    if (cast) {
      flushPendingSpells();
      const who = findWho(roster, cast[1]);
      pendingSpell.set(pendingKey(cast[1]), { name: cast[1], spell: cast[2], who, line: text });
      continue;
    }

    const atk = text.match(ATTACK_RE);
    if (atk) {
      const actor = findWho(roster, atk[1]);
      const target = findWho(roster, atk[2]);
      const atkName = atk[3];
      const nat = String(atk[4]).split('/').map(Number);
      const crit = atk[9] === 'CRITICAL HIT!' || nat.includes(20);
      const miss = atk[9] === 'miss.';
      const dmg = miss ? { total: 0, types: [], extras: [], signature: null } : parseDamageBlob(atk[10] || '');
      const pending = takePendingSpell(pendingSpell, actor.name) || takePendingSpell(pendingSpell, atk[1]);
      flushPendingSpells();
      const spell = pending?.spell || null;
      const spellAttack = !!(spell && (foldName(atkName).includes(foldName(spell)) || RANGED_RE.test(atkName) || SPELL_RE.test(atkName)));
      const ranged = looksRanged(atkName, spellAttack ? spell : null);
      const signature = dmg.signature;
      const highlight = !!(crit || signature);
      raw.push({ type: 'attack', actor, target, atkName, crit, miss, dmg, spell, ranged, signature, highlight, line: text });
      if (!miss && dmg.total) events.push({ uid: target.uid, dmg: dmg.total });
      continue;
    }

    const dart = text.match(DART_RE);
    if (dart) {
      flushPendingSpells();
      const target = findWho(roster, dart[1]);
      raw.push({ type: 'hazard', target, dmg: +dart[2], dtype: dart[3], label: 'Magic Missile', line: text });
      events.push({ uid: target.uid, dmg: +dart[2] });
      continue;
    }

    const heal = text.match(HEAL_RE);
    if (heal) {
      flushPendingSpells();
      const who = findWho(roster, heal[1]);
      raw.push({ type: 'heal', who, amount: +heal[2], source: heal[3] || 'heal', line: text });
      events.push({ uid: who.uid, heal: +heal[2] });
      continue;
    }

    const dodge = text.match(DODGE_RE);
    if (dodge) {
      flushPendingSpells();
      raw.push({ type: 'action', actor: findWho(roster, dodge[1]), action: 'dodge', spell: false, line: text });
      continue;
    }
    const surge = text.match(SURGE_RE);
    if (surge) {
      flushPendingSpells();
      raw.push({ type: 'action', actor: findWho(roster, surge[1]), action: 'action_surge', spell: false, line: text });
      continue;
    }
    const inspire = text.match(INSPIRE_RE);
    if (inspire) {
      flushPendingSpells();
      raw.push({ type: 'action', actor: findWho(roster, inspire[1]), action: 'bardic_inspiration', spell: true, line: text });
      continue;
    }
    const sacred = text.match(SACRED_RE);
    if (sacred) {
      flushPendingSpells();
      raw.push({ type: 'action', actor: findWho(roster, sacred[1]), action: 'sacred_weapon', spell: true, line: text });
      continue;
    }
    const hazardUse = text.match(HAZARD_USE_RE);
    if (hazardUse && !/^Victory:|^Battle stops:/.test(text)) {
      flushPendingSpells();
      raw.push({ type: 'action', actor: findWho(roster, hazardUse[1]), action: hazardUse[2] || 'hazard', spell: false, hazard: true, line: text });
      continue;
    }

    const down = text.match(HERO_DOWN_RE) || text.match(DIES_RE);
    if (down) {
      flushPendingSpells();
      const who = findWho(roster, down[1]);
      raw.push({ type: 'down', who, line: text });
      events.push({ uid: who.uid, ko: true });
      continue;
    }

    const falls = text.match(FALLS_RE);
    if (falls) {
      flushPendingSpells();
      const who = findWho(roster, falls[1]);
      raw.push({ type: 'falls', who, line: text });
      events.push({ uid: who.uid, ko: true });
      continue;
    }

    const hz = text.match(HAZARD_RE);
    if (hz) {
      flushPendingSpells();
      const target = findWho(roster, hz[1]);
      raw.push({ type: 'hazard', target, dmg: +hz[2], dtype: hz[3], label: hz[4], line: text });
      events.push({ uid: target.uid, dmg: +hz[2] });
      continue;
    }

    const save = text.match(SAVE_RE);
    if (save) {
      flushPendingSpells();
      if (+save[5] > 0) {
        const target = findWho(roster, save[1]);
        raw.push({ type: 'save', target, dmg: +save[5], dtype: save[6], line: text });
        events.push({ uid: target.uid, dmg: +save[5] });
      }
      continue;
    }

    if (pendingSpell.size) flushPendingSpells();
  }

  flushPendingSpells();

  const hp = reconstructHp(roster, events);
  const beats = [];
  const seenKo = new Set();

  const applyDmg = (who, dmg) => {
    const row = hp[who.uid] || { hp: who.max || dmg, max: who.max || dmg };
    const before = row.hp;
    row.hp = Math.max(0, before - dmg);
    hp[who.uid] = row;
    return { before, after: row.hp, max: row.max || who.max || before };
  };

  for (const ev of raw) {
    if (ev.type === 'spell' || ev.type === 'action') {
      const actorPc = isPc(ev.actor) || !!heroSlug(ev.actor?.name);
      if (actorPc) {
        const say = takeSay(says, usedSay, ev.actor);
        const actionName = ev.spell || ev.action;
        const slot = slotForAction(manifest, ev.actor?.name, actionName, {
          spell: ev.type === 'spell' || !!ev.spell,
          attack: ev.type === 'action' && !ev.spell && !ev.hazard,
          fallback: (ev.type === 'spell' || ev.spell) ? 'spell_ranged' : 'melee_primary',
        });
        pushBeat(beats, heroBeat({
          manifest, who: ev.actor, slot, highlight: false, say,
          fallback: (ev.type === 'spell' || ev.spell) ? 'spell_ranged' : 'melee_primary',
          durationMs: TIMING.standard, kind: (ev.type === 'spell' || ev.spell) ? 'hero_spell' : 'hero_attack',
        }));
      }
    } else if (ev.type === 'attack') {
      const actorPc = isPc(ev.actor) || !!heroSlug(ev.actor.name);
      const targetPc = isPc(ev.target) || !!heroSlug(ev.target.name);
      if (actorPc) {
        const actionName = ev.signature || ev.spell || ev.atkName;
        const slot = slotForAction(manifest, ev.actor.name, actionName, {
          crit: ev.crit,
          spell: !!ev.spell || ev.ranged,
          ranged: ev.ranged,
          attack: true,
          fallback: ev.ranged ? 'spell_ranged' : 'melee_primary',
        });
        const say = takeSay(says, usedSay, ev.actor);
        pushBeat(beats, heroBeat({
          manifest, who: ev.actor, slot, highlight: ev.highlight, clipSlot: ev.highlight ? slot : null,
          fallback: ev.ranged ? 'spell_ranged' : 'melee_primary',
          say, damage: ev.miss ? null : ev.dmg.total || null, crit: ev.crit, signature: ev.signature,
          stamp: stampFor(ev.signature, ev.crit), durationMs: ev.highlight ? TIMING.highlight : TIMING.standard,
          kind: ev.highlight ? 'highlight' : (ev.ranged ? 'hero_spell' : 'hero_attack'), target: ev.target,
        }));
      } else {
        pushBeat(beats, enemyBeat({
          who: ev.actor, damage: ev.miss ? 0 : ev.dmg.total, hpBefore: null, hpAfter: null, hpMax: ev.actor.max,
          dtype: ev.dmg.types[0] || 'slash', durationMs: TIMING.standard, stamp: ev.crit ? 'CRIT!' : null,
        }));
      }
      if (!ev.miss && ev.dmg.total) {
        const snap = applyDmg(ev.target, ev.dmg.total);
        if (targetPc) {
          pushBeat(beats, heroBeat({
            manifest, who: ev.target, slot: slotForAction(manifest, ev.target.name, 'taking_hit', { takingHit: true, fallback: 'taking_hit' }), highlight: false, say: null,
            fallback: 'taking_hit',
            damage: ev.dmg.total, crit: ev.crit, stamp: ev.crit ? 'CRIT!' : `−${ev.dmg.total}`,
            durationMs: TIMING.standard, kind: 'hero_hit', target: ev.actor,
          }));
        } else {
          pushBeat(beats, enemyBeat({
            who: ev.target, damage: ev.dmg.total, hpBefore: snap.before, hpAfter: snap.after, hpMax: snap.max,
            dtype: ev.dmg.types[0] || (ev.ranged ? 'fire' : 'slash'), durationMs: TIMING.standard,
            stamp: snap.after <= 0 ? 'KO!' : null,
          }));
        }
      }
    } else if (ev.type === 'heal') {
      const row = hp[ev.who.uid] || { hp: 0, max: ev.who.max };
      row.hp = Math.min(row.max || row.hp + ev.amount, row.hp + ev.amount);
      hp[ev.who.uid] = row;
      if (isPc(ev.who) || heroSlug(ev.who.name)) {
        pushBeat(beats, heroBeat({
          manifest, who: ev.who, slot: slotForAction(manifest, ev.who.name, ev.source || 'heal', { spell: true, fallback: 'spell_ranged' }), highlight: false, heal: ev.amount, stamp: `+${ev.amount}`,
          fallback: 'spell_ranged',
          durationMs: TIMING.standard, kind: 'hero_spell',
        }));
      }
    } else if (ev.type === 'hazard' || ev.type === 'save') {
      const snap = applyDmg(ev.target, ev.dmg);
      if (isPc(ev.target) || heroSlug(ev.target.name)) {
        pushBeat(beats, heroBeat({
          manifest, who: ev.target, slot: slotForAction(manifest, ev.target.name, ev.label || 'taking_hit', { takingHit: true, fallback: 'taking_hit' }), damage: ev.dmg, stamp: `−${ev.dmg}`,
          fallback: 'taking_hit',
          durationMs: TIMING.standard, kind: 'hero_hit',
        }));
      } else {
        pushBeat(beats, enemyBeat({
          who: ev.target, damage: ev.dmg, hpBefore: snap.before, hpAfter: snap.after, hpMax: snap.max,
          dtype: ev.dtype || 'fire', durationMs: TIMING.standard, stamp: snap.after <= 0 ? 'KO!' : null,
        }));
      }
    } else if (ev.type === 'down' || ev.type === 'falls') {
      if (seenKo.has(ev.who.uid)) continue;
      seenKo.add(ev.who.uid);
      if (isPc(ev.who) || heroSlug(ev.who.name)) {
        const koSlot = slotForAction(manifest, ev.who.name, 'knocked_out', { knockedOut: true, fallback: 'knocked_out' });
        pushBeat(beats, heroBeat({
          manifest, who: ev.who, slot: koSlot, highlight: true, clipSlot: koSlot,
          fallback: 'knocked_out',
          stamp: 'KO!', durationMs: TIMING.highlight, kind: 'hero_ko',
        }));
      } else if (!beats.some(b => b.kind === 'enemy_impact' && b.actorUid === ev.who.uid && b.hpAfter === 0)) {
        const row = hp[ev.who.uid] || { hp: 0, max: ev.who.max };
        pushBeat(beats, enemyBeat({
          who: ev.who, damage: row.hp, hpBefore: row.hp, hpAfter: 0, hpMax: row.max, durationMs: TIMING.standard, stamp: 'KO!',
        }));
      }
    }
  }

  const finisherFrom = beats.length;
  const finish = mopUpBeats(mopUp, roster, manifest, says, usedSay);
  for (const b of finish) beats.push(b);
  const timed = tighten(beats);
  const firstHi = timed.findIndex(b => b.highlight || b.kind === 'hero_ko' || b.stamp === 'KO!');
  return {
    beats: timed,
    finisherFrom: finish.length ? finisherFrom : (firstHi < 0 ? timed.length : firstHi),
    durationMs: timed.reduce((s, b) => s + (b.durationMs || 0), 0),
    mopUp: mopUp || null,
  };
}

export function finisherBeats(compiled) {
  const beats = compiled?.beats || [];
  const from = compiled?.finisherFrom ?? 0;
  if (compiled?.mopUp) return beats.slice(from);
  return beats.filter(b => b.highlight || b.kind === 'hero_ko' || b.stamp === 'KO!');
}

export function hasFinisher(input, compiled = null) {
  const { battle, mopUp } = battleOf(input);
  if (mopUp?.mode) return true;
  const c = compiled || compilePlayback(input, { heroes: {} });
  return (c.beats || []).some(b => b.highlight || b.kind === 'hero_ko' || b.stamp === 'KO!' || String(b.kind).startsWith('mopup'));
}

export function playbackControlsHtml(input) {
  const { battle } = battleOf(input);
  if (!battle || battle.started) return '';
  const fin = hasFinisher(input);
  return `<div class="pb-controls" data-playback-controls="1">
    <button type="button" class="btn sm gold" data-t="replayround" style="width:auto">Replay Round</button>
    ${fin ? '<button type="button" class="btn sm" data-t="playfinisher" style="width:auto">Play Finisher</button>' : ''}
  </div>`;
}

export function recapNarrationOf(result) {
  return String(result?.narration || result?.recap || '').trim();
}

export function splitRecapCaptions(text) {
  let raw = String(text || '').replace(/\r/g, '').trim();
  if (!raw) return [];
  raw = raw.replace(/\*\*(.+?)\*\*/g, '$1').replace(/\*(.+?)\*/g, '$1');
  let previously = false;
  if (/^Previously:\s*/i.test(raw)) {
    previously = true;
    raw = raw.replace(/^Previously:\s*/i, '').trim();
  }
  const chunks = raw.split(/\n\s*\n/).map(p => p.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const sentences = [];
  for (const chunk of chunks.length ? chunks : [raw.replace(/\s+/g, ' ').trim()]) {
    const bits = chunk.split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(Boolean);
    for (const bit of bits) sentences.push(bit);
  }
  if (!sentences.length && raw) sentences.push(raw.replace(/\s+/g, ' ').trim());
  if (previously && sentences.length) {
    sentences[0] = `Previously: ${sentences[0].replace(/^Previously:\s*/i, '')}`;
  }
  return sentences;
}

export function captionHoldMs(caption, baseMs = TIMING.standard) {
  const words = String(caption || '').trim().split(/\s+/).filter(Boolean).length;
  if (!words) return baseMs;
  const read = 1000 + words * TIMING.captionWordMs;
  return Math.max(baseMs || TIMING.standard, Math.min(TIMING.captionMax, Math.max(TIMING.captionMin, read)));
}

export function distributeCaptions(beats, captions) {
  const list = Array.isArray(beats) ? beats : [];
  const caps = (captions || []).map(c => String(c || '').trim()).filter(Boolean);
  if (!list.length) return [];
  if (!caps.length) return list.map(b => ({ ...b }));
  return list.map((b, i) => {
    const start = Math.floor(i * caps.length / list.length);
    const end = Math.max(start + 1, Math.floor((i + 1) * caps.length / list.length));
    const caption = caps.slice(start, end).join(' ');
    return { ...b, caption, durationMs: captionHoldMs(caption, b.durationMs) };
  });
}

function isHeroActionBeat(beat) {
  if (!beat) return false;
  if (beat.kind === 'mopup_pile' || beat.kind === 'mopup_solo' || beat.kind === 'mopup_quit') return true;
  const slug = beat.slug || heroSlug(beat.actor);
  if (!slug) return false;
  return ['hero_spell', 'hero_attack', 'highlight', 'hero_ko', 'badge'].includes(beat.kind);
}

function recapBeatScore(beat) {
  if (!beat) return 0;
  let score = 0;
  if (beat.kind === 'hero_ko' || beat.stamp === 'KO!') score += 80;
  if (beat.highlight) score += 50;
  if (isHeroActionBeat(beat)) score += 40;
  if (beat.kind === 'enemy_impact') score += 12 + Math.min(30, Number(beat.damage) || 0);
  if (beat.kind === 'hero_hit') score += 10;
  if (beat.say) score += 4;
  return score;
}

export function selectRecapBeats(beats, max = RECAP_SLIDE_MAX) {
  const list = Array.isArray(beats) ? beats : [];
  const cap = Math.max(1, max || RECAP_SLIDE_MAX);
  if (list.length <= cap) return list.map(b => ({ ...b }));
  const chosen = new Set();
  const heroBest = new Map();
  list.forEach((beat, i) => {
    const slug = beat.slug || heroSlug(beat.actor);
    if (!slug || !isHeroActionBeat(beat)) return;
    const prev = heroBest.get(slug);
    if (prev == null || recapBeatScore(beat) >= recapBeatScore(list[prev])) heroBest.set(slug, i);
  });
  for (const i of heroBest.values()) chosen.add(i);
  list.forEach((beat, i) => {
    if (beat.stamp === 'KO!' || beat.kind === 'hero_ko' || beat.highlight) chosen.add(i);
  });
  const ranked = list.map((beat, i) => ({ i, score: recapBeatScore(beat) })).sort((a, b) => b.score - a.score || a.i - b.i);
  for (const row of ranked) {
    if (chosen.size >= cap) break;
    chosen.add(row.i);
  }
  const heroKeep = new Set(heroBest.values());
  while (chosen.size > cap) {
    let drop = null;
    for (const i of chosen) {
      if (heroKeep.has(i)) continue;
      if (drop == null || recapBeatScore(list[i]) < recapBeatScore(list[drop]) || (recapBeatScore(list[i]) === recapBeatScore(list[drop]) && i > drop)) drop = i;
    }
    if (drop == null) {
      for (const i of chosen) {
        if (drop == null || recapBeatScore(list[i]) < recapBeatScore(list[drop]) || (recapBeatScore(list[i]) === recapBeatScore(list[drop]) && i > drop)) drop = i;
      }
    }
    if (drop == null) break;
    chosen.delete(drop);
  }
  return [...chosen].sort((a, b) => a - b).map(i => ({ ...list[i] }));
}

export function packCaptions(captions, slideCount) {
  const caps = (captions || []).map(c => String(c || '').trim()).filter(Boolean);
  const n = Math.max(0, slideCount | 0);
  if (!n) return [];
  if (!caps.length) return Array.from({ length: n }, () => '');
  if (n === 1) return [caps.join(' ')];
  const groups = Array.from({ length: n }, () => []);
  if (caps.length <= n) {
    caps.forEach((caption, i) => groups[i].push(caption));
    return groups.map(g => g.join(' '));
  }
  const base = Math.floor(caps.length / n);
  let extra = caps.length % n;
  let i = 0;
  for (let s = 0; s < n; s++) {
    const take = Math.min(4, Math.max(1, base + (extra > 0 ? 1 : 0)));
    if (extra > 0) extra -= 1;
    groups[s] = caps.slice(i, i + take);
    i += take;
  }
  if (i < caps.length) groups[n - 1].push(...caps.slice(i));
  return groups.map(g => g.join(' '));
}

function recapSlideCount(beatCount, captionCount) {
  if (!beatCount && !captionCount) return 0;
  if (!beatCount) {
    if (captionCount <= 3) return captionCount;
    return Math.min(RECAP_SLIDE_MAX, Math.max(RECAP_SLIDE_MIN, Math.ceil(captionCount / 2)));
  }
  if (beatCount < RECAP_SLIDE_MIN) return beatCount;
  if (captionCount >= 13 || (beatCount >= 10 && captionCount >= 10)) return Math.min(RECAP_SLIDE_MAX, beatCount);
  if (captionCount >= 9 || beatCount >= 8) return Math.min(5, beatCount, RECAP_SLIDE_MAX);
  return Math.min(RECAP_SLIDE_MIN, beatCount);
}

// Pair combat beats with GM caption chunks for the manual slideshow.
// Recap slides stay at 4–6 when the fight is busy, keep every acting hero's
// cut-in, and pack the full narration onto those slides without dropping text.
export function buildSlideshowSlides(beats, captions) {
  const list = Array.isArray(beats) ? beats.map(b => ({ ...b })) : [];
  const caps = (captions || []).map(c => String(c || '').trim()).filter(Boolean);
  if (!caps.length) return list;
  const slideCount = recapSlideCount(list.length, caps.length);
  const packed = packCaptions(caps, slideCount);
  if (!list.length) {
    return packed.filter(Boolean).map(caption => ({
      kind: 'caption_hold',
      actor: '',
      caption,
      holdFrame: true,
      durationMs: TIMING.reduced,
      asset: { kind: 'badge', src: null, poster: null },
    }));
  }
  const visual = list.length > slideCount ? selectRecapBeats(list, slideCount) : list;
  return visual.map((beat, i) => {
    const caption = packed[i] || null;
    return {
      ...beat,
      caption,
      durationMs: caption ? captionHoldMs(caption, beat.durationMs) : beat.durationMs,
    };
  });
}

export function slideshowNextLabel(index, total, recapMode = false) {
  if (index >= total - 1) return recapMode ? 'Summary →' : 'Done →';
  return 'Next →';
}

export function slideshowNavHtml({ index = 0, total = 1, recapMode = false } = {}) {
  const last = index >= Math.max(1, total) - 1;
  return `<div class="pb-nav" data-pbnav="1">
    <button type="button" class="btn sm ghost pb-back" data-pbprev="1"${index <= 0 ? ' disabled' : ''}>← Back</button>
    <div class="pb-count" data-pbcount="1" aria-live="polite">${index + 1} / ${Math.max(1, total)}</div>
    <button type="button" class="btn sm gold pb-next" data-pbnext="1">${slideshowNextLabel(index, total, recapMode)}</button>
  </div>`;
}

export function canAutoPlayBattleRecap(result, compiled = null, opts = {}) {
  if (opts.norecap || opts.reducedMotion) return false;
  if (!result?.battle || result.battle.started) return false;
  const c = compiled || compilePlayback(result, opts.manifest || { heroes: {} });
  return Array.isArray(c?.beats) && c.beats.length > 0;
}

export function recapOutcomeLabel(result) {
  const b = result?.battle;
  if (!b) return '';
  if (b.cleared === 'victory' || b.status === 'victory') return 'Victory';
  if (b.cleared === 'defeat' || b.status === 'defeat') return 'Defeat';
  if (b.unfinished) return `Round ${b.round} complete`;
  if (b.status && b.status !== 'awaiting_orders') return String(b.status).replace(/_/g, ' ');
  return b.round != null ? `Round ${b.round} complete` : '';
}

export function beatStageHtml(beat, { reducedMotion = false } = {}) {
  if (!beat) return '';
  const motion = reducedMotion || beat.holdFrame ? ' reduced' : '';
  if (beat.kind === 'caption_hold') {
    return `<div class="pb-stage caption-hold${motion}"><div class="pb-badge">The tale continues</div></div>`;
  }
  if (beat.kind === 'mopup_pile') {
    const frames = (beat.pile || []).map((p, i) => cutinHtml(p, i, reducedMotion)).join('');
    return `<div class="pb-stage pile${motion}"><div class="pb-speed"></div>${frames}<div class="pb-stamp slam">${esc(beat.stamp || 'KO!')}</div></div>`;
  }
  if (beat.kind === 'enemy_impact' || beat.kind === 'mopup_quit') {
    const pct = beat.hpMax ? Math.max(0, Math.round(100 * (beat.hpAfter ?? 0) / beat.hpMax)) : 0;
    const before = beat.hpMax ? Math.max(0, Math.round(100 * (beat.hpBefore ?? beat.hpAfter ?? 0) / beat.hpMax)) : 0;
    const flag = beat.kind === 'mopup_quit' ? '<div class="pb-flag">🏳</div>' : '';
    const flee = beat.flee ? ' flee' : '';
    const shatter = beat.stamp === 'KO!' ? ' shatter' : '';
    return `<div class="pb-stage enemy${flee}${shatter}${motion}">
      <div class="pb-foe"><img src="${esc(beat.enemySprite || beat.asset?.src || '')}" alt="">${flag}<div class="pb-impact ${esc(beat.dtype || 'slash')}"></div></div>
      <div class="pb-foename">${esc(beat.actor)}</div>
      ${beat.hpMax ? `<div class="pb-hp"><i style="width:${before}%" data-to="${pct}"></i></div><div class="pb-hpnum">${esc(beat.hpAfter ?? 0)} / ${esc(beat.hpMax)}</div>` : ''}
      ${beat.damage ? `<div class="pb-dmg pop">−${esc(beat.damage)}</div>` : ''}
      ${beat.stamp ? `<div class="pb-stamp slam">${esc(beat.stamp)}</div>` : ''}
    </div>`;
  }
  return `<div class="pb-stage hero${beat.highlight ? ' highlight' : ''}${motion}">${cutinHtml(beat, 0, reducedMotion)}</div>`;
}

function cutinHtml(beat, idx, reducedMotion) {
  const asset = beat.asset || {};
  const media = asset.kind === 'clip' && asset.src
    ? `<video class="pb-media" autoplay playsinline muted poster="${esc(asset.poster || '')}" src="${esc(asset.src)}"></video>`
    : asset.kind === 'still' && asset.src
      ? `<img class="pb-media" src="${esc(asset.src)}" alt="">`
      : `<div class="pb-badge">${esc(beat.actor || 'Hero')}</div>`;
  const say = beat.say ? `<div class="pb-bubble">${esc(beat.say)}</div>` : '';
  const dmg = beat.damage != null ? `<div class="pb-dmg pop">${beat.crit ? 'CRIT! ' : ''}−${esc(beat.damage)}</div>` : (beat.heal != null ? `<div class="pb-dmg heal pop">+${esc(beat.heal)}</div>` : '');
  const stamp = beat.stamp ? `<div class="pb-stamp slam">${esc(beat.stamp)}</div>` : '';
  const fx = (beat.fx || []).map(f => `<i class="pb-fx ${esc(f)}"></i>`).join('');
  return `<div class="pb-cutin${beat.highlight ? ' hi' : ''}${reducedMotion ? ' reduced' : ''}" style="--i:${idx}">
    <div class="pb-frame">${media}${fx}</div>
    <div class="pb-name">${esc(beat.actor || '')}</div>
    ${say}${dmg}${stamp}
  </div>`;
}

let MANIFEST_CACHE = null;
export async function loadCutinManifest(fetchImpl = globalThis.fetch) {
  if (MANIFEST_CACHE) return MANIFEST_CACHE;
  try {
    const r = await fetchImpl(CUTIN_MANIFEST_URL);
    MANIFEST_CACHE = r?.ok ? await r.json() : { heroes: {} };
  } catch { MANIFEST_CACHE = { heroes: {} }; }
  return MANIFEST_CACHE;
}

export function resetManifestCache() { MANIFEST_CACHE = null; }

function reducedMotionPref() {
  try { return !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches; } catch { return false; }
}

export function expandPlayBeats(beats) {
  const out = [];
  for (const b of beats || []) {
    if (b.kind === 'mopup_pile' && Array.isArray(b.pile) && b.pile.length) {
      b.pile.forEach((p, i) => out.push({
        kind: 'highlight',
        actor: p.actor,
        slug: p.slug,
        slot: p.slot,
        highlight: true,
        asset: p.asset,
        say: p.say || null,
        stamp: i === b.pile.length - 1 ? 'PILE ON!' : null,
        durationMs: TIMING.pile,
        fx: ['speedlines', 'slash'],
      }));
    } else out.push(b);
  }
  return out;
}

function compactEndHtml() {
  return `<div class="pb-end compact" data-pbend="1">
    <div class="title">Round complete</div>
    <div class="pb-end-actions">
      <button type="button" class="btn gold" data-pbreplay="1">Replay</button>
      <button type="button" class="btn" data-pbback="1">Close</button>
    </div>
  </div>`;
}

function stopBeatMedia(root) {
  if (!root) return;
  root.querySelectorAll('video').forEach(v => {
    try { v.pause(); } catch {}
    try { v.removeAttribute('src'); v.load?.(); } catch {}
  });
}

export async function playCompiled(compiled, {
  finisherOnly = false,
  reducedMotion = reducedMotionPref(),
  recapMode = false,
  captions = null,
  summaryHtml = '',
  onClose = null,
  onFinish = null,
  onReadFull = null,
} = {}) {
  if (typeof document === 'undefined') return null;
  const beats = expandPlayBeats(finisherOnly ? finisherBeats(compiled) : (compiled?.beats || []));
  const slides = buildSlideshowSlides(beats, captions);
  if (!slides.length) return null;
  document.querySelector('.pb-overlay')?.remove();
  const overlay = document.createElement('div');
  overlay.className = 'pb-overlay pb-slideshow';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', recapMode ? 'Battle recap slideshow' : 'Battle playback slideshow');
  overlay.innerHTML = `<div class="pb-chrome"><button type="button" class="btn sm gold pb-skip" data-pbskip="1">Skip</button><button type="button" class="btn sm ghost pb-close" data-pbclose="1" aria-label="Close">×</button></div><div class="pb-board"></div><div class="pb-caption" hidden></div>${slideshowNavHtml({ index: 0, total: slides.length, recapMode })}`;
  document.body.appendChild(overlay);
  document.body.classList.add('pb-open');
  const board = overlay.querySelector('.pb-board');
  const captionEl = overlay.querySelector('.pb-caption');
  const skipBtn = overlay.querySelector('[data-pbskip]');
  let nav = overlay.querySelector('[data-pbnav]');
  let index = 0; let timer = null; let closed = false; let ending = false; let finished = false; let gen = 0; let animating = false;
  const hideCaption = () => {
    captionEl.hidden = true;
    captionEl.textContent = '';
    overlay.classList.remove('has-caption');
  };
  const syncNav = () => {
    const html = slideshowNavHtml({ index, total: slides.length, recapMode });
    if (nav) nav.outerHTML = html;
    else overlay.insertAdjacentHTML('beforeend', html);
    nav = overlay.querySelector('[data-pbnav]');
    if (nav) nav.hidden = !!ending;
  };
  const settle = (myGen) => {
    if (closed || ending || myGen !== gen) return;
    animating = false;
    overlay.classList.add('pb-settled');
    overlay.classList.remove('pb-animating');
    const bar = board.querySelector('.pb-hp i');
    if (bar) bar.style.width = (bar.dataset.to || '0') + '%';
    board.querySelectorAll('video').forEach(v => { try { v.pause(); } catch {} });
  };
  const cancelInFlight = () => {
    gen += 1;
    clearTimeout(timer);
    timer = null;
    animating = false;
    stopBeatMedia(board);
    overlay.classList.remove('pb-animating');
  };
  const close = () => {
    if (closed) return; closed = true;
    cancelInFlight();
    overlay.remove();
    document.body.classList.remove('pb-open');
    document.removeEventListener('keydown', onKey);
    try { onClose?.(); } catch {}
  };
  const showEnd = () => {
    if (closed) return;
    ending = true;
    cancelInFlight();
    hideCaption();
    if (skipBtn) skipBtn.hidden = true;
    overlay.classList.add('pb-ended');
    overlay.classList.remove('pb-settled', 'has-caption');
    if (nav) nav.hidden = true;
    board.innerHTML = recapMode && summaryHtml ? summaryHtml : compactEndHtml();
    if (!finished) {
      finished = true;
      try { onFinish?.(); } catch {}
    }
  };
  const showSlide = (nextIndex) => {
    if (closed || ending) return;
    if (nextIndex >= slides.length) { showEnd(); return; }
    if (nextIndex < 0) nextIndex = 0;
    cancelInFlight();
    const myGen = gen;
    index = nextIndex;
    const beat = slides[index];
    overlay.classList.remove('pb-settled', 'pb-ended');
    overlay.classList.add('pb-animating');
    if (skipBtn) skipBtn.hidden = false;
    board.innerHTML = beatStageHtml(beat, { reducedMotion: reducedMotion || !!beat.holdFrame });
    if (beat.caption) {
      captionEl.hidden = false;
      captionEl.textContent = beat.caption;
      overlay.classList.add('has-caption');
    } else hideCaption();
    syncNav();
    const bar = board.querySelector('.pb-hp i');
    if (bar) {
      if (beat.holdFrame || reducedMotion) bar.style.width = (bar.dataset.to || '0') + '%';
      else requestAnimationFrame(() => { if (myGen === gen) bar.style.width = (bar.dataset.to || '0') + '%'; });
    }
    if (!beat.holdFrame) board.querySelector('video')?.play?.().catch(() => {});
    const wait = (beat.holdFrame || reducedMotion) ? TIMING.reduced : (beat.durationMs || TIMING.standard);
    animating = true;
    timer = setTimeout(() => settle(myGen), wait);
  };
  const replay = () => {
    if (closed) return;
    ending = false;
    if (skipBtn) skipBtn.hidden = false;
    overlay.classList.remove('pb-ended');
    showSlide(0);
  };
  const goNext = () => {
    if (closed) return;
    if (ending) return;
    showSlide(index + 1);
  };
  const goBack = () => {
    if (closed || ending || index <= 0) return;
    showSlide(index - 1);
  };
  const skipOrClose = () => {
    if (ending) { close(); return; }
    if (recapMode) showEnd();
    else close();
  };
  const onKey = e => {
    if (e.key === 'Escape') { e.preventDefault(); skipOrClose(); return; }
    if (ending || closed) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); goBack(); return; }
    if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'Enter') {
      if (e.target?.closest?.('button, a, input, textarea')) return;
      e.preventDefault();
      goNext();
    }
  };
  overlay.addEventListener('click', e => {
    if (e.target.closest('[data-pbclose], [data-pbback]')) { close(); return; }
    if (e.target.closest('[data-pbskip]')) { skipOrClose(); return; }
    if (e.target.closest('[data-pbreplay]')) { replay(); return; }
    if (e.target.closest('[data-pbread]')) {
      close();
      try { onReadFull?.(); } catch {}
      return;
    }
    if (e.target.closest('[data-pbprev]')) { goBack(); return; }
    if (e.target.closest('[data-pbnext]')) { goNext(); return; }
  });
  document.addEventListener('keydown', onKey);
  showSlide(0);
  return { close, overlay, replay, next: goNext, back: goBack, get index() { return index; }, get animating() { return animating; } };
}

export async function playBattle(input, {
  finisherOnly = false,
  manifest = null,
  recapMode = false,
  captions = null,
  summaryHtml = '',
  onClose = null,
  onFinish = null,
  onReadFull = null,
} = {}) {
  const man = manifest || await loadCutinManifest();
  const compiled = compilePlayback(input, man);
  const caps = captions || (recapMode ? splitRecapCaptions(recapNarrationOf(input)) : null);
  return playCompiled(compiled, { finisherOnly, recapMode, captions: caps, summaryHtml, onClose, onFinish, onReadFull });
}
