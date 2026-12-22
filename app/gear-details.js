// Gear tab item details (Wes, Dec 22 2026: "Please show the bonuses on the gear. If there isn't room have a button for details").
// Display only: builds a player-facing description from the item data the engine already has (weapon damage and properties,
// armor and shield AC, magic-item bonuses, reskin notes) plus the SRD 5.2.1 text in content/item-text.js. Nothing here changes
// items, sheets or saved data. Unidentified items only ever show their mundane base stats.
import { itemDef, SCROLL_DC } from '../engine/src/rules/items.js';
import TEXT from './content/item-text.js';
import SPELLTEXT from '../engine/srd/data/spelltext.js';

const PROP = { light: 'Light', finesse: 'Finesse', thrown: 'Thrown', two_handed: 'Two-Handed', versatile: 'Versatile', ammunition: 'Ammunition', loading: 'Loading', heavy: 'Heavy', reach: 'Reach' };
const MASTERY = { slow: 'Slow', nick: 'Nick', push: 'Push', vex: 'Vex', sap: 'Sap', topple: 'Topple', graze: 'Graze', cleave: 'Cleave' };
const SKILL = s => String(s).replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
const ABIL = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };
const sgn = n => (n >= 0 ? '+' : '\u2212') + Math.abs(n);
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;

function weaponLine(d) {
  const dmg = d.dice && d.dice !== '0d1' ? `${d.dice}${d.plus ? sgn(d.plus) : ''} ${d.type || ''}`.trim() : '';
  const bits = [];
  if (dmg) bits.push(`Damage ${dmg}`);
  if (d.plus) bits.push(`${sgn(d.plus)} to attack and damage rolls`);
  const props = (d.properties || []).map(p => p === 'versatile' && d.versatile ? `Versatile (${d.versatile})` : PROP[p] || p);
  if (props.length) bits.push(props.join(', '));
  if (d.range) bits.push(`range ${d.range[0]}/${d.range[1]} ft`);
  if (d.mastery) bits.push(`Mastery: ${MASTERY[d.mastery] || cap(d.mastery)}`);
  return bits.join(' \u00b7 ');
}
function armorLine(d) {
  const base = d.ac?.base ?? d.base; if (base == null) return '';
  const dexMax = d.ac?.dexMax ?? d.dexMax;
  let ac = `AC ${base}`;
  if (d.armorType === 'light' || d.category === 'light') ac += ' + Dex';
  else if (d.armorType === 'medium' || d.category === 'medium') ac += ` + Dex (max ${dexMax ?? 2})`;
  if (d.plus) ac += ` ${sgn(d.plus)} (magic)`;
  const bits = [ac];
  if (d.strReq) bits.push(`STR ${d.strReq} required`);
  if (d.stealthDis) bits.push('Stealth: disadvantage');
  return bits.join(' \u00b7 ');
}
function magicLines(d) {
  const out = [];
  if (d.bonus?.ac) out.push(`${sgn(d.bonus.ac)} bonus to Armor Class`);
  if (d.bonus?.saves) out.push(`${sgn(d.bonus.saves)} bonus to saving throws`);
  if (d.bonus?.acUnarmored) out.push(`${sgn(d.bonus.acUnarmored)} bonus to Armor Class while wearing no armor and using no Shield`);
  for (const [ab, v] of Object.entries(d.setScore || {})) out.push(`Your ${ABIL[ab] || ab} becomes ${v} while worn (no effect if it is already ${v} or higher)`);
  for (const [sk, v] of Object.entries(d.skillBonus || {})) out.push(`${sgn(v)} bonus to ${SKILL(sk)} checks`);
  if (d.advSkill?.length) out.push(`Advantage on ${d.advSkill.map(SKILL).join(' and ')} checks`);
  if (d.use?.heal) out.push(`Restores ${d.use.heal} Hit Points`);
  if (d.use?.stabilize) out.push(`Stabilizes a creature at 0 HP${d.charges ? ` (${d.charges} uses)` : ''}`);
  return out;
}

// Returns { name, lines: [paragraph...] } or null when there is nothing to show.
export function gearDetails(inst) {
  if (!inst) return null;
  let d; try { d = itemDef(inst); } catch { return null; }
  if (!d || d.kind === 'keepsake') return null;
  const unid = !!(inst.unid || d.unid);
  const lines = [];
  if (d.kind === 'weapon') { const w = weaponLine(d); if (w) lines.push(w); }
  else if (d.kind === 'armor') { const a = armorLine(d); if (a) lines.push(a); }
  else if (d.kind === 'shield') lines.push(`+${2 + (d.plus || 0)} AC${d.plus ? ` (+2 shield, ${sgn(d.plus)} magic)` : ''}`);
  const srdText = !unid && d.kind !== 'scroll' ? TEXT[d.id] : null;
  // engine bonus fields only when there is no SRD text or note that already describes them
  if (!unid && !d.note && !(srdText && d.srd)) lines.push(...magicLines(d).filter(l => !(srdText && d.use?.stabilize)));
  if (!unid) {
    if (d.kind === 'scroll' && d.spell) {
      const sp = SPELLTEXT[d.spell]; const dc = SCROLL_DC[d.level ?? 1];
      lines.push(`Casts ${sp?.name || d.spell}${sp?.summary ? `: ${sp.summary}` : ''}`);
      if (dc) lines.push(`Spell save DC ${dc[0]}, spell attack ${sgn(dc[1])}. If the spell is on your class's spell list, you can read the scroll and cast it. The scroll is used up.`);
    } else {
      if (d.note) lines.push(d.note);
      // SRD magic items (and reskins of them) and gear with rules text; price/weight tables are left out
      if (srdText) lines.push(...srdText.split('\n').filter(l => l && !/^(Holy Symbols|Arcane Focuses|Druidic Focuses)$/.test(l.trim())).filter(l => !(l.includes(' | ') && /(^|\| )Cost( |\||$)/.test(l.replace(/ \| /g, ' | ')) || (l.includes(' | ') && /\b\d[\d,]* (CP|SP|EP|GP|PP)\b/.test(l)))).map(l => l.includes(' | ') ? l.split(' | ').join(' · ') : l));
    }
    if (d.attune) lines.push(`Requires attunement${inst.attuned ? ' (attuned)' : ''}.`);
  }
  if (!lines.length) return null;
  return { name: inst.id === 'keepsake' ? inst.name || d.name : d.name, lines };
}

export const detailsText = det => det ? det.lines.join(' ') : '';
