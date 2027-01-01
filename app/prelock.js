// Client-side pre-lock checks and intent-preview extraction. Pure JS: runs in the browser and in node --test.
// Never throws on older or incomplete battleView shapes.
import SRD from '../engine/srd/data/srd.js';
import { spellModel, spellTargeting, isPointPlacedSpell } from '../engine/src/rules/spellEffects.js';
import { namedSquareFromAction, parseNamedSquare } from '../engine/src/squares.js';

const AOE = {
  stinking_cloud: { radiusFt: 20, shape: 'sphere' },
  sleet_storm: { radiusFt: 20, shape: 'cylinder' },
  burning_hands: { radiusFt: 15, shape: 'cone', self: true },
  thunderwave: { radiusFt: 15, shape: 'cube', self: true },
  fireball: { radiusFt: 20, shape: 'sphere' },
  fog_cloud: { radiusFt: 20, shape: 'sphere' },
  shatter: { radiusFt: 10, shape: 'sphere' },
  faerie_fire: { radiusFt: 10, shape: 'cube' },
  entangle: { radiusFt: 10, shape: 'square' },
  web: { radiusFt: 10, shape: 'cube' },
  spirit_guardians: { radiusFt: 15, shape: 'emanation', self: true },
  ice_storm: { radiusFt: 20, shape: 'cylinder' },
  lightning_bolt: { radiusFt: 100, shape: 'line', self: true },
};

export const HERO_COLORS = ['#d4a73c', '#5ec8c0', '#c084fc', '#f0a05a', '#7eb6ff', '#f07178'];

const slotted = id => (SRD.spells?.[id]?.level || 0) > 0;
const spellLevel = (id, chosen) => chosen || SRD.spells?.[id]?.level || 0;
const isFoe = c => c && c.side !== 'pc' && c.side !== 'party' && c.kind !== 'pc';
const livingFoes = view => (view?.combatants || []).filter(c => isFoe(c) && (c.hp ?? 1) > 0);
const livingPcs = view => (view?.combatants || []).filter(c => (c.kind === 'pc' || c.side === 'pc' || c.side === 'party') && (c.hp ?? 1) > 0);

export function squareFtOf(view, fallback = 10) {
  const n = view?.squareFt || fallback;
  return n === 5 ? 5 : 10;
}

export function distFt(a, b, squareFt = 10) {
  if (!a || !b) return Infinity;
  const dx = Math.abs((a[0] ?? 0) - (b[0] ?? 0)), dy = Math.abs((a[1] ?? 0) - (b[1] ?? 0));
  const k = Math.max(dx, dy);
  return squareFt === 5 || k <= 1 ? 5 * k : squareFt * k;
}

export function aoeSpec(spellId) {
  if (!spellId) return null;
  if (AOE[spellId]) return { id: spellId, ...AOE[spellId] };
  const m = spellModel(spellId);
  if (m?.zone?.radiusFt) return { id: spellId, radiusFt: m.zone.radiusFt, shape: m.zone.shape || 'sphere' };
  if (m?.radiusFt) return { id: spellId, radiusFt: m.radiusFt, shape: 'sphere' };
  return null;
}

export function equippedWeapons(sheet, inventory = []) {
  const attacks = (sheet?.attacks || []).filter(a => a && a.weapon && a.weapon !== 'unarmed');
  const seen = new Set(attacks.map(a => a.uid || a.weapon));
  const extra = [];
  for (const it of inventory || []) {
    if (!it || it.slot) continue;
    const id = it.id; if (!id || seen.has(it.uid) || seen.has(id)) continue;
    const thrown = ['javelin', 'dagger', 'handaxe', 'spear', 'dart', 'light_hammer', 'trident'].includes(id);
    const ranged = ['sling', 'pistol', 'musket', 'shortbow', 'longbow', 'light_crossbow', 'heavy_crossbow', 'hand_crossbow'].includes(id);
    if (!thrown && !ranged) continue;
    extra.push({ uid: it.uid || id, weapon: id, name: it.name || id.replace(/_/g, ' '), melee: thrown, range: thrown ? [20, 60] : [30, 120], ammo: ranged ? 'ammo' : null, reach: 5, properties: thrown ? ['thrown'] : [], carried: true, qty: it.qty || 1 });
    seen.add(it.uid || id);
  }
  const monk = sheet?.cls === 'monk' ? (sheet.attacks || []).filter(a => a.weapon === 'unarmed') : [];
  return [...attacks, ...extra, ...monk];
}

export function weaponLabel(w, inventory = []) {
  if (!w) return '';
  const bits = [w.name || w.weapon];
  if (w.melee && (w.properties || []).includes('thrown')) bits.push(`reach ${w.reach || 5} ft · throw ${(w.range || [])[0] || 20} ft`);
  else if (w.melee) bits.push(`reach ${w.reach || 5} ft`);
  else bits.push(`range ${(w.range || [])[0] || 30}/${(w.range || [])[1] || 120} ft`);
  if (w.ammo) {
    const ammo = (inventory || []).filter(i => /arrow|bolt|bullet|needle|firearm/i.test(i.id || '')).reduce((n, i) => n + (i.qty || 1), 0);
    bits.push(`${ammo} ammo`);
  } else if (w.carried && w.qty != null) bits.push(`×${w.qty}`);
  return bits.join(' · ');
}

function inMap(map, x, y) {
  const w = map?.w, h = map?.h;
  if (!Number.isFinite(w) || !Number.isFinite(h)) return true;
  return x >= 0 && y >= 0 && x < w && y < h;
}
function terrainAt(map, x, y) { return map?.terrain?.[`${x},${y}`] || null; }
function isWall(map, x, y) { return terrainAt(map, x, y) === 'wall'; }

export function pathExists(map, from, to) {
  try {
    if (!map || !Array.isArray(from) || !Array.isArray(to)) return { ok: true, why: null };
    const [sx, sy] = from, [tx, ty] = to;
    if (!inMap(map, tx, ty)) return { ok: false, why: 'That square is off the map.' };
    if (isWall(map, tx, ty)) return { ok: false, why: 'That square is a solid wall.' };
    if (sx === tx && sy === ty) return { ok: true, why: null };
    const W = map.w || 0, H = map.h || 0;
    if (!W || !H) return { ok: true, why: null };
    const key = (x, y) => y * W + x;
    const q = [[sx, sy]]; const seen = new Set([key(sx, sy)]);
    while (q.length) {
      const [x, y] = q.shift();
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (!inMap(map, nx, ny) || isWall(map, nx, ny)) continue;
        const k = key(nx, ny); if (seen.has(k)) continue;
        if (nx === tx && ny === ty) return { ok: true, why: null };
        seen.add(k); q.push([nx, ny]);
      }
    }
    return { ok: false, why: 'No path to that square without crossing a wall.' };
  } catch {
    return { ok: true, why: null };
  }
}

function slotsLeftAt(sheet, level) {
  const left = sheet?.spellcasting?.slotsLeft || [];
  if (level <= 0) return 1;
  return left.slice(level - 1).some(n => n > 0) ? 1 : 0;
}

function featureLeft(sheet, id) { return sheet?.resources?.[id]?.left; }

function plannedPos(heroPos, move) {
  return Array.isArray(move) ? move : heroPos;
}

function findWeapon(weapons, key) {
  if (!key) return null;
  return weapons.find(w => w.uid === key || w.weapon === key) || null;
}

function resolveTarget(view, sel) {
  const foes = livingFoes(view);
  if (!sel || sel === 'nearest' || sel === 'weakest' || sel === 'strongest' || sel === 'boss') {
    if (sel === 'boss') return foes.find(f => f.boss) || foes[0] || null;
    return foes[0] || null;
  }
  return (view?.combatants || []).find(c => c.uid === sel || c.cid === sel) || null;
}

function aoeCells(origin, spec, squareFt, map) {
  const cells = [];
  if (!origin || !spec) return cells;
  const w = map?.w || 20, h = map?.h || 20;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (distFt(origin, [x, y], squareFt) <= spec.radiusFt) cells.push([x, y]);
  }
  return cells;
}

function sameCell(a, b) { return Array.isArray(a) && Array.isArray(b) && a[0] === b[0] && a[1] === b[1]; }

export function chebyshevSquares(a, b) {
  if (!a || !b) return Infinity;
  return Math.max(Math.abs((a[0] ?? 0) - (b[0] ?? 0)), Math.abs((a[1] ?? 0) - (b[1] ?? 0)));
}

export function hazardRangeOf(h) { return Number.isFinite(h?.range) ? h.range : 1; }

export function hazardInRange(pos, hazard) {
  return !!(pos && hazard?.pos && chebyshevSquares(pos, hazard.pos) <= hazardRangeOf(hazard));
}

export function availableHazards(battleView, heroPos, move) {
  const dest = Array.isArray(move) ? move : heroPos;
  return (battleView?.hazards || []).filter(h => h && !h.used && hazardInRange(dest, h));
}

export function liveTelegraphs(battleView) {
  const list = Array.isArray(battleView?.telegraphs) ? battleView.telegraphs : (battleView?.telegraph ? [battleView.telegraph] : []);
  return list.filter(t => t && !t.cleared && !t.fired && Array.isArray(t.tiles));
}

function hazardAoeCells(hazard, squareFt, map) {
  const radius = hazard?.radiusFt || hazard?.effect?.radiusFt || 0;
  if (!hazard?.pos) return [];
  if (!radius) return [hazard.pos];
  const w = map?.w || 20, h = map?.h || 20; const cells = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (distFt(hazard.pos, [x, y], squareFt) <= radius) cells.push([x, y]);
  }
  return cells;
}

export function validatePrelock(input = {}) {
  const hard = [], soft = [];
  try {
    const sheet = input.sheet || {};
    const hero = input.hero || {};
    const view = input.battleView || input.view || {};
    const orders = input.orders || {};
    const round = orders.thisRound || {};
    const act = round.action || {};
    const bonus = round.bonus || {};
    const inventory = hero.inventory || input.inventory || [];
    const weapons = equippedWeapons(sheet, inventory);
    const map = view.map || {};
    const sq = squareFtOf(view, input.squareFt);
    const me = (view.combatants || []).find(c => c.cid === (hero.id || input.cid) || c.uid === (hero.id || input.cid)) || null;
    const here = me?.pos || input.pos || null;
    const dest = plannedPos(here, round.move);
    const foes = livingFoes(view);

    // 1. one slotted spell per turn
    const actSpell = act.do === 'cast' ? act.spell : null;
    const bonusSpell = bonus.do === 'cast' ? bonus.spell : null;
    if (actSpell && bonusSpell && slotted(actSpell) && slotted(bonusSpell)) {
      hard.push({ id: 'one_slot', text: `2024 rule: one spell slot per turn. ${SRD.spells[actSpell]?.name || actSpell} and ${SRD.spells[bonusSpell]?.name || bonusSpell} both spend a slot.` });
    }

    // 2. empty slot / expended feature
    for (const [id, lvl] of [[actSpell, act.level], [bonusSpell, bonus.level]]) {
      if (!id || !slotted(id)) continue;
      const L = spellLevel(id, lvl);
      if (!slotsLeftAt(sheet, L)) hard.push({ id: 'empty_slot', text: `No level ${L} spell slot left for ${SRD.spells[id]?.name || id}.` });
    }
    if (orders.actionSurge && (featureLeft(sheet, 'action_surge') ?? 1) <= 0) hard.push({ id: 'spent_surge', text: 'Action Surge is already expended.' });
    if (bonus.do === 'second_wind' && (featureLeft(sheet, 'second_wind') ?? 1) <= 0) hard.push({ id: 'spent_second_wind', text: 'Second Wind is already expended.' });
    if ((orders.sacredWeapon || act.do === 'sacred_weapon') && (featureLeft(sheet, 'channel_divinity') ?? 1) <= 0) hard.push({ id: 'spent_channel', text: 'Channel Divinity is already expended.' });
    if (bonus.do === 'innate_sorcery' && (featureLeft(sheet, 'innate_sorcery') ?? 1) <= 0) hard.push({ id: 'spent_innate', text: 'Innate Sorcery is already expended.' });
    if (bonus.do === 'bardic_inspiration' && (featureLeft(sheet, 'bardic_inspiration') ?? 1) <= 0) hard.push({ id: 'spent_bardic', text: 'Bardic Inspiration is already expended.' });

    // 3. walls / out of bounds
    if (Array.isArray(round.move) && here) {
      const path = pathExists(map, here, round.move);
      if (!path.ok) hard.push({ id: 'wall', text: path.why });
    } else if (Array.isArray(round.move) && map.w) {
      if (!inMap(map, round.move[0], round.move[1]) || isWall(map, round.move[0], round.move[1])) hard.push({ id: 'wall', text: 'That destination is a wall or off the map.' });
    }

    // 4. attack needs weapon + target when enemies exist
    if (act.do === 'attack' && foes.length) {
      const tgt = act.target;
      const resolved = resolveTarget(view, tgt);
      if (!tgt || (!['nearest', 'weakest', 'strongest', 'boss'].includes(tgt) && (!resolved || (resolved.hp ?? 1) <= 0 || !isFoe(resolved)))) {
        hard.push({ id: 'no_target', text: 'Attack needs a living foe as the target.' });
      }
      const w = findWeapon(weapons, act.weapon);
      if (!act.weapon || !w) hard.push({ id: 'no_weapon', text: 'Attack needs a weapon from your equipped gear.' });
    }

    // Soft: melee out of reach
    if (act.do === 'attack' && foes.length && dest) {
      const w = findWeapon(weapons, act.weapon) || weapons.find(x => x.melee);
      const tgt = resolveTarget(view, act.target);
      if (w?.melee && tgt?.pos) {
        const reach = w.reach || 5;
        const d = distFt(dest, tgt.pos, sq);
        if (d > reach) {
          const fb = orders.fallbackOutOfReach;
          if (fb === 'ranged' || fb === 'dash') soft.push({ id: 'oor_fallback', text: `${tgt.name || 'The target'} is out of melee reach from your planned square. Fallback “${fb === 'ranged' ? 'throw / shoot' : 'Dash toward target'}” will trigger.` });
          else soft.push({ id: 'oor', text: `${tgt.name || 'The target'} is out of melee reach (${d} ft) from your planned square.` });
        }
      }
    }

    // Soft: AoE overlaps teammate current or locked destination
    if (act.do === 'cast' && aoeSpec(act.spell)) {
      const spec = aoeSpec(act.spell);
      const named = isPointPlacedSpell(act.spell) ? (namedSquareFromAction(act, input.text || orders.text || orders.writeInText || '') || parseNamedSquare(input.text || '')) : null;
      const origin = named?.pos || (spec.self ? dest : (resolveTarget(view, act.target)?.pos || dest));
      const cells = aoeCells(origin, spec, sq, map);
      const mates = [];
      const locks = input.teammateLocks || {};
      const mateOrders = input.teammateOrders || {};
      for (const p of livingPcs(view)) {
        if (me && (p.uid === me.uid || p.cid === me.cid)) continue;
        mates.push({ name: p.name, pos: p.pos });
        const pid = input.pidOfCid?.(p.cid) || p.cid;
        const locked = locks[pid]?.state === 'locked' || locks[p.cid]?.state === 'locked';
        const mo = mateOrders[pid]?.orders || mateOrders[p.cid]?.orders || mateOrders[pid] || mateOrders[p.cid];
        const mv = mo?.thisRound?.move;
        if (locked && Array.isArray(mv)) mates.push({ name: p.name, pos: mv, dest: true });
      }
      const hit = mates.filter(m => cells.some(c => sameCell(c, m.pos)));
      if (hit.length) soft.push({ id: 'aoe_ally', text: `${SRD.spells[act.spell]?.name || act.spell} overlaps ${[...new Set(hit.map(h => h.name + (h.dest ? '’s locked destination' : '')))].join(', ')}.` });
    }

    // 5. hazards: used / out of range from the planned square; AoE teammate overlap
    if (act.do === 'hazard') {
      const hz = (view.hazards || []).find(h => h.id === act.hazardId);
      if (!hz) hard.push({ id: 'hazard_missing', text: 'That terrain feature is not on this map.' });
      else if (hz.used) hard.push({ id: 'hazard_used', text: `${hz.label || 'That hazard'} is already spent.` });
      else if (!hazardInRange(dest, hz)) hard.push({ id: 'hazard_range', text: `${hz.label || 'That hazard'} is out of range from your planned square.` });
      else if ((hz.target === 'aoe' || hz.effect?.kind === 'aoe' || (hz.radiusFt || hz.effect?.radiusFt))) {
        const cells = hazardAoeCells(hz, sq, map);
        const mates = livingPcs(view).filter(p => !(me && (p.uid === me.uid || p.cid === me.cid)));
        const hit = mates.filter(p => cells.some(c => sameCell(c, p.pos)));
        if (hit.length) soft.push({ id: 'hazard_aoe_ally', text: `${hz.label || 'Hazard'} overlaps ${hit.map(h => h.name).join(', ')}.` });
      }
    }

    // 6. telegraphed boss tiles: soft warning unless Dodge
    const tiles = liveTelegraphs(view).flatMap(t => t.tiles || []);
    if (tiles.length && act.do !== 'dodge') {
      const onHere = here && tiles.some(t => sameCell(t, here));
      const onDest = dest && tiles.some(t => sameCell(t, dest));
      if (onHere || onDest) {
        const tg = liveTelegraphs(view)[0];
        soft.push({ id: 'telegraph_tile', text: `${tg?.sourceName || 'The boss'} is winding up ${tg?.name || 'a big attack'}. Your ${onDest && Array.isArray(round.move) ? 'planned square' : 'square'} is threatened. Dodge, shove, interrupt, or reposition.` });
      }
    }
  } catch (err) {
    return { hard: [], soft: [], ok: true, error: String(err?.message || err) };
  }
  return { hard, soft, ok: hard.length === 0 };
}

export function extractIntentPreview({ battleView, locks = {}, partyActions = {}, players = [], mePid = null, enabled = true } = {}) {
  const out = [];
  try {
    if (!enabled || !battleView?.map) return out;
    const view = battleView;
    const sq = squareFtOf(view);
    for (const p of players || []) {
      if (!p || p.pid === mePid) continue;
      if (locks?.[p.pid]?.state !== 'locked') continue;
      const action = partyActions?.[p.pid];
      const orders = action?.orders; if (!orders) continue;
      const writeText = action?.text || orders.writeInText || orders.text || '';
      const pc = (view.combatants || []).find(c => c.cid === p.cid || c.uid === p.cid);
      if (!pc?.pos) continue;
      const move = orders.thisRound?.move;
      const dest = Array.isArray(move) ? move : pc.pos;
      const act = orders.thisRound?.action || {};
      const tgt = resolveTarget(view, act.target);
      const color = HERO_COLORS[(players.findIndex(x => x.pid === p.pid) + HERO_COLORS.length) % HERO_COLORS.length];
      const initial = String(p.name || p.pid || '?').trim()[0] || '?';
      const aoe = act.do === 'cast' ? aoeSpec(act.spell) : null;
      const named = aoe && isPointPlacedSpell(act.spell) ? namedSquareFromAction(act, writeText) : null;
      out.push({
        pid: p.pid, cid: p.cid, name: p.name, color, initial,
        from: pc.pos, dest, moved: Array.isArray(move) && (move[0] !== pc.pos[0] || move[1] !== pc.pos[1]),
        target: named ? { uid: null, pos: named.pos, name: named.label } : (tgt ? { uid: tgt.uid, pos: tgt.pos, name: tgt.name } : null),
        aimFrom: dest,
        aoe: aoe ? { spell: act.spell, origin: named?.pos || (aoe.self ? dest : (tgt?.pos || dest)), radiusFt: aoe.radiusFt, shape: aoe.shape, square: named?.label || null } : null,
        weapon: act.weapon || null, action: act.do || null, squareFt: sq,
      });
    }
  } catch { return []; }
  return out;
}

export function intentOverlayHtml(intents, { w, h, S = 44 } = {}) {
  if (!intents?.length || !w || !h) return '';
  const cx = p => p[0] * S + S / 2, cy = p => p[1] * S + S / 2;
  const parts = intents.map(it => {
    const col = it.color || '#d4a73c';
    const path = it.moved ? `<line x1="${cx(it.from)}" y1="${cy(it.from)}" x2="${cx(it.dest)}" y2="${cy(it.dest)}" stroke="${col}" stroke-width="2.5" stroke-dasharray="5 4" opacity=".7"/>` : '';
    const ring = `<circle cx="${cx(it.dest)}" cy="${cy(it.dest)}" r="${S * 0.38}" fill="none" stroke="${col}" stroke-width="2" stroke-dasharray="4 3" opacity=".8"/><text x="${cx(it.dest)}" y="${cy(it.dest) + 3}" text-anchor="middle" font-size="10" font-family="Cinzel, serif" fill="${col}" opacity=".9">${it.initial}</text>`;
    const aim = it.target?.pos ? `<line x1="${cx(it.aimFrom || it.dest)}" y1="${cy(it.aimFrom || it.dest)}" x2="${cx(it.target.pos)}" y2="${cy(it.target.pos)}" stroke="${col}" stroke-width="1.6" stroke-dasharray="3 4" opacity=".55"/><circle cx="${cx(it.target.pos)}" cy="${cy(it.target.pos)}" r="7" fill="none" stroke="${col}" stroke-width="1.5" opacity=".7"/>` : '';
    const aoe = it.aoe?.origin ? `<circle cx="${cx(it.aoe.origin)}" cy="${cy(it.aoe.origin)}" r="${Math.max(S * 0.6, (it.aoe.radiusFt / (it.squareFt || 10)) * S)}" fill="${col}" fill-opacity=".08" stroke="${col}" stroke-width="1.4" stroke-dasharray="4 3" opacity=".7"/>` : '';
    return `<g class="intent-hero" data-pid="${it.pid}">${path}${ring}${aim}${aoe}</g>`;
  }).join('');
  return `<svg class="intent" viewBox="0 0 ${w * S} ${h * S}" width="${w * S}" height="${h * S}" aria-hidden="true">${parts}</svg>`;
}

export { spellTargeting };
