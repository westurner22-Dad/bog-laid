// Decorative G.O.R.L.O.C.K. Mk. IV token. Client-side only: never a combatant, never written to the save or RTDB.
// Shown on battle maps after the existing story flag gorlock_mk4_joined is set. Placement is a pure function of the
// published battle view so every client draws him on the same square.

export const GORLOCK_MK4_FLAG = 'gorlock_mk4_joined';
export const GORLOCK_MK4_NAME = 'G.O.R.L.O.C.K. Mk. IV';
export const GORLOCK_MK4_SHORT = 'Mk. IV';
// Cropped from the Gorlock dash_guard cut-in still, then brass-graded so the construct reads apart from the living sprite.
export const GORLOCK_MK4_ART = 'assets/sprites/pc/gorlock-mk4.webp';
export const GORLOCK_MK4_CUTIN = 'assets/cutins/gorlock/dash_guard.webp';
export const GORLOCK_MK4_IDLE = [
  'Still calculating optimal first step\u2026',
  'Buffering\u2026',
  'Stock price check in progress',
  'Considering moving. Reconsidering.',
];

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const key = (x, y) => `${x},${y}`;
const isPc = c => c && (c.kind === 'pc' || c.side === 'pc' || (c.side === 'party' && c.kind !== 'npc'));

export function gorlockMk4Joined(game, campaign) {
  return !!(game?.state?.story?.flags?.[GORLOCK_MK4_FLAG] || campaign?.flags?.[GORLOCK_MK4_FLAG]);
}

export function shouldShowGorlockMk4({ battle = false, flags = null, game = null, campaign = null } = {}) {
  if (!battle) return false;
  if (flags && flags[GORLOCK_MK4_FLAG]) return true;
  return gorlockMk4Joined(game, campaign);
}

export function idleStatus(round = 1) {
  const n = Math.max(1, Number(round) || 1);
  return GORLOCK_MK4_IDLE[(n - 1) % GORLOCK_MK4_IDLE.length];
}

function occupiedCells(view) {
  const taken = new Set();
  for (const c of view?.combatants || []) {
    if (Array.isArray(c?.pos)) taken.add(key(c.pos[0], c.pos[1]));
  }
  for (const h of view?.hazards || []) {
    if (Array.isArray(h?.pos)) taken.add(key(h.pos[0], h.pos[1]));
  }
  return taken;
}

function isWall(view, x, y) {
  return view?.map?.terrain?.[key(x, y)] === 'wall';
}

function partyAnchor(view) {
  const pcs = (view?.combatants || []).filter(c => isPc(c) && Array.isArray(c.pos));
  const w = view?.map?.w || 1, h = view?.map?.h || 1;
  if (!pcs.length) return { x: 0, y: (h - 1) / 2, side: 'west' };
  const x = pcs.reduce((s, c) => s + c.pos[0], 0) / pcs.length;
  const y = pcs.reduce((s, c) => s + c.pos[1], 0) / pcs.length;
  return { x, y, side: x <= (w - 1) / 2 ? 'west' : 'east' };
}

function freeCells(view) {
  const w = view?.map?.w || 0, h = view?.map?.h || 0;
  const taken = occupiedCells(view);
  const cells = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (isWall(view, x, y) || taken.has(key(x, y))) continue;
    cells.push([x, y]);
  }
  return cells;
}

function rankCell(cell, anchor) {
  const [x, y] = cell;
  const dx = x - anchor.x, dy = y - anchor.y;
  const dist = dx * dx + dy * dy;
  const side = anchor.side === 'west' ? x : -x;
  return [dist, side, y, x];
}

function cmpRank(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

// Deterministic: nearest free cell to the party's current side. If the board is packed, park him on the
// party-side edge as a visual overlay. If there is no map, return null and the caller skips the token.
export function placeGorlockMk4(view) {
  if (!view?.map?.w || !view?.map?.h) return null;
  const anchor = partyAnchor(view);
  const cells = freeCells(view);
  if (cells.length) {
    cells.sort((a, b) => cmpRank(rankCell(a, anchor), rankCell(b, anchor)));
    return { x: cells[0][0], y: cells[0][1], edge: false };
  }
  const y = Math.max(0, Math.min(view.map.h - 1, Math.round(anchor.y)));
  const x = anchor.side === 'west' ? 0 : view.map.w - 1;
  return { x, y, edge: true };
}

export function gorlockMk4TokenHtml(place, { round = 1, size = 38 } = {}) {
  if (!place) return '';
  const S = 44;
  const left = place.x * S + 3, top = place.y * S + 3;
  const z = place.y * 20 + place.x + 1;
  const status = idleStatus(round);
  return `<button type="button" class="tok gorlock-mk4" data-t="gorlockmk4" aria-label="${esc(GORLOCK_MK4_NAME)}" title="${esc(status)}" style="left:${left}px;top:${top}px;width:${size}px;height:${size}px;z-index:${z}"><img src="${esc(GORLOCK_MK4_ART)}" alt="" draggable="false"><span class="tok-lbl">${esc(GORLOCK_MK4_SHORT)}</span></button>`;
}

export function gorlockMk4InfoHtml(round = 1) {
  return `<div class="gorlock-mk4-card" id="gorlock-mk4-card" role="status"><div class="gorlock-mk4-card-h">${esc(GORLOCK_MK4_NAME)}</div><div class="meta">Allied construct \u00b7 idle</div><p>${esc(idleStatus(round))}</p></div>`;
}

export function gorlockMk4DecorHtml(view, { show = false, round = 1, tipOpen = false } = {}) {
  if (!show) return { token: '', card: '' };
  const place = placeGorlockMk4(view);
  if (!place) return { token: '', card: '' };
  return { token: gorlockMk4TokenHtml(place, { round }), card: tipOpen ? gorlockMk4InfoHtml(round) : '', place };
}
