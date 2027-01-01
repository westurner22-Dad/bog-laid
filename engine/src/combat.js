// Combat: initiative, turns, attacks, damage, spells, concentration, death saves, battle orders (1 round per
// night; a mid-round resume finishes that round and stops at the boundary) with stop triggers, absentee stances, and pause/resume at the 9 PM PT cutoff. Each turn is one event.
import { deriveSheet, mod, twoWeaponOn, marginDamageOn, MARGIN_DAMAGE_NIGHT, allRulesOn } from './character.js';
import { itemDef, componentFor, ITEMS } from './rules/items.js';
import { spellModel, cantripDice, spellTargeting, isPointPlacedSpell } from './rules/spellEffects.js';
import { namedSquareFromAction } from './squares.js';
import { CONDITIONS, flag } from './rules/conditions.js';
import { monsterTemplate, NPC_ON_HIT, MONSTERS } from './monsters.js';
import { SPECIES } from './rules/origins.js';
import SRD from '../srd/data/srd.js';
import { evaluateMopUp } from './mopUp.js';
import { normalizeHazards, normalizeTelegraphs, hazardInRange, activeTelegraphs, telegraphStillActive, hazardAoeCells, chebyshev } from './phase2.js';

export const STOP = { ally_down: 'An ally dropped to 0 HP', new_enemy: 'New enemies arrived', boss_phase: 'The boss changed phase', concentration_broken: 'Concentration broke', order_impossible: 'An order could not be carried out', round_limit: 'One round resolved', victory: 'Victory', defeat: 'The party fell', fled: 'The party fled' };
export const STANCES = { cautious: 'Dodge when threatened, hold ground, spend nothing', support: 'Help / heal-cantrip / stabilize allies, free attacks otherwise', aggressive: 'Attack the nearest enemy with the best free attack' };

// ---------- accessors
const enc = g => g.state.encounter;
const C = (g, uid) => enc(g)?.combatants[uid];
const base = c => (c.kind === 'pc' ? ['chars', c.cid] : ['encounter', 'combatants', c.uid]);
const obj = (g, c) => g.get(base(c));
const ch = (g, c) => g.state.chars[c.cid];
// From the two-weapon night on, a weapon in the off-hand slot is not a normal attack choice: it is only used for the off-hand attack.
const sheet = (g, c) => { const s = deriveSheet(ch(g, c)); return twoWeaponOn(g) && s.attacks.some(a => a.offhand) ? { ...s, attacks: s.attacks.filter(a => !a.offhand), offhandAttacks: s.attacks.filter(a => a.offhand) } : s; };
export const hpOf = (g, c) => obj(g, c).hp.cur;
const maxHp = (g, c) => (c.kind === 'pc' ? sheet(g, c).hpMax : c.maxHp);
const conds = (g, c) => obj(g, c).conditions || [];
const effects = (g, c) => obj(g, c).effects || [];
const hasCond = (g, c, id) => conds(g, c).some(x => x.id === id);
const hasEff = (g, c, id) => effects(g, c).some(x => x.id === id);
const isDead = (g, c) => (c.kind === 'pc' ? ch(g, c).death.dead : hpOf(g, c) <= 0) || c.fled;
const conscious = (g, c) => !isDead(g, c) && hpOf(g, c) > 0 && !flag(conds(g, c), 'noActions');
const up = (g, c) => !isDead(g, c) && hpOf(g, c) > 0;
const side = (g, s) => Object.values(enc(g).combatants).filter(c => c.side === s);
const foesOf = (g, c) => side(g, c.side === 'party' ? 'foe' : 'party');
const alliesOf = (g, c) => side(g, c.side);
function setConds(g, c, list) { g.set([...base(c), 'conditions'], list); }
function setEffects(g, c, list) { g.set([...base(c), 'effects'], list); }
function addCond(g, c, cond) { if (c.condImmune?.includes(cond.id)) return false; const l = conds(g, c).filter(x => x.id !== cond.id); l.push(cond); setConds(g, c, l); return true; }
function remCond(g, c, id) { if (hasCond(g, c, id)) setConds(g, c, conds(g, c).filter(x => x.id !== id)); }
function addEff(g, c, e) { const l = effects(g, c).filter(x => !(x.id === e.id && x.src === e.src)); l.push(e); setEffects(g, c, l); }
function remEff(g, c, pred) { const l = effects(g, c); const k = l.filter(x => !pred(x)); if (k.length !== l.length) setEffects(g, c, k); }
const say = (g, s) => g.note(s);
const trig = (g, id, detail) => { if (!g.triggers.some(t => t.id === id)) g.triggers.push({ id, detail }); };

// ---------- geometry (5-ft squares, Chebyshev distance between footprints)
export function dist(a, b) {
  const ax2 = a.pos[0] + (a.size || 1) - 1, ay2 = a.pos[1] + (a.size || 1) - 1, bx2 = b.pos[0] + (b.size || 1) - 1, by2 = b.pos[1] + (b.size || 1) - 1;
  const dx = Math.max(0, b.pos[0] - ax2, a.pos[0] - bx2), dy = Math.max(0, b.pos[1] - ay2, a.pos[1] - by2); return 5 * Math.max(dx, dy);
}
// ---------- post-Dylan-fight rules (Wes, Nov 19 2026 8:23 PM PT, "make the adjustments from the list")
// Gated on the night: battles started (and spells cast) from Night 20 on use them; Nights 1-19 played on the old
// rules and their logs replay untouched (replay applies recorded ops, never re-runs these rules).
export const RULES_V2_NIGHT = 20;
export const rulesV2 = g => allRulesOn(g) || ((g.state.encounter ? g.state.encounter.startedNight : g.state.meta?.night) || 0) >= RULES_V2_NIGHT;
// List item 3: 10-ft squares (a 30 ft speed is 3 squares). Touching squares still count as 5 ft (melee reach),
// so every "within 5 ft" rule keeps working; beyond that each square is 10 ft. Old battles stay on 5-ft squares.
export const squareFt = g => (rulesV2(g) ? 10 : 5);
function D(g, a, b) { const k = dist(a, b) / 5; const ft = squareFt(g); return ft === 5 || k <= 1 ? 5 * k : ft * k; }
// Line of sight for redirected Scorching Rays: a wall square strictly between two footprints blocks the ray.
function footprint(c) { const s = c.size || 1; const cells = []; for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) cells.push([c.pos[0] + x, c.pos[1] + y]); return cells; }
function lineCells(x0, y0, x1, y1) {
  const cells = []; let dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, err = dx - dy, x = x0, y = y0;
  while (true) { cells.push([x, y]); if (x === x1 && y === y1) break; const e2 = 2 * err; if (e2 > -dy) { err -= dy; x += sx; } if (e2 < dx) { err += dx; y += sy; } }
  return cells;
}
function hasLos(g, a, b) {
  for (const [x0, y0] of footprint(a)) for (const [x1, y1] of footprint(b)) {
    if (lineCells(x0, y0, x1, y1).slice(1, -1).every(([x, y]) => terrain(g, x, y) !== 'wall')) return true;
  }
  return false;
}
function spellRangeFt(sp) { return parseInt(sp?.range) || (/touch/i.test(sp?.range || '') ? 5 : /self/i.test(sp?.range || '') ? 0 : 60); }
function pointCombatant(named) { return named ? { pos: [...named.pos], size: 1, name: named.label, point: true, uid: null } : null; }
function namedSquareWhy(g, c, sp, named) {
  if (!named) return null;
  if (!inMap(g, named.x, named.y, 1)) return 'off the map';
  const dest = pointCombatant(named);
  if (D(g, c, dest) > spellRangeFt(sp)) return 'out of range';
  if (!hasLos(g, c, dest)) return 'out of line of sight';
  return null;
}
// After movement: a named square becomes the origin when it is on the map, in range, and in sight.
// Otherwise the current nearest-foe placement stays in force.
function applyNamedSquare(g, c, act, fallback, extraText = '') {
  if (!act || act.do !== 'cast' || !isPointPlacedSpell(act.spell)) return fallback;
  const named = namedSquareFromAction(act, extraText);
  if (!named) return fallback;
  const sp = SRD.spells[act.spell]; const why = namedSquareWhy(g, c, sp, named);
  if (why) {
    say(g, `${c.name}'s named square ${named.label} is ${why}; ${sp?.name || act.spell} falls back to the nearest foe.`);
    return fallback;
  }
  say(g, `${c.name} places ${sp?.name || act.spell} on ${named.label}.`);
  return pointCombatant(named);
}
// speeds round to whole squares (halves round up: 25 ft = 3 squares, 5 ft = 1 square)
const squaresBudget = (g, ft) => { const sq = squareFt(g); return sq === 5 ? ft : Math.round(ft / sq) * sq; };
// List item 4: enemy AC flattened by difficulty; attack bonuses drop by the same amount the AC dropped (never raised).
// Content may tag a foe tier: 'Easy' | 'Medium' | 'Hard'; untagged bosses are Hard, everyone else Medium.
export const ENEMY_AC = { Easy: 8, Medium: 10, Hard: 13 };
// Enemy AC by hit rate (Wes, Dec 1 2026, from Night 67 on; battles started on Nights 20-66 keep the table above). Hit rate for a +5 party
// attacker is (26 - AC) / 20, so: Easy / side-board fights 70% = AC 12, main-quest fights 65% = AC 13, boss fights 60% = AC 14.
// Content can nudge a foe with acAdj (-1, 0 or +1: soft or small foes -1, armoured or hard-to-hit foes +1), so a side-board crowd runs AC 11 to 12.
// Untagged foes are Medium (main quest), untagged bosses are Hard. Attack bonuses still drop by whatever the AC fell from the template.
export const ENEMY_AC_V3 = { Easy: 12, Medium: 13, Hard: 14 };
// Foe fix (Wes, Dec 6 2026 8:33 AM PT: "Yes, fix all enemy attacks ... make sure all attacks spells and movements work for both the Enemy
// and the players"). From the fix night on (Night 81 in BoG V; Night 12 in L.A.I.D.): foe attack bonuses keep their SRD value (the flattened AC no longer drags them down, which had left the
// Clerk-Armor, guards and goblins at +0 or +1), the missing Homunculus bite and fly speeds are back, foes path around blockers, archers shoot,
// melee foes Dash when they can't reach, single-target save spells hit one target, and Dodge no longer roots a hero who ordered a move.
// BoG: L.A.I.D. (allRulesOn tables): the open Velvet Trapdoor round 2 (Night 12) is the first round under the fix. Saves without
// allRulesOn keep the shared BoG V gate (Night 81), so the inherited engine tests and every earlier Laid round replay as before.
export const FOE_FIX_NIGHT = 12; export const FOE_FIX_NIGHT_BOG5 = 81;
export const foeFixOn = g => { const n = (g?.state?.meta?.night) || 0; return (allRulesOn(g) && n >= FOE_FIX_NIGHT) || n >= FOE_FIX_NIGHT_BOG5; };
// L.A.I.D. audit: on 10-ft squares a Large creature (10 ft across) fills one square, not a 2x2 block (20 ft); Huge/Gargantuan fill 2x2.
// Night 14+ (Wes, Dec 6 2026): a failed save on a push spell (Thunderwave) moves the creature; earlier rounds replay as played
export const PUSH_SPELL_NIGHT = 14;
export const pushSpellOn = g => allRulesOn(g) && ((g?.state?.meta?.night) || 0) >= PUSH_SPELL_NIGHT;
// Night 16+ (Wes, Dec 6 2026): a failed order (Thunderwave out of range, no slot, and the like) loses only that action; movement, a valid bonus, the rest of the turn and the rest of the round play on. A corrupt order still hard-stops. Earlier nights replay as played.
export const ORDER_CONTINUE_NIGHT = 16;
export const orderContinueOn = g => allRulesOn(g) && ((g?.state?.meta?.night) || 0) >= ORDER_CONTINUE_NIGHT;
const failOrder = (g, detail, { corrupt = false, line } = {}) => {
  if (line && orderContinueOn(g) && !corrupt) say(g, line);
  if (corrupt || !orderContinueOn(g)) trig(g, 'order_impossible', detail);
  else trig(g, 'order_failed', detail);
};
export const gridSize = (g, s = 1) => (foeFixOn(g) && squareFt(g) === 10 ? Math.max(1, Math.ceil((s || 1) / 2)) : s);
// 2024 single-target save spells (the engine used to spread every save spell to up to 3 foes within 5 ft of the target)
export const SINGLE_TARGET_SAVE = new Set(['vicious_mockery', 'sacred_flame', 'dissonant_whispers', 'phantasmal_force', 'phantasmal_killer', 'mind_spike', 'blight', 'contagion', 'bestow_curse', 'befuddlement', 'harm', 'finger_of_death', 'disintegrate', 'inflict_wounds', 'hellish_rebuke', 'ensnaring_strike', 'toll_the_dead', 'mind_sliver', 'heat_metal', 'poison_spray']);
// self-range area spells start at the caster: the target has to be within the area's size (Thunderwave 15 ft cube, Burning Hands 15 ft cone)
export const selfAreaFt = sp => { if (!/^self/i.test(String(sp?.range || ''))) return null; const m = String(sp.text || '').match(/\b(\d+)-foot(?:-radius)?[- ](?:radius|cube|cone|line|sphere|emanation|cylinder)/i); return m ? +m[1] : null; };
export function flattenFoe(tpl, f = {}, v3 = false, keepToHit = false) {
  const table = v3 ? ENEMY_AC_V3 : ENEMY_AC; const tier = table[f.tier] ? f.tier : f.boss ? 'Hard' : 'Medium'; const ac = table[tier] + (v3 ? Math.max(-1, Math.min(1, +f.acAdj || 0)) : 0); const drop = Math.max(0, tpl.ac - ac);
  // Wes, Nov 19 2026: attack bonuses drop with AC but never below +0; ones already at +0 or lower stay as they are
  return { ...tpl, ac, attacks: (tpl.attacks || []).map(a => ({ ...a, toHit: keepToHit ? a.toHit : a.toHit > 0 ? Math.max(0, a.toHit - drop) : a.toHit })), ...(f.metal ? { metalBody: true } : {}) };
}
// creatures that are themselves the metal (Heat Metal can't be dropped). Content can mark any foe with metal: true.
export const METAL_FOES = new Set(['animated_armor', 'animated_flying_sword', 'iron_golem', 'shield_guardian']);
export const isMetalBody = t => !!(t && (t.metalBody || METAL_FOES.has(t.monster)));
const occupied = (g, mover, x, y) => Object.values(enc(g).combatants).some(o => o.uid !== mover.uid && !isDead(g, o) && x + (mover.size || 1) - 1 >= o.pos[0] && x <= o.pos[0] + (o.size || 1) - 1 && y + (mover.size || 1) - 1 >= o.pos[1] && y <= o.pos[1] + (o.size || 1) - 1);
const terrain = (g, x, y) => enc(g).map.terrain?.[`${x},${y}`] || null;
const inMap = (g, x, y, s = 1) => x >= 0 && y >= 0 && x + s - 1 < enc(g).map.w && y + s - 1 < enc(g).map.h;
function speedOf(g, c) {
  let s = c.kind === 'pc' ? sheet(g, c).speed : c.speed - (c.tactics?.exhaustion || 0);
  if (flag(conds(g, c), 'speed0') || hasCond(g, c, 'grappled')) return 0;
  if (effects(g, c).some(e => e.id === 'slow')) s = Math.max(0, s - 10);
  if (c.kind !== 'pc' && effects(g, c).some(e => e.id === 'longstrider')) s += 10;
  return s;
}
// greedy step-by-step movement toward a goal distance; triggers opportunity attacks; returns feet used
// shortest path (Dijkstra over free squares, difficult terrain costs double) to the nearest square within wantDist of the goal;
// if none is reachable, toward the reachable square closest to the goal. Returns the list of steps [{x, y, cost}], or null.
function pathToward(g, c, goal, wantDist) {
  const e = enc(g); const W = e.map.w, H = e.map.h, sq = squareFt(g); const key = (x, y) => y * W + x;
  const distTo = (x, y) => D(g, { pos: [x, y], size: c.size }, goal);
  const best = new Map([[key(c.pos[0], c.pos[1]), { x: c.pos[0], y: c.pos[1], g: 0, prev: null }]]); const open = [best.get(key(c.pos[0], c.pos[1]))]; const done = new Set();
  while (open.length) {
    open.sort((a, b) => a.g - b.g || distTo(a.x, a.y) - distTo(b.x, b.y)); const n = open.shift(); const k = key(n.x, n.y); if (done.has(k)) continue; done.add(k);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      if (!dx && !dy) continue; const x = n.x + dx, y = n.y + dy;
      if (!inMap(g, x, y, c.size) || occupied(g, c, x, y) || terrain(g, x, y) === 'wall') continue;
      const cost = n.g + (terrain(g, x, y) === 'difficult' ? 2 * sq : sq); const kk = key(x, y);
      if (!best.has(kk) || best.get(kk).g > cost) { const m = { x, y, g: cost, prev: n }; best.set(kk, m); open.push(m); }
    }
  }
  const nodes = [...best.values()].filter(n => n.prev); if (!nodes.length) return null;
  const inReach = nodes.filter(n => distTo(n.x, n.y) <= wantDist);
  const here = distTo(c.pos[0], c.pos[1]);
  const pick = inReach.length ? inReach.sort((a, b) => a.g - b.g || distTo(a.x, a.y) - distTo(b.x, b.y))[0] : nodes.filter(n => distTo(n.x, n.y) < here).sort((a, b) => distTo(a.x, a.y) - distTo(b.x, b.y) || a.g - b.g)[0];
  if (!pick) return null; const steps = []; for (let n = pick; n.prev; n = n.prev) steps.unshift({ x: n.x, y: n.y, cost: n.g - n.prev.g }); return steps;
}
function moveToward(g, T, c, goal, wantDist, budget) {
  budget = squaresBudget(g, budget); let used = 0; const st = enc(g);
  const path = foeFixOn(g) && D(g, c, goal) > wantDist ? pathToward(g, c, goal, wantDist) || [] : null;
  while (used < budget && D(g, c, goal) > wantDist && up(g, c)) {
    let best = null;
    if (path) { const s = path.shift(); if (!s || used + s.cost > budget || occupied(g, c, s.x, s.y)) break; best = { ...s, d: D(g, { pos: [s.x, s.y], size: c.size }, goal) }; } else {
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      if (!dx && !dy) continue; const x = c.pos[0] + dx, y = c.pos[1] + dy;
      if (!inMap(g, x, y, c.size) || occupied(g, c, x, y) || terrain(g, x, y) === 'wall') continue;
      const sq = squareFt(g); const cost = terrain(g, x, y) === 'difficult' ? 2 * sq : sq; if (used + cost > budget) continue;
      const d = D(g, { pos: [x, y], size: c.size }, goal); if (!best || d < best.d || (d === best.d && cost < best.cost)) best = { x, y, d, cost };
    }
    if (!best || best.d >= D(g, c, goal)) break; }
    // opportunity attacks: leaving an enemy's reach
    if (!T.disengaged) for (const f of foesOf(g, c)) {
      if (!conscious(g, f) || !st.combatants[f.uid].reaction) continue;
      if (f.kind === 'npc' && hasCond(g, f, 'phantasm')) continue; // busy with the Phantasmal Force illusion
      const reach = f.kind === 'pc' ? Math.max(5, ...sheet(g, f).attacks.filter(a => a.melee).map(a => a.reach)) : 5;
      if (D(g, c, f) <= reach && D(g, { pos: [best.x, best.y], size: c.size }, f) > reach) {
        if (f.kind === 'pc' && T.orders?.[f.cid]?.reactions?.opportunity === false) continue;
        g.set(['encounter', 'combatants', f.uid, 'reaction'], false); say(g, `${f.name} makes an opportunity attack on ${c.name}.`);
        const FT = { attacker: f, orders: T.orders, oa: true }; const atk = f.kind === 'pc' ? bestWeapon(g, f, c, true) : f.attacks.find(a => a.melee) || f.attacks[0];
        if (atk) { const shot = chooseLoadingAttack(g, FT, f, c, atk); if (shot) attack(g, FT, f, c, shot); } if (!up(g, c)) return used;
      }
    }
    c = C(g, c.uid); g.set(['encounter', 'combatants', c.uid, 'pos'], [best.x, best.y]); c = C(g, c.uid); used += best.cost;
  }
  return used;
}

// ---------- d20 tests
function d20Test(g, c, kind, { adv = false, dis = false, why = '' } = {}) {
  const o = obj(g, c); const ex = o.exhaustion || 0;
  if (kind === 'attack' || kind === 'check') { if (flag(conds(g, c), 'attackDis') && kind === 'attack') dis = true; if (kind === 'check' && flag(conds(g, c), 'checkDis')) dis = true; }
  const luck = c.kind === 'pc' && !!SPECIES[ch(g, c).species].luck;
  const r = g.d20({ adv, dis, luck }, `${c.name} ${kind}${why ? ' ' + why : ''}`); let bonus = -2 * ex; const parts = ex ? [{ src: `Exhaustion ${ex}`, v: -2 * ex }] : [];
  if (kind !== 'check' && effects(g, c).some(e => e.id === 'bless')) { const b = g.roll('1d4', {}, 'Bless').total; bonus += b; parts.push({ src: 'Bless', v: b }); }
  if (kind !== 'check' && effects(g, c).some(e => e.id === 'bane')) { const b = g.roll('1d4', {}, 'Bane').total; bonus -= b; parts.push({ src: 'Bane', v: -b }); }
  return { ...r, bonus, parts };
}
// Margin-of-success damage (Nights 67+): margin 4 or less is a glancing -2 (never below 1), 5 to 9 is solid (no change), 10 or more is heavy +2.
export const marginBand = m => (m <= 4 ? { band: 'glancing', adj: -2 } : m >= 10 ? { band: 'heavy', adj: 2 } : { band: 'solid', adj: 0 });
const marginTag = (band, margin, adj) => ` [${band}, margin ${margin}${adj ? `: ${adj > 0 ? '+' : ''}${adj} damage` : ''}]`;
// a failed damaging save: margin = DC - the save total (an auto-fail counts as a total of 0)
export function failedSave(g, v, r, dc) {
  if (!marginDamageOn(g) || !(v > 0) || r.ok) return { v, tag: '', adj: 0, band: null, margin: null };
  const margin = dc - (r.total || 0); const { band, adj } = marginBand(margin);
  return { v: adj < 0 ? Math.max(1, v + adj) : v + adj, tag: marginTag(band, margin, adj), adj, band, margin };
}
function saveRoll(g, c, ab, dc, why) {
  if (['str', 'dex'].includes(ab) && flag(conds(g, c), 'autoFailStrDex')) { say(g, `${c.name} auto-fails the ${ab.toUpperCase()} save (${why}).`); return { ok: false, total: 0, auto: true }; }
  let m, adv = false, dis = false;
  if (c.kind === 'pc') { const s = sheet(g, c); m = s.saves[ab].v; if (ab === 'str' && hasEff(g, c, 'rage')) adv = true; if (ab === 'dex' && ch(g, c).cls === 'barbarian' && ch(g, c).level >= 2 && !flag(conds(g, c), 'noActions')) adv = true; }
  else { m = c.saves[ab] + (hasEff(g, c, 'warding_bond') ? 1 : 0); }
  if (ab === 'dex' && hasCond(g, c, 'restrained')) dis = true;
  const enh = effects(g, c).find(e => e.id === 'enhance_ability'); if (enh && enh.ability === ab) adv = true;
  if (ab === 'str' && hasEff(g, c, 'enlarge')) adv = true;
  if (ab === 'str' && hasEff(g, c, 'reduce')) dis = true;
  const r = d20Test(g, c, 'save', { adv, dis, why: `${ab.toUpperCase()} save vs DC ${dc} (${why})` }); const total = r.nat + m + r.bonus;
  return { ok: total >= dc, total, nat: r.nat, mod: m, bonus: r.bonus };
}

// ---------- damage / healing / death
const WARD_TYPES = ['Aberration', 'Celestial', 'Elemental', 'Fey', 'Fiend', 'Undead'];
function endWardingBond(g, tgt, why) {
  tgt = C(g, tgt.uid) || tgt; const bond = effects(g, tgt).find(e => e.id === 'warding_bond'); if (!bond) return;
  remEff(g, tgt, e => e.id === 'warding_bond');
  const caster = C(g, bond.src); if (caster) remEff(g, caster, e => e.id === 'warding_bond_caster' && e.partner === tgt.uid);
  say(g, `Warding Bond on ${tgt.name} ends${why ? ` (${why})` : ''}.`);
}
function endBondsFor(g, c) {
  if (!enc(g)) return;
  for (const x of Object.values(enc(g).combatants)) {
    if (effects(g, x).some(e => e.id === 'warding_bond' && (e.src === c.uid || x.uid === c.uid))) endWardingBond(g, x, c.uid === x.uid ? 'the bonded creature fell' : 'the caster fell');
    if (effects(g, x).some(e => e.id === 'warding_bond_caster' && x.uid === c.uid)) {
      const partner = effects(g, x).find(e => e.id === 'warding_bond_caster')?.partner; remEff(g, x, e => e.id === 'warding_bond_caster');
      if (partner && C(g, partner)) endWardingBond(g, C(g, partner), 'the caster fell');
    }
  }
}
function shareWardingBond(g, T, tgt, dmg, type, opt) {
  if (opt?.fromBond || !(dmg > 0)) return;
  const bond = effects(g, tgt).find(e => e.id === 'warding_bond'); if (!bond) return;
  const caster = C(g, bond.src); if (!caster || isDead(g, caster) || hpOf(g, caster) <= 0) { endWardingBond(g, tgt, 'the caster is down'); return; }
  if (D(g, tgt, caster) > 60) { endWardingBond(g, tgt, 'more than 60 feet apart'); return; }
  say(g, `${caster.name} takes ${dmg} ${type} through Warding Bond.`);
  applyDamage(g, T, caster, dmg, type, { magical: true, fromBond: true });
  if (!C(g, caster.uid) || hpOf(g, C(g, caster.uid)) <= 0) endWardingBond(g, tgt, 'the caster dropped to 0 HP');
}
function breakCharmOnDamage(g, tgt, by) {
  if (!by || !hasCond(g, tgt, 'charmed')) return;
  const chm = conds(g, tgt).find(x => x.id === 'charmed' && x.spell === 'animal_friendship'); if (!chm) return;
  if (by.side === C(g, chm.src)?.side || by.uid === chm.src) { remCond(g, tgt, 'charmed'); say(g, `${tgt.name} is no longer charmed (Animal Friendship ends when it takes damage).`); }
}
function dismissSteed(g, steed) {
  if (!steed?.steed) return;
  g.set(['encounter', 'combatants', steed.uid, 'hp', 'cur'], 0); g.set(['encounter', 'combatants', steed.uid, 'fled'], true);
  say(g, `${steed.name} disappears.`);
}
function dismissSteedOf(g, caster) {
  if (!enc(g)) return;
  for (const x of Object.values(enc(g).combatants)) if (x.steed && x.master === caster.uid && up(g, x)) dismissSteed(g, x);
}
function breakInvisibility(g, c) {
  if (!c) return;
  if (hasCond(g, c, 'invisible') || hasEff(g, c, 'invisibility')) { remCond(g, c, 'invisible'); remEff(g, c, e => e.id === 'invisibility'); say(g, `${c.name} is visible again.`); }
}
export function squareFtOf(g) { return squareFt(g); }
export function zoneContains(g, zone, pos) {
  if (!zone || !pos) return false;
  const origin = zone.follow && C(g, zone.follow) ? C(g, zone.follow).pos : zone.origin;
  if (!origin) return false;
  return D(g, { pos: origin, size: 1 }, { pos, size: 1 }) <= (zone.radiusFt || 0);
}
export function zoneSquares(g, zone) {
  const e = enc(g); if (!e?.map || !zone) return [];
  const out = []; for (let y = 0; y < e.map.h; y++) for (let x = 0; x < e.map.w; x++) if (zoneContains(g, zone, [x, y])) out.push([x, y]);
  return out;
}
function addZone(g, zone) { const list = [...(enc(g).zones || [])]; list.push(zone); g.set(['encounter', 'zones'], list); }
function zoneSpec(id, m, up_) {
  const z = m.zone; if (!z) return null;
  return { radiusFt: (z.radiusFt || 0) + (z.radiusPerSlot || 0) * (up_ || 0), shape: z.shape || 'sphere', color: z.color, label: z.label || SRD.spells[id]?.name || id };
}
export function applyDamage(g, T, tgt, amount, type, opt = {}) {
  tgt = C(g, tgt.uid); if (isDead(g, tgt) || amount <= 0) return 0;
  let resist = [], immune = [], vuln = [];
  if (tgt.kind === 'pc') { resist = sheet(g, tgt).resist; } else { resist = tgt.resist; immune = tgt.immune; vuln = tgt.vuln; }
  if (flag(conds(g, tgt), 'resistAll')) resist = [...resist, type];
  if (hasEff(g, tgt, 'warding_bond')) { resist = [...resist, type]; }
  let dmg = amount; const why = [];
  if (immune.includes(type)) { dmg = 0; why.push('immune'); } else { if (resist.includes(type)) { dmg = Math.floor(dmg / 2); why.push('resisted'); } if (vuln.includes(type)) { dmg *= 2; why.push('vulnerable'); } }
  if (dmg <= 0) { say(g, `${tgt.name} takes no ${type} damage (${why.join(', ')}).`); return 0; }
  const finishDmg = dealt => { shareWardingBond(g, T, tgt, dealt, type, opt); breakCharmOnDamage(g, tgt, opt.by); return dealt; };
  const o = obj(g, tgt); let temp = o.hp.temp || 0, cur = o.hp.cur;
  const fromTemp = Math.min(temp, dmg); temp -= fromTemp; let rest = dmg - fromTemp;
  const max = maxHp(g, tgt);
  if (tgt.kind === 'pc') {
    const P = base(tgt); const c0 = ch(g, tgt);
    if (cur === 0) { // damage while at 0 HP
      g.set([...P, 'hp', 'temp'], temp);
      if (rest >= max) { kill(g, tgt, 'massive damage at 0 HP'); return finishDmg(dmg); }
      const f = c0.death.f + (opt.crit ? 2 : 1); g.set([...P, 'death', 'f'], Math.min(3, f)); g.set([...P, 'death', 'stable'], false); say(g, `${tgt.name} takes damage at 0 HP: ${opt.crit ? 2 : 1} death save failure(s).`);
      if (f >= 3) kill(g, tgt, 'three failed death saves'); return finishDmg(dmg);
    }
    let nhp = cur - rest;
    if (nhp <= 0) {
      const over = -nhp;
      if (over >= max) { g.set([...P, 'hp'], { cur: 0, temp }); kill(g, tgt, `massive damage (${over} over 0 ≥ ${max} max HP)`); return finishDmg(dmg); }
      const sh = sheet(g, tgt);
      if (SPECIES[c0.species].relentless && sh.resources.relentless_endurance?.left > 0) { g.set([...P, 'resSpent', 'relentless_endurance'], (c0.resSpent.relentless_endurance || 0) + 1); g.set([...P, 'hp'], { cur: 1, temp }); say(g, `${tgt.name}'s Relentless Endurance: drops to 1 HP instead.`); return finishDmg(dmg); }
      g.set([...P, 'hp'], { cur: 0, temp }); g.set([...P, 'death'], { s: 0, f: 0, stable: false, dead: false });
      addCond(g, tgt, { id: 'unconscious', src: 'dying' }); addCond(g, tgt, { id: 'prone', src: 'dying' });
      say(g, `${tgt.name} drops to 0 HP and is dying!`); endConcentration(g, tgt, 'unconscious'); trig(g, 'ally_down', tgt.name); remEff(g, tgt, e => e.id === 'rage');
      endBondsFor(g, tgt); dismissSteedOf(g, tgt);
      return finishDmg(dmg);
    }
    g.set([...P, 'hp'], { cur: nhp, temp });
  } else {
    const before = cur; const nhp = Math.max(0, cur - rest); g.set([...base(tgt), 'hp'], { cur: nhp, temp });
    if (tgt.boss && before > max / 2 && nhp <= max / 2 && nhp > 0) { trig(g, 'boss_phase', `${tgt.name} is bloodied`); g.set([...base(tgt), 'phase'], 2); }
    if (nhp === 0) { say(g, tgt.defeatText || `${tgt.name} falls.`); endConcentration(g, tgt, 'died');
      const by = opt.by && opt.by.kind === 'pc' ? ch(g, opt.by) : null; if (by && by.cls === 'warlock' && by.subclass === 'fiend') { const tmp = Math.max(1, deriveSheet(by).mods.cha + by.level); if (tmp > by.hp.temp) { g.set(['chars', by.id, 'hp', 'temp'], tmp); say(g, `${by.name}: Dark One's Blessing, ${tmp} temp HP.`); } } }
  }
  // concentration
  const o2 = obj(g, tgt);
  if (o2.conc && up(g, tgt)) { const dc = Math.min(30, Math.max(10, Math.floor(dmg / 2))); const r = saveRoll(g, tgt, 'con', dc, 'concentration'); if (!r.ok) { say(g, `${tgt.name} loses concentration on ${o2.conc.spell} (CON ${r.total} vs DC ${dc}).`); endConcentration(g, tgt, 'failed save'); } else say(g, `${tgt.name} keeps concentration (CON ${r.total} vs DC ${dc}).`); }
  if (tgt.kind !== 'pc' && hpOf(g, tgt) <= 0) dismissSteed(g, tgt);
  if (opt.by?.uid && enc(g)) {
    const dealt = dmg;
    const map = { ...(enc(g).roundDamage || {}) };
    map[opt.by.uid] = (map[opt.by.uid] || 0) + dealt;
    g.set(['encounter', 'roundDamage'], map);
  }
  if (tgt.boss && hpOf(g, tgt) <= 0) clearBossTelegraphs(g, tgt.uid, 'the boss is down');
  return finishDmg(dmg);
}
function kill(g, c, why) {
  if (c.kind !== 'pc') { g.set([...base(c), 'hp', 'cur'], 0); return; }
  const P = base(c); g.set([...P, 'hp', 'cur'], 0); g.set([...P, 'death'], { s: 0, f: 3, stable: false, dead: true });
  say(g, `${c.name} DIES (${why}).`); endConcentration(g, c, 'died'); trig(g, 'ally_down', `${c.name} died`);
  endBondsFor(g, c); dismissSteedOf(g, c);
}
export function heal(g, tgt, amt, src) {
  tgt = C(g, tgt.uid) || tgt; if (isDead(g, tgt)) return 0; const o = obj(g, tgt); const max = maxHp(g, tgt);
  const cur0 = o.hp.cur; const n = Math.min(max, cur0 + amt); const got = n - cur0; g.set([...base(tgt), 'hp', 'cur'], n);
  if (cur0 === 0 && n > 0 && tgt.kind === 'pc') { g.set([...base(tgt), 'death'], { s: 0, f: 0, stable: false, dead: false }); remCond(g, tgt, 'unconscious'); say(g, `${tgt.name} is back up!`); }
  say(g, `${tgt.name} regains ${got} HP (${src}).`); return got;
}
export function endConcentration(g, c, why) {
  const o = obj(g, c); if (!o?.conc) return; const sp = o.conc.spell; g.set([...base(c), 'conc'], null);
  const all = [...Object.values(g.state.encounter?.combatants || {}).filter(x => x.kind === 'npc'), ...Object.keys(g.state.chars).map(cid => ({ kind: 'pc', cid, uid: cid, name: g.state.chars[cid].name }))];
  for (const x of all) { const ob = obj(g, x); if (!ob) continue;
    if ((ob.effects || []).some(e => e.conc === c.uid)) setEffects(g, x, ob.effects.filter(e => e.conc !== c.uid));
    if ((ob.conditions || []).some(e => e.conc === c.uid)) setConds(g, x, ob.conditions.filter(e => e.conc !== c.uid)); }
  if (g.state.encounter?.zones) g.set(['encounter', 'zones'], g.state.encounter.zones.filter(z => z.conc !== c.uid && z.caster !== c.uid));
  if (g.state.encounter && ['failed save', 'unconscious', 'incapacitated'].includes(why)) trig(g, 'concentration_broken', `${c.name}: ${SRD.spells[sp]?.name || sp}`);
}
export function deathSave(g, c) {
  const c0 = ch(g, c); if (c0.death.dead || c0.death.stable || c0.hp.cur > 0) return;
  const r = d20Test(g, c, 'save', { why: 'death save' }); const tot = r.nat + r.bonus; const P = base(c);
  if (r.nat === 20) { heal(g, c, 1, 'natural 20 on a death save'); return; }
  if (r.nat === 1) { const f = c0.death.f + 2; g.set([...P, 'death', 'f'], Math.min(3, f)); say(g, `${c.name} rolls a natural 1 on a death save: two failures (${f}/3).`); if (f >= 3) kill(g, c, 'three failed death saves'); return; }
  if (tot >= 10) { const s = c0.death.s + 1; g.set([...P, 'death', 's'], s); say(g, `${c.name} death save: ${tot} (success ${s}/3).`); if (s >= 3) { g.set([...P, 'death'], { s: 0, f: 0, stable: true, dead: false }); say(g, `${c.name} is stable.`); } }
  else { const f = c0.death.f + 1; g.set([...P, 'death', 'f'], f); say(g, `${c.name} death save: ${tot} (failure ${f}/3).`); if (f >= 3) kill(g, c, 'three failed death saves'); }
}

// ---------- attacks
const acOf = (g, c) => (c.kind === 'pc' ? sheet(g, c).ac.v : c.ac + (hasEff(g, c, 'shield_of_faith') ? 2 : 0) + (hasEff(g, c, 'warding_bond') ? 1 : 0));
function bestWeapon(g, c, target, meleeOnly) {
  const s = sheet(g, c); const d = D(g, c, target); let list = s.attacks.filter(a => a.weapon !== 'unarmed' || s.cls === 'monk');
  list = list.filter(a => (a.melee ? d <= a.reach : !meleeOnly && d <= (a.range?.[1] || 0) && (!a.ammo || ammoLeft(g, c, a) > 0)));
  if (!list.length) list = s.attacks.filter(a => a.melee && d <= a.reach);
  return list.sort((a, b) => (b.toHit * 2 + avg(b.dice) + b.dmgBonus) - (a.toHit * 2 + avg(a.dice) + a.dmgBonus))[0] || null;
}
const thrownWeapon = a => !!(a?.properties || []).includes('thrown');
const weaponThrowRange = a => a?.range?.[1] || a?.range?.[0] || 20;
function findOrderedWeapon(g, c, key) {
  if (!key || c.kind !== 'pc') return null;
  const s = sheet(g, c);
  const hit = s.attacks.find(a => a.uid === key || a.weapon === key) || (s.offhandAttacks || []).find(a => a.uid === key || a.weapon === key);
  if (hit) return hit;
  const inst = (ch(g, c).inventory || []).find(i => i.uid === key || i.id === key);
  if (!inst) return null;
  const d = itemDef(inst); if (d.kind !== 'weapon') return null;
  const proto = s.attacks.find(a => a.weapon === d.id) || s.attacks.find(a => a.melee === !!d.melee && a.weapon !== 'unarmed') || s.attacks[0];
  return { uid: inst.uid, slot: inst.slot || null, name: d.name, weapon: d.id, ability: proto?.ability || (d.melee ? 'str' : 'dex'), proficient: proto?.proficient ?? true, toHit: proto?.toHit ?? 0, parts: proto?.parts || [], dice: d.versatile && !s.attacks.some(a => a.slot === 'off') ? d.versatile : d.dice, dmgBonus: proto?.dmgBonus ?? 0, dmgParts: proto?.dmgParts || [], type: d.type, mastery: d.mastery || null, properties: d.properties || [], melee: !!d.melee, range: d.range, ammo: d.ammo, light: (d.properties || []).includes('light'), reach: (d.properties || []).includes('reach') ? 10 : 5, magical: !!d.plus };
}
function weaponCanHit(g, c, w, t) {
  if (!w || !t) return false;
  const d = D(g, c, t);
  if (w.melee && d <= (w.reach || 5)) return true;
  if (!w.melee) return d <= (w.range?.[1] || w.range?.[0] || 0) && (!w.ammo || ammoLeft(g, c, w) > 0);
  if (thrownWeapon(w)) return d <= weaponThrowRange(w);
  return false;
}
function attackProfile(w, dist) {
  if (!w) return w;
  if (w.melee && thrownWeapon(w) && dist > (w.reach || 5)) return { ...w, melee: false };
  return w;
}
function rangedOrThrownWeapon(g, c, t) {
  const s = sheet(g, c); const seen = new Set(); const list = [];
  const add = a => { if (!a || a.weapon === 'unarmed' || seen.has(a.uid || a.weapon)) return; seen.add(a.uid || a.weapon); if (!a.melee || thrownWeapon(a)) list.push(a); };
  for (const a of s.attacks) add(a);
  for (const inst of ch(g, c).inventory || []) { const d = itemDef(inst); if (d.kind === 'weapon' && (!d.melee || (d.properties || []).includes('thrown'))) add(findOrderedWeapon(g, c, inst.uid || inst.id)); }
  return list.filter(a => weaponCanHit(g, c, a, t)).sort((a, b) => (b.toHit * 2 + avg(b.dice) + b.dmgBonus) - (a.toHit * 2 + avg(a.dice) + a.dmgBonus))[0] || null;
}
function namedFoe(g, c, sel) {
  if (!sel || typeof sel !== 'string' || !enc(g).combatants[sel]) return null;
  const t = C(g, sel); return t.side !== c.side ? t : null;
}
const avg = e => { const m = String(e).match(/(\d+)d(\d+)/); return m ? m[1] * (+m[2] + 1) / 2 : 0; };
function ammoItem(g, c, a) { const c0 = ch(g, c); const w = itemDef({ id: a.weapon }); return c0.inventory.find(i => { const d = itemDef(i); return d.kind === 'ammo' && w.ammo && d.ammo === ammoKind(w) && i.qty > 0; }); }
const ammoKind = w => (['musket', 'pistol'].includes(w.id) ? 'firearm' : /arrow/i.test(w.ammo) ? 'arrow' : /bolt/i.test(w.ammo) ? 'bolt' : /bullet/i.test(w.ammo) ? 'bullet' : /needle/i.test(w.ammo) ? 'needle' : w.ammo);
function ammoLeft(g, c, a) { if (!a.ammo || c.kind !== 'pc') return Infinity; const it = ammoItem(g, c, a); return it ? it.qty : 0; }
function spendAmmo(g, c, a) {
  const c0 = ch(g, c); const it = ammoItem(g, c, a); if (!it) return false; const idx = c0.inventory.indexOf(it);
  g.set(['chars', c.cid, 'inventory', idx, 'qty'], it.qty - 1); const k = ['encounter', 'ammoSpent', c.cid, it.id]; g.set(k, (g.get(k) || 0) + 1); return true;
}
// 2024 Loading: one shot from a Loading weapon per action, bonus action, or reaction. Tracked on the in-memory
// turn object only; rebuild() still applies recorded ops and never re-runs attacks, so published logs stay valid.
const LOADING_NPC_WEAPON = /\b(blowgun|hand crossbow|light crossbow|heavy crossbow|musket|pistol)\b/i;
const loadingKey = atk => atk?.uid || atk?.weapon || atk?.name;
function isLoadingAttack(atk) {
  if (!atk || atk.spell) return false;
  if ((atk.properties || []).includes('loading')) return true;
  const id = atk.weapon && ITEMS[atk.weapon]; if (id?.properties?.includes('loading')) return true;
  return LOADING_NPC_WEAPON.test(String(atk.name || atk.weapon || ''));
}
function loadingExempt(c, atk) {
  if (atk?.ignoreLoading || c?.ignoreLoading) return true;
  const m = c?.monster && MONSTERS[c.monster];
  return !!(m?.ignoreLoading || m?.multiattack?.ignoreLoading);
}
function loadingUsed(T) { if (!T.loadingUsed) T.loadingUsed = new Set(); return T.loadingUsed; }
function loadingSpent(T, c, atk) { return isLoadingAttack(atk) && !loadingExempt(c, atk) && loadingUsed(T).has(loadingKey(atk)); }
function markLoadingShot(T, c, atk) { if (isLoadingAttack(atk) && !loadingExempt(c, atk)) loadingUsed(T).add(loadingKey(atk)); }
function loadingName(atk) { return String(atk?.name || atk?.weapon || 'weapon').replace(/, off hand$/i, '').toLowerCase(); }
function sayNeedsReload(g, c, atk) { say(g, `${c.name}'s ${loadingName(atk)} needs reloading`); }
function carriedPcWeapons(g, c) {
  const s = sheet(g, c); const seen = new Set(); const list = [];
  const add = a => { if (!a || a.weapon === 'unarmed' || seen.has(a.uid || a.weapon)) return; seen.add(a.uid || a.weapon); list.push(a); };
  for (const a of s.attacks) add(a);
  for (const a of s.offhandAttacks || []) add(a);
  for (const inst of ch(g, c).inventory || []) { const d = itemDef(inst); if (d.kind === 'weapon') add(findOrderedWeapon(g, c, inst.uid || inst.id)); }
  return list;
}
function pcLoadingFallback(g, c, t, act, T) {
  const selected = T.fallbackWeapon || (act.weapon ? findOrderedWeapon(g, c, act.weapon) : null);
  const melee = [];
  if (selected?.melee) melee.push(selected);
  const main = sheet(g, c).attacks.find(a => a.slot === 'main' && a.melee && a.weapon !== 'unarmed');
  if (main) melee.push(main);
  for (const a of carriedPcWeapons(g, c)) if (a.melee) melee.push(a);
  for (const w of melee) if (weaponCanHit(g, c, w, t) && D(g, c, t) <= (w.reach || 5)) return w;
  const ranged = carriedPcWeapons(g, c).filter(a => !a.melee && !isLoadingAttack(a) && weaponCanHit(g, c, a, t));
  return ranged.sort((a, b) => (b.toHit * 2 + avg(b.dice) + b.dmgBonus) - (a.toHit * 2 + avg(a.dice) + a.dmgBonus))[0] || null;
}
function npcLoadingFallback(g, c, t, atk) {
  const d = D(g, c, t); const long = foeFixOn(g) ? 4 : 1;
  const melee = (c.attacks || []).find(a => a.melee && d <= (a.reach || 5));
  if (melee) return melee;
  return (c.attacks || []).find(a => a !== atk && !a.melee && !isLoadingAttack(a) && d <= (a.range || 0) * long) || null;
}
function chooseLoadingAttack(g, T, c, t, atk, act = {}) {
  if (!atk || !loadingSpent(T, c, atk)) return atk;
  const next = c.kind === 'pc' ? pcLoadingFallback(g, c, t, act, T) : npcLoadingFallback(g, c, t, atk);
  if (next) return next;
  sayNeedsReload(g, c, atk); return null;
}
// one attack roll + damage. atk is a sheet attack (pc) or monster attack (npc)
export function attack(g, T, a, t, atk, opt = {}) {
  a = C(g, a.uid); t = C(g, t.uid); if (!up(g, t) && t.kind === 'npc') return { miss: true };
  const pc = a.kind === 'pc'; const d = D(g, a, t); const melee = atk.melee && d <= (atk.reach || 5);
  if (loadingSpent(T, a, atk)) { sayNeedsReload(g, a, atk); return { miss: true, loading: true }; }
  if (pc && atk.ammo && !melee) { if (!spendAmmo(g, a, atk)) { say(g, `${a.name} is out of ammunition!`); failOrder(g, `${a.name} has no ammunition`); return { miss: true, noAmmo: true }; } }
  markLoadingShot(T, a, atk);
  let adv = !!opt.adv, dis = !!opt.dis; const why = [];
  const tc = conds(g, t);
  if (flag(tc, 'attackedAdv')) { adv = true; why.push('target ' + tc.map(x => x.id).join('/')); }
  if (hasCond(g, t, 'prone')) { if (melee && d <= 5) adv = true; else { dis = true; why.push('prone target at range'); } }
  if (hasEff(g, t, 'dodge') && conscious(g, t)) { dis = true; why.push('target Dodging'); }
  if (hasEff(g, t, 'faerie_fire')) adv = true;
  if (hasCond(g, a, 'invisible') && !hasEff(g, t, 'starry_wisp') && !hasEff(g, t, 'mind_spike')) { adv = true; why.push('Invisible'); }
  if (hasCond(g, t, 'invisible') && !hasEff(g, t, 'starry_wisp') && !(hasEff(g, t, 'mind_spike') && effects(g, t).some(e => e.id === 'mind_spike' && e.src === a.uid))) { dis = true; why.push('target Invisible'); }
  if (hasEff(g, t, 'protection_from_evil_and_good') && WARD_TYPES.includes(a.type)) { dis = true; why.push('Protection from Evil and Good'); }
  if (hasEff(g, t, 'guiding_bolt_adv')) { adv = true; remEff(g, t, e => e.id === 'guiding_bolt_adv'); }
  if (hasEff(g, t, 'reckless')) adv = true;
  if (effects(g, a).some(e => e.id === 'vex' && e.target === t.uid)) { adv = true; remEff(g, a, e => e.id === 'vex' && e.target === t.uid); why.push('Vex'); }
  if (hasEff(g, a, 'heat_metal_dis')) { dis = true; why.push('holding red-hot metal'); }
  if (hasEff(g, a, 'sap')) { dis = true; remEff(g, a, e => e.id === 'sap'); why.push('Sapped'); }
  if (hasEff(g, a, 'mockery')) { dis = true; remEff(g, a, e => e.id === 'mockery'); why.push('Vicious Mockery'); }
  if (hasEff(g, a, 'help')) { adv = true; remEff(g, a, e => e.id === 'help'); }
  if (opt.reckless) adv = true;
  if (!atk.melee && foesOf(g, a).some(f => conscious(g, f) && D(g, a, f) <= 5)) { dis = true; why.push('enemy adjacent to a ranged attacker'); }
  if (!atk.melee && atk.range && d > (atk.range[0] || atk.range)) { dis = true; why.push('long range'); }
  if (atk.spell && hasEff(g, a, 'innate_sorcery')) adv = true;
  const r = d20Test(g, a, 'attack', { adv, dis, why: `vs ${t.name}` });
  const sw = pc && atk.melee && !atk.spell && hasEff(g, a, 'sacred_weapon') ? Math.max(1, sheet(g, a).mods.cha) : 0;
  const ac = acOf(g, t); let total = r.nat + atk.toHit + r.bonus + sw;
  const critRange = pc ? sheet(g, a).critRange : 20;
  let crit = r.nat >= critRange; let hit = r.nat !== 1 && (crit || total >= ac);
  // Shield reaction (ordered only): +5 AC if that turns the hit into a miss
  if (hit && !crit && t.kind === 'pc' && C(g, t.uid).reaction && T.orders?.[t.cid]?.reactions?.shield && total < ac + 5 && canCastNow(g, t, 'shield', 1, true)) {
    spendSlot(g, t, 1); g.set(['encounter', 'combatants', t.uid, 'reaction'], false); addEff(g, t, { id: 'shield_spell', src: t.uid, rounds: 1 }); hit = false; say(g, `${t.name} casts Shield (reaction): AC ${ac + 5}.`);
  }
  if (!hit && r.nat !== 1 && pc) { const bi = effects(g, a).find(e => e.id === 'bardic_inspiration'); if (bi) { const b = g.roll(bi.die, {}, 'Bardic Inspiration').total; remEff(g, a, e => e.id === 'bardic_inspiration'); total += b; hit = total >= ac; say(g, `${a.name} adds Bardic Inspiration (+${b}).`); } }
  if (hit && flag(tc, 'critWithin5') && d <= 5) crit = true;
  const label = `${a.name} → ${t.name} (${atk.name}): d20 ${r.faces.join('/')}${r.mode !== 'normal' ? ' ' + r.mode : ''} ${fmt(atk.toHit + r.bonus)} = ${total} vs AC ${ac}`;
  if (!hit) {
    say(g, label + ' — miss.');
    if (pc && atk.mastery === 'graze') { const m = mod(sheet(g, a).scores[atk.ability]); if (m > 0) { say(g, 'Graze.'); applyDamage(g, T, t, m, atk.type, {}); } }
    return { miss: true, nat: r.nat };
  }
  // damage
  let dice = atk.dice; let flat = pc ? atk.dmgBonus : 0; const extra = [];
  const P = pc ? sheet(g, a) : null;
  if (pc) {
    if (hasEff(g, a, 'rage') && atk.ability === 'str') flat += +P.rageDamage || 0;
    const hm = effects(g, a).find(e => e.id === 'hunters_mark' && e.target === t.uid); if (hm) extra.push(['1d6', 'force', "Hunter's Mark"]);
    const hx = effects(g, a).find(e => e.id === 'hex' && e.target === t.uid); if (hx) extra.push(['1d6', 'necrotic', 'Hex']);
    if (!atk.spell && ch(g, a).cls === 'ranger' && ch(g, a).subclass && ch(g, a).choices.hunters_prey === 'colossus_slayer' && !T.colossus && hpOf(g, t) < maxHp(g, t)) { T.colossus = true; extra.push(['1d8', atk.type, 'Colossus Slayer']); }
    if (P.sneakAttack && !atk.spell && !T.sneak && (atk.properties.includes('finesse') || !atk.melee) && !dis && (adv || alliesOf(g, a).some(x => x.uid !== a.uid && conscious(g, x) && D(g, x, t) <= 5))) { T.sneak = true; extra.push([P.sneakAttack, atk.type, 'Sneak Attack']); }
    { const rv = effects(g, a).find(e => e.id === 'celestial_revelation'); if (rv && !T.revelation) { T.revelation = true; extra.push([String(P.pb), rv.form === 'shroud' ? 'necrotic' : 'radiant', 'Celestial Revelation']); } }
    if (SPECIES[ch(g, a).species].onHit) { const oh = SPECIES[ch(g, a).species].onHit(ch(g, a).speciesChoices); /* Giant Ancestry: used only on orders */ }
    // Smite on a hit (bonus action after a melee weapon hit): {smite: {when, spell, level}}
    const sm = T.orders?.[a.cid]?.smite || (T.absent ? null : { when: 'crit' }); const c0 = ch(g, a);
    const smiteId = sm?.spell || 'divine_smite'; const smM = spellModel(smiteId);
    if (sm && sm.when !== 'never' && melee && !atk.spell && !T.bonusUsed && smM?.kind === 'smite' && knowsSpell(c0, smiteId)
      && (sm.when === 'always' || (sm.when === 'crit' && crit) || (sm.when === 'boss' && t.boss))) {
      const free = smiteId === 'divine_smite' && P.resources.free_smite?.left > 0;
      const L = free ? 1 : pickSlot(g, a, sm.level || smM.level || 1);
      if (free || (L && canCastNow(g, a, smiteId, L))) {
        if (free) g.set(['chars', a.cid, 'resSpent', 'free_smite'], (c0.resSpent.free_smite || 0) + 1); else { spendSlot(g, a, L); T.slotSpell = true; }
        T.bonusUsed = true;
        const name = SRD.spells[smiteId]?.name || 'Smite';
        extra.push([smiteDice(smM, L), smM.type || 'radiant', name]);
        if (smM.extraVs && smM.extra && smM.extraVs.includes(t.type)) extra.push([smM.extra, smM.type || 'radiant', name + ' vs ' + t.type]);
        if (smiteId === 'searing_smite') T.searing = { dice: smiteDice(smM, L), dc: spellMod(g, a, smiteId).dc };
      }
    }
    if (!T.frenzy && c0.cls === 'barbarian' && c0.subclass && hasEff(g, a, 'rage') && hasEff(g, a, 'reckless') && atk.ability === 'str') { T.frenzy = true; extra.push([`${+P.rageDamage}d6`, atk.type, 'Frenzy']); }
    if (!T.divineStrike && c0.cls === 'cleric' && c0.level >= 7 && !atk.spell) { T.divineStrike = true; extra.push(['1d8', 'radiant', 'Blessed Strikes']); }
    if (atk.trueStrike) extra.push([atk.trueStrike, 'radiant', 'True Strike']);
    if (!atk.spell && hasEff(g, a, 'divine_favor')) extra.push(['1d4', 'radiant', 'Divine Favor']);
    if (!atk.spell && hasEff(g, a, 'enlarge')) extra.push(['1d4', atk.type, 'Enlarge']);
    if (atk.spell && atk.agonizing) flat += P.mods.cha;
    if (P.gwf && !atk.spell && atk.melee && (atk.twoHanded || atk.properties.includes('versatile'))) opt.gwf = true;
  } else if (atk.extra) {
    // Foe fix (Wes, Dec 6 2026 8:50 AM PT): the spy's 2d6 poison is Sneak Attack, once per turn, as in the 2024 statblock.
    // Tracked on the in-memory turn object (T), not in the save. Battles before the fix night still apply it on every hit.
    if (!(foeFixOn(g) && a.monster === 'spy' && T.spyPoison)) {
      extra.push([atk.extra.dice, atk.extra.type, 'rider']);
      if (foeFixOn(g) && a.monster === 'spy') T.spyPoison = true;
    }
  }
  let main;
  if (atk.burst) {
    const burst = rollSorcerousBurst(g, dice, atk.burst.mod, crit); main = { total: burst.total + (flat || 0), faces: burst.faces };
    if (burst.extra) say(g, `Sorcerous Burst exploded ${burst.extra} extra d8${burst.extra === 1 ? '' : 's'} (${burst.faces.join(', ')}).`);
  } else if (pc) {
    main = g.roll(dice, { crit, minFace: opt.gwf ? 3 : 0 }, `${atk.name} damage`);
    if (P.savage && !T.savage && !atk.spell && atk.weapon !== 'unarmed') { const again = g.roll(dice, { crit, minFace: opt.gwf ? 3 : 0 }, 'Savage Attacker reroll'); T.savage = true; if (again.total > main.total) main = again; }
    main = { ...main, total: main.total + (flat || 0) };
    if (!atk.spell && hasEff(g, a, 'reduce')) { const pen = g.roll('1d4', {}, 'Reduce').total; main = { ...main, total: Math.max(1, main.total - pen) }; }
  } else main = g.roll(dice, { crit }, `${atk.name} damage`);
  const byType = { [atk.type]: Math.max(0, main.total) };
  for (const [e, ty] of extra) byType[ty] = (byType[ty] || 0) + g.roll(e, { crit }, ty + ' extra').total;
  let mgn = null; // margin-of-success damage (Nights 67+): a natural-20 auto-hit is never glancing, and the bonus stacks on top of a crit
  if (marginDamageOn(g)) { const margin = crit && r.nat >= critRange ? Math.max(total - ac, 5) : total - ac; const { band, adj } = marginBand(margin); mgn = { margin, band, adj };
    if (adj > 0) byType[atk.type] = (byType[atk.type] || 0) + adj;
    else if (adj < 0) { const others = Object.entries(byType).some(([k, v]) => k !== atk.type && v > 0); byType[atk.type] = Math.max(others ? 0 : 1, (byType[atk.type] || 0) + adj); } }
  say(g, label + (crit ? ' — CRITICAL HIT!' : ' — hit.') + ` ${Object.entries(byType).map(([k, v]) => `${v} ${k}`).join(' + ')}${extra.length ? ` (${extra.map(x => x[2]).join(', ')})` : ''}.${mgn ? marginTag(mgn.band, mgn.margin, mgn.adj) : ''}`);
  // target reactions that reduce attack damage
  if (t.kind === 'pc' && C(g, t.uid).reaction && up(g, t)) { const tc0 = ch(g, t); const tot = Object.values(byType).reduce((x, y) => x + y, 0);
    if (tc0.cls === 'rogue' && tc0.level >= 5 && T.orders?.[t.cid]?.reactions?.uncanny_dodge !== false) { for (const k of Object.keys(byType)) byType[k] = Math.floor(byType[k] / 2); g.set(['encounter', 'combatants', t.uid, 'reaction'], false); say(g, `${t.name} uses Uncanny Dodge: damage halved.`); }
    else if (tc0.cls === 'monk' && tc0.level >= 3 && ['bludgeoning', 'piercing', 'slashing'].includes(atk.type) && T.orders?.[t.cid]?.reactions?.deflect !== false && tot >= 6) { const red = g.roll('1d10', {}, 'Deflect Attacks').total + sheet(g, t).mods.dex + tc0.level; byType[atk.type] = Math.max(0, byType[atk.type] - red); g.set(['encounter', 'combatants', t.uid, 'reaction'], false); say(g, `${t.name} Deflects Attacks: −${red}.`); } }
  let dealt = 0; for (const [ty, v] of Object.entries(byType)) dealt += applyDamage(g, T, t, v, ty, { crit, magical: atk.magical, by: a });
  breakInvisibility(g, a);
  if (T.searing) { const victim = C(g, t.uid); if (up(g, victim)) { addEff(g, victim, { id: 'searing_smite', src: a.uid, dice: T.searing.dice, dc: T.searing.dc, rounds: 100 }); say(g, `${t.name} is lit by Searing Smite.`); } T.searing = null; }
  if (pc && up(g, C(g, t.uid)) && ch(g, a).cls === 'monk' && ch(g, a).level >= 5 && atk.melee && !atk.spell && !T.stunUsed && T.orders?.[a.cid]?.stunningStrike && P.resources.focus?.left > 0) { T.stunUsed = true; g.set(['chars', a.cid, 'resSpent', 'focus'], (ch(g, a).resSpent.focus || 0) + 1); const sr = saveRoll(g, C(g, t.uid), 'con', 8 + P.mods.wis + P.pb, 'Stunning Strike'); if (!sr.ok) { addCond(g, C(g, t.uid), { id: 'stunned', src: a.uid, untilSrcTurn: true }); say(g, `${t.name} is Stunned.`); } else addEff(g, C(g, t.uid), { id: 'stun_half_speed', src: a.uid, rounds: 1 }); }
  // mastery riders (pc)
  if (pc && atk.mastery && up(g, t)) mastery(g, a, t, atk, P);
  // monster on-hit riders (foe fix, Night 81 on): a failed save gives the condition until the start of the attacker's next turn
  { const oh = !pc && foeFixOn(g) && NPC_ON_HIT[a.monster]; const tt = C(g, t.uid); if (oh && oh.attack === atk.name && up(g, tt)) { const sr = saveRoll(g, tt, oh.save, oh.dc, oh.why); if (!sr.ok && addCond(g, tt, { id: oh.condition, src: a.uid, untilSrcTurn: true })) say(g, `${t.name} is ${oh.condition} (${oh.why}, ${oh.save.toUpperCase()} ${sr.total} vs DC ${oh.dc}).`); else if (sr.ok) say(g, `${t.name} shrugs off ${oh.why} (${oh.save.toUpperCase()} ${sr.total} vs DC ${oh.dc}).`); } }
  return { hit: true, crit, dealt, ...(mgn ? { margin: mgn.margin, marginBand: mgn.band, marginAdj: mgn.adj } : {}) };
}
const fmt = n => (n >= 0 ? '+' + n : '' + n);
function mastery(g, a, t, atk, P) {
  const dc = 8 + P.mods[atk.ability] + P.pb;
  if (atk.mastery === 'sap') addEff(g, t, { id: 'sap', src: a.uid, rounds: 1 });
  if (atk.mastery === 'slow') addEff(g, t, { id: 'slow', src: a.uid, rounds: 1 });
  if (atk.mastery === 'vex') addEff(g, a, { id: 'vex', src: a.uid, target: t.uid, rounds: 2 });
  if (atk.mastery === 'topple') { const r = saveRoll(g, t, 'con', dc, 'Topple'); if (!r.ok) { addCond(g, t, { id: 'prone' }); say(g, `${t.name} is knocked Prone (Topple).`); } }
  if (atk.mastery === 'push' && (t.size || 1) <= 2) { const dx = Math.sign(t.pos[0] - a.pos[0]), dy = Math.sign(t.pos[1] - a.pos[1]); let p = [...t.pos]; for (let i = 0; i < 2; i++) { const n = [p[0] + dx, p[1] + dy]; if (!inMap(g, n[0], n[1], t.size) || occupied(g, t, n[0], n[1]) || terrain(g, n[0], n[1]) === 'wall') break; p = n; } g.set(['encounter', 'combatants', t.uid, 'pos'], p); }
}

// ---------- spells
function pickSlot(g, c, min) { const s = sheet(g, c).spellcasting; if (!s) return null; if (s.pact) return s.pactLeft > 0 && s.pact.level >= min ? s.pact.level : null; for (let L = min; L <= s.slots.length; L++) if (s.slotsLeft[L - 1] > 0) return L; return null; }
function smiteDice(m, L) {
  const match = String(m?.dice || '').match(/^(\d+)d(\d+)$/); if (!match) return m?.dice || '1d8';
  let n = +match[1]; const face = match[2]; const above = (L || 1) - (m.level || 1);
  if (above > 0 && m.upcast) { const u = String(m.upcast).match(/^(\d+)d(\d+)$/); if (u) n += above * +u[1]; }
  return `${n}d${face}`;
}
function npcSlotsLeft(c, L) { const slots = c.slots || []; const spent = c.slotsSpent || []; for (let i = L; i <= slots.length; i++) if ((slots[i - 1] || 0) - (spent[i - 1] || 0) > 0) return i; return 0; }
function spendSlot(g, c, L) {
  if (c.kind !== 'pc') { const a = [...(c.slotsSpent || [])]; while (a.length < L) a.push(0); a[L - 1] = (a[L - 1] || 0) + 1; g.set(['encounter', 'combatants', c.uid, 'slotsSpent'], a); return; }
  const c0 = ch(g, c); const s = sheet(g, c).spellcasting; if (s.pact) g.set(['chars', c.cid, 'pactSpent'], c0.pactSpent + 1); else { const a = [...c0.slotsSpent]; while (a.length < L) a.push(0); a[L - 1] = (a[L - 1] || 0) + 1; g.set(['chars', c.cid, 'slotsSpent'], a); }
}
export function knowsSpell(c0, id) { const s = deriveSheet(c0).spellcasting; const mi = c0.choices.magicInitiate; if (s?.species?.cantrips.includes(id)) return true; return c0.cantrips.includes(id) || c0.prepared.includes(id) || (s?.always || []).includes(id) || (mi && (mi.cantrips.includes(id) || mi.spell === id)); }
function knowsSpellC(g, c, id) { if (c.kind !== 'pc') return (c.spells || []).includes(id); return knowsSpell(ch(g, c), id); }
function cannotCastWhy(g, c, id, L, T, opt = {}) {
  if (c.kind !== 'pc') {
    if (flag(conds(g, c), 'noActions')) return 'cannot act';
    if (!(c.spells || []).length) return 'no spellcasting';
    if (!knowsSpellC(g, c, id)) return 'not prepared';
    if (L > 0 && T?.slotSpell && !opt.reaction) return 'only one spell with a spell slot per turn (2024 rule)';
    if (L > 0 && !npcSlotsLeft(c, L)) return `no level ${L}+ slot left`;
    return 'cannot cast';
  }
  const c0 = ch(g, c); const s = sheet(g, c).spellcasting;
  if (flag(conds(g, c), 'noActions')) return 'cannot act';
  if (!s) return 'no spellcasting';
  if (!s.canCast) return s.note || 'cannot cast (no spellcasting)';
  if (!knowsSpell(c0, id)) return 'not prepared';
  if (L > 0 && T?.slotSpell && !opt.reaction) return 'only one spell with a spell slot per turn (2024 rule)';
  if (L > 0 && s.pact) return 'no pact slot left';
  if (L > 0) return `no level ${L}+ slot left`;
  return 'cannot cast';
}
function canCastNow(g, c, id, L, reaction) {
  if (flag(conds(g, c), 'noActions')) return false;
  if (c.kind !== 'pc') { if (!knowsSpellC(g, c, id)) return false; if (L > 0) { if (!reaction && g._T?.slotSpell) return false; return !!npcSlotsLeft(c, L); } return true; }
  const c0 = ch(g, c); const s = sheet(g, c).spellcasting; if (!s || !s.canCast || !knowsSpell(c0, id)) return false; if (L > 0) { if (!reaction && g._T?.slotSpell) return false; if (s.pact) return s.pactLeft > 0 && s.pact.level >= L; return s.slotsLeft[L - 1] > 0; } return true;
}
function affinity(g, c, type, T) { if (c.kind !== 'pc') return 0; const c0 = ch(g, c); if (c0.cls === 'sorcerer' && c0.level >= 6 && c0.choices.dragon?.endsWith(':' + type) && !T?.affinity) { if (T) T.affinity = true; return deriveSheet(c0).mods.cha; } return 0; }
const spellMod = (g, c, id) => {
  if (c.kind !== 'pc') return { dc: c.spellDc ?? 12, atk: c.spellAttack ?? 4, mod: c.spellMod ?? 2 };
  const c0 = ch(g, c); const s = sheet(g, c); const mi = c0.choices.magicInitiate; if (mi && (mi.cantrips.includes(id) || mi.spell === id) && !(s.spellcasting && classList(c0.cls).includes(id))) return { dc: s.spellcasting.miDc ?? 8 + s.mods[mi.ability] + s.pb, atk: s.spellcasting.miAttack ?? s.mods[mi.ability] + s.pb, mod: s.mods[mi.ability] }; const inn = c0.cls === 'sorcerer' && (obj(g, c).effects || []).some(e => e.id === 'innate_sorcery') ? 1 : 0; return { dc: s.spellcasting.dc + inn, atk: s.spellcasting.attack, mod: s.mods[s.spellcasting.ability] };
};
const _cl = {}; const classList = cls => (_cl[cls] = _cl[cls] || Object.values(SRD.spells).filter(s => s.classes.includes(cls)).map(s => s.id));
// cast a spell (in or out of combat). targets: combatant objects. Returns {ok, why}
// Wes, Nov 19 2026 8:04 PM PT: for the rest of the Director of Subversion fight only,
// Poison Spray is official 5e (Constitution save, no disadvantage). Gated on the live
// dylan combatant. This is not the general post-fight Poison Spray fix (item 8).
function inDirectorFight(g) {
  const e = g.state.encounter;
  return !!(e && e.combatants && e.combatants.dylan && ['active', 'awaiting_orders', 'paused'].includes(e.status));
}
// From Night 20 (rulesV2) the post-fight list replaces that override everywhere:
//   item 8: Poison Spray is a Constitution save (house rule; SRD 5.2.1 prints it as a ranged spell attack), no attack roll, so no disadvantage;
//   item 5: True Strike (SRD 5.2.1): one attack with a proficient weapon using the spellcasting modifier for the attack and damage
//           rolls, Radiant or the weapon's type, +1d6/2d6/3d6 Radiant at levels 5/11/17;
//   item 6: Heat Metal: the creature touching the object always takes the fire damage; its CON save only decides whether it drops the
//           object. If it keeps hold, it has Disadvantage on attacks until the start of the caster's next turn. A bonus action on each
//           later turn burns it again while it still holds the object (the caster's "keep it going" order).
// Attack-kind `then` riders (Ice Knife's 5-ft DEX burst, etc.) were not applied through Night 50.
// Log replay of those nights is patch-based and stays valid either way. New casts apply the rider from Night 51 on.
export const SPELL_THEN_NIGHT = 51;
const spellThenOn = g => allRulesOn(g) || ((g.state.meta?.night) || 0) >= SPELL_THEN_NIGHT;
// Wes, Nov 28 2026: from Night 55 on, a won battle pays 50% more XP. Nights 54 and earlier (every fight so far)
// keep the plain total. Gated on the night being resolved, like the spell riders above; log replay is patch-based and unchanged.
export const BATTLE_XP_BOOST_NIGHT = 55;
export const BATTLE_XP_BOOST = 1.5;
export const battleXpBoostOn = g => allRulesOn(g) || ((g.state.meta?.night) || 0) >= BATTLE_XP_BOOST_NIGHT;

function applySaveBurst(g, T, { center, radius = 5, save, dc, dice, type, half = false, why, evoker = false, cantrip = false }) {
  const origin = center && C(g, center.uid); if (!origin) return;
  const targets = Object.values(enc(g).combatants).filter(x => up(g, x) && (x.uid === origin.uid || D(g, origin, x) <= radius));
  const dmg = g.roll(dice, {}, `${why} damage`).total;
  for (const tt of targets) {
    const r = saveRoll(g, tt, save, dc, why);
    let v = r.ok ? (half || (evoker && cantrip) ? Math.floor(dmg / 2) : 0) : dmg;
    if (save === 'dex' && tt.kind === 'pc' && ((ch(g, tt).cls === 'rogue' && ch(g, tt).level >= 7) || (ch(g, tt).cls === 'monk' && ch(g, tt).level >= 7)) && half && conscious(g, tt)) v = r.ok ? 0 : Math.floor(dmg / 2);
    const fs = failedSave(g, v, r, dc); v = fs.v;
    say(g, `${tt.name} ${r.ok ? 'saves' : 'fails'} (${r.total} vs DC ${dc}): ${v} ${type}.${fs.tag}`);
    if (v) applyDamage(g, T, tt, v, type, { magical: true });
  }
}

function applyScriptedSaveBurst(g, T, sb) {
  const why = sb.why || (sb.spell ? `${(SRD.spells[sb.spell] || {}).name || sb.spell} burst` : 'save burst');
  const caster = sb.dcFrom ? C(g, sb.dcFrom) : null;
  const dc = sb.dc ?? (caster ? spellMod(g, caster, sb.spell || 'ice_knife').dc : null);
  if (dc == null) { say(g, `${why}: no save DC.`); return; }
  const dice = sb.dice || '2d6', type = sb.type || 'cold', save = sb.save || 'dex', half = !!sb.half;
  if (sb.uids) {
    const dmg = g.roll(dice, {}, `${why} damage`).total;
    for (const uid of sb.uids) {
      const tt = C(g, uid); if (!tt || !up(g, tt)) continue;
      const r = saveRoll(g, tt, save, dc, why);
      let v = r.ok ? (half ? Math.floor(dmg / 2) : 0) : dmg; const fs = failedSave(g, v, r, dc); v = fs.v;
      say(g, `${tt.name} ${r.ok ? 'saves' : 'fails'} (${r.total} vs DC ${dc}): ${v} ${type}.${fs.tag}`);
      if (v) applyDamage(g, T, tt, v, type, { magical: true });
    }
    return;
  }
  if (sb.uid) applySaveBurst(g, T, { center: C(g, sb.uid), radius: sb.radius ?? 5, save, dc, dice, type, half, why });
}

export function spellModelForCast(g, id) {
  const m = spellModel(id);
  if (id === 'poison_spray' && (rulesV2(g) || inDirectorFight(g))) {
    return { id: 'poison_spray', kind: 'save', save: 'con', dice: '1d12', type: 'poison', half: false, cantrip: true, level: 0, concentration: false, source: rulesV2(g) ? 'house_rule' : 'dylan_fight_ruling' };
  }
  if (rulesV2(g) && id === 'true_strike') return { id, kind: 'true_strike', level: 0, cantrip: true, concentration: false, source: 'override' };
  if (rulesV2(g) && id === 'heat_metal') return { ...m, kind: 'heat_metal', save: 'con', dice: '2d8', type: 'fire', upcast: '1d8' };
  return m;
}
// True Strike weapon pick: proficient weapons usable at this distance, scored with the spellcasting modifier.
// Orders may ask for melee or ranged; otherwise pick the best weapon that can reach, preferring melee when adjacent.
function trueStrikeWeapon(g, c, t, smod, pref = {}) {
  const s = sheet(g, c); const d = D(g, c, t); const adjFoe = foesOf(g, c).some(f => conscious(g, f) && D(g, c, f) <= 5);
  let pool = s.attacks.filter(a => a.weapon !== 'unarmed' && (a.melee ? d <= a.reach : d <= (a.range?.[1] || 0) && (!a.ammo || ammoLeft(g, c, a) > 0)));
  if (pref.ranged) { const ranged = pool.filter(a => !a.melee); if (ranged.length) pool = ranged; }
  else if (pref.melee) { const melee = pool.filter(a => a.melee); if (melee.length) pool = melee; }
  const list = pool.map(a => { const m0 = s.mods[a.ability] ?? 0; return { ...a, toHit: a.toHit - m0 + smod, dmgBonus: a.dmgBonus - m0 + smod }; });
  const score = a => a.toHit * 2 + avg(a.dice) + a.dmgBonus - (!pref.ranged && !a.melee && adjFoe ? 6 : 0) - (!a.melee && a.range && d > a.range[0] ? 6 : 0);
  return list.sort((a, b) => score(b) - score(a))[0] || null;
}
const trueStrikeReach = (g, c, pref = {}) => {
  const ws = sheet(g, c).attacks.filter(a => a.weapon !== 'unarmed');
  if (pref.ranged) { const r = ws.filter(a => !a.melee).map(a => a.range?.[0] || 30); if (r.length) return Math.max(...r); }
  if (pref.melee) { const m = ws.find(a => a.melee); return m ? m.reach : 5; }
  const reaches = ws.map(a => a.melee ? a.reach : (a.range?.[0] || 30));
  return reaches.length ? Math.max(...reaches) : 5;
};
function heatMetalBurn(g, T, c, t, dice, dc, name) {
  const dmg = g.roll(dice, {}, 'Heat Metal damage').total; t = C(g, t.uid); if (!up(g, t)) return;
  const r = saveRoll(g, t, 'con', dc, name); const metal = isMetalBody(t);
  say(g, `${t.name} takes ${dmg} fire from the red-hot metal (CON ${r.total} vs DC ${dc}: ${metal ? `${t.name} is the metal and can't drop itself` : r.ok ? 'keeps hold of it' : 'drops it'}).`);
  applyDamage(g, T, t, dmg, 'fire', { magical: true, by: c }); t = C(g, t.uid); if (!up(g, t)) return;
  remEff(g, t, e => e.id === 'heat_metal' && e.src === c.uid);
  if (r.ok || metal) { addEff(g, t, { id: 'heat_metal', src: c.uid, conc: c.uid, spell: 'heat_metal', dice, dc }); addEff(g, t, { id: 'heat_metal_dis', src: c.uid, rounds: 1 }); }
  else say(g, `${t.name} is no longer touching the hot metal; Heat Metal can't burn ${t.name} again.`);
}
function fleeFrom(g, T, t, from) {
  const dx = Math.sign(t.pos[0] - from.pos[0]) || 1, dy = Math.sign(t.pos[1] - from.pos[1]);
  let p = [...t.pos]; const steps = Math.max(1, Math.round(speedOf(g, t) / squareFt(g)));
  for (let i = 0; i < steps; i++) { const n = [p[0] + dx, p[1] + dy]; if (!inMap(g, n[0], n[1], t.size) || occupied(g, t, n[0], n[1]) || terrain(g, n[0], n[1]) === 'wall') break; p = n; }
  if (p[0] !== t.pos[0] || p[1] !== t.pos[1]) { g.set(['encounter', 'combatants', t.uid, 'pos'], p); say(g, `${t.name} flees from ${from.name} (Dissonant Whispers).`); }
  else say(g, `${t.name} tries to flee from ${from.name} but has nowhere to go.`);
}
function placeZone(g, c, id, m, target, conc, up_, dc, follow = false) {
  const spec = zoneSpec(id, m, up_); if (!spec || !enc(g)) return;
  const origin = follow ? [...c.pos] : [...((target && (C(g, target.uid) || target).pos) || c.pos)];
  addZone(g, { id: `${id}_${c.uid}_${(enc(g).zones || []).length}`, spell: id, caster: c.uid, conc: conc || null, origin, follow: follow ? c.uid : null, radiusFt: spec.radiusFt, shape: spec.shape, color: spec.color, label: spec.label, dc, save: m.save || null, startOfTurn: !!m.startOfTurn, squareFt: squareFt(g) });
}
function areaRadiusFt(id) {
  const m = spellModel(id); if (m?.radiusFt) return m.radiusFt; if (m?.zone?.radiusFt) return m.zone.radiusFt;
  const text = String(SRD.spells[id]?.text || '');
  const hit = text.match(/\b(\d+)-foot(?:-radius)?[- ](?:radius )?(?:sphere|cube|cylinder)\b/i) || text.match(/\b(\d+)-foot-radius\b/i);
  return hit ? +hit[1] : null;
}
function freeSquareNear(g, c, rangeFt) {
  const cand = [];
  for (let y = 0; y < enc(g).map.h; y++) for (let x = 0; x < enc(g).map.w; x++) {
    if (!inMap(g, x, y, 1) || terrain(g, x, y) === 'wall') continue;
    if (Object.values(enc(g).combatants).some(o => !isDead(g, o) && o.pos[0] === x && o.pos[1] === y)) continue;
    const d = D(g, c, { pos: [x, y], size: 1 }); if (d <= rangeFt) cand.push({ x, y, d });
  }
  cand.sort((a, b) => a.d - b.d); return cand[0] ? [cand[0].x, cand[0].y] : null;
}
function summonSteed(g, c, L, satk) {
  dismissSteedOf(g, c);
  const pos = freeSquareNear(g, c, 30); if (!pos) { say(g, `${c.name} finds no free space for the steed.`); return; }
  const hp = 5 + 10 * L; const uid = `steed_${c.uid}`;
  const steed = { uid, side: c.side, kind: 'npc', steed: true, master: c.uid, name: `${c.name}'s Otherworldly Steed`, type: 'Celestial', size: gridSize(g, 2), ac: 10 + L, maxHp: hp, hp: { cur: hp, temp: 0 }, init: c.init || 0, speed: 60, dexMod: 1, saves: { str: 4, dex: 1, con: 2, int: -2, wis: 1, cha: -1 }, xp: 0, cr: '0', resist: [], immune: [], condImmune: [], vuln: [], attacks: [{ name: 'Otherworldly Slam', melee: true, ranged: false, toHit: satk, dice: `1d8+${L}`, type: 'radiant', extra: null, reach: 5, range: 5 }], multi: 1, conditions: [], effects: [], tactics: {}, reaction: true, pos, level: L };
  g.set(['encounter', 'combatants', uid], steed);
  const order = [...enc(g).order]; const ix = order.indexOf(c.uid); order.splice(ix >= 0 ? ix + 1 : order.length, 0, uid); g.set(['encounter', 'order'], order);
  say(g, `${steed.name} appears (AC ${steed.ac}, ${hp} HP). Mounted combat stays with the rider; the steed fights on its own turn.`);
}

// Magic Missile dart lines (Wes, Dec 17 2026: "Fix darts going forward"): from Night 77 each dart writes its target and damage to the log notes.
// Earlier nights keep the notes as they were logged.
export const MM_DART_LINES_NIGHT = 77;
const dartLinesOn = g => ((g.state.meta?.night) || 0) >= MM_DART_LINES_NIGHT;
function casterLevel(g, c) { return c.kind === 'pc' ? ch(g, c).level : (c.level || 1); }
function rollSorcerousBurst(g, dice, mod, crit) {
  const parsed = String(dice).match(/^(\d+)d8$/); const n0 = parsed ? +parsed[1] : 1; const n = crit ? n0 * 2 : n0;
  const cap = Math.max(0, mod || 0); let extra = 0, total = 0; const faces = [];
  const queue = n;
  let left = queue;
  while (left > 0) {
    left--; const f = g.roll('1d8', {}, 'Sorcerous Burst').total; faces.push(f); total += f;
    if (f === 8 && extra < cap) { extra++; left++; }
  }
  return { total, faces, extra };
}
export function castSpell(g, T, c, id, L, targets, opt = {}) {
  const sp = SRD.spells[id]; const m = spellModelForCast(g, id); if (!sp) return { ok: false, why: 'unknown spell' };
  const pc = c.kind === 'pc'; const c0 = pc ? ch(g, c) : { level: c.level || 1, cls: null, subclass: null, choices: {} }; L = sp.level === 0 ? 0 : Math.max(L || sp.level, sp.level);
  const miFree = pc && sp.level === 1 && c0.choices.magicInitiate?.spell === id && deriveSheet(c0).resources.magic_initiate?.left > 0 && opt.free;
  if (opt.freeCast) { /* feature-granted cast without a slot (e.g. Favored Enemy) */ } else
  if (!miFree && !canCastNow(g, c, id, L, opt.reaction)) return { ok: false, why: cannotCastWhy(g, c, id, L, T, opt) };
  // costly material components (SRD: a focus or pouch can't replace a component with a cost)
  const comp = c.cid && !opt.freeCast ? componentFor(id) : null;
  if (comp) { const inv0 = g.state.chars[c.cid].inventory; const ix = inv0.findIndex(i => i.id === comp.id && i.qty > 0); if (ix < 0) return { ok: false, why: `${sp.name} needs ${comp.name}` };
    if (comp.consumed) { const l = JSON.parse(JSON.stringify(inv0)); l[ix].qty--; if (!l[ix].qty) l.splice(ix, 1); g.set(['chars', c.cid, 'inventory'], l); say(g, `${c.name} uses up ${comp.name}.`); } }
  if (opt.freeCast) {} else if (miFree) g.set(['chars', c.cid, 'resSpent', 'magic_initiate'], (c0.resSpent.magic_initiate || 0) + 1); else if (L > 0) { spendSlot(g, c, L); if (T) T.slotSpell = true; }
  const up_ = Math.max(0, L - sp.level); const { dc, atk: satk, mod: smod } = spellMod(g, c, id);
  say(g, `${c.name} casts ${sp.name}${L > sp.level ? ` at level ${L}` : ''}.`);
  breakInvisibility(g, c);
  if (sp.concentration && m.kind !== 'smite') { endConcentration(g, c, 'new spell'); g.set([...base(c), 'conc'], { spell: id, rounds: 10 }); }
  const conc = sp.concentration ? c.uid : null;
  const dmgDice = (base_, upd) => { let d = base_; if (m.cantrip || sp.level === 0) d = cantripDice(m, c0.level); if (upd && up_) { const mm = String(upd).match(/(\d+)d(\d+)/); const bb = String(d).match(/^(\d+)d(\d+)(.*)$/); if (mm && bb && mm[2] === bb[2]) d = `${+bb[1] + mm[1] * up_}d${bb[2]}${bb[3]}`; else d = `${d}+${up_ * mm[1]}d${mm[2]}`; } return d; };
  const evoker = pc && c0.cls === 'wizard' && c0.level >= 3; // Potent Cantrip: half on save success for cantrips
  const life = pc && c0.cls === 'cleric' && c0.subclass === 'life' && L > 0;
  switch (m.kind) {
    case 'burst': {
      const t = targets[0] && C(g, targets[0].uid); if (!t || !up(g, t)) break;
      const dtype = (m.chooseType || []).includes(opt.dtype) ? opt.dtype : (m.type || 'fire');
      const dice = dmgDice(m.dice, m.upcast);
      const hit = attack(g, T, c, t, { name: sp.name, melee: false, reach: 5, range: [999], toHit: satk, dice, dmgBonus: affinity(g, c, dtype, T), type: dtype, magical: true, ammo: null, properties: [], spell: true, burst: { mod: smod } }, {});
      void hit; break; }
    case 'attack': {
      const n = (m.rays ? m.rays + (m.raysPerSlot || 0) * up_ : 0) || (m.beamsAt ? Object.entries(m.beamsAt).reduce((a, [l, k]) => (c0.level >= +l ? k : a), 1) : 1);
      let focus = null;
      const fireRay = t => { focus = t; attack(g, T, c, t, { name: sp.name, melee: /touch|5 feet/i.test(sp.range || '') , reach: 5, range: [999], toHit: satk, dice: dmgDice(m.dice, m.upcast), dmgBonus: affinity(g, c, opt.dtype || m.type, T), agonizing: id === 'eldritch_blast' && c0.choices?.invocations?.includes('agonizing_blast'), type: opt.dtype || m.type, magical: true, ammo: null, properties: [], spell: true }, {}); if (m.rider === 'guiding_bolt_adv' && up(g, C(g, t.uid))) addEff(g, C(g, t.uid), { id: 'guiding_bolt_adv', src: c.uid, rounds: 1 }); if (m.rider === 'starry_wisp' && up(g, C(g, t.uid))) { addEff(g, C(g, t.uid), { id: 'starry_wisp', src: c.uid, rounds: 2 }); say(g, `${C(g, t.uid).name} can't benefit from Invisible (Starry Wisp).`); } };
      if (id === 'scorching_ray' && rulesV2(g) && c.side) { // leftover rays fly to the nearest standing foe in range and line of sight, like Magic Missile darts
        const rng = parseInt(sp.range) || 120;
        for (let i = 0; i < n; i++) {
          let t = targets[i % targets.length]; t = t && C(g, t.uid);
          if (!t || !up(g, t) || t.side === c.side) {
            t = pickTarget(g, C(g, c.uid), 'nearest', foesOf(g, c).filter(f => up(g, f) && D(g, C(g, c.uid), f) <= rng && hasLos(g, C(g, c.uid), f)));
            if (t) say(g, `The next ray turns toward ${t.name}.`);
          }
          if (!t) { const left = n - i; say(g, `${left} ray${left === 1 ? '' : 's'} fizzle${left === 1 ? 's' : ''}: no one left to hit.`); break; }
          fireRay(t);
        }
      } else for (let i = 0; i < n; i++) { const t = targets[i % targets.length]; if (!t || !up(g, C(g, t.uid))) continue; fireRay(t); }
      if (spellThenOn(g) && m.then && focus) {
        const th = m.then;
        applySaveBurst(g, T, { center: focus, radius: th.radius ?? 5, save: th.save, dc, dice: dmgDice(th.dice, th.upcast), type: th.type, half: !!th.half, why: `${sp.name} burst`, evoker, cantrip: !!(m.cantrip || sp.level === 0) });
      }
      break; }
    case 'auto_hit': { const n = m.darts + up_ * (m.dartsPerSlot || 1);
      if (rulesV2(g) && c.side) { // item 6: no darts wasted on a fallen target: the rest fly to the nearest foe still up, or aren't fired
        const rng = parseInt(sp.range) || 120;
        for (let i = 0; i < n; i++) { let t = targets[i % targets.length]; t = t && C(g, t.uid);
          if (!t || !up(g, t) || t.side === c.side) { t = pickTarget(g, C(g, c.uid), 'nearest', foesOf(g, c).filter(f => up(g, f) && D(g, C(g, c.uid), f) <= rng)); if (t) say(g, `The next dart turns toward ${t.name}.`); }
          if (!t) { say(g, `${n - i} dart${n - i === 1 ? ' stays' : 's stay'} unfired: no one left to hit.`); break; }
          { const dart = g.roll(m.dice, {}, 'dart').total; if (dartLinesOn(g)) say(g, `Magic Missile dart → ${t.name}: ${dart} ${m.type}.`); applyDamage(g, T, t, dart, m.type, { magical: true }); } }
        break; }
      for (let i = 0; i < n; i++) { const t = targets[i % targets.length]; if (t && up(g, C(g, t.uid))) { const dart = g.roll(m.dice, {}, 'dart').total; if (dartLinesOn(g)) say(g, `Magic Missile dart → ${C(g, t.uid).name}: ${dart} ${m.type}.`); applyDamage(g, T, t, dart, m.type, { magical: true }); } } break; }
    case 'true_strike': { let t = targets[0] && C(g, targets[0].uid); if (t && t.uid === c.uid) t = pickTarget(g, c, 'nearest'); if (!t || !up(g, t) || !c.side || t.uid === c.uid) { say(g, `${c.name} has no target for True Strike.`); break; }
      const w = trueStrikeWeapon(g, c, t, smod, T?.trueStrike || opt); if (!w) { say(g, `${c.name} has no weapon that can reach ${t.name} for True Strike.`); failOrder(g, `${c.name}: True Strike needs a weapon in reach`); break; }
      const resists = t.kind === 'npc' && ([...(t.resist || []), ...(t.immune || [])].includes('radiant')); const lvl = c0.level; const bonus = lvl >= 17 ? '3d6' : lvl >= 11 ? '2d6' : lvl >= 5 ? '1d6' : null;
      attack(g, T, c, t, { ...w, name: `${w.name}, True Strike`, type: resists ? w.type : 'radiant', magical: true, trueStrike: bonus }, {}); break; }
    case 'heat_metal': { const t = targets[0] && C(g, targets[0].uid); if (!t || !up(g, t)) break; heatMetalBurn(g, T, c, t, dmgDice(m.dice, m.upcast), dc, sp.name); break; }
    case 'save': {
      // Shatter (SRD 5.2.1): each creature in the 10-ft sphere, allies included. The center stays the
      // already-chosen target; area geometry is unchanged. Other save spells keep the caller’s target list.
      if (id === 'shatter' && enc(g)) {
        const raw = opt.markTarget || targets[0];
        const center = raw && (C(g, raw.uid) || raw);
        if (center?.pos) {
          const radius = m.radiusFt ?? 10;
          targets = Object.values(enc(g).combatants).filter(x => up(g, x) && D(g, x, center) <= radius);
        }
      }
      const d = dmgDice(m.dice, m.upcast); const dmg = g.roll(d, {}, sp.name + ' damage').total + affinity(g, c, m.type, T);
      for (const t of targets) { const tt = C(g, t.uid); if (!up(g, tt)) continue; if (id === 'shatter' && tt.side === c.side) say(g, `${tt.name} is caught in the Shatter.`); const r = saveRoll(g, tt, m.save, dc, sp.name); let v = r.ok ? (m.half || (evoker && sp.level === 0) ? Math.floor(dmg / 2) : 0) : dmg;
        if (m.save === 'dex' && tt.kind === 'pc' && ((ch(g, tt).cls === 'rogue' && ch(g, tt).level >= 7) || (ch(g, tt).cls === 'monk' && ch(g, tt).level >= 7)) && m.half && conscious(g, tt)) v = r.ok ? 0 : Math.floor(dmg / 2); const fs = failedSave(g, v, r, dc); v = fs.v; say(g, `${tt.name} ${r.ok ? 'saves' : 'fails'} (${r.total} vs DC ${dc}): ${v} ${m.type}.${fs.tag}`); if (v) applyDamage(g, T, tt, v, m.type, { magical: true });
        if (!r.ok && m.push && pushSpellOn(g) && (tt.size || 1) <= 2 && up(g, C(g, tt.uid))) { const cur = C(g, tt.uid), dx = Math.sign(cur.pos[0] - c.pos[0]), dy = Math.sign(cur.pos[1] - c.pos[1]); let p = [...cur.pos]; for (let i = 0; i < Math.max(1, Math.round(m.push / squareFt(g))); i++) { const n = [p[0] + dx, p[1] + dy]; if (!inMap(g, n[0], n[1], cur.size) || occupied(g, cur, n[0], n[1]) || terrain(g, n[0], n[1]) === 'wall') break; p = n; } if (p[0] !== cur.pos[0] || p[1] !== cur.pos[1]) { g.set(['encounter', 'combatants', cur.uid, 'pos'], p); say(g, `${cur.name} is pushed ${m.push} feet.`); } }
        if (!r.ok && id === 'vicious_mockery' && foeFixOn(g) && up(g, C(g, tt.uid))) { addEff(g, C(g, tt.uid), { id: 'mockery', src: c.uid, rounds: 1 }); say(g, `${tt.name} has Disadvantage on its next attack roll (Vicious Mockery).`); }
        // Phantasmal Force (Wes, Dec 16 2026): a failed save means the target believes the illusion for as long as the caster concentrates (immunity blocks only the psychic damage)
        if (!r.ok && id === 'phantasmal_force' && conc && tt.kind === 'npc' && up(g, C(g, tt.uid)) && addCond(g, C(g, tt.uid), { id: 'phantasm', src: c.uid, conc, dc, spell: id })) say(g, `${tt.name} believes the illusion is real (Phantasmal Force).`);
        if (!r.ok && m.rider === 'mind_spike' && conc && up(g, C(g, tt.uid))) { addEff(g, C(g, tt.uid), { id: 'mind_spike', src: c.uid, conc, spell: id }); say(g, `${c.name} knows ${tt.name}'s location (Mind Spike).`); }
        if (!r.ok && m.rider === 'dissonant_whispers' && up(g, C(g, tt.uid)) && C(g, tt.uid).reaction !== false) { g.set(['encounter', 'combatants', tt.uid, 'reaction'], false); fleeFrom(g, T, C(g, tt.uid), c); } }
      break; }
    case 'heal': { for (const t of targets) { const amt = g.roll(dmgDice(m.dice, m.upcast), {}, sp.name).total + (m.addMod ? smod : 0) + (life ? 2 + L : 0); heal(g, t, amt, sp.name + (life ? ' + Disciple of Life' : '')); } break; }
    case 'buff': {
      const list = (m.self ? [c] : targets).slice(0, (m.targets || 1) + (m.targetsPerSlot || 0) * up_);
      for (let t of list) {
        t = t && C(g, t.uid); if (!t) continue;
        if (m.notSelf && t.uid === c.uid) { say(g, `${sp.name} needs another creature.`); continue; }
        if (m.effect === 'enlarge' && t.side !== c.side) { const r = saveRoll(g, t, m.unwillingSave || 'con', dc, sp.name); if (r.ok) { say(g, `${t.name} resists Enlarge/Reduce (${r.total} vs DC ${dc}).`); continue; } }
        const e = { id: m.effect, src: c.uid, conc, rounds: m.rounds || 10, spell: id };
        if (m.effect === 'hunters_mark' || m.effect === 'hex') { e.target = opt.markTarget?.uid; addEff(g, c, e); break; }
        if (m.effect === 'aid') { e.maxHp = 5 * (1 + up_); addEff(g, t, e); heal(g, t, e.maxHp, 'Aid'); continue; }
        if (m.effect === 'heroism') e.temp = smod;
        if (m.effect === 'false_life') { const tmp = g.roll(m.temp, {}, 'False Life').total + 5 * up_; g.set([...base(t), 'hp', 'temp'], Math.max(obj(g, t).hp.temp || 0, tmp)); continue; }
        if (m.effect === 'enhance_ability') e.ability = opt.ability || m.ability || 'str';
        if (m.effect === 'enlarge') e.id = (opt.mode === 'reduce' ? 'reduce' : 'enlarge');
        if (m.effect === 'warding_bond') {
          for (const x of Object.values(enc(g).combatants)) { if (effects(g, x).some(ef => ef.id === 'warding_bond' && (ef.src === c.uid || x.uid === t.uid || ef.src === t.uid))) endWardingBond(g, x, 'the spell was cast again'); }
          e.partner = c.uid; addEff(g, t, e); addEff(g, c, { id: 'warding_bond_caster', src: c.uid, partner: t.uid, rounds: m.rounds || 4800, spell: id });
          say(g, `${t.name} is bonded to ${c.name}: +1 AC and saves, Resistance to all damage.`); continue;
        }
        if (m.effect === 'invisibility') { addEff(g, t, e); addCond(g, t, { id: 'invisible', src: c.uid, conc, spell: id }); say(g, `${t.name} is Invisible.`); continue; }
        addEff(g, t, e);
        if (m.effect === 'longstrider') say(g, `${t.name}'s Speed increases by 10 feet (Longstrider).`);
      }
      break; }
    case 'debuff': {
      const n = (m.targets || 1) + (m.targetsPerSlot || 0) * up_;
      for (const t of targets.slice(0, n)) { const tt = C(g, t.uid); if (!up(g, tt)) continue;
        if (m.condition === 'paralyzed' && tt.type && tt.type !== 'Humanoid' && id === 'hold_person') { say(g, `${tt.name} is not a Humanoid: Hold Person has no effect.`); continue; }
        if (m.beastsOnly && tt.type && tt.type !== 'Beast') { say(g, `${tt.name} is not a Beast: Animal Friendship has no effect.`); continue; }
        const r = saveRoll(g, tt, m.save, dc, sp.name);
        if (r.ok) { say(g, `${tt.name} resists ${sp.name} (${r.total} vs DC ${dc}).`); continue; }
        if (m.condition) { if (addCond(g, tt, { id: m.condition, src: c.uid, conc, save: m.repeatSave ? m.save : null, dc, spell: id })) say(g, `${tt.name} is ${m.condition} (${sp.name}).`); }
        if (m.effect) addEff(g, tt, { id: m.effect, src: c.uid, conc, rounds: 10, spell: id });
      }
      if (m.zone) placeZone(g, c, id, m, targets[0], conc, up_, dc);
      break; }
    case 'summon_attack': { addEff(g, c, { id: 'spiritual_weapon', src: c.uid, conc, rounds: 10, dice: dmgDice(m.dice, m.upcast), type: m.type }); const t = targets[0]; if (t) attack(g, T, c, t, { name: 'Spiritual Weapon', melee: true, reach: 999, toHit: satk, dice: dmgDice(m.dice, m.upcast), dmgBonus: smod, type: m.type, magical: true, properties: [], spell: true }); break; }
    case 'aura': addEff(g, c, { id: 'aura', src: c.uid, conc, rounds: 100, save: m.save, dice: dmgDice(m.dice, m.upcast), type: m.type, dc, radius: 15 }); placeZone(g, c, id, m, c, conc, up_, dc, true); break;
    case 'zone': placeZone(g, c, id, m, targets[0] || c, conc, up_, dc); say(g, `${sp.name} fills a ${zoneSpec(id, m, up_)?.radiusFt || 20}-foot area.`); break;
    case 'summon': summonSteed(g, c, L, satk); break;
    case 'cure': for (const t of targets) for (const x of m.removes) remCond(g, t, x); break;
    default: say(g, `(${sp.name}: GM adjudicates the effect.)`);
  }
  return { ok: true };
}

// ---------- encounter lifecycle
export function startEncounter(g, { name, map = { w: 16, h: 12, terrain: {} }, party, foes, script = [], location = null, hazards = [], telegraphs = null, telegraph = null, isBoss = false, kind = null } = {}) {
  return g.event('battle_start', { name }, () => {
    const cmb = {};
    for (const p of party) { const c0 = g.state.chars[p.cid]; cmb[p.cid] = { uid: p.cid, cid: p.cid, kind: 'pc', side: 'party', name: c0.name, pos: p.pos, size: 1, reaction: true }; }
    const v2 = allRulesOn(g) || (g.state.meta?.night || 0) >= RULES_V2_NIGHT; const v3 = marginDamageOn(g); const fx = foeFixOn(g); const tpl0 = f => (v2 ? flattenFoe(monsterTemplate(f.monster, { name: f.name || null }, { fixed: fx }), f, v3, fx) : monsterTemplate(f.monster, { name: f.name || null })); const tpl = f => { const t = tpl0(f); return fx ? { ...t, size: gridSize(g, t.size) } : t; };
    foes.forEach((f, i) => { const uid = f.uid || `f${i + 1}`; cmb[uid] = { uid, side: 'foe', ...tpl(f), name: f.name || `${monsterTemplate(f.monster).name} ${i + 1}`, pos: f.pos, boss: !!f.boss, tactics: f.tactics || {}, reaction: true, ...(f.sentient != null ? { sentient: !!f.sentient } : {}), ...(f.canSurrender != null ? { canSurrender: !!f.canSurrender } : {}), ...(f.defeatText ? { defeatText: f.defeatText } : {}), ...(f.spells ? { spells: f.spells, spellDc: f.spellDc ?? 12, spellAttack: f.spellAttack ?? 4, spellMod: f.spellMod ?? 2, slots: f.slots || [2], slotsSpent: [], level: f.level || 1 } : {}) }; });
    const hz = normalizeHazards(hazards);
    const tg = normalizeTelegraphs(telegraphs, telegraph).map(t => {
      const src = t.bossUid ? cmb[t.bossUid] : Object.values(cmb).find(c => c.boss);
      return { ...t, bossUid: t.bossUid || src?.uid || null, sourceName: t.sourceName || src?.name || null, sourcePos: t.sourcePos || (src?.pos ? [...src.pos] : null) };
    });
    const bossFight = !!(isBoss || kind === 'boss' || foes.some(f => f.boss));
    g.set(['encounter'], { name, location, map, round: 1, turn: 0, order: [], combatants: cmb, status: 'active', stop: null, batch: null, script, ammoSpent: {}, startedNight: g.state.meta.night, pause: null, xpAwarded: false, zones: [], hazards: hz, telegraphs: tg, isBoss: bossFight, kind: kind || null, roundDamage: {}, mopUp: null });
    // initiative
    const rolls = [];
    for (const c of Object.values(cmb)) {
      let m, adv = false, dexm; if (c.kind === 'pc') { const s = deriveSheet(g.state.chars[c.cid]); m = s.initiative.v; adv = s.initiative.adv; dexm = s.mods.dex; } else { m = c.init; dexm = c.dexMod; }
      const r = d20Test(g, c, 'check', { adv, why: 'initiative' }); rolls.push({ uid: c.uid, total: r.nat + m + r.bonus, dex: dexm, pc: c.kind === 'pc' ? 1 : 0 });
    }
    rolls.sort((a, b) => b.total - a.total || b.dex - a.dex || b.pc - a.pc || (a.uid < b.uid ? -1 : 1));
    g.set(['encounter', 'order'], rolls.map(r => r.uid)); for (const r of rolls) g.set(['encounter', 'combatants', r.uid, 'init'], r.total);
    say(g, 'Initiative: ' + rolls.map(r => `${cmb[r.uid].name} ${r.total}`).join(', '));
  });
}
// stop the battle at the cutoff: everything is already in state; just mark it
export function pauseAtCutoff(g, why = '9:00 PM PT cutoff') {
  const e = enc(g); if (!e || !['active', 'awaiting_orders'].includes(e.status)) return null;
  return g.event('battle_paused', { why }, () => { g.set(['encounter', 'status'], 'paused'); g.set(['encounter', 'pause'], { round: e.round, turn: e.turn, night: g.state.meta.night, why, next: e.order[e.turn] }); say(g, `Battle paused at round ${e.round} (${C(g, e.order[e.turn]).name} is up next). It resumes tomorrow with new orders.`); });
}
// run up to maxRounds combat rounds (default 1). A mid-round start counts the current (partial) round
// as one of them and stops at the next round boundary. orders: {cid: {thisRound, standing, smite, reactions, stance, absent}}
// Locked (Wes, Nov 10): these triggers are NOTICES — logged and shown in the recap, the batch keeps going.
// L.A.I.D. (Wes, Dec 15 2026): a hero dropping to 0 HP is a notice too, so the round plays on (death saves, hits on a downed hero and healing are unchanged).
export const NOTICE_ONLY = ['boss_phase', 'concentration_broken', 'ally_down'];
function ensureNoticeGimmick(g) {
  const e = enc(g); if (!e || e.name !== 'Notice Served' || e.gimmick) return;
  g.event('battle_gimmick', { name: e.name }, () => {
    g.set(['encounter', 'gimmick'], { kind: 'nail_notices', door: [[2, 4], [2, 5]], shutAt: 2, landed: 0, flag: 'whistle_shut' });
    for (const uid of ['thug1', 'thug2']) {
      const c = C(g, uid); if (c) g.set(['encounter', 'combatants', uid, 'tactics'], { ...(c.tactics || {}), nail: true });
    }
    const b = C(g, 'brask');
    if (b) g.set(['encounter', 'combatants', 'brask', 'tactics'], { ...(b.tactics || {}), fleeAt: 0.5, fleeFlag: 'brask_fled' });
  });
}
export function resolveBattle(g, orders = {}, { maxRounds = 1, cutoffAfterTurns = Infinity, notices = NOTICE_ONLY } = {}) {
  let e = enc(g); if (!e) throw new Error('no battle');
  if (e.status === 'paused' || e.status === 'awaiting_orders') g.event('battle_resume', {}, () => { g.set(['encounter', 'status'], 'active'); g.set(['encounter', 'pause'], null); });
  e = enc(g); if (e.status !== 'active') return { stop: e.stop };
  ensureNoticeGimmick(g); e = enc(g);
  g.event('orders_locked', { orders }, () => g.set(['encounter', 'batch'], { startRound: e.round, startTurn: e.turn, used: {}, orders }));
  let turns = 0, deferredStops = [];
  for (;;) {
    e = enc(g);
    if (e.round >= e.batch.startRound + maxRounds) return stopBattle(g, 'round_limit');
    if (turns >= cutoffAfterTurns) { pauseAtCutoff(g); return { stop: { reason: 'cutoff' }, paused: true }; }
    const uid = e.order[e.turn]; g.triggers = []; takeTurn(g, uid, orders); turns++;
    e = enc(g); const end = checkEnd(g); if (end) return end;
    if (enc(g).telegraphs?.length) g.event('telegraph_refresh', {}, () => refreshTelegraphs(g));
    if (enc(g).turn === 0) { const mop = tryMopUp(g); if (mop) return mop; }
    const note = g.triggers.filter(t => notices.includes(t.id)), stops = g.triggers.filter(t => !notices.includes(t.id) && t.id !== 'order_failed');
    if (note.length) g.event('battle_notice', { notices: note }, () => { const e2 = enc(g); g.set(['encounter', 'notices'], [...(e2.notices || []), ...note.map(t => ({ ...t, text: STOP[t.id], round: e2.round }))]); for (const t of note) say(g, `Notice: ${STOP[t.id]}${t.detail ? ' — ' + t.detail : ''}. Orders keep running.`); });
    // Mid-round resume + reinforcements: do not skip unused thisRound orders. new_enemy
    // still stops the batch once every conscious present hero with a thisRound order has acted.
    const owed = heroesOwedThisRound(g, orders);
    if (stops.some(t => t.id !== 'new_enemy')) return { ...stopBattle(g, stops[0].id, [...deferredStops, ...stops]), notices: note };
    if (stops.length && owed.length) { deferredStops = deferredStops.concat(stops); continue; }
    const pending = [...deferredStops, ...stops];
    if (pending.length && !owed.length) { deferredStops = []; return { ...stopBattle(g, pending[0].id, pending), notices: note }; }
  }
}
function heroesOwedThisRound(g, orders) {
  const b = enc(g).batch || {}; const o = b.orders || orders || {};
  return side(g, 'party').filter(p => p.kind === 'pc' && up(g, p) && o[p.cid]?.thisRound && !o[p.cid]?.absent && !b.used?.[p.cid]);
}
function stopBattle(g, reason, triggers = []) {
  g.event('battle_stop', { reason }, () => { g.set(['encounter', 'status'], 'awaiting_orders'); g.set(['encounter', 'stop'], { reason, text: STOP[reason], triggers }); say(g, `Battle stops: ${STOP[reason]}${triggers[0]?.detail ? ' — ' + triggers[0].detail : ''}. New orders needed.`); });
  return { stop: enc(g).stop };
}
function checkEnd(g) {
  const e = enc(g); const foesLeft = side(g, 'foe').filter(f => up(g, f)); const pcsUp = side(g, 'party').filter(p => up(g, p));
  if (!foesLeft.length) return finish(g, 'victory');
  if (!pcsUp.length) return finish(g, 'defeat');
  return null;
}
function finish(g, outcome) {
  g.event('battle_end', { outcome }, () => {
    const e = enc(g); g.set(['encounter', 'status'], outcome); g.set(['encounter', 'stop'], { reason: outcome, text: STOP[outcome] });
    // recover half the spent ammunition after the fight (SRD Ammunition property)
    for (const [cid, by] of Object.entries(e.ammoSpent || {})) for (const [id, n] of Object.entries(by)) { const back = Math.floor(n / 2); if (!back) continue; const inv = g.state.chars[cid].inventory; const idx = inv.findIndex(i => i.id === id); if (idx >= 0) g.set(['chars', cid, 'inventory', idx, 'qty'], inv[idx].qty + back); say(g, `${g.state.chars[cid].name} recovers ${back} ${(back === 1 ? id.replace(/s$/, '') : id).replace(/_/g, ' ')}.`); }
    if (outcome === 'victory') {
      const base = side(g, 'foe').reduce((a, f) => a + (f.xp || 0), 0); const boost = battleXpBoostOn(g); const xp = boost ? Math.floor(base * BATTLE_XP_BOOST) : base; const party = g.state.party.order.length ? g.state.party.order : side(g, 'party').map(p => p.cid); const each = Math.floor(xp / party.length);
      for (const cid of party) g.set(['chars', cid, 'xp'], g.state.chars[cid].xp + each); g.set(['encounter', 'xpAwarded'], each); say(g, `Victory: ${xp} XP, ${each} each${boost ? ` (${base} XP plus the guild\u2019s 50% battle bonus)` : ''}.`);
      if (enc(g).mopUp?.summary) say(g, enc(g).mopUp.summary);
    }
    for (const p of side(g, 'party')) { remEff(g, p, x => ['dodge', 'reckless', 'sap', 'slow', 'vex', 'help', 'shield_spell', 'guiding_bolt_adv'].includes(x.id)); }
  });
  return { stop: enc(g).stop, outcome };
}
// After a won fight (SRD 5.2.1 Rules Glossary "Death Saving Throws", "Stable"): the party tends the fallen. Each try is a
// Healer's Kit (no check) or the best conscious Medicine DC 10 check; a downed hero who isn't stable yet makes a death
// save before each try (so a hero on 2 failures can still die). A stable hero who isn't healed regains 1 HP after 1d4 hours.
export function tendFallen(g) {
  if (!enc(g)) return null; const party = side(g, 'party').filter(c => c.kind === 'pc');
  const down = party.filter(c => !isDead(g, c) && hpOf(g, c) === 0); if (!down.length) return null;
  return g.event('tend_fallen', {}, () => {
    for (const d of down) {
      for (let tries = 0; tries < 10 && !isDead(g, d) && hpOf(g, d) === 0 && !ch(g, d).death.stable; tries++) {
        deathSave(g, d); if (isDead(g, d) || hpOf(g, d) > 0 || ch(g, d).death.stable) break;
        const medics = party.filter(c => c.uid !== d.uid && up(g, c)); if (!medics.length) { say(g, `Nobody is left standing to tend ${d.name}.`); break; }
        const kit = medics.map(c => ({ c, i: ch(g, c).inventory.findIndex(x => x.id === 'healers_kit' && (x.charges ?? 10) > 0) })).find(x => x.i >= 0);
        if (kit) { const it = ch(g, kit.c).inventory[kit.i]; g.set(['chars', kit.c.cid, 'inventory', kit.i, 'charges'], (it.charges ?? 10) - 1); g.set([...base(d), 'death', 'stable'], true); say(g, `After the fight ${kit.c.name} stabilizes ${d.name} with a Healer's Kit.`); break; }
        const m = medics.sort((a, b) => sheet(g, b).skills.medicine.v - sheet(g, a).skills.medicine.v)[0]; const r = d20Test(g, m, 'check', { why: 'Medicine DC 10' }); const tot = r.nat + sheet(g, m).skills.medicine.v + r.bonus;
        if (tot >= 10) { g.set([...base(d), 'death', 'stable'], true); say(g, `After the fight ${m.name} stabilizes ${d.name} (Medicine ${tot} vs DC 10).`); } else say(g, `${m.name} fails to stabilize ${d.name} (Medicine ${tot} vs DC 10).`);
      }
      if (!isDead(g, d) && hpOf(g, d) === 0 && ch(g, d).death.stable) { const h = g.roll('1d4', {}, `${d.name} hours until 1 HP`).total; heal(g, d, 1, `stable, ${h} hour${h === 1 ? '' : 's'} later (SRD)`); }
    }
  });
}
// A hero dropped to 0 and healed back up keeps the 'prone' the drop gave them (the engine has no stand-up step). When the fight ends,
// a conscious hero stands up: clear that leftover prone so it doesn't stay on the sheet. Only new battle_clear events are affected; old logs replay their recorded ops.
export function endEncounter(g) { return g.event('battle_clear', {}, () => { for (const [cid, c0] of Object.entries(g.state.chars || {})) { const l = c0.conditions || []; if (c0.hp?.cur > 0 && l.some(x => x.id === 'prone' && x.src === 'dying')) g.set(['chars', cid, 'conditions'], l.filter(x => !(x.id === 'prone' && x.src === 'dying'))); } g.set(['encounter'], null); }); }

function snapshotForMopUp(g) {
  const e = enc(g); if (!e) return null;
  const combatants = {};
  for (const c of Object.values(e.combatants)) {
    combatants[c.uid] = {
      ...c,
      hp: hpOf(g, c),
      maxHp: maxHp(g, c),
      max: maxHp(g, c),
    };
  }
  return { ...e, combatants, isBoss: !!e.isBoss, kind: e.kind };
}
function tryMopUp(g) {
  const e = enc(g); if (!e || e.status !== 'active' || e.mopUp) return null;
  const plan = evaluateMopUp(snapshotForMopUp(g), { damageBy: e.roundDamage || {} });
  if (!plan) return null;
  g.event('mop_up', { type: 'mopUp', mopUp: plan }, () => {
    const foe = C(g, plan.foeUid);
    if (foe) {
      g.set(['encounter', 'combatants', foe.uid, 'hp', 'cur'], 0);
      if (plan.mode === 'comedic_surrender') g.set(['encounter', 'combatants', foe.uid, 'surrendered'], true);
    }
    g.set(['encounter', 'mopUp'], plan);
    say(g, plan.summary);
  });
  return finish(g, 'victory');
}
function clearBossTelegraphs(g, bossUid, why) {
  const list = enc(g)?.telegraphs; if (!list?.length) return;
  let changed = false;
  const next = list.map(t => {
    if (t.cleared || t.fired) return t;
    if (bossUid && t.bossUid && t.bossUid !== bossUid) return t;
    changed = true;
    return { ...t, cleared: true, clearWhy: why };
  });
  if (changed) g.set(['encounter', 'telegraphs'], next);
}
function refreshTelegraphs(g) {
  const e = enc(g); if (!e?.telegraphs?.length) return;
  const next = e.telegraphs.map(t => telegraphStillActive(t, e.combatants) ? t : { ...t, cleared: true, clearWhy: t.clearWhy || 'source interrupted' });
  if (JSON.stringify(next) !== JSON.stringify(e.telegraphs)) g.set(['encounter', 'telegraphs'], next);
}
function fireTelegraphsFor(g, T, boss) {
  const e = enc(g); if (!e?.telegraphs?.length || !boss) return;
  const live = e.telegraphs.filter(t => !t.cleared && !t.fired && (!t.bossUid || t.bossUid === boss.uid) && (t.round == null || t.round === e.round));
  if (!live.length) return;
  for (const t of live) {
    say(g, `${t.sourceName || boss.name} unleashes ${t.name}!`);
    const hint = t.damageHint;
    for (const p of side(g, 'party')) {
      if (!up(g, p)) continue;
      const onTile = (t.tiles || []).some(([x, y]) => p.pos[0] === x && p.pos[1] === y);
      if (!onTile) continue;
      const orderedDodge = (T.orders || enc(g).batch?.orders || {})[p.cid]?.thisRound?.action?.do === 'dodge';
      if (hasEff(g, p, 'dodge') || orderedDodge) { say(g, `${p.name} Dodges clear of ${t.name}.`); continue; }
      if (hint) {
        const dmg = typeof hint === 'number' ? hint : g.roll(String(hint), {}, t.name).total;
        if (t.save) { const r = saveRoll(g, p, t.save.ability || t.save.save || 'dex', t.save.dc || 12, t.name); applyDamage(g, T, p, r.ok ? Math.floor(dmg / 2) : dmg, t.save.type || 'bludgeoning', { by: boss }); say(g, `${p.name} ${r.ok ? 'half-saves' : 'is caught'} (${r.total} vs DC ${t.save.dc || 12}) for ${t.name}.`); }
        else { applyDamage(g, T, p, dmg, 'bludgeoning', { by: boss }); say(g, `${p.name} is caught in ${t.name} for ${dmg} damage.`); }
      } else say(g, `${p.name} is standing in ${t.name}.`);
    }
  }
  g.set(['encounter', 'telegraphs'], e.telegraphs.map(t => live.some(x => x.id === t.id) ? { ...t, fired: true, cleared: true } : t));
}
function hazardTargets(g, c, hz, act) {
  const mode = act?.target || hz.target || 'nearest';
  const foes = foesOf(g, c).filter(f => up(g, f));
  if (mode === 'aoe' || hz.effect?.kind === 'aoe' || (hz.radiusFt || hz.effect?.radiusFt)) {
    const cells = hazardAoeCells(hz, squareFt(g), enc(g).map);
    return Object.values(enc(g).combatants).filter(x => up(g, x) && cells.some(([x0, y0]) => x.pos[0] === x0 && x.pos[1] === y0));
  }
  if (mode === 'adjacent') return foes.filter(f => chebyshev(f.pos, hz.pos) <= 1);
  if (typeof mode === 'string' && enc(g).combatants[mode] && up(g, C(g, mode))) return [C(g, mode)];
  return foes.sort((a, b) => chebyshev(a.pos, hz.pos) - chebyshev(b.pos, hz.pos) || hpOf(g, a) - hpOf(g, b)).slice(0, 1);
}
function applyHazardEffect(g, T, c, hz, targets) {
  const fx = hz.effect || {};
  const kind = fx.kind || (fx.dice || fx.damage ? 'damage' : fx.condition ? 'status' : fx.terrain ? 'terrain' : fx.zone ? 'zone' : fx.push ? 'push' : 'damage');
  if (fx.flag) g.set(['story', 'flags', fx.flag], true);
  if (kind === 'terrain' || fx.terrain) {
    const terrain = { ...(enc(g).map.terrain || {}) };
    const tiles = fx.tiles || [hz.pos];
    for (const [x, y] of tiles) terrain[`${x},${y}`] = fx.terrain || 'difficult';
    g.set(['encounter', 'map'], { ...enc(g).map, terrain });
    say(g, `${hz.label}: the ground changes (${fx.terrain || 'difficult'}).`);
  }
  if (kind === 'zone' || fx.zone) {
    const z = fx.zone || {};
    addZone(g, { id: `hazard_${hz.id}`, spell: z.spell || hz.id, caster: c.uid, origin: [...hz.pos], radiusFt: z.radiusFt || hz.radiusFt || 10, shape: z.shape || 'sphere', color: z.color || '#c45c26', label: z.label || hz.label, dc: z.dc || null, save: z.save || null, startOfTurn: !!z.startOfTurn, squareFt: squareFt(g) });
    say(g, `${hz.label} leaves a lingering zone.`);
  }
  if (kind === 'push' || fx.push) {
    for (const t of targets) {
      const dx = Math.sign(t.pos[0] - hz.pos[0]) || Math.sign(t.pos[0] - c.pos[0]) || 1;
      const dy = Math.sign(t.pos[1] - hz.pos[1]) || 0;
      const n = [t.pos[0] + dx, t.pos[1] + dy];
      if (inMap(g, n[0], n[1], t.size || 1) && terrain(g, n[0], n[1]) !== 'wall' && !occupied(g, t, n[0], n[1])) {
        g.set(['encounter', 'combatants', t.uid, 'pos'], n);
        say(g, `${t.name} is shoved to ${n}.`);
        if (t.boss) refreshTelegraphs(g);
      } else say(g, `${t.name} holds ground against ${hz.label}.`);
    }
  }
  if (fx.condition || kind === 'status') {
    for (const t of targets) { addCond(g, t, { id: fx.condition || 'prone', src: c.uid }); say(g, `${t.name} is ${fx.condition || 'prone'} from ${hz.label}.`); }
  }
  if (fx.dice || fx.damage || kind === 'damage') {
    const dtype = fx.type || 'fire';
    for (const t of targets) {
      let dmg = typeof fx.damage === 'number' ? fx.damage : (fx.dice ? g.roll(fx.dice, {}, hz.label).total : 0);
      if (!dmg) continue;
      if (fx.save) { const r = saveRoll(g, t, fx.save.ability || fx.save.save || 'dex', fx.save.dc || 12, hz.label); if (r.ok) dmg = fx.save.half === false ? 0 : Math.floor(dmg / 2); }
      applyDamage(g, T, t, dmg, dtype, { by: c });
      say(g, `${t.name} takes ${dmg} ${dtype} from ${hz.label}.`);
    }
  }
}
function useHazard(g, T, c, act) {
  const list = enc(g).hazards || [];
  const idx = list.findIndex(h => h.id === act.hazardId);
  const hz = idx >= 0 ? list[idx] : null;
  if (!hz) { failOrder(g, `${c.name}: unknown hazard ${act.hazardId}`, { line: `${c.name} can't find that terrain feature.` }); return; }
  if (hz.used) { failOrder(g, `${c.name}: ${hz.label} already used`, { line: `${c.name} finds ${hz.label} already spent.` }); return; }
  c = C(g, c.uid);
  if (!hazardInRange(c.pos, hz)) { failOrder(g, `${c.name}: ${hz.label} out of range`, { line: `${c.name} can't reach ${hz.label} from here.` }); return; }
  const next = list.map((h, i) => i === idx ? { ...h, used: true } : h);
  g.set(['encounter', 'hazards'], next);
  let ok = true, check = null;
  if (hz.check) {
    const s = sheet(g, c); const skill = hz.check.skill || 'athletics';
    const sk = s.skills[skill] || { v: s.mods[skill] || 0 };
    const r = d20Test(g, c, 'check', { why: `${skill} vs DC ${hz.check.dc} (${hz.label})` });
    const total = r.nat + sk.v + r.bonus; ok = total >= hz.check.dc;
    check = { skill, dc: hz.check.dc, nat: r.nat, total, ok };
    say(g, `${c.name} tries ${hz.label} (${skill} ${total} vs DC ${hz.check.dc}): ${ok ? 'success' : 'failure'}.`);
  } else say(g, `${c.name} uses ${hz.label}.`);
  const targets = ok ? hazardTargets(g, c, hz, act) : [];
  if (ok) applyHazardEffect(g, T, c, hz, targets);
  g.note(`hazard:${hz.id}`);
  T.hazardLog = { type: 'hazard', hazardId: hz.id, label: hz.label, ok, check, targets: targets.map(t => t.uid) };
}

// ---------- a single turn
export function takeTurn(g, uid, orders) {
  const e = enc(g); let c = C(g, uid);
  g.begin('turn', { round: e.round, who: uid });
  const T = { orders, absent: c.kind === 'pc' && (!orders[c.cid] || orders[c.cid].absent), bonusUsed: false, slotSpell: false, disengaged: false }; g._T = T;
  try {
    // round-start script (new enemies)
    if (e.turn === 0) for (const s of e.script || []) if (s.round === e.round && !s.done) {
      if (s.add) { s.add.forEach((f, i) => { const u = f.uid || `r${e.round}_${i}`; g.set(['encounter', 'combatants', u], { uid: u, side: 'foe', ...(rulesV2(g) ? flattenFoe(monsterTemplate(f.monster, {}, { fixed: foeFixOn(g) }), f, allRulesOn(g) || (enc(g).startedNight || 0) >= MARGIN_DAMAGE_NIGHT, foeFixOn(g)) : monsterTemplate(f.monster)), ...(foeFixOn(g) ? { size: gridSize(g, monsterTemplate(f.monster).size) } : {}), name: f.name || monsterTemplate(f.monster).name, pos: f.pos, boss: !!f.boss, tactics: f.tactics || {}, reaction: true, init: 0 }); g.set(['encounter', 'order'], [...enc(g).order, u]); }); }
      if (s.saveBurst) { if (s.text) say(g, s.text); applyScriptedSaveBurst(g, T, s.saveBurst); }
      g.set(['encounter', 'script', e.script.indexOf(s), 'done'], true);
      if (s.add) { say(g, `Round ${e.round}: ${s.text || 'new enemies arrive'}!`); trig(g, 'new_enemy', s.text || 'reinforcements'); }
    }
    c = C(g, uid);
    if (e.turn === 0) g.set(['encounter', 'roundDamage'], {});
    refreshTelegraphs(g);
    if (!isDead(g, c)) {
      g.set(['encounter', 'combatants', uid, 'reaction'], true);
      tickEffects(g, c);
      c = C(g, uid);
      // 2024 Searing Smite: at the start of each of the target's turns, fire damage, then a CON save to end it
      if (up(g, c)) { const burn = effects(g, c).find(x => x.id === 'searing_smite'); if (burn) {
        const dmg = g.roll(burn.dice, {}, 'Searing Smite').total; applyDamage(g, T, c, dmg, 'fire', { magical: true }); say(g, `${c.name} takes ${dmg} fire from Searing Smite.`);
        c = C(g, uid); if (up(g, c)) { const r = saveRoll(g, c, 'con', burn.dc, 'Searing Smite'); if (r.ok) { remEff(g, c, e => e.id === 'searing_smite'); say(g, `${c.name} throws off Searing Smite (CON ${r.total} vs DC ${burn.dc}).`); } else say(g, `${c.name} still burns (CON ${r.total} vs DC ${burn.dc}).`); }
      } }
      // Spirit-guardians style auras hurt enemies starting their turn inside
      for (const f of foesOf(g, c)) for (const a of effects(g, f).filter(x => x.id === 'aura')) if (up(g, f) && D(g, f, c) <= a.radius && up(g, c)) { const r = saveRoll(g, c, a.save, a.dc, 'aura'); const dmg = g.roll(a.dice, {}, 'aura').total; const fs = failedSave(g, r.ok ? Math.floor(dmg / 2) : dmg, r, a.dc); applyDamage(g, T, c, fs.v, a.type, { magical: true }); if (fs.tag) say(g, `${c.name} fails the aura save (${r.total} vs DC ${a.dc}).${fs.tag}`); }
      c = C(g, uid);
      checkWardingBonds(g);
      applyStartOfTurnZones(g, T, c);
      c = C(g, uid);
      if (c.kind === 'pc') { const c0 = ch(g, c); const hero = effects(g, c).find(x => x.id === 'heroism'); if (hero && up(g, c)) g.set(['chars', c.cid, 'hp', 'temp'], Math.max(c0.hp.temp, hero.temp)); }
      if (c.kind === 'pc' && hpOf(g, c) === 0) deathSave(g, c);
      else if (hasEff(g, c, 'stinking_cloud')) {
        say(g, `${c.name} retches in the Stinking Cloud and can't take an action or a Bonus Action.`);
        // SRD 5.2.1: Poisoned, no Action or Bonus Action — movement is still allowed so they can leave the cloud.
        if (conscious(g, c)) { T.noAction = true; if (c.kind === 'pc') pcTurn(g, T, c, orders[c.cid] || {}); else npcTurn(g, T, c); }
      }
      else if (conscious(g, c)) { if (c.kind === 'pc') pcTurn(g, T, c, orders[c.cid] || {}); else { if (c.boss) fireTelegraphsFor(g, T, C(g, c.uid)); npcTurn(g, T, C(g, c.uid)); } }
      else say(g, `${c.name} can't act (${conds(g, c).map(x => x.id).join(', ')}).`);
      c = C(g, uid); remEff(g, c, e => e.id === 'stinking_cloud'); if (hasCond(g, c, 'poisoned') && conds(g, c).some(x => x.id === 'poisoned' && x.spell === 'stinking_cloud')) remCond(g, c, 'poisoned');
      // end-of-turn repeat saves
      c = C(g, uid); for (const x of conds(g, c).filter(x => x.save)) { if (!up(g, c)) break; const r = saveRoll(g, c, x.save, x.dc, SRD.spells[x.spell]?.name || x.id); if (r.ok) { remCond(g, c, x.id); say(g, `${c.name} shakes off ${x.id}.`); } }
    }
    // advance pointer
    const e2 = enc(g); let t = e2.turn + 1, r = e2.round; if (t >= e2.order.length) { t = 0; r++; }
    g.set(['encounter', 'turn'], t); g.set(['encounter', 'round'], r);
    const extra = { triggers: g.triggers, ...(T.writeInCheck ? { writeInCheck: T.writeInCheck } : {}), ...(T.hazardLog ? { hazard: T.hazardLog, type: 'hazard' } : {}) };
    g._T = null; return g.end(extra);
  } catch (err) { g._T = null; g.abort(); throw err; }
}
function tickEffects(g, c) {
  // effects sourced by this combatant (on anyone) and untargeted effects on itself tick down at its turn start
  const all = [...Object.values(enc(g).combatants)];
  for (const x of all) { const l = effects(g, x); if (!l.length) continue; let changed = false; const k = [];
    for (const ef of l) { if (ef.src === c.uid && ef.rounds != null) { changed = true; if (ef.rounds - 1 > 0) k.push({ ...ef, rounds: ef.rounds - 1 }); else { if (ef.conc && obj(g, C(g, ef.conc))?.conc?.spell === ef.spell) { /* concentration duration ended */ } } } else k.push(ef); }
    if (changed) setEffects(g, x, k); }
  const o = obj(g, c); if (o.conc) { const r = (o.conc.rounds ?? 10) - 1; if (r <= 0) endConcentration(g, c, 'expired'); else g.set([...base(c), 'conc', 'rounds'], r); }
  remCond(g, c, 'shield_spell'); remEff(g, c, x => x.id === 'shield_spell');
  checkWardingBonds(g);
  for (const x of all) if (conds(g, x).some(k => k.untilSrcTurn && k.src === c.uid)) setConds(g, x, conds(g, x).filter(k => !(k.untilSrcTurn && k.src === c.uid)));
}

// ---------- PC decisions
function pickTarget(g, c, sel, pool) {
  pool = pool || foesOf(g, c).filter(f => up(g, f)); if (!pool.length) return null;
  if (sel && typeof sel === 'string' && enc(g).combatants[sel]) { const t = C(g, sel); if (up(g, t) || t.side === c.side) return t; }
  const by = { nearest: (a, b) => D(g, c, a) - D(g, c, b) || hpOf(g, a) - hpOf(g, b), weakest: (a, b) => hpOf(g, a) - hpOf(g, b) || D(g, c, a) - D(g, c, b), strongest: (a, b) => hpOf(g, b) - hpOf(g, a), boss: (a, b) => (b.boss ? 1 : 0) - (a.boss ? 1 : 0) || D(g, c, a) - D(g, c, b) };
  return [...pool].sort(by[sel] || by.nearest)[0];
}
function ruleMatches(g, c, cond) {
  if (!cond || cond === 'always' || cond.always) return true;
  const allies = alliesOf(g, c).filter(a => a.kind === 'pc');
  if (cond.ally_down) return allies.some(a => a.uid !== c.uid && !isDead(g, a) && hpOf(g, a) === 0);
  if (cond.self_below != null) return hpOf(g, c) / maxHp(g, c) < cond.self_below;
  if (cond.ally_below != null) return allies.some(a => up(g, a) && hpOf(g, a) / maxHp(g, a) < cond.ally_below);
  if (cond.enemies_gte != null) return foesOf(g, c).filter(f => up(g, f)).length >= cond.enemies_gte;
  return false;
}
function planFor(g, T, c, o) {
  const b = enc(g).batch; const used = b.used[c.cid];
  if (o.thisRound && !used) { g.set(['encounter', 'batch', 'used', c.cid], true); return { ...o.thisRound, src: 'this round' }; }
  for (const r of o.standing || []) if (ruleMatches(g, c, r.if)) return { ...r.then, src: 'standing order' };
  if (o.thisRound && !T.absent) { const a = o.thisRound.action; const leveled = a?.do === 'cast' && SRD.spells[a.spell]?.level > 0; return { ...o.thisRound, action: leveled ? { do: 'attack', target: a.target } : a, bonus: o.thisRound.bonus?.do === 'cast' && SRD.spells[o.thisRound.bonus.spell]?.level > 0 ? null : o.thisRound.bonus, src: 'repeating orders' }; }
  return stancePlan(g, c, o.stance || ch(g, c).flavor?.stance || 'cautious');
}
function stancePlan(g, c, stance) {
  const near = pickTarget(g, c, 'nearest'); const adj = near && D(g, c, near) <= 5;
  if (stance === 'cautious') return adj ? { move: 'hold', action: { do: 'dodge' }, src: 'Cautious stance' } : { move: 'hold', action: { do: 'attack', target: 'nearest', rangedOnly: true }, src: 'Cautious stance' };
  if (stance === 'support') { const down = alliesOf(g, c).find(a => a.kind === 'pc' && a.uid !== c.uid && !isDead(g, a) && hpOf(g, a) === 0 && !ch(g, a).death.stable); if (down) return { action: { do: 'stabilize', target: down.uid }, src: 'Support stance' }; return { action: { do: 'attack', target: 'nearest' }, src: 'Support stance' }; }
  return { action: { do: 'attack', target: 'nearest' }, src: 'Aggressive stance' };
}
// List item 7: spells with a casting time longer than an action (1 minute = 10 rounds) take several turns. Each turn the
// caster keeps casting unless this round's orders pick something else; then the spell is lost (2024: no slot spent).
// Concentration on the casting can break like any other. Old battles never start one.
export const castRounds = sp => { const t = String(sp?.castingTime || ''); if (/^(action|bonus|reaction)/i.test(t)) return 1; const m = t.match(/^(\d+)\s*(minute|hour)/i); return m ? +m[1] * (/hour/i.test(m[2]) ? 600 : 10) : 1; };
export const castTimeLabel = sp => { const n = castRounds(sp); const t = String(sp?.castingTime || ''); return /^bonus/i.test(t) ? 'bonus action' : /^reaction/i.test(t) ? 'reaction' : n === 1 ? '1 action' : `${t.replace(/ or Ritual$/i, '')}: ${n} rounds`; };
function startLongCast(g, T, c, sp, id, L, target) {
  const n = castRounds(sp); endConcentration(g, c, 'new spell'); g.set([...base(c), 'conc'], { spell: id, rounds: n + 1, casting: true });
  addEff(g, c, { id: 'casting', src: c.uid, conc: c.uid, spell: id, level: L || 0, left: n - 1, total: n, target: target?.uid || null });
  say(g, `${c.name} begins casting ${sp.name} (${castTimeLabel(sp)}). It goes off in ${n - 1} more round${n - 1 === 1 ? '' : 's'} if ${c.name} keeps casting.`);
}
function longCastTurn(g, T, c, plan) {
  const k = effects(g, c).find(e => e.id === 'casting'); if (!k) return false; const sp = SRD.spells[k.spell];
  const keep = plan.src !== 'this round' || !plan.action || plan.action.do === 'continue_cast';
  if (!keep) { say(g, `${c.name} stops casting ${sp.name}; the spell is lost (no slot spent).`); remEff(g, c, e => e.id === 'casting'); endConcentration(g, c, 'stopped casting'); return false; }
  const left = k.left - 1;
  if (left > 0) { setEffects(g, c, effects(g, c).map(e => (e.id === 'casting' ? { ...e, left } : e))); say(g, `${c.name} keeps casting ${sp.name} (${left} more round${left === 1 ? '' : 's'}).`); return true; }
  remEff(g, c, e => e.id === 'casting'); g.set([...base(c), 'conc'], null);
  const m = spellModel(k.spell); const ally = ['heal', 'buff', 'cure'].includes(m?.kind); let t = k.target ? C(g, k.target) : null; if (!t || isDead(g, t) || (!ally && !up(g, t))) t = ally ? c : pickTarget(g, c, 'nearest');
  const r = castSpell(g, T, c, k.spell, k.level, t ? [t] : [c], { markTarget: t }); if (!r.ok) { say(g, `${c.name} finishes the words, but ${sp.name} fizzles (${r.why}).`); failOrder(g, `${c.name}: ${sp.name} — ${r.why}`); }
  return true;
}
// keep a running concentration spell going (orders: thisRound.keep !== false), or let it end; Heat Metal burns again as a bonus action
function keepConcentration(g, T, c, plan, o) {
  c = C(g, c.uid); const cc = obj(g, c).conc; if (!cc || cc.casting || !conscious(g, c)) return;
  const keep = plan.keep ?? o.thisRound?.keep;
  if (keep === false) { say(g, `${c.name} lets ${spName(cc.spell)} end.`); endConcentration(g, c, 'let go'); return; }
  if (cc.spell === 'heat_metal' && !T.bonusUsed) { const held = Object.values(enc(g).combatants).map(x => [x, effects(g, x).find(e => e.id === 'heat_metal' && e.src === c.uid)]).find(([x, e]) => e && up(g, x));
    if (held) { T.bonusUsed = true; say(g, `${c.name} keeps Heat Metal going (bonus action).`); heatMetalBurn(g, T, c, held[0], held[1].dice, held[1].dc, 'Heat Metal'); } }
}
function pcTurn(g, T, c, o) {
  const plan = planFor(g, T, c, o); const s = sheet(g, c); const c0 = ch(g, c);
  say(g, `${c.name} (${plan.src}): ${describe(plan, g)}`);
  let budget = speedOf(g, c); const act = plan.action || { do: 'attack', target: 'nearest' };
  if (!T.noAction) { if (act.do === 'dash') budget *= 2; if (act.do === 'disengage') T.disengaged = true; }
  // bonus actions first when they set up the attack
  if (!T.noAction && rulesV2(g) && longCastTurn(g, T, c, plan)) return;
  if (!T.noAction && plan.bonus) bonusAction(g, T, c, plan.bonus);
  if (!T.noAction && rulesV2(g)) keepConcentration(g, T, c, plan, o);
  if (o.actionSurge && s.resources.action_surge?.left > 0) { /* applied after main action */ }
  // decide target + position
  let target = null, want = 5;
  if (act.do === 'attack') {
    const named = namedFoe(g, c, act.target);
    if (named && !up(g, named) && (o.fallbackOnKill === 'nearest' || o.fallbackOnKill == null)) {
      target = pickTarget(g, c, 'nearest');
      if (o.fallbackOnKill === 'nearest' && target) say(g, `${c.name}'s target is down; fallback: nearest hostile ${target.name}.`);
    } else target = pickTarget(g, c, act.target);
    if (target) {
      const chosen = act.weapon ? findOrderedWeapon(g, c, act.weapon) : null;
      const opts = attackOptions(g, c);
      if (chosen) { T.mode = (!chosen.melee || (thrownWeapon(chosen) && D(g, c, target) > (chosen.reach || 5))) ? 'ranged' : 'melee'; want = T.mode === 'ranged' ? Math.min(chosen.melee ? weaponThrowRange(chosen) : (chosen.range?.[0] || 30), 60) : (chosen.reach || 5); }
      else { T.mode = act.melee ? 'melee' : (act.ranged || act.rangedOnly || (opts.ranged && (!opts.melee || opts.ranged.ev >= opts.melee.ev))) ? 'ranged' : 'melee'; if (T.mode === 'ranged' && !opts.ranged) T.mode = 'melee';
        want = T.mode === 'ranged' ? Math.min(opts.ranged.range, 60) : opts.melee ? opts.melee.reach : 5; if (act.rangedOnly && T.mode !== 'ranged') target = D(g, c, target) <= 5 ? target : null; }
    }
  }
  if (act.do === 'cast') { const sp = SRD.spells[act.spell]; const mdl = sp && spellModelForCast(g, act.spell); const tg = spellTargeting(act.spell); const ally = tg.side === 'ally' || ['heal', 'buff', 'cure'].includes(mdl?.kind); target = tg.side === 'self' || mdl?.kind === 'summon' ? c : ally ? pickAlly(g, c, tg.notSelf && (act.target === 'self' || !act.target) ? 'ally_lowest' : act.target) : pickTarget(g, c, act.target === 'self' ? 'nearest' : act.target); if (tg.notSelf && target?.uid === c.uid) target = act.spell === 'true_strike' ? pickTarget(g, c, 'nearest') : pickAlly(g, c, 'ally_lowest'); const rng = parseInt(sp?.range) || (/touch/i.test(sp?.range || '') ? 5 : /self/i.test(sp?.range || '') ? 15 : 60); want = Math.min(rng, ally || tg.side === 'self' ? rng : 60); if (rulesV2(g) && act.spell === 'true_strike') { T.trueStrike = { ranged: !!act.ranged, melee: !!act.melee }; want = trueStrikeReach(g, c, T.trueStrike); } }
  if (['help', 'stabilize', 'lay_on_hands', 'healing_hands', 'potion'].includes(act.do)) { target = act.do === 'potion' ? pickAlly(g, c, act.target || 'self') : pickAlly(g, c, act.target); want = 5; }
  if (['grapple', 'shove'].includes(act.do)) { target = pickTarget(g, c, act.target); want = 5; }
  if (act.do === 'hazard') { const hz = (enc(g).hazards || []).find(h => h.id === act.hazardId); if (hz) { target = { pos: hz.pos, size: 1, uid: hz.id, name: hz.label }; want = (hz.range ?? 1) <= 1 ? 5 : squareFt(g) * (hz.range ?? 1); } }
  if (act.do === 'check' && act.target && !['dodge', 'dash'].includes(act.target)) { const ally = act.target === 'self' || act.target === 'ally_lowest' || (act.target && alliesOf(g, c).some(a => a.uid === act.target || a.cid === act.target)); target = ally ? pickAlly(g, c, act.target) : pickTarget(g, c, act.target); }
  if (T.noAction) { budget = plan.move === 'hold' ? 0 : speedOf(g, c); }
  else { if (T.dash) budget *= 2; if (plan.move === 'hold' || (act.do === 'dodge' && !(foeFixOn(g) && Array.isArray(plan.move))) || T.steady) budget = 0; }
  if (Array.isArray(plan.move)) moveToward(g, T, c, { pos: plan.move, size: 1 }, 0, budget); else if (target && target.uid !== c.uid && budget > 0) moveToward(g, T, c, target, want, budget);
  c = C(g, c.uid); if (!conscious(g, c)) return;
  if (T.noAction) return;
  if (act.do === 'attack' && target && up(g, C(g, target.uid))) applyReachFallback(g, T, c, o, act, target);
  c = C(g, c.uid); if (!conscious(g, c)) return;
  if (act.do === 'cast') target = applyNamedSquare(g, c, act, target, o.writeInText || o.text || '');
  doAction(g, T, c, act, target);
  if (o.actionSurge && sheet(g, c).resources.action_surge?.left > 0 && foesOf(g, c).some(f => up(g, f))) { g.set(['chars', c.cid, 'resSpent', 'action_surge'], (c0.resSpent.action_surge || 0) + 1); say(g, `${c.name} uses Action Surge!`); const surgeTarget = act.do === 'cast' ? applyNamedSquare(g, C(g, c.uid), act, pickTarget(g, c, act.target), o.writeInText || o.text || '') : pickTarget(g, c, act.target); doAction(g, T, c, act, surgeTarget); }
  // two-weapon fighting (orders.offhand): the off-hand attack comes after the Attack action
  if (o.offhand && twoWeaponOn(g) && ['this round', 'repeating orders'].includes(plan.src)) { c = C(g, c.uid); if (conscious(g, c)) offhandAttack(g, T, c, act); }
  // free bonus: monk Martial Arts strike, spiritual weapon
  c = C(g, c.uid);
  if (T.flurry && conscious(g, c)) { const n = c0.level >= 10 ? 3 : 2; for (let i = 0; i < n; i++) { const t = pickTarget(g, c, 'nearest'); if (t && D(g, C(g, c.uid), t) <= 5) attack(g, T, C(g, c.uid), t, sheet(g, c).attacks.find(a => a.weapon === 'unarmed')); } }
  if (!T.bonusUsed && conscious(g, c) && c0.cls === 'monk' && act.do === 'attack') { const t = pickTarget(g, c, 'nearest'); if (t && D(g, c, t) <= 5) { T.bonusUsed = true; attack(g, T, c, t, sheet(g, c).attacks.find(a => a.weapon === 'unarmed')); } }
  if (!T.bonusUsed && conscious(g, c) && hasEff(g, c, 'spiritual_weapon') && !T.castSW) { const w = effects(g, c).find(x => x.id === 'spiritual_weapon'); const t = pickTarget(g, c, act.target || 'nearest'); if (t) { T.bonusUsed = true; const sm = spellMod(g, c, 'spiritual_weapon'); attack(g, T, c, t, { name: 'Spiritual Weapon', melee: true, reach: 999, toHit: sm.atk, dice: w.dice, dmgBonus: sm.mod, type: w.type, magical: true, properties: [], spell: true }); } }
}
const spName = id => SRD.spells[id]?.name || id; const tgName = (g, t) => ({ nearest: 'nearest foe', weakest: 'weakest foe', boss: 'the boss' }[t] || g?.state.encounter?.combatants?.[t]?.name || t);
const describe = (p, g) => [p.move === 'hold' ? 'hold position' : Array.isArray(p.move) ? `move to ${p.move}` : null, p.bonus ? `bonus: ${p.bonus.do}${p.bonus.spell ? ' ' + spName(p.bonus.spell) : ''}` : null, p.action ? `${p.action.do === 'cast' ? 'cast ' + spName(p.action.spell) : p.action.do === 'hazard' ? ((g?.state.encounter?.hazards || []).find(h => h.id === p.action.hazardId)?.label || 'hazard') : p.action.do}${Array.isArray(p.action.targets) && p.action.targets.length > 1 ? ' \u2192 ' + p.action.targets.map(t => tgName(g, t)).join(', ') : p.action.target && p.action.do !== 'hazard' ? ' \u2192 ' + tgName(g, p.action.target) : ''}` : null].filter(Boolean).join('; ');
function checkWardingBonds(g) {
  if (!enc(g)) return;
  for (const x of Object.values(enc(g).combatants)) {
    const bond = effects(g, x).find(e => e.id === 'warding_bond'); if (!bond) continue;
    const caster = C(g, bond.src); if (!caster || hpOf(g, caster) <= 0 || isDead(g, caster)) { endWardingBond(g, x, 'the caster is down'); continue; }
    if (D(g, x, caster) > 60) endWardingBond(g, x, 'more than 60 feet apart');
  }
}
function applyStartOfTurnZones(g, T, c) {
  if (!up(g, c) || !enc(g)?.zones) return;
  for (const z of enc(g).zones) {
    if (!z.startOfTurn || !zoneContains(g, z, c.pos)) continue;
    const r = saveRoll(g, c, z.save || 'con', z.dc, z.label || z.spell);
    if (r.ok) { say(g, `${c.name} resists ${z.label} (CON ${r.total} vs DC ${z.dc}).`); continue; }
    addCond(g, c, { id: 'poisoned', src: z.caster, spell: z.spell }); addEff(g, c, { id: 'stinking_cloud', src: z.caster, rounds: 1, spell: z.spell });
    say(g, `${c.name} fails the ${z.label} save (${r.total} vs DC ${z.dc}) and is Poisoned until the end of this turn.`);
  }
}
function pickAlly(g, c, sel) {
  const allies = alliesOf(g, c).filter(a => !isDead(g, a));
  if (sel === 'self' || !sel) return c; if (enc(g).combatants[sel]) { const t = C(g, sel); return t.uid === c.uid || allies.some(x => x.uid === t.uid) ? t : c; } // an enemy picked for an ally spell (old Heroism picker) falls back to the caster
  if (sel === 'ally_down') return allies.find(a => hpOf(g, a) === 0) || null;
  if (sel === 'ally_lowest') return [...allies].sort((a, b) => hpOf(g, a) / maxHp(g, a) - hpOf(g, b) / maxHp(g, b))[0];
  return c;
}
function doAction(g, T, c, act, target) {
  const s = sheet(g, c); const c0 = ch(g, c);
  switch (act.do) {
    case 'dodge': addEff(g, c, { id: 'dodge', src: c.uid, rounds: 1 }); say(g, `${c.name} takes the Dodge action.`); return;
    case 'hazard': return useHazard(g, T, c, act);
    case 'dash': case 'disengage': return;
    case 'help': if (target) { const f = pickTarget(g, c, 'nearest'); if (f) addEff(g, target, { id: 'help', src: c.uid, rounds: 1 }); } return;
    case 'stabilize': { if (!target || hpOf(g, target) > 0 || D(g, c, target) > 5) { say(g, `${c.name} can't reach anyone to stabilize.`); return; } const kitIdx = c0.inventory.findIndex(i => i.id === 'healers_kit' && (i.charges ?? 10) > 0);
      if (kitIdx >= 0) { const it = c0.inventory[kitIdx]; g.set(['chars', c.cid, 'inventory', kitIdx, 'charges'], (it.charges ?? 10) - 1); g.set(['chars', target.cid, 'death', 'stable'], true); say(g, `${c.name} stabilizes ${target.name} with a Healer's Kit.`); return; }
      const r = d20Test(g, c, 'check', { why: 'Medicine DC 10' }); const tot = r.nat + s.skills.medicine.v + r.bonus; if (tot >= 10) { g.set(['chars', target.cid, 'death', 'stable'], true); say(g, `${c.name} stabilizes ${target.name} (Medicine ${tot}).`); } else say(g, `${c.name} fails to stabilize ${target.name} (Medicine ${tot}).`); return; }
    case 'potion': return usePotionInCombat(g, T, c, act, target);
    case 'check': case 'grapple': case 'shove': case 'hide': return writeInAction(g, T, c, act, target);
    case 'preserve_life': { if (!(c0.cls === 'cleric' && c0.subclass === 'life' && s.resources.channel_divinity?.left > 0)) { failOrder(g, `${c.name} can't use Preserve Life`, { line: `${c.name} can't use Preserve Life.` }); return; } g.set(['chars', c.cid, 'resSpent', 'channel_divinity'], (c0.resSpent.channel_divinity || 0) + 1);
      let pool = 5 * c0.level; const hurt = alliesOf(g, c).filter(a => !isDead(g, a) && D(g, c, a) <= 30 && hpOf(g, a) < maxHp(g, a) / 2).sort((x, y) => hpOf(g, x) - hpOf(g, y));
      say(g, `${c.name} channels Preserve Life (${pool} HP).`); for (const a of hurt) { const cap = Math.floor(maxHp(g, a) / 2) - hpOf(g, a); const h = Math.min(cap, pool); if (h > 0) { heal(g, a, h, 'Preserve Life'); pool -= h; } } return; }
    case 'healing_hands': { if (!target || !(s.resources.healing_hands?.left > 0) || D(g, c, target) > 5) { failOrder(g, `${c.name} can't use Healing Hands`, { line: `${c.name} can't use Healing Hands.` }); return; } g.set(['chars', c.cid, 'resSpent', 'healing_hands'], (c0.resSpent.healing_hands || 0) + 1); heal(g, target, g.roll(`${s.pb}d4`, {}, 'Healing Hands').total, 'Healing Hands'); return; }
    case 'lay_on_hands': { const pool = s.resources.lay_on_hands?.left || 0; if (!target || !pool || D(g, c, target) > 5) { failOrder(g, `${c.name} can't Lay on Hands`, { line: `${c.name} can't Lay on Hands.` }); return; } const need = Math.min(pool, act.amount || maxHp(g, target) - hpOf(g, target)); g.set(['chars', c.cid, 'resSpent', 'lay_on_hands'], (c0.resSpent.lay_on_hands || 0) + need); heal(g, target, need, 'Lay on Hands'); return; }
    case 'cast': {
      const sp = SRD.spells[act.spell]; if (!sp) { failOrder(g, `unknown spell ${act.spell}`, { corrupt: true }); return; }
      const mdl = spellModel(act.spell); let L = act.level || sp.level; if (L > 0 && !canCastNow(g, c, act.spell, L)) L = pickSlot(g, c, L) || 0;
      let targets = []; if (act.spell === 'shatter' && target) { const radius = act.radius ?? mdl.radiusFt ?? 10; targets = Object.values(enc(g).combatants).filter(x => up(g, x) && D(g, x, target) <= radius); } else if (['save'].includes(mdl.kind) && target && foeFixOn(g) && SINGLE_TARGET_SAVE.has(act.spell)) targets = [target]; else if (['save'].includes(mdl.kind) && target && !(rulesV2(g) && act.spell === 'heat_metal')) targets = foesOf(g, c).filter(f => up(g, f) && D(g, f, target) <= (act.radius ?? mdl.radiusFt ?? 5)).slice(0, act.maxTargets || 3); else if (target) targets = [target];
      if (target?.point && mdl.kind === 'save' && act.spell !== 'shatter' && (mdl.radiusFt || isPointPlacedSpell(act.spell))) {
        const radius = act.radius ?? mdl.radiusFt ?? areaRadiusFt(act.spell) ?? 5;
        targets = Object.values(enc(g).combatants).filter(x => up(g, x) && D(g, x, target) <= radius);
      }
      if (((mdl.kind === 'buff') || (mdl.kind === 'heal' && mdl.targets)) && Array.isArray(act.targets) && act.targets.length) { // multi-target ally spells (Bless, Aid...): every pick must be alive and in range
        const rngT = parseInt(sp.range) || (/touch/i.test(sp.range) ? 5 : 60); const picked = [...new Set(act.targets.map(u => u === 'self' ? c.uid : u))].map(u => C(g, u)).filter(t => t && !isDead(g, t));
        const near = picked.filter(t => t.uid === c.uid || D(g, c, t) <= rngT); const far = picked.filter(t => !near.includes(t)); if (far.length) say(g, `${far.map(t => t.name).join(' and ')} ${far.length > 1 ? 'are' : 'is'} out of ${sp.name}'s range.`);
        if (near.length) { targets = near; if (!target || !near.some(t => t.uid === target.uid)) target = near[0]; } }
      if (mdl.kind === 'auto_hit' && Array.isArray(act.targets) && act.targets.length) { // Magic Missile dart allocation: keep repeats so two darts can share a target
        const rngT = parseInt(sp.range) || 120;
        const picked = act.targets.map(u => C(g, u)).filter(t => t && up(g, t) && D(g, c, t) <= rngT);
        if (picked.length) { targets = picked; if (!target || !picked.some(t => t.uid === target.uid)) target = picked[0]; } }
      const okRange = target && D(g, c, target) <= (parseInt(sp.range) || (/touch/i.test(sp.range) ? 5 : foeFixOn(g) && selfAreaFt(sp) ? selfAreaFt(sp) : 60));
      if (rulesV2(g) && castRounds(sp) > 1 && castRounds(sp) <= 10) { if ((sp.level === 0 || L) && canCastNow(g, c, act.spell, L || 0) && (okRange || (/self|touch/i.test(sp.range) && !(foeFixOn(g) && selfAreaFt(sp))))) { startLongCast(g, T, c, sp, act.spell, L, target); return; } }
      const res = (sp.level === 0 || L) && (okRange || (/self/i.test(sp.range) && !(foeFixOn(g) && selfAreaFt(sp))) || spellModel(act.spell)?.kind === 'summon') ? castSpell(g, T, c, act.spell, L, targets.length ? targets : [c], { dtype: act.dtype, markTarget: target, ability: act.ability, mode: act.mode, ranged: !!act.ranged, melee: !!act.melee }) : { ok: false, why: okRange ? 'no slot left' : 'out of range' };
      if (!res.ok) {
        if (orderContinueOn(g)) {
          say(g, res.why === 'out of range' ? `${c.name}'s ${sp.name} fizzles, out of reach.` : `${c.name}'s ${sp.name} fizzles (${res.why}).`);
          failOrder(g, `${c.name}: ${sp.name} — ${res.why}`);
        } else {
          say(g, `${c.name} can't cast ${sp.name} (${res.why}); attacks instead.`);
          trig(g, 'order_impossible', `${c.name}: ${sp.name} — ${res.why}`);
          const t = pickTarget(g, c, 'nearest'); if (t) attackAction(g, T, c, t, {});
        }
      }
      return; }
    case 'attack': default: if (target) attackAction(g, T, c, target, act); else say(g, `${c.name} has no target in reach.`);
  }
}
// best free (no-resource) melee and ranged options: weapons with ammo, and attack/save cantrips
function attackOptions(g, c) {
  const s = sheet(g, c); const c0 = ch(g, c); let melee = null, ranged = null;
  for (const a of s.attacks) { if (a.weapon === 'unarmed' && s.cls !== 'monk') continue; const ev = avg(a.dice) + a.dmgBonus + a.toHit / 2; if (a.melee) { if (!melee || ev > melee.ev) melee = { ev, reach: a.reach, atk: a }; } else if (ammoLeft(g, c, a) > 0 && (!ranged || ev > ranged.ev)) ranged = { ev, range: a.range?.[0] || 30, atk: a }; }
  const mi = c0.choices.magicInitiate?.cantrips || [];
  for (const id of [...(c0.cantrips || []), ...mi]) { const m = rulesV2(g) ? spellModelForCast(g, id) : spellModel(id); if (!['attack', 'save'].includes(m.kind) || !m.dice) continue; const r = parseInt(SRD.spells[id].range) || 5; const sm = s.spellcasting ? spellMod(g, c, id) : null; if (!sm) continue;
    const ev = avg(cantripDice(m, c0.level)) * (m.beamsAt ? 1 : 1) + (m.kind === 'attack' ? sm.atk : sm.dc - 8) / 2 + (c0.choices.invocations?.includes('agonizing_blast') && id === 'eldritch_blast' ? s.mods.cha : 0);
    const o = { ev, range: r, cantrip: id, reach: r }; if (r <= 5) { if (!melee || ev > melee.ev) melee = o; } else if (!ranged || ev > ranged.ev) ranged = o; }
  return { melee, ranged };
}
// 2024 Two-Weapon Fighting: after the Attack action with a Light melee weapon, one extra attack with a different Light melee weapon in the
// other hand, as a Bonus Action. No ability modifier on its damage unless the Two-Weapon Fighting style (or the modifier is negative).
// Nick mastery on the off-hand weapon makes it part of the Attack action instead (no Bonus Action used), once per turn.
function offhandAttack(g, T, c, act) {
  const s = sheet(g, c); const off = (s.offhandAttacks || [])[0]; const main = s.attacks.find(a => a.slot === 'main');
  if (act.do !== 'attack') { say(g, `${c.name} can't make an off-hand attack: it needs the Attack action.`); return; }
  if (!off || !main || !main.melee || !main.light || !off.light) { say(g, `${c.name} can't make an off-hand attack: it takes a Light melee weapon in each hand.`); return; }
  const nick = off.mastery === 'nick';
  if (nick ? T.nickUsed : T.bonusUsed) { say(g, `${c.name} has no ${nick ? 'Nick attack' : 'bonus action'} left for the off-hand attack.`); return; }
  let t = pickTarget(g, c, act.target || 'nearest'); if (!t || !up(g, t) || D(g, c, t) > off.reach) t = foesOf(g, c).filter(f => up(g, f) && D(g, c, f) <= off.reach).sort((x, y) => D(g, c, x) - D(g, c, y))[0] || null;
  if (!t) { say(g, `${c.name} has no foe in reach for the off-hand attack.`); return; }
  if (nick) T.nickUsed = true; else T.bonusUsed = true;
  say(g, `${c.name} attacks with the off-hand ${off.name}${nick ? ' (Nick: part of the Attack action)' : ' (bonus action)'}.`);
  attack(g, T, C(g, c.uid), t, { ...off, name: `${off.name}, off hand` });
}
function applyReachFallback(g, T, c, o, act, target) {
  const t = C(g, target.uid); if (!t || !up(g, t)) return;
  const chosen = T.fallbackWeapon || (act.weapon ? findOrderedWeapon(g, c, act.weapon) : null);
  const meleeAttack = chosen ? chosen.melee && !(thrownWeapon(chosen) && D(g, c, t) > (chosen.reach || 5)) : T.mode !== 'ranged';
  if (!meleeAttack) return;
  const reach = chosen?.reach || 5;
  if (D(g, c, t) <= reach) return;
  const fb = o.fallbackOutOfReach;
  if (fb === 'ranged') {
    const rw = rangedOrThrownWeapon(g, c, t);
    if (rw) { T.fallbackWeapon = rw; T.mode = 'ranged'; say(g, `${c.name} can't reach ${t.name} in melee; fallback: ${rw.name}.`); }
    else say(g, `${c.name} can't reach ${t.name} in melee and has no ranged or thrown weapon ready.`);
  } else if (fb === 'dash') {
    say(g, `${c.name} can't reach ${t.name} in melee; fallback: Dash toward ${t.name}.`);
    moveToward(g, T, c, t, reach, speedOf(g, c));
  }
}
function attackAction(g, T, c, target, act) {
  if (!act.weapon && !T.fallbackWeapon) { const o = attackOptions(g, c); const d = D(g, c, target); const pick = T.mode === 'ranged' ? o.ranged : o.melee; const alt = T.mode === 'ranged' ? o.melee : o.ranged;
    const use = pick && d <= (pick.range || pick.reach) ? pick : alt && d <= (alt.range || alt.reach) ? alt : null;
    if (use?.cantrip) { castSpell(g, T, c, use.cantrip, 0, [target]); return; } }
  const s = sheet(g, c); const n = s.extraAttacks; const c0 = ch(g, c);
  if (act.sacredWeapon || T.orders?.[c.cid]?.sacredWeapon) { if (c0.cls === 'paladin' && c0.subclass === 'devotion' && !hasEff(g, c, 'sacred_weapon') && s.resources.channel_divinity?.left > 0) { g.set(['chars', c.cid, 'resSpent', 'channel_divinity'], (c0.resSpent.channel_divinity || 0) + 1); addEff(g, c, { id: 'sacred_weapon', src: c.uid, rounds: 100 }); say(g, `${c.name} invokes Sacred Weapon (+${Math.max(1, s.mods.cha)} to hit).`); } }
  let reckless = false; if (c0.cls === 'barbarian' && c0.level >= 2 && (act.reckless || T.orders?.[c.cid]?.reckless)) { reckless = true; addEff(g, c, { id: 'reckless', src: c.uid, rounds: 1 }); }
  T.loadingUsed = new Set();
  for (let i = 0; i < n; i++) {
    let t = up(g, C(g, target.uid)) ? C(g, target.uid) : pickTarget(g, c, act.target === 'weakest' ? 'weakest' : 'nearest'); if (!t) return;
    let w = T.fallbackWeapon || (act.weapon ? findOrderedWeapon(g, c, act.weapon) : null);
    if (w && !weaponCanHit(g, c, w, t)) w = act.weapon || T.fallbackWeapon ? null : w;
    if (w) w = attackProfile(w, D(g, c, t));
    if (!w && !act.weapon && !T.fallbackWeapon) w = bestWeapon(g, c, t, false);
    if (w) { const spent = w; w = chooseLoadingAttack(g, T, c, t, w, act); if (!w && loadingSpent(T, c, spent)) continue; }
    if (!w) { // move closer if possible? no movement left: try a cantrip
      if (!act.weapon) { const cant = (c0.cantrips || []).map(id => [id, spellModel(id)]).find(([id, m]) => ['attack', 'save'].includes(m.kind) && D(g, c, t) <= (parseInt(SRD.spells[id].range) || 5));
        if (cant) { castSpell(g, T, c, cant[0], 0, [t]); return; } }
      say(g, `${c.name} can't reach ${t.name}${act.weapon ? ` with ${findOrderedWeapon(g, c, act.weapon)?.name || act.weapon}` : ''}.`); return;
    }
    attack(g, T, c, t, w, { reckless: reckless && w.melee && w.ability === 'str', adv: T.steady });
    if (!conscious(g, C(g, c.uid))) return;
  }
}
function bonusAction(g, T, c, b) {
  const s = sheet(g, c); const c0 = ch(g, c); if (T.bonusUsed) return;
  T.loadingUsed = new Set();
  if (b.do === 'rage' && c0.cls === 'barbarian' && !hasEff(g, c, 'rage') && s.resources.rage?.left > 0 && (!s.armor || s.armor.name && !/Plate|Chain Mail|Splint|Ring/.test(s.armor.name))) { g.set(['chars', c.cid, 'resSpent', 'rage'], (c0.resSpent.rage || 0) + 1); addEff(g, c, { id: 'rage', src: c.uid, rounds: 100 }); T.bonusUsed = true; say(g, `${c.name} RAGES!`); return; }
  if (b.do === 'second_wind' && s.resources.second_wind?.left > 0) { g.set(['chars', c.cid, 'resSpent', 'second_wind'], (c0.resSpent.second_wind || 0) + 1); heal(g, c, g.roll('1d10', {}, 'Second Wind').total + c0.level, 'Second Wind'); T.bonusUsed = true; return; }
  if (b.do === 'potion') { usePotionInCombat(g, T, c, b, pickAlly(g, c, b.target || 'self')); return; }
  const spend = (k, n = 1) => g.set(['chars', c.cid, 'resSpent', k], (ch(g, c).resSpent[k] || 0) + n);
  if (b.do === 'cunning' && c0.cls === 'rogue' && c0.level >= 2) { T.bonusUsed = true; if (b.what === 'disengage') T.disengaged = true; if (b.what === 'dash') T.dash = true; return; }
  if (b.do === 'steady_aim' && c0.cls === 'rogue' && c0.level >= 3) { T.bonusUsed = true; T.steady = true; return; }
  if (b.do === 'bardic_inspiration' && s.resources.bardic_inspiration?.left > 0) { const t = pickAlly(g, c, b.target || 'ally_lowest'); if (!t || t.uid === c.uid) return; spend('bardic_inspiration'); addEff(g, t, { id: 'bardic_inspiration', die: s.resources.bardic_inspiration.die, src: null, rounds: 100 }); T.bonusUsed = true; say(g, `${c.name} inspires ${t.name} (${s.resources.bardic_inspiration.die}).`); return; }
  if (b.do === 'celestial_revelation' && s.resources.celestial_revelation?.left > 0 && !hasEff(g, c, 'celestial_revelation')) {
    const form = ['wings', 'radiance', 'shroud'].includes(b.form) ? b.form : 'radiance'; spend('celestial_revelation'); addEff(g, c, { id: 'celestial_revelation', form, src: c.uid, rounds: 10 }); T.bonusUsed = true;
    say(g, `${c.name} reveals their celestial nature (${{ wings: 'Heavenly Wings', radiance: 'Inner Radiance', shroud: 'Necrotic Shroud' }[form]}).`);
    if (form === 'shroud') { const dc = 8 + s.mods.cha + s.pb; for (const f of foesOf(g, c)) if (up(g, f) && D(g, c, f) <= 10) { const r = saveRoll(g, f, 'wis', dc, 'Necrotic Shroud'); if (!r.ok) { addCond(g, f, { id: 'frightened', src: c.uid, untilSrcTurn: true }); say(g, `${f.name} is frightened.`); } } }
    return; }
  if (b.do === 'innate_sorcery' && s.resources.innate_sorcery?.left > 0 && !hasEff(g, c, 'innate_sorcery')) { spend('innate_sorcery'); addEff(g, c, { id: 'innate_sorcery', src: c.uid, rounds: 10 }); T.bonusUsed = true; say(g, `${c.name} unleashes Innate Sorcery.`); return; }
  if (b.do === 'flurry' && c0.cls === 'monk' && s.resources.focus?.left > 0) { const t = pickTarget(g, c, b.target || 'nearest'); if (!t || D(g, c, t) > 5) return; spend('focus'); T.bonusUsed = true; T.flurry = true; return; }
  if (b.do === 'patient_defense' && c0.cls === 'monk') { T.bonusUsed = true; if (s.resources.focus?.left > 0) { spend('focus'); addEff(g, c, { id: 'dodge', src: c.uid, rounds: 1 }); } T.disengaged = true; return; }
  if (b.do === 'cast') { const sp = SRD.spells[b.spell]; const m = spellModel(b.spell); if (!m?.bonusAction) return; const ally = (['heal', 'buff', 'cure'].includes(m.kind) || spellTargeting(b.spell).side === 'ally') && m.effect !== 'hunters_mark' && m.effect !== 'hex'; const t = m.self || spellTargeting(b.spell).side === 'self' ? c : ally ? pickAlly(g, c, b.target || 'ally_lowest') : pickTarget(g, c, b.target || 'nearest');
    if (!t) return; if ((m.effect === 'hunters_mark' || m.effect === 'hex') && effects(g, c).some(e => e.id === m.effect && up(g, C(g, e.target) || {}) )) return;
    if (ally && m.kind === 'heal' && b.onlyIfDown && hpOf(g, t) > 0) return;
    const rng = parseInt(sp.range) || 60; if (D(g, c, t) > rng) { failOrder(g, `${c.name}: ${sp.name} out of range`, { line: `${c.name}'s ${sp.name} fizzles, out of reach.` }); return; }
    const fe = b.spell === 'hunters_mark' && s.resources.favored_enemy?.left > 0; if (fe) { g.set(['chars', c.cid, 'resSpent', 'favored_enemy'], (c0.resSpent.favored_enemy || 0) + 1); const r = castSpell(g, T, c, b.spell, 1, [t], { markTarget: t, freeCast: true }); if (r.ok) T.bonusUsed = true; return; }
    const L = sp.level ? pickSlot(g, c, b.level || sp.level) : 0; const r = castSpell(g, T, c, b.spell, L, [t], { markTarget: t }); if (r.ok) { T.bonusUsed = true; if (b.spell === 'spiritual_weapon') T.castSW = true; } else failOrder(g, `${c.name}: ${sp.name} — ${r.why}`, { line: `${c.name}'s ${sp.name} fizzles (${r.why}).` }); return; }
}
function writeInAction(g, T, c, act, target) {
  const skill = act.skill; const dc = act.dc; const s = sheet(g, c);
  if (!skill || dc == null) { say(g, `${c.name}'s write-in was not ruled, so the locked Action stands.`); return; }
  if (['grapple', 'shove'].includes(act.do)) {
    if (!target || !up(g, target) || D(g, c, target) > 5) { say(g, `${c.name} can't reach a target to ${act.do}.`); failOrder(g, `${c.name} can't reach to ${act.do}`); return; }
  }
  const sk = s.skills[skill] || { v: s.mods[skill] || 0, parts: [{ src: skill, v: s.mods[skill] || 0 }] };
  const r = d20Test(g, c, 'check', { why: `${skill.replace(/_/g, ' ')} vs DC ${dc}` });
  const total = r.nat + sk.v + r.bonus;
  const ok = total >= dc;
  const parts = [...(sk.parts || []), ...r.parts];
  const word = act.word || (dc <= 6 ? 'Easy' : dc <= 11 ? 'Medium' : 'Hard');
  const label = skill.split('_').map(w => w === 'of' ? w : w[0].toUpperCase() + w.slice(1)).join(' ');
  say(g, `${c.name} — ${label} (${word}): d20 ${r.nat}${r.mode && r.mode !== 'normal' ? ' ' + r.mode : ''}${parts.filter(p => p.src !== skill && p.v).map(p => ` ${p.v >= 0 ? '+' : ''}${p.v} ${p.src}`).join('')} ${sk.v >= 0 ? '+' : ''}${sk.v} ${label} = ${total} vs DC ${dc} → ${ok ? 'success' : 'failure'}.`);
  T.writeInCheck = { skill, label, word, dc, nat: r.nat, faces: r.faces, mode: r.mode, parts: [{ src: label, v: sk.v }, ...r.parts], total, ok };
  if (!ok) return;
  if (act.do === 'grapple') { addCond(g, target, { id: 'grappled', src: c.uid }); say(g, `${c.name} grapples ${target.name}.`); }
  if (act.do === 'shove') { addCond(g, target, { id: 'prone' }); say(g, `${c.name} shoves ${target.name} Prone.`); }
  if (act.do === 'hide') { addEff(g, c, { id: 'hidden', src: c.uid, rounds: 10 }); say(g, `${c.name} hides.`); }
}
function usePotionInCombat(g, T, c, act, target) {
  const c0 = ch(g, c); target = target || c; const idx = c0.inventory.findIndex(i => (act.item ? i.uid === act.item || i.id === act.item : /^potion_of_healing/.test(i.id)) && i.qty > 0);
  if (idx < 0) { say(g, `${c.name} has no potion.`); failOrder(g, `${c.name} has no potion`); return; }
  if (D(g, c, target) > 5) { say(g, `${target.name} is out of reach for a potion.`); return; }
  const it = c0.inventory[idx]; const d = itemDef(it); g.set(['chars', c.cid, 'inventory', idx, 'qty'], it.qty - 1); T.bonusUsed = true;
  if (d.use?.heal) heal(g, target, g.roll(d.use.heal, {}, d.name).total, d.name);
  if (d.use?.effect === 'resistance_potion') addEff(g, target, { id: 'resistance_potion', type: act.type || 'fire', rounds: 600 });
}

// ---------- NPC AI: nearest conscious hero, Multiattack with weapon attacks, morale flee
function nailGoal(g, c) {
  const door = (enc(g).gimmick?.door || []).map(([x, y]) => ({ pos: [x, y], size: 1 }));
  if (!door.length) return null;
  if (door.some(d => D(g, c, d) <= 5)) return { already: true };
  const cands = [];
  for (const d of door) {
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const x = d.pos[0] + dx, y = d.pos[1] + dy;
      if (!inMap(g, x, y, c.size) || terrain(g, x, y) === 'wall') continue;
      if (occupied(g, c, x, y) && !(c.pos[0] === x && c.pos[1] === y)) continue;
      cands.push({ pos: [x, y], onDoor: !dx && !dy, d: D(g, c, { pos: [x, y], size: 1 }) });
    }
  }
  if (!cands.length) return null;
  cands.sort((a, b) => a.d - b.d || (b.onDoor - a.onDoor));
  return { already: false, pos: cands[0].pos };
}
function npcTrySpells(g, T, c) {
  const spells = c.spells || []; if (!spells.length) return false;
  const hurt = alliesOf(g, c).filter(a => a.uid !== c.uid && !isDead(g, a) && hpOf(g, a) > 0 && hpOf(g, a) / (a.maxHp || 1) < 0.5).sort((a, b) => hpOf(g, a) / a.maxHp - hpOf(g, b) / b.maxHp)[0];
  const healId = spells.find(id => ['healing_word', 'cure_wounds'].includes(id));
  if (hurt && healId && canCastNow(g, c, healId, SRD.spells[healId].level)) {
    const rng = parseInt(SRD.spells[healId].range) || 60; if (D(g, c, hurt) > rng) moveToward(g, T, c, hurt, rng, speedOf(g, c));
    c = C(g, c.uid); if (D(g, c, hurt) <= rng) { castSpell(g, T, c, healId, SRD.spells[healId].level, [C(g, hurt.uid)]); return true; }
  }
  const buffId = spells.find(id => ['bless', 'shield_of_faith'].includes(id));
  if (buffId && canCastNow(g, c, buffId, SRD.spells[buffId].level)) {
    const ally = alliesOf(g, c).find(a => up(g, a) && !hasEff(g, a, buffId === 'bless' ? 'bless' : 'shield_of_faith'));
    if (ally) { castSpell(g, T, c, buffId, SRD.spells[buffId].level, [ally]); return true; }
  }
  const foe = pickTarget(g, c, 'nearest'); if (!foe) return false;
  const dmgId = spells.find(id => ['magic_missile', 'guiding_bolt', 'command', 'fire_bolt'].includes(id) && canCastNow(g, c, id, SRD.spells[id].level || 0));
  if (dmgId) { const rng = parseInt(SRD.spells[dmgId].range) || 60; if (D(g, c, foe) > rng) moveToward(g, T, c, foe, rng, speedOf(g, c)); c = C(g, c.uid); if (D(g, C(g, c.uid), foe) <= rng) { castSpell(g, T, C(g, c.uid), dmgId, SRD.spells[dmgId].level, [C(g, foe.uid)]); return true; } }
  return false;
}
function npcTurn(g, T, c) {
  if (T.noAction) {
    const pool = foesOf(g, c).filter(p => !isDead(g, p) && hpOf(g, p) > 0);
    const t = pool.sort((a, b) => D(g, c, a) - D(g, c, b) || hpOf(g, a) - hpOf(g, b))[0];
    if (t) moveToward(g, T, c, t, 5, speedOf(g, c));
    return;
  }
  if (phantasmTurn(g, c)) return;
  if (npcTrySpells(g, T, c)) return;
  const frac = c.tactics?.fleeAt ?? (c.tactics?.flee && !c.boss ? 0.25 : null);
  if (frac != null && hpOf(g, c) <= c.maxHp * frac) {
    g.set(['encounter', 'combatants', c.uid, 'fled'], true);
    say(g, `${c.name} flees!`);
    if (c.tactics?.fleeFlag) g.set(['story', 'flags', c.tactics.fleeFlag], true);
    return;
  }
  const gim = enc(g).gimmick;
  if (c.tactics?.nail && gim?.kind === 'nail_notices' && (gim.landed || 0) < (gim.shutAt || 2)) {
    const goal = nailGoal(g, c);
    if (goal) {
      if (!goal.already) moveToward(g, T, c, { pos: goal.pos, size: 1 }, 0, speedOf(g, c));
      c = C(g, c.uid); if (!up(g, c)) return;
      const door = (enc(g).gimmick.door || []).map(([x, y]) => ({ pos: [x, y], size: 1 }));
      if (door.some(d => D(g, c, d) <= 5)) {
        const landed = (enc(g).gimmick.landed || 0) + 1, shutAt = enc(g).gimmick.shutAt || 2;
        g.set(['encounter', 'gimmick', 'landed'], landed);
        say(g, `${c.name} nails a closure notice to the Wet Whistle's door (${landed} of ${shutAt}).`);
        if (landed >= shutAt && enc(g).gimmick.flag) {
          g.set(['story', 'flags', enc(g).gimmick.flag], true);
          say(g, 'A second notice holds. The Wet Whistle is shut.');
        }
        return;
      }
      say(g, `${c.name} makes for the door, hammer and notice in hand.`);
      return;
    }
  }
  if (foeFixOn(g)) return npcTurnV2(g, T, c);
  const pcs = foesOf(g, c).filter(p => !isDead(g, p)); let pool = pcs.filter(p => hpOf(g, p) > 0); if (c.tactics?.finisher) pool = pcs; if (!pool.length) return;
  const melee = c.attacks.find(a => a.melee) || null; const ranged = c.attacks.find(a => a.ranged && !a.melee) || c.attacks.find(a => a.ranged);
  let t = [...pool].sort((a, b) => D(g, c, a) - D(g, c, b) || hpOf(g, a) - hpOf(g, b))[0];
  let atk = melee;
  if (melee) { if (D(g, c, t) > 5) moveToward(g, T, c, t, 5, speedOf(g, c)); c = C(g, c.uid); if (!up(g, c)) return; t = C(g, t.uid); if (D(g, c, t) > 5) { const adj = pool.find(p => D(g, c, p) <= 5); if (adj) t = adj; else if (ranged && D(g, c, t) <= ranged.range) atk = ranged; else { say(g, `${c.name} closes in.`); return; } } }
  else if (ranged) { atk = ranged; if (D(g, c, t) > ranged.range) moveToward(g, T, c, t, ranged.range, speedOf(g, c)); }
  if (!atk) { say(g, `${c.name}: no automated attack (GM runs its actions).`); return; }
  T.loadingUsed = new Set();
  for (let i = 0; i < c.multi; i++) { t = C(g, t.uid); if (isDead(g, t) || (hpOf(g, t) === 0 && !c.tactics?.finisher)) { const n = pool.filter(p => up(g, p) && D(g, C(g, c.uid), p) <= (atk.melee ? 5 : atk.range)); if (!n.length) return; t = n[0]; } const shot = chooseLoadingAttack(g, T, C(g, c.uid), t, atk); if (!shot) continue; attack(g, T, C(g, c.uid), t, shot); if (!up(g, C(g, c.uid))) return; }
}
// Phantasmal Force (Wes, Dec 16 2026): a foe that believes the illusion spends its action examining it (INT check, Investigation,
// vs the caster's spell DC; monsters use their INT save modifier). Success ends the illusion for it; failure means it spends the turn on the illusion.
function phantasmTurn(g, c) {
  const p = conds(g, c).find(x => x.id === 'phantasm'); if (!p) return false;
  const caster = C(g, p.conc || p.src); if (!caster || obj(g, caster)?.conc?.spell !== 'phantasmal_force') { remCond(g, c, 'phantasm'); return false; }
  const r = d20Test(g, c, 'check', { why: `INT (Investigation) vs DC ${p.dc} (Phantasmal Force)` }); const total = r.nat + (c.saves?.int ?? 0) + r.bonus;
  if (total >= p.dc) { remCond(g, c, 'phantasm'); say(g, `${c.name} examines the illusion (${total} vs DC ${p.dc}) and sees through it.`); return true; }
  say(g, `${c.name} examines the illusion (${total} vs DC ${p.dc}), still believes it, and spends its turn fighting it.`); return true;
}
// Foe AI from the fix night (foe fix): attack an adjacent hero in melee; archers (a ranged weapon at least as good as their melee one, or
// tactics.ranged) shoot from where they stand and only walk until they are in range; melee foes path to the nearest hero, fall back to a
// ranged or thrown attack when they can't get there, and otherwise Dash. Multiattack retargets to anyone still in reach.
function npcTurnV2(g, T, c) {
  if (c.tactics?.flee && hpOf(g, c) <= c.maxHp / 4 && !c.boss) { g.set(['encounter', 'combatants', c.uid, 'fled'], true); say(g, `${c.name} flees!`); return; }
  if (npcTrySpells(g, T, c)) return;
  const pcs = foesOf(g, c).filter(p => !isDead(g, p)); let pool = pcs.filter(p => hpOf(g, p) > 0); if (c.tactics?.finisher) pool = pcs; if (!pool.length) return;
  const atks = c.attacks || []; if (!atks.length) { say(g, `${c.name}: no automated attack (GM runs its actions).`); return; }
  const melee = atks.find(a => a.melee) || null; const ranged = atks.find(a => a.ranged && !a.melee) || null; const thrown = atks.find(a => a.ranged && a.melee) || null;
  const me = () => C(g, c.uid); const near = list => [...list].sort((a, b) => D(g, me(), a) - D(g, me(), b) || hpOf(g, a) - hpOf(g, b))[0];
  const adjacent = () => pool.filter(p => up(g, C(g, p.uid)) && D(g, me(), C(g, p.uid)) <= (melee?.reach || 5)).map(p => C(g, p.uid));
  const archer = ranged && (c.tactics?.ranged || !melee || (ranged.toHit >= melee.toHit && avg(ranged.dice) >= avg(melee.dice)));
  let t = near(pool), atk = null, mode = 'melee'; const speed = speedOf(g, c);
  if (melee && adjacent().length) { t = near(adjacent()); atk = melee; }
  else if (archer) { atk = ranged; mode = 'ranged'; if (D(g, me(), t) > ranged.range) { moveToward(g, T, c, t, ranged.range, speed); if (!up(g, me())) return; t = C(g, t.uid); if (D(g, me(), t) > ranged.range) { say(g, `${c.name} moves up to get a shot.`); return; } } }
  else if (melee) {
    moveToward(g, T, c, t, melee.reach || 5, speed); if (!up(g, me())) return; t = C(g, t.uid);
    if (D(g, me(), t) <= (melee.reach || 5)) atk = melee;
    else if (adjacent().length) { t = near(adjacent()); atk = melee; }
    else if (ranged && D(g, me(), t) <= ranged.range * 4) { atk = ranged; mode = 'ranged'; }
    else if (thrown && D(g, me(), t) <= thrown.range) { atk = thrown; mode = 'thrown'; }
    else { if (speed > 0) { say(g, `${c.name} dashes.`); moveToward(g, T, me(), t, melee.reach || 5, speed); } else say(g, `${c.name} can't move.`); return; }
  } else if (ranged) { atk = ranged; mode = 'ranged'; }
  const reachOf = () => (mode === 'melee' ? atk.reach || 5 : mode === 'thrown' ? atk.range : atk.range * 4);
  T.loadingUsed = new Set();
  for (let i = 0; i < (c.multi || 1); i++) {
    t = C(g, t.uid); if (isDead(g, t) || (hpOf(g, t) === 0 && !c.tactics?.finisher) || D(g, me(), t) > reachOf()) { const n = pool.map(p => C(g, p.uid)).filter(p => up(g, p) && D(g, me(), p) <= reachOf()); if (!n.length) return; t = near(n); }
    const shot = chooseLoadingAttack(g, T, me(), t, atk); if (!shot) continue;
    attack(g, T, me(), t, shot); if (!up(g, me())) return;
  }
}
export { sheet as pcSheet, C as combatant, up as isUp, isDead };
export { evaluateMopUp } from './mopUp.js';
export { normalizeHazards, normalizeTelegraphs, activeTelegraphs, hazardInRange } from './phase2.js';
