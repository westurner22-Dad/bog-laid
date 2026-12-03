// Shared test fixtures: quick legal level-3 drafts (what a player tapping top-to-bottom would get).
import * as F from '../src/forge.js';
import { BACKGROUNDS } from '../src/rules/origins.js';
// fill every open group with the first legal options (what a player tapping top-to-bottom would get)
export function complete(cls, species, background, o = {}) {
  let d = F.newDraft(`${cls}-${species}-${background}`); d = F.setField(d, 'name', o.name || 'Hero ' + cls);
  d = F.setField(d, 'species', species); d = F.setField(d, 'cls', cls); d = F.setField(d, 'background', background);
  d = F.suggestScores(d); if (o.method === 'pointbuy') { d = F.setField(d, 'method', 'pointbuy'); for (const a of F.primaryOf(cls)) while (F.canRaise(d, a)) d = F.bump(d, a, 1); for (const a of F.ABILITIES) while (F.canRaise(d, a)) d = F.bump(d, a, 1); }
  const bg = BACKGROUNDS[background]; d.bonusMode = o.bonusMode || '2-1'; d.plus2 = bg.abilities[0]; d.plus1 = bg.abilities[1];
  for (let pass = 0; pass < 5; pass++) for (const g of F.choiceGroups(d)) for (const op of g.options) if (F.choiceGroups(d).find(x => x.key === g.key).value.length < g.n) d = F.pick(d, g.key, op.id);
  d.gear = { cls: o.gearCls || 'A', bg: o.gearBg || 'A', bought: [] }; d.keepsake = o.keepsake ?? 'a chipped tankard from the old Leaking Tankard';
  return d;
}
// the four simulated BoG V players (same heroes as the Phase 2 Forge run)
export const PARTY4 = [
  { pid: 'p1', player: 'Wes', name: 'Brother Ledgerton', cls: 'cleric', species: 'aasimar', bg: 'acolyte', pronouns: 'he/him', keepsake: 'a chipped tankard from the old Leaking Tankard' },
  { pid: 'p2', player: 'Player 2', name: 'Thorga Ironbelch', cls: 'fighter', species: 'dwarf', bg: 'soldier', pronouns: 'she/her', keepsake: 'Knuckles\u2019s broken arm-wrestling trophy' },
  { pid: 'p3', player: 'Player 3', name: 'Vex Quillfeather', cls: 'wizard', species: 'tiefling', bg: 'sage', pronouns: 'they/them', keepsake: 'a singed page of Cumbeard\u2019s notes' },
  { pid: 'p4', player: 'Player 4', name: 'Pip Underfoot', cls: 'rogue', species: 'halfling', bg: 'criminal', pronouns: 'he/him', keepsake: 'a loaded die that always rolls three' },
];
export function partyDrafts() { return PARTY4.map(p => { const d = complete(p.cls, p.species, p.bg, { name: p.name, keepsake: p.keepsake }); d.id = 'hero-' + p.pid; d.pronouns = p.pronouns; return { ...p, draft: d }; }); }
// sensible spell picks for the simulated party (the alphabetical "first legal" picks are legal but silly)
const WANT = { p1: { cantrips: ['sacred_flame', 'guidance', 'thaumaturgy'], prepared: ['bless', 'cure_wounds', 'healing_word', 'guiding_bolt', 'shield_of_faith', 'spiritual_weapon'] },
  p3: { cantrips: ['fire_bolt', 'mage_hand', 'light'], spellbook: ['magic_missile', 'shield', 'sleep', 'mage_armor', 'burning_hands', 'detect_magic', 'thunderwave', 'misty_step', 'scorching_ray', 'hold_person'], prepared: ['magic_missile', 'shield', 'sleep', 'mage_armor', 'misty_step', 'scorching_ray'] } };
export function simParty() {
  return partyDrafts().map(h => { const w = WANT[h.pid]; if (!w) return h; let d = structuredClone(h.draft);
    for (const k of ['cantrips', 'spellbook', 'prepared']) if (w[k]) d[k] = [];
    for (const k of ['cantrips', 'spellbook', 'prepared']) for (const id of w[k] || []) d = F.pick(d, k, id);
    for (let pass = 0; pass < 3; pass++) for (const g of F.choiceGroups(d)) for (const op of g.options) if (F.choiceGroups(d).find(x => x.key === g.key).value.length < g.n) d = F.pick(d, g.key, op.id);
    return { ...h, draft: d }; });
}
