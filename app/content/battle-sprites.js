// Optional battle-map sprites. Static app content, keyed by character id/name or enemy type/name/uid.
// Nothing here is written to Firebase or the save. Combatant positions, HP, selection, and clicks are unchanged.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const SPRITE_BASE = 'assets/sprites/';

export const PC_SPRITES = {
  'hero-p1': { id: 'biggus', src: 'assets/sprites/pc/biggus.webp', name: 'Biggus Dickus' },
  // L.A.I.D.: hero-p2 is Yäest (BoG V has Gorlock as p2). Wes, Dec 20 2026: "You can switch the table avatar."
  'hero-p2': { id: 'yaest', src: 'assets/sprites/pc/yaest.webp?v=20261220-yaest', name: 'Yäest of Nutrient' },
  'hero-p3': { id: 'boobington', src: 'assets/sprites/pc/boobington.webp', name: 'Boobington' },
  'hero-p4': { id: 'yaest', src: 'assets/sprites/pc/yaest.webp', name: 'Yäest of Nutrient' },
  gorlock: { id: 'gorlock', src: 'assets/sprites/pc/gorlock.webp', name: 'Gorlock the Queerslayer' },
};

// Name slugs (lowercase, punctuation stripped) also map to the four party sprites.
export const PC_BY_NAME = {
  'biggus dickus': 'hero-p1',
  'gorlock the queerslayer': 'gorlock',
  gorlock: 'gorlock',
  boobington: 'hero-p3',
  'yaest of nutrient': 'hero-p2',
  yaest: 'hero-p2',
};

export const FOE_SPRITES = [
  { id: 'dylan', src: 'assets/sprites/foe/dylan.webp', types: ['bandit_captain'], uids: ['dylan'], nameRe: /dylan(\s+stewart)?/i },
  { id: 'sergeant', src: 'assets/sprites/foe/sergeant.webp', types: ['tough'], uids: ['sgt', 'tsgt'], nameRe: /sergeant/i },
  { id: 'clerk', src: 'assets/sprites/foe/clerk.webp', types: ['bandit'], nameRe: /\b(clerk|stamp clerk|late clerk)\b/i },
  { id: 'guard', src: 'assets/sprites/foe/guard.webp', types: ['guard'], nameRe: /\bguards?\b/i },
  { id: 'rider', src: 'assets/sprites/foe/rider.webp', types: ['rider'], nameRe: /\briders?\b/i },
  { id: 'armor', src: 'assets/sprites/foe/armor.webp', types: ['animated_armor'], uids: ['counting'], nameRe: /counting thing|animated armour|animated armor/i },
  { id: 'sword', src: 'assets/sprites/foe/sword.webp', types: ['animated_flying_sword'], nameRe: /counting blade|flying sword/i },
];

export const FALLBACK_SPRITE = { id: 'fallback', src: 'assets/sprites/foe/fallback.webp', fallback: true };

export const foeLabel = c => {
  const nm = c.name || '';
  const n = nm.match(/(\d+)$/);
  const ini = nm.replace(/\s*\d+$/, '').split(/\s+/).map(w => w[0]).filter(Boolean).join('').slice(0, 2).toUpperCase();
  return c.boss ? ini.slice(-1) : ini + (n ? n[1] : '');
};

export const isPc = c => c && (c.kind === 'pc' || c.side === 'pc' || (c.side === 'party' && c.kind !== 'npc'));

const slug = s => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function spriteFor(c) {
  if (!c) return null;
  if (isPc(c)) {
    // Match by hero name first, so a hero never borrows another hero's sprite from a seat id.
    const key = PC_BY_NAME[slug(c.name)];
    if (key && PC_SPRITES[key]) return { ...PC_SPRITES[key], kind: 'pc' };
    if (c.cid && PC_SPRITES[c.cid]) return { ...PC_SPRITES[c.cid], kind: 'pc' };
    return null; // unknown hero: caller keeps the existing painted-bust token
  }
  const typ = String(c.type || c.monster || '').toLowerCase();
  const uid = String(c.uid || '');
  const name = String(c.name || '');
  for (const row of FOE_SPRITES) {
    if (typ && (row.types || []).includes(typ)) return { ...row, kind: 'foe' };
    if (uid && (row.uids || []).includes(uid)) return { ...row, kind: 'foe' };
    if (name && row.nameRe && row.nameRe.test(name)) return { ...row, kind: 'foe' };
  }
  return { ...FALLBACK_SPRITE, kind: 'foe' };
}

// Wound tiers (display only): current HP as a share of max. Boundaries: hp <= 0 down; hp >= max unhurt (full);
// hp/max >= 0.75 light wounds (w1); >= 0.5 wounded (w2); >= 0.25 bloodied (w3); otherwise last legs (w4).
// Missing HP counts as full, as the old half-HP ring did.
export const WOUND_TIERS = {
  full: { key: 'full', label: 'unhurt', cls: '', color: '' },
  light: { key: 'light', label: 'light wounds', cls: 'w1', color: '#f2d13b' },
  wounded: { key: 'wounded', label: 'wounded', cls: 'w2', color: '#f08a24' },
  bloodied: { key: 'bloodied', label: 'bloodied', cls: 'w3', color: '#e35d4f' },
  last: { key: 'last', label: 'last legs', cls: 'w4', color: '#f0306a' },
  down: { key: 'down', label: 'down', cls: '', color: '' },
};
export function woundTier(hp, max) {
  const h = hp ?? max, m = +max;
  if (h <= 0) return WOUND_TIERS.down;
  if (!(m > 0) || h >= m) return WOUND_TIERS.full;
  const pct = h / m;
  if (pct >= 0.75) return WOUND_TIERS.light;
  if (pct >= 0.5) return WOUND_TIERS.wounded;
  if (pct >= 0.25) return WOUND_TIERS.bloodied;
  return WOUND_TIERS.last;
}

// tokenHtml: visual only. Positions stay pos*S+3; size stays 38 (or 20 for the old down-X if no sprite).
export function tokenHtml(c, { isMe = false, left, top, size = 38, z = 1, pcFallback = '' } = {}) {
  const down = (c.hp ?? 1) <= 0;
  const tier = down ? WOUND_TIERS.down : woundTier(c.hp, c.max);
  const wound = tier.cls ? ` ${tier.cls}` : '';
  const spr = spriteFor(c);
  const pc = isPc(c);
  if (pc) {
    const cls = `tok sprite pc${isMe ? ' me' : ''}${down ? ' down' : ''}${wound}`;
    const inner = spr
      ? `<img src="${esc(spr.src)}" alt="" draggable="false">`
      : (pcFallback || '');
    return `<div class="${cls}" style="left:${left}px;top:${top}px;width:${size}px;height:${size}px;z-index:${z}">${inner}</div>`;
  }
  const label = esc(foeLabel(c));
  if (down && !spr) {
    return `<div class="tok foe gone" style="left:${left + 9}px;top:${top + 9}px;width:20px;height:20px;z-index:${z}"><b>\u2715</b></div>`;
  }
  const cls = `tok sprite foe${c.boss ? ' big' : ''}${wound}${down ? ' down' : ''}`;
  const src = (spr || FALLBACK_SPRITE).src;
  const mark = down ? `<b class="tok-x">\u2715</b>` : '';
  return `<div class="${cls}" style="left:${left}px;top:${top}px;width:${size}px;height:${size}px;z-index:${z}"><img src="${esc(src)}" alt="" draggable="false"><span class="tok-lbl">${label}</span>${mark}</div>`;
}

export function mapHtml(view, { dest = null, clickable = false, paused = null, isMe = () => false, pcFallback = () => '', intentHtml = '', decorHtml = '' } = {}) {
  if (!view?.map) return '';
  const { w, h, terrain = {} } = view.map;
  const S = 44;
  let cells = '';
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const t = terrain[`${x},${y}`];
    const cls = t === 'wall' ? (view.map.water ? 'water' : 'bar') : t === 'difficult' ? 'tbl' : (x + y) % 2 ? 'floor' : 'floor2';
    cells += `<div class="cell ${cls}" ${clickable && t !== 'wall' ? `data-t="cell" data-x="${x}" data-y="${y}"` : ''}>${x === 0 ? `<i>${y + 1}</i>` : y === 0 ? `<i>${'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[x]}</i>` : ''}</div>`;
  }
  const toks = [...(view.combatants || [])].sort((a, b) => (a.pos[1] - b.pos[1]) || (a.pos[0] - b.pos[0])).map(c => {
    const sz = 38;
    const left = c.pos[0] * S + 3, top = c.pos[1] * S + 3;
    const pid = c.cid || null;
    const z = c.pos[1] * 20 + c.pos[0];
    return tokenHtml(c, { isMe: !!(pid && isMe(pid)), left, top, size: sz, z, pcFallback: pid ? pcFallback(pid) : '' });
  }).join('');
  const destEl = dest ? `<div class="dest" style="left:${dest[0] * 44 + 3}px;top:${dest[1] * 44 + 3}px"></div>` : '';
  const pausedEl = paused ? `<div class="paused"><span>${esc(paused)}</span></div>` : '';
  const zoneEls = zoneOverlayHtml(view, S);
  const telegraphEls = telegraphOverlayHtml(view, S);
  const hazardEls = hazardMarkerHtml(view, S);
  // The grid is always drawn at full size (44px squares) and then scaled to fit the screen width by fitMaps(): the whole field is visible
  // on a phone. A map that would shrink below MIN_FIT scrolls sideways instead (drag or swipe), and "Zoom in" shows it full size.
  return `<div class="mapfit" data-mw="${w * 44}" data-mh="${h * 44}"><div class="mapsize"><div class="mapscale"><div class="map" style="grid-template-columns:repeat(${w},44px);grid-template-rows:repeat(${h},44px);width:${w * 44}px;height:${h * 44}px">${cells}${zoneEls}${telegraphEls}${intentHtml || ''}${hazardEls}${toks}${decorHtml || ''}${destEl}${pausedEl}</div></div></div></div><div class="mapbar"><button type="button" class="mapzoom" data-t="mapzoom" aria-pressed="false">Zoom in</button><span class="maphint"></span></div>`;
}
export function telegraphOverlayHtml(view, S = 44) {
  const list = Array.isArray(view?.telegraphs) ? view.telegraphs : (view?.telegraph ? [view.telegraph] : []);
  const live = list.filter(t => t && !t.cleared && !t.fired);
  if (!live.length) return '';
  const seen = new Set(); let html = '';
  for (const t of live) for (const p of t.tiles || []) {
    if (!Array.isArray(p)) continue;
    const key = `${p[0]},${p[1]}`; if (seen.has(key)) continue; seen.add(key);
    html += `<div class="telegraph" title="${esc(t.name || 'Threatened')}" style="left:${p[0] * S}px;top:${p[1] * S}px;width:${S}px;height:${S}px"></div>`;
  }
  return html;
}
export function hazardMarkerHtml(view, S = 44) {
  const list = view?.hazards || []; if (!list.length) return '';
  return list.filter(h => Array.isArray(h.pos)).map(h => {
    const spent = !!h.used;
    return `<div class="hazard ${spent ? 'spent' : ''}" title="${esc(h.label || h.id)}" style="left:${h.pos[0] * S + 10}px;top:${h.pos[1] * S + 10}px">${spent ? '·' : '✦'}</div>`;
  }).join('');
}
// Lingering spell zones: translucent squares under the tokens. Membership uses the same 10-ft / 5-ft
// distance the engine uses (touching squares count as 5 ft; each further square is the map's square size).
function zoneDistFt(a, b, sq) {
  const dx = Math.abs(a[0] - b[0]), dy = Math.abs(a[1] - b[1]); const k = Math.max(dx, dy);
  return sq === 5 || k <= 1 ? 5 * k : sq * k;
}
export function zoneOverlayHtml(view, S = 44) {
  const zones = view?.zones || []; if (!zones.length || !view?.map) return '';
  const sq = zones[0].squareFt || view.squareFt || 10;
  const { w, h } = view.map; let html = '';
  for (const z of zones) {
    const origin = z.follow ? ((view.combatants || []).find(c => c.uid === z.follow)?.pos || z.origin) : z.origin;
    if (!origin) continue;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (zoneDistFt(origin, [x, y], z.squareFt || sq) > (z.radiusFt || 0)) continue;
      const tag = (x === origin[0] && y === origin[1]) ? `<span>${esc(z.label || z.spell)}</span>` : '';
      html += `<div class="zone" title="${esc(z.label || z.spell)}" style="left:${x * S}px;top:${y * S}px;width:${S}px;height:${S}px;--zc:${esc(z.color || '#c9b44a')}">${tag}</div>`;
    }
  }
  return html;
}

export const MIN_FIT = 0.45;
let MAP_ZOOM = false;
// Scale every map to its container. zoom=true (or a map too wide to fit above MIN_FIT) keeps full size and scrolls.
export function fitMaps(root = document) {
  for (const el of root.querySelectorAll('.mapfit')) {
    const mw = +el.dataset.mw, mh = +el.dataset.mh; const size = el.firstElementChild, scale = size.firstElementChild;
    const avail = el.clientWidth || mw; const fit = Math.min(1, avail / mw);
    const zoomed = MAP_ZOOM || fit < MIN_FIT; const k = zoomed ? 1 : fit;
    scale.style.transform = k === 1 ? '' : `scale(${k})`; size.style.width = `${Math.round(mw * k)}px`; size.style.height = `${Math.round(mh * k)}px`;
    el.classList.toggle('pan', mw * k > avail + 1); el.classList.toggle('zoomed', MAP_ZOOM);
    const bar = el.nextElementSibling; const btn = bar?.querySelector('.mapzoom');
    const hint = bar?.querySelector('.maphint'); if (hint) hint.textContent = MAP_ZOOM ? 'Drag or swipe the map to move it.' : 'The whole field is shown. Zoom in to see it larger.';
    if (btn) { btn.textContent = MAP_ZOOM ? 'Fit to screen' : 'Zoom in'; btn.setAttribute('aria-pressed', String(MAP_ZOOM)); bar.classList.toggle('shrunk', fit < 1 || MAP_ZOOM); }
  }
}
export function toggleMapZoom() { MAP_ZOOM = !MAP_ZOOM; fitMaps(); }
// once per page: fit after any redraw or resize, and drag-to-pan with a mouse (touch scrolls natively)
export function installMapFit() {
  if (installMapFit.done || typeof document === 'undefined') return; installMapFit.done = true;
  let q = 0; const soon = () => { cancelAnimationFrame(q); q = requestAnimationFrame(() => fitMaps()); };
  new MutationObserver(soon).observe(document.body, { childList: true, subtree: true }); addEventListener('resize', soon); addEventListener('orientationchange', soon); soon();
  let drag = null;
  document.addEventListener('pointerdown', e => { const el = e.target.closest?.('.mapfit.pan'); if (!el || e.pointerType === 'touch' || e.button !== 0) return; drag = { el, x: e.clientX, y: e.clientY, sl: el.scrollLeft, moved: false }; });
  addEventListener('pointermove', e => { if (!drag) return; const dx = e.clientX - drag.x; if (Math.abs(dx) > 4) { drag.moved = true; drag.el.classList.add('dragging'); } if (drag.moved) drag.el.scrollLeft = drag.sl - dx; });
  addEventListener('pointerup', () => { if (drag?.moved) { const el = drag.el; el.dataset.dragged = '1'; setTimeout(() => { el.classList.remove('dragging'); delete el.dataset.dragged; }, 0); } drag = null; });
  document.addEventListener('click', e => { const el = e.target.closest?.('.mapfit[data-dragged]'); if (el) { e.stopPropagation(); e.preventDefault(); } }, true);
}

export function initIcon(c, { isMe = false, pcFallback = '' } = {}) {
  const spr = spriteFor(c);
  if (spr) return `<img class="ini-spr" src="${esc(spr.src)}" alt="">`;
  if (isPc(c)) return pcFallback || '';
  return `<span class="fd">${esc(foeLabel(c))}</span>`;
}

export function initStripHtml(view, { isMe = () => false, pcFallback = () => '', firstName = n => String(n || '').split(/\s+/)[0] } = {}) {
  const order = view.order || [];
  const cur = order[view.turn];
  return `<div class="init">${order.map(u => {
    const c = (view.combatants || []).find(x => x.uid === u);
    if (!c || (c.hp <= 0 && !isPc(c))) return '';
    const pid = c.cid || null;
    const mine = !!(pid && isMe(pid));
    return `<span class="ini ${u === cur ? 'now' : ''}${c.hp <= 0 ? ' down' : ''}">${initIcon(c, { isMe: mine, pcFallback: pid ? pcFallback(pid) : '' })}${mine ? 'you' : esc(firstName(c.name))}</span>`;
  }).join('')}</div>`;
}
