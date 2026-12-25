// Phase 2 helpers: room hazards and boss telegraphs. Pure where possible; combat.js applies effects.

export function chebyshev(a, b) {
  if (!a || !b) return Infinity;
  return Math.max(Math.abs((a[0] ?? 0) - (b[0] ?? 0)), Math.abs((a[1] ?? 0) - (b[1] ?? 0)));
}

export function normalizeHazard(h, i = 0) {
  if (!h || typeof h !== 'object') return null;
  const pos = Array.isArray(h.pos) ? [h.pos[0], h.pos[1]] : null;
  if (!pos) return null;
  return {
    id: h.id || `hazard${i + 1}`,
    label: h.label || h.name || 'Use terrain',
    pos,
    range: Number.isFinite(h.range) ? h.range : 1,
    check: h.check && (h.check.skill || h.check.dc != null) ? { skill: h.check.skill || 'athletics', dc: h.check.dc ?? 12 } : null,
    oneUse: h.oneUse !== false,
    used: !!h.used,
    effect: h.effect || null,
    target: h.target || h.effect?.target || 'nearest',
    radiusFt: h.radiusFt ?? h.effect?.radiusFt ?? 0,
    description: h.description || '',
    icon: h.icon || null,
  };
}

export function normalizeHazards(list) {
  return (Array.isArray(list) ? list : []).map(normalizeHazard).filter(Boolean);
}

export function hazardInRange(pos, hazard) {
  if (!pos || !hazard?.pos) return false;
  return chebyshev(pos, hazard.pos) <= (hazard.range ?? 1);
}

export function normalizeTelegraph(t, i = 0) {
  if (!t || typeof t !== 'object') return null;
  const tiles = Array.isArray(t.tiles) ? t.tiles.filter(p => Array.isArray(p) && p.length >= 2).map(p => [p[0], p[1]]) : [];
  return {
    id: t.id || `telegraph${i + 1}`,
    bossUid: t.bossUid || t.sourceUid || null,
    sourceName: t.sourceName || t.bossName || null,
    name: t.name || 'Telegraphed attack',
    note: t.note || 'Threatened squares are marked. Dodge, shove, interrupt, or reposition before locking.',
    tiles,
    damageHint: t.damageHint ?? null,
    save: t.save || null,
    round: t.round ?? null,
    sourcePos: Array.isArray(t.sourcePos) ? [t.sourcePos[0], t.sourcePos[1]] : null,
    fired: !!t.fired,
    cleared: !!t.cleared,
  };
}

export function normalizeTelegraphs(list, single) {
  const arr = Array.isArray(list) ? list : (single ? [single] : []);
  return arr.map(normalizeTelegraph).filter(Boolean);
}

const DOWN_CONDS = new Set(['stunned', 'incapacitated', 'unconscious', 'paralyzed', 'petrified']);

export function telegraphSourceDown(combatant) {
  if (!combatant) return true;
  const hp = typeof combatant.hp === 'number' ? combatant.hp : (combatant.hp?.cur ?? 0);
  if (hp <= 0 || combatant.fled || combatant.surrendered) return true;
  const conds = combatant.conditions || [];
  return conds.some(c => DOWN_CONDS.has(c.id || c));
}

export function telegraphStillActive(t, combatants = {}) {
  if (!t || t.cleared || t.fired) return false;
  const src = t.bossUid ? (combatants[t.bossUid] || Object.values(combatants).find(c => c.uid === t.bossUid || c.name === t.sourceName)) : null;
  if (t.bossUid && telegraphSourceDown(src)) return false;
  if (t.sourcePos && src?.pos && (src.pos[0] !== t.sourcePos[0] || src.pos[1] !== t.sourcePos[1])) return false;
  return true;
}

export function activeTelegraphs(encounter) {
  const list = encounter?.telegraphs || [];
  const cmb = encounter?.combatants || {};
  return list.filter(t => telegraphStillActive(t, cmb));
}

export function hazardAoeCells(hazard, squareFt = 10, map = null) {
  const radius = hazard?.radiusFt || hazard?.effect?.radiusFt || 0;
  if (!hazard?.pos || !radius) return hazard?.pos ? [hazard.pos] : [];
  const w = map?.w || 20, h = map?.h || 20;
  const cells = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = Math.abs(x - hazard.pos[0]), dy = Math.abs(y - hazard.pos[1]);
    const k = Math.max(dx, dy);
    const ft = squareFt === 5 || k <= 1 ? 5 * k : squareFt * k;
    if (ft <= radius) cells.push([x, y]);
  }
  return cells;
}
