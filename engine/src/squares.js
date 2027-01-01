// Board squares use the same labels as the battle map: column A = x 0, row 1 = y 0.
// I7 is therefore [8, 6] and I6 is [8, 5].
const COLS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function squareLabel(pos) {
  if (!Array.isArray(pos) || pos.length < 2) return null;
  const x = Number(pos[0]), y = Number(pos[1]);
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x >= COLS.length || y < 0) return null;
  return `${COLS[x]}${y + 1}`;
}

export function parseSquareToken(token) {
  const m = String(token || '').trim().match(/^([A-Za-z])\s*(\d{1,2})$/);
  if (!m) return null;
  return squareFromParts(m[1], m[2]);
}

function squareFromParts(letter, rowText) {
  const x = COLS.indexOf(String(letter || '').toUpperCase());
  const row = Number(rowText);
  if (x < 0 || !Number.isInteger(row) || row < 1) return null;
  return { x, y: row - 1, pos: [x, row - 1], label: `${COLS[x]}${row}` };
}

export function squareFromIntent(value) {
  if (value == null || value === '') return null;
  if (Array.isArray(value) && value.length >= 2) {
    const x = Number(value[0]), y = Number(value[1]);
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0) return null;
    return { x, y, pos: [x, y], label: squareLabel([x, y]) || `${x},${y}` };
  }
  if (typeof value === 'object' && Array.isArray(value.pos)) return squareFromIntent(value.pos);
  if (typeof value === 'string') return parseSquareToken(value) || parseNamedSquare(value);
  return null;
}

// Accepts I7, i7, I 7, on I7, to I7, at square I7, and the same forms with extra spaces.
// Spaced "A 3" is ignored unless a targeting word is present, so ordinary prose does not become a square.
export function parseNamedSquare(text) {
  const raw = String(text || '');
  if (!raw.trim()) return null;
  const targeted = raw.match(/\b(?:on|to|at)\s+(?:square\s+)?([A-Za-z])\s*(\d{1,2})\b/i)
    || raw.match(/\bsquare\s+([A-Za-z])\s*(\d{1,2})\b/i);
  if (targeted) return squareFromParts(targeted[1], targeted[2]);
  const compact = raw.match(/\b([A-Za-z])(\d{1,2})\b/);
  if (compact && !/\blevel\s+[A-Za-z]?\d/i.test(raw.slice(Math.max(0, compact.index - 8), compact.index + compact[0].length))) {
    return squareFromParts(compact[1], compact[2]);
  }
  const spaced = raw.match(/\b([B-HJ-Zb-hj-z])\s+(\d{1,2})\b/);
  if (spaced) return squareFromParts(spaced[1], spaced[2]);
  const spacedAI = raw.match(/\b([AaIi])\s+(\d{1,2})\b/);
  if (spacedAI && /\b(?:on|to|at|square)\b/i.test(raw)) return squareFromParts(spacedAI[1], spacedAI[2]);
  return null;
}

export function namedSquareFromAction(act, extraText = '') {
  if (!act || typeof act !== 'object') return parseNamedSquare(extraText);
  return squareFromIntent(act.square) || squareFromIntent(act.origin) || squareFromIntent(act.point)
    || parseNamedSquare(extraText);
}
