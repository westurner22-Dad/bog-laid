// Phase 5: level-up (SRD 5.2.1, levels 3→4→5 for all 12 classes), rests in scenes with SRD interruptions, prepare rules.
import test from 'node:test'; import assert from 'node:assert/strict';
import { Game, actions as A, rebuild } from '../src/index.js';
import * as F from '../src/forge.js';
import { levelUpPlan, validateLevelUp, previewLevelUp, suggestPicks } from '../src/levelup.js';
import { deriveSheet } from '../src/character.js';
import { complete } from './fixtures.js';
const SP = { barbarian: 'goliath', bard: 'elf', cleric: 'aasimar', druid: 'gnome', fighter: 'dwarf', monk: 'human', paladin: 'human', ranger: 'elf', rogue: 'halfling', sorcerer: 'dragonborn', warlock: 'orc', wizard: 'tiefling' };
const BG = { barbarian: 'soldier', bard: 'criminal', cleric: 'acolyte', druid: 'sage', fighter: 'soldier', monk: 'acolyte', paladin: 'soldier', ranger: 'criminal', rogue: 'criminal', sorcerer: 'acolyte', warlock: 'criminal', wizard: 'sage' };
export function hero(cls) { const d = complete(cls, SP[cls], BG[cls], { name: 'Test ' + cls }); d.id = 't-' + cls; const g = new Game({ seed: 'p5-' + cls }); const spec = F.toSpec(d); spec.id = d.id; A.addCharacter(g, spec); return { g, cid: d.id }; }
// the picks a player tapping the first legal option would make
export const autoPicks = suggestPicks;

test('level-up 3→4→5 for all 12 classes: every pick validated, HP is the fixed average, features and slots grow', () => {
  for (const cls of Object.keys(SP)) { const { g, cid } = hero(cls); A.awardXp(g, 6500 - 900);
    for (const L of [4, 5]) { const c = g.state.chars[cid]; const plan = levelUpPlan(c); assert.equal(plan.to, L); assert.ok(plan.canLevel, cls + ' can level');
      const s0 = deriveSheet(c); const picks = autoPicks(c); const errs = validateLevelUp(c, picks); assert.deepEqual(errs, [], `${cls} ${L}: ${errs}`);
      A.levelUp(g, cid, picks); const s1 = deriveSheet(g.state.chars[cid]); const hd = { barbarian: 12, fighter: 10, paladin: 10, ranger: 10, sorcerer: 6, wizard: 6 }[cls] || 8;
      const bonus = (SP[cls] === 'dwarf' ? 1 : 0) + (cls === 'sorcerer' ? 1 : 0); const conUp = s1.mods.con - s0.mods.con;
      assert.equal(s1.hpMax - s0.hpMax, hd / 2 + 1 + s1.mods.con + bonus + conUp * (L - 1), `${cls} HP average at ${L}`);
      assert.equal(s1.level, L); if (L === 4) assert.ok(g.state.chars[cid].choices.asi['4'], 'ASI stored'); if (L === 5) assert.equal(s1.pb, 3); }
    assert.equal(JSON.stringify(rebuild(g.log, g.initial)), JSON.stringify(g.state), cls + ' replays'); }
});
test('level-up refusals: XP, HP rolling (P2-2), ASI over 20 or not +2, feat prerequisites, wrong spell picks, swaps', () => {
  const { g, cid } = hero('wizard'); const c = () => g.state.chars[cid];
  assert.throws(() => A.levelUp(g, cid, autoPicks(c())), /needs 2700 XP/); A.awardXp(g, 1800);
  const ok = autoPicks(c());
  assert.match(validateLevelUp(c(), { ...ok, hpRoll: 'roll' }).join(), /fixed average/);
  assert.match(validateLevelUp(c(), { ...ok, asi: { int: 1 } }).join(), /\+2 to one score/);
  assert.match(validateLevelUp(c(), { ...ok, asi: undefined }).join(), /needs an Ability Score Improvement/);
  const intNow = deriveSheet(c()).scores.int; if (intNow >= 19) assert.match(validateLevelUp(c(), { ...ok, asi: { int: 2 } }).join(), /above 20/);
  assert.match(validateLevelUp(c(), { ...ok, asi: { feat: 'magic_initiate' } }).join(), /isn't offered/);
  assert.match(validateLevelUp(c(), { ...ok, spellbookAdd: ['fireball', 'shield'] }).join(), /isn't an option/);
  assert.match(validateLevelUp(c(), { ...ok, cantrips: [] }).join(), /pick 1/);
  assert.match(validateLevelUp(c(), { ...ok, prepared: ok.prepared.slice(2) }).join(), /replace one prepared spell/);
  assert.match(validateLevelUp(c(), { ...ok, prepared: [...ok.prepared.slice(0, -1), 'fireball'] }).join(), /can't be prepared|isn't in your spellbook/);
  // feats instead of the ASI
  const sk = levelUpPlan(c()).groups.find(x => x.key === 'asi').feats; assert.ok(sk.find(f => f.id === 'skilled').ok);
  assert.match(validateLevelUp(c(), { ...ok, asi: { feat: 'skilled', skills: ['arcana', 'stealth', 'insight'] } }).join(), /already proficient|^$/);
  const pv = previewLevelUp(c(), { ...ok, asi: { feat: 'alert' } }); assert.ok(pv.ok, pv.errors.join()); assert.equal(pv.sheet.initiative.v, pv.sheet.mods.dex + pv.sheet.pb);
  A.levelUp(g, cid, { ...ok, asi: { feat: 'alert' } }); assert.ok(deriveSheet(c()).feats.includes('alert'));
  const ev = g.log.at(-1); assert.equal(ev.t, 'level_up'); assert.equal(ev.picks.asi.feat, 'alert'); assert.match(ev.notes[0], /reaches level 4: HP \d+ → \d+ · Alert/);
});
test('Grappler +1 and Skilled skills reach the sheet; bards and sorcerers must pick their new spells at level-up', () => {
  const { g, cid } = hero('fighter'); A.awardXp(g, 1800); const c = () => g.state.chars[cid]; const str0 = deriveSheet(c()).scores.str; const p = autoPicks(c());
  A.levelUp(g, cid, { ...p, asi: { feat: 'grappler', ability: 'str' } }); assert.equal(deriveSheet(c()).scores.str, Math.min(20, str0 + 1)); assert.equal(c().choices.masteries.length, 4, 'fighter gains a 4th mastery at 4');
  const b = hero('bard'); b.g && A.awardXp(b.g, 1800); const bc = b.g.state.chars[b.cid]; const bp = autoPicks(bc);
  assert.match(validateLevelUp(bc, { ...bp, prepared: bc.prepared }).join(), /choose their new spells at level-up/);
  const have = Object.entries(deriveSheet(bc).skills).filter(([, v]) => v.prof).map(([k]) => k); const fresh = Object.keys(deriveSheet(bc).skills).filter(k => !have.includes(k)).slice(0, 3);
  A.levelUp(b.g, b.cid, { ...bp, asi: { feat: 'skilled', skills: fresh } }); for (const k of fresh) assert.ok(deriveSheet(b.g.state.chars[b.cid]).skills[k].prof, k);
  const w = hero('warlock'); A.awardXp(w.g, 6500 - 900); A.levelUp(w.g, w.cid, autoPicks(w.g.state.chars[w.cid])); const wp = levelUpPlan(w.g.state.chars[w.cid]);
  assert.equal(wp.groups.find(x => x.key === 'invocations').n, 2, 'warlock 5: two more invocations'); assert.ok(wp.changes.some(x => x.what === 'Spell slots' && /level 3/.test(x.delta)));
});
test('rests in scenes: interrupted short rest gives nothing; long rest → short-rest benefits after 1 h, or resume (+1 h) for the full rest', () => {
  const { g, cid } = hero('fighter'); const c = () => g.state.chars[cid]; const max = deriveSheet(c()).hpMax;
  const hurt = () => g.event('dmg', {}, () => g.set(['chars', cid, 'hp', 'cur'], 3));
  hurt(); let r = A.restScene(g, { kind: 'short', spend: { [cid]: 2 }, interrupt: { atHour: 0.5, by: 'damage', text: 'a crossbow bolt' } }); assert.equal(r.benefit, 'none'); assert.equal(c().hp.cur, 3); assert.equal(c().hdSpent, 0);
  assert.throws(() => A.restScene(g, { kind: 'short', interrupt: { by: 'exertion' } }), /only a long rest/);
  r = A.restScene(g, { kind: 'long', spend: { [cid]: 1 }, interrupt: { atHour: 2, by: 'exertion', text: 'chasing a mule' } }); assert.equal(r.benefit, 'short'); assert.ok(c().hp.cur > 3 && c().hp.cur < max); assert.equal(c().hdSpent, 1);
  const g2 = hero('cleric'); const cc = () => g2.g.state.chars[g2.cid]; g2.g.event('spend', {}, () => { g2.g.set(['chars', g2.cid, 'slotsSpent'], [2, 1]); g2.g.set(['chars', g2.cid, 'hp', 'cur'], 5); });
  const h0 = g2.g.state.clock; const t0 = (h0.day - 1) * 24 + h0.hour;
  r = A.restScene(g2.g, { kind: 'long', water: 'river', interrupt: { atHour: 2, by: 'exertion' }, resume: true }); assert.equal(r.benefit, 'long'); assert.equal(cc().hp.cur, deriveSheet(cc()).hpMax); assert.deepEqual(cc().slotsSpent, []);
  const h1 = g2.g.state.clock; assert.equal((h1.day - 1) * 24 + h1.hour - t0, 9, '8 h + 1 h for the interruption'); assert.ok(cc().prepWindow);
  const r3 = A.restScene(g2.g, { kind: 'long', interrupt: { atHour: 0, by: 'initiative' } }); assert.equal(r3.benefit, 'none');
});
test('prepare: clerics change the whole list after a long rest; paladins replace only one spell (SRD); always-prepared refused', () => {
  const { g, cid } = hero('cleric'); const c = () => g.state.chars[cid]; const s = deriveSheet(c());
  assert.throws(() => A.prepareSpells(g, cid, [...c().prepared].reverse().slice(1)), /after a long rest/);
  A.longRest(g, { force: true, water: 'river' }); A.prepareSpells(g, cid, c().prepared.slice(0, 2)); assert.equal(c().prepared.length, 2);
  const always = s.spellcasting.always[0]; if (always) assert.throws(() => A.prepareSpells(g, cid, [always]), /always prepared/);
  const p = hero('paladin'); const pc = () => p.g.state.chars[p.cid]; A.longRest(p.g, { force: true, water: 'river' });
  const opts = levelUpPlan({ ...pc(), xp: 999999 }).groups.find(x => x.key === 'prepared').options.map(o => o.id).filter(id => !pc().prepared.includes(id));
  assert.throws(() => A.prepareSpells(p.g, p.cid, [opts[0], opts[1], ...pc().prepared.slice(2)]), /replaces one spell/);
  A.prepareSpells(p.g, p.cid, [opts[0], ...pc().prepared.slice(1)]); assert.ok(pc().prepared.includes(opts[0]));
  assert.throws(() => A.prepareSpells(p.g, p.cid, [opts[1], ...pc().prepared.slice(1)]), /after a long rest/);
});

test('level-up at 0 HP raises the maximum only (not healing); the dead cannot level', () => {
  const { g, cid } = hero('fighter'); A.awardXp(g, 2700 - 900); g.state.chars[cid].hp.cur = 0;
  const c = g.state.chars[cid]; const m0 = deriveSheet(c).hpMax; A.levelUp(g, cid, autoPicks(c));
  assert.equal(g.state.chars[cid].hp.cur, 0); assert.ok(deriveSheet(g.state.chars[cid]).hpMax > m0);
  const h2 = hero('wizard'); A.awardXp(h2.g, 2700 - 900); h2.g.state.chars[h2.cid].death.dead = true;
  assert.throws(() => A.levelUp(h2.g, h2.cid, autoPicks(h2.g.state.chars[h2.cid])), /dead/);
});

test('after a won fight the party tends the fallen: death saves, Medicine DC 10 or a kit, then 1 HP after 1d4 hours (SRD)', async () => {
  const { startEncounter, tendFallen, endEncounter } = await import('../src/combat.js');
  for (let k = 0; k < 6; k++) { const a = hero('fighter'), b = hero('cleric'); const g = a.g; const spec = F.toSpec((await import('./fixtures.js')).complete('cleric', 'aasimar', 'acolyte', { name: 'Medic' })); spec.id = 'medic'; A.addCharacter(g, spec);
    g.dice = new (await import('../src/dice.js')).Dice('tend-' + k);
    startEncounter(g, { name: 't', map: { w: 6, h: 6 }, party: [{ cid: a.cid, pos: [0, 0] }, { cid: 'medic', pos: [1, 0] }], foes: [] });
    g.state.chars[a.cid].hp.cur = 0; g.state.chars[a.cid].death = { s: 0, f: 0, stable: false, dead: false };
    tendFallen(g); endEncounter(g); const c = g.state.chars[a.cid];
    assert.ok(c.death.dead || c.hp.cur === 1, 'either died on the death saves or got up at 1 HP');
    assert.ok(g.log.at(-2).notes.some(n => /stabiliz|DIES|death save/.test(n))); void b; }
});
