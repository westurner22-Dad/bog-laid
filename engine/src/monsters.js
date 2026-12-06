// SRD 5.2.1 monsters → combatant templates. Monster special actions (breath weapons, spellcasting, legendary
// actions) are not automated: the engine runs their weapon attacks + Multiattack and flags the rest for the GM.
import SRD from '../srd/data/srd.js';
const BAD = new Set(['actions', 'bonus_actions', 'reactions']);
export const MONSTERS = Object.fromEntries(Object.entries(SRD.monsters).filter(([k]) => !BAD.has(k)));
const split = s => String(s || '').toLowerCase().split(/[;,]/).map(x => x.trim()).filter(Boolean);
const DT = ['acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'radiant', 'slashing', 'thunder'];
// Foe fix (Wes, Dec 6 2026 8:33 AM PT: "Yes, fix all enemy attacks"), used for battles started from FOE_FIX_NIGHT (81) on, and applied
// to the open Night 81 fight by a logged GM ruling. Older battles keep the templates they were started with (replay never re-runs this).
// Normal ranges by weapon (SRD 5.2.1 weapon table); the engine used 80 ft for every ranged weapon and 30 ft for thrown ones.
export const NPC_WEAPON_RANGE = { 'light crossbow': 80, 'heavy crossbow': 100, 'hand crossbow': 30, shortbow: 80, longbow: 150, pistol: 30, musket: 40, sling: 30, spear: 20, javelin: 30, dart: 20, dagger: 20, handaxe: 20 };
// Fly speeds: the SRD data here keeps only the walking speed, so flyers crawled (Animated Flying Sword 5 ft, Homunculus 20 ft).
export const NPC_FLY_SPEED = { animated_flying_sword: 50, homunculus: 40, giant_bat: 60, giant_owl: 60, giant_eagle: 80, giant_wasp: 50, stirge: 40, pseudodragon: 60, imp: 40, quasit: 40, pteranodon: 60, giant_fly: 60 };
// Attacks the SRD data dropped. Homunculus Bite (SRD 5.2.1): +4 to hit, 1 piercing, plus a DC 12 CON save or Poisoned (NPC_ON_HIT).
export const NPC_MISSING_ATTACKS = { homunculus: [{ name: 'Bite', kind: 'melee', bonus: 4, dice: '1', type: 'piercing', extra: null }] };
// On-hit riders keyed by monster (no new save fields): a failed save gives the condition until the start of the attacker's next turn.
export const NPC_ON_HIT = { homunculus: { attack: 'Bite', save: 'con', dc: 12, condition: 'poisoned', why: 'Homunculus venom' } };
const npcRange = a => { const k = String(a.name || '').toLowerCase(); for (const [w, r] of Object.entries(NPC_WEAPON_RANGE)) if (k.includes(w)) return r; return a.kind === 'ranged' ? 80 : 30; };
export function monsterTemplate(id, over = {}, { fixed = false } = {}) {
  const m = MONSTERS[id]; if (!m) throw new Error('unknown SRD monster ' + id);
  const mod = s => Math.floor((s - 10) / 2);
  const saves = Object.fromEntries(Object.entries(m.abilities).map(([a, v]) => [a, v.save ?? mod(v.score)]));
  const imm = split(m.immunities);
  const sizeSq = { Tiny: 1, Small: 1, Medium: 1, Large: 2, Huge: 3, Gargantuan: 4 }[m.size] || 1;
  return {
    kind: 'npc', monster: id, name: m.name, type: m.type, size: sizeSq, ac: m.ac, maxHp: m.hp, hp: { cur: m.hp, temp: 0 }, init: m.init, speed: fixed && NPC_FLY_SPEED[id] ? Math.max(m.speed, NPC_FLY_SPEED[id]) : m.speed,
    dexMod: mod(m.abilities.dex.score), saves, xp: m.xp, cr: m.cr,
    resist: split(m.resistances).filter(x => DT.includes(x)), immune: imm.filter(x => DT.includes(x)), condImmune: imm.filter(x => !DT.includes(x)), vuln: split(m.vulnerabilities).filter(x => DT.includes(x)),
    attacks: ((fixed && !(m.attacks || []).length ? NPC_MISSING_ATTACKS[id] : m.attacks) || []).map(a => ({ name: a.name, melee: a.kind === 'melee', ranged: a.kind === 'ranged' || /javelin|bow|crossbow|sling|dart|spear/i.test(a.name), toHit: a.bonus, dice: a.dice, type: a.type, extra: a.extra, reach: 5, range: fixed ? npcRange(a) : a.kind === 'ranged' ? 80 : 30 })),
    multi: m.multiattack?.count || 1, conditions: [], effects: [], tactics: {}, ...over,
  };
}
