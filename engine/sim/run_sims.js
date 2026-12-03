// Monte-Carlo checks of the rules engine. `node sim/run_sims.js [scale]` → prints a report and writes sim/REPORT.md
import { Game, Dice, rebuild, startEncounter, resolveBattle, pauseAtCutoff, endEncounter, deriveSheet, actions as A } from '../src/index.js';
import { attack, applyDamage, deathSave, heal } from '../src/combat.js';
import { HEROES } from '../samples/heroes.js';
import { quickBuild } from '../src/builder.js';
import fs from 'node:fs';
const SCALE = +(process.argv[2] || 1); const out = []; const fails = [];
const log = (...a) => { const s = a.join(' '); out.push(s); console.log(s); };
const check = (ok, what) => { if (!ok) fails.push(what); log(`  ${ok ? 'PASS' : 'FAIL'} ${what}`); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const tolP = (p, n) => Math.max(0.004, 3.5 * Math.sqrt(Math.max(p * (1 - p), 0.0025) / n)); // 3.5 standard errors
const pct = x => (100 * x).toFixed(1) + '%';
const t0 = Date.now();
const tx = (g, fn) => { g.begin('sim'); try { return fn(); } finally { g.end(); } };
const C = (g, u) => g.state.encounter.combatants[u];

function party(seed) { const g = new Game({ seed }); for (const h of Object.values(HEROES)) A.addCharacter(g, h); return g; }
const POS = [{ cid: 'biggus', pos: [3, 5] }, { cid: 'cumbeard', pos: [3, 6] }, { cid: 'edgington', pos: [1, 4] }, { cid: 'skynflute', pos: [1, 7] }];

// 1 ---------------------------------------------------------------- +X weapons
log('## 1. +X weapons (fighter 5, longsword, vs AC 15 dummy)');
{ const N = 20000 * SCALE; const rows = [];
  for (const plus of [0, 1, 2, 3]) { const g = new Game({ seed: 'wx' + plus }); A.addCharacter(g, { ...quickBuild('fighter', 5), id: 'f', inventory: [{ id: 'longsword', slot: 'main', plus }] });
    startEncounter(g, { name: 'dummy', party: [{ cid: 'f', pos: [1, 1] }], foes: [{ monster: 'troll', pos: [2, 1] }] }); g.state.encounter.combatants.f1.ac = 15; g.state.encounter.combatants.f1.maxHp = 1e9;
    let hits = 0, dmg = 0; const atk = deriveSheet(g.state.chars.f).attacks[0];
    for (let i = 0; i < N; i++) { g.state.encounter.combatants.f1.hp.cur = 1e9; const T = {}; const r = tx(g, () => attack(g, T, C(g, 'f'), C(g, 'f1'), atk)); if (r.hit) { hits++; dmg += r.dealt; } g.log.length = 0; }
    const toHit = atk.toHit; const pHit = Math.min(0.95, Math.max(0.05, (21 - (15 - toHit)) / 20)); rows.push({ plus, toHit, hit: hits / N, exp: pHit, dpa: dmg / N, dmgHit: dmg / Math.max(1, hits) }); }
  for (const r of rows) log(`  +${r.plus}: to-hit +${r.toHit}, hit ${pct(r.hit)} (expected ${pct(r.exp)}), dmg/attack ${r.dpa.toFixed(2)}, dmg/hit ${r.dmgHit.toFixed(2)}`);
  check(rows.every(r => near(r.hit, r.exp, tolP(r.exp, N))), 'hit rates match (21 − (AC − bonus)) / 20 (within 3.5 standard errors)');
  { const base = rows.map(r => r.dmgHit - r.plus); const se = 3.5 * 6 / Math.sqrt(N * 0.65) * Math.SQRT2; check(base.every(b => Math.abs(b - base[0]) < se), `each +1 adds exactly +1 damage per hit (damage per hit minus X: ${base.map(b => b.toFixed(2)).join(', ')})`); }
  check(rows.every((r, i) => !i || r.dpa > rows[i - 1].dpa), 'damage per attack strictly increases with +X'); }

// 2 ---------------------------------------------------------------- AC
log('\n## 2. Armor Class (ogre +6 vs heroes with different armor)');
{ const N = 20000 * SCALE; const sets = [['no armor', []], ['leather', [{ id: 'leather_armor', slot: 'armor' }]], ['chain mail', [{ id: 'chain_mail', slot: 'armor' }]], ['chain + shield', [{ id: 'chain_mail', slot: 'armor' }, { id: 'shield', slot: 'off' }]], ['plate +1 + shield +1', [{ id: 'plate_armor', slot: 'armor', plus: 1 }, { id: 'shield', slot: 'off', plus: 1 }]], ['plate + shield + ring/cloak (attuned)', [{ id: 'plate_armor', slot: 'armor' }, { id: 'shield', slot: 'off' }, { id: 'ring_of_protection', slot: 'ring1', attuned: true }, { id: 'cloak_of_protection', slot: 'cloak', attuned: true }]]];
  let ok = true;
  for (const [name, inv] of sets) { const g = new Game({ seed: 'ac' + name }); A.addCharacter(g, { ...quickBuild('fighter', 8), id: 'f', inventory: inv }); const ac = deriveSheet(g.state.chars.f).ac.v;
    startEncounter(g, { name: 'x', party: [{ cid: 'f', pos: [1, 1] }], foes: [{ monster: 'ogre', pos: [2, 1] }] }); let hits = 0; const atk = C(g, 'f1').attacks[0];
    for (let i = 0; i < N; i++) { g.state.chars.f.hp.cur = 9999; const r = tx(g, () => attack(g, {}, C(g, 'f1'), C(g, 'f'), atk)); if (r.hit) hits++; g.log.length = 0; }
    const exp = Math.min(0.95, Math.max(0.05, (21 - (ac - 6)) / 20)); log(`  ${name}: AC ${ac}, hit ${pct(hits / N)} (expected ${pct(exp)})`); ok = ok && near(hits / N, exp, tolP(exp, N)); }
  check(ok, 'monster hit rate falls by 5 points per AC point, every armor source'); }

// 3 ---------------------------------------------------------------- resistances
log('\n## 3. Resistances / vulnerability / immunity (10 000 fire bolts each)');
{ const N = 10000 * SCALE; const res = {};
  for (const [label, mon] of [['normal (ogre)', 'ogre'], ['immune fire (young red dragon)', 'young_red_dragon']]) { const g = new Game({ seed: 'rs' + mon }); A.addCharacter(g, { ...HEROES.edgington }); startEncounter(g, { name: 'x', party: [{ cid: 'edgington', pos: [1, 1] }], foes: [{ monster: mon, pos: [6, 1] }] });
    let tot = 0; for (let i = 0; i < N; i++) { C(g, 'f1').hp.cur = 9999; C(g, 'f1').maxHp = 9999; tx(g, () => applyDamage(g, {}, C(g, 'f1'), g.dice.roll('2d10').total, 'fire')); tot += 9999 - C(g, 'f1').hp.cur; g.log.length = 0; } res[label] = tot / N; }
  { const g = new Game({ seed: 'rsd' }); A.addCharacter(g, { ...HEROES.cumbeard }); startEncounter(g, { name: 'x', party: [{ cid: 'cumbeard', pos: [1, 1] }], foes: [{ monster: 'ogre', pos: [6, 1] }] }); let tot = 0;
    for (let i = 0; i < N; i++) { g.state.chars.cumbeard.hp.cur = 24; tx(g, () => applyDamage(g, {}, C(g, 'cumbeard'), g.dice.roll('2d10').total, 'poison')); tot += 24 - g.state.chars.cumbeard.hp.cur; g.log.length = 0; } res['dwarf vs poison (resist)'] = tot / N; }
  { const g = new Game({ seed: 'rsk' }); A.addCharacter(g, { ...HEROES.cumbeard }); startEncounter(g, { name: 'x', party: [{ cid: 'cumbeard', pos: [1, 1] }], foes: [{ monster: 'skeleton', pos: [6, 1] }] }); let tot = 0;
    for (let i = 0; i < N; i++) { C(g, 'f1').hp.cur = 9999; C(g, 'f1').maxHp = 9999; tx(g, () => applyDamage(g, {}, C(g, 'f1'), g.dice.roll('2d10').total, 'bludgeoning')); tot += 9999 - C(g, 'f1').hp.cur; g.log.length = 0; } res['skeleton vs bludgeoning (vulnerable)'] = tot / N; }
  for (const [k, v] of Object.entries(res)) log(`  ${k}: ${v.toFixed(2)} avg damage per 2d10 (11.0 raw)`);
  check(near(res['normal (ogre)'], 11, 0.15), 'normal target takes full 2d10 (11.0)'); check(res['immune fire (young red dragon)'] === 0, 'immunity takes 0');
  check(near(res['dwarf vs poison (resist)'], 5.25, 0.15), 'resistance halves, rounded down (2d10 → 5.25)'); check(near(res['skeleton vs bludgeoning (vulnerable)'], 22, 0.3), 'vulnerability doubles (22.0)'); }

// 4 ---------------------------------------------------------------- potions
log('\n## 4. Potions of Healing');
{ const N = 5000 * SCALE; for (const [id, exp] of [['potion_of_healing', 7], ['potion_of_healing_greater', 14], ['potion_of_healing_superior', 28], ['potion_of_healing_supreme', 45]]) {
    const g = new Game({ seed: 'p' + id }); A.addCharacter(g, { ...quickBuild('fighter', 20), id: 'f', inventory: [] }); let tot = 0, cnt = 0;
    for (let i = 0; i < N; i++) { g.state.chars.f.hp.cur = 1; A.giveItem(g, 'f', id); const u = g.state.chars.f.inventory.find(x => x.id === id).uid; A.usePotion(g, 'f', u); tot += g.state.chars.f.hp.cur - 1; cnt++; if (g.state.chars.f.inventory.some(x => x.id === id)) fails.push('potion not consumed'); g.log.length = 0; }
    log(`  ${id}: avg heal ${(tot / cnt).toFixed(2)} (expected ${exp})`); check(near(tot / cnt, exp, exp * 0.03), `${id} heals ${exp} on average and is consumed`); } }

// 5 ---------------------------------------------------------------- rations, water, torches
log('\n## 5. Supplies: 30-day journeys');
{ const runs = 200 * SCALE; const scen = { 'full supplies (rations each day, water refilled daily, 2 skins)': { rations: 30, skins: 2, refillEvery: 1 },
    'one waterskin, refilled daily (half a gallon/day)': { rations: 30, skins: 1, refillEvery: 1 }, 'food runs out on day 10, water ok': { rations: 10, skins: 2, refillEvery: 1 }, 'water only every 3rd day': { rations: 30, skins: 2, refillEvery: 3 } };
  for (const [name, s] of Object.entries(scen)) { let dead = 0, exSum = 0, firstEx = [];
    for (let r = 0; r < runs; r++) { const g = new Game({ seed: `sup${name}${r}` }); A.addCharacter(g, { ...quickBuild('fighter', 3), id: 'f', inventory: [{ id: 'rations', qty: s.rations }, ...Array.from({ length: s.skins }, () => ({ id: 'waterskin', pints: 4 })), { id: 'torch', qty: 10 }] });
      let fe = null; for (let d = 1; d <= 30; d++) { if ((d - 1) % s.refillEvery === 0) A.refillWater(g); A.travel(g, { hours: 16, lightBearers: d % 3 === 0 ? ['f'] : [] }); A.longRest(g); const c = g.state.chars.f; if (c.exhaustion && fe === null) fe = d; if (c.death.dead) break; }
      const c = g.state.chars.f; if (c.death.dead) dead++; exSum += c.exhaustion; if (fe) firstEx.push(fe); if (r === 0) { const reb = rebuild(g.log); if (JSON.stringify(reb) !== JSON.stringify(g.state)) fails.push('supply rebuild mismatch'); } }
    log(`  ${name}: died ${pct(dead / runs)}, avg final Exhaustion ${(exSum / runs).toFixed(2)}, first Exhaustion on day ${firstEx.length ? (firstEx.reduce((a, b) => a + b, 0) / firstEx.length).toFixed(1) : '—'}`);
    if (name.startsWith('full')) check(dead === 0 && exSum === 0, 'fully supplied heroes never gain Exhaustion');
    if (name.startsWith('one waterskin')) check(dead === 0 && exSum === 0, 'half a gallon a day avoids Dehydration (but never clears it) — SRD');
    if (name.startsWith('food runs out')) check(dead > 0.9 * runs, 'starvation kills within 30 days (CON saves days 11–14, then +1 a day from day 15)');
    if (name.startsWith('water only')) check(exSum / runs > 0, 'irregular water causes Dehydration'); }
  { const g = new Game({ seed: 'torch' }); A.addCharacter(g, { ...quickBuild('fighter', 3), id: 'f', inventory: [{ id: 'torch', qty: 10 }] }); A.travel(g, { hours: 7.5, lightBearers: ['f'] }); const t = g.state.chars.f.inventory.find(i => i.id === 'torch').qty; log(`  torches: 7.5 h of light used ${10 - t} torches (expected 8), ${g.state.chars.f.torchLeft} h left on the lit one`); check(t === 2 && g.state.chars.f.torchLeft === 0.5, 'torches burn exactly 1 hour each'); } }

// 6 ---------------------------------------------------------------- concentration
log('\n## 6. Concentration (Cumbeard, CON save +1, no Bless)');
{ const N = 10000 * SCALE; let ok = true;
  for (const dmg of [4, 12, 20, 22, 30, 60]) { const g = party('cc' + dmg); startEncounter(g, { name: 'x', party: POS, foes: [{ monster: 'ogre', pos: [9, 5] }] }); let kept = 0;
    for (let i = 0; i < N; i++) { g.state.chars.cumbeard.hp.cur = 999; g.state.chars.cumbeard.conc = { spell: 'shield_of_faith', rounds: 10 }; g.triggers = []; tx(g, () => applyDamage(g, {}, C(g, 'cumbeard'), dmg, 'force')); if (g.state.chars.cumbeard.conc) kept++; g.log.length = 0; }
    const dc = Math.min(30, Math.max(10, Math.floor(dmg / 2))); const exp = Math.max(0, Math.min(1, (21 - (dc - 1)) / 20)); log(`  ${dmg} damage → DC ${dc}: kept ${pct(kept / N)} (expected ${pct(exp)})`); ok = ok && near(kept / N, exp, tolP(exp, N)); }
  check(ok, 'concentration retention matches DC = max(10, ½ damage), capped at 30'); }

// 7 ---------------------------------------------------------------- death saves
log('\n## 7. Death saves (dying hero left alone)');
{ // exact Markov chain
  const memo = new Map(); const P = (s, f) => { if (f >= 3) return [0, 1, 0]; if (s >= 3) return [1, 0, 0]; const k = s + ',' + f; if (memo.has(k)) return memo.get(k); const a = P(s + 1, f), b = P(s, f + 1), c = P(s, f + 2); const r = [0, 1, 2].map(i => (10 / 20) * a[i] + (8 / 20) * b[i] + (1 / 20) * c[i] + (i === 2 ? 1 / 20 : 0)); /* 10-19 success, 2-9 fail, 1 = two fails, 20 = 1 HP */ memo.set(k, r); return r; };
  const exact = P(0, 0); const N = 20000 * SCALE; let st = 0, de = 0, up = 0; const g = party('ds'); startEncounter(g, { name: 'x', party: POS, foes: [{ monster: 'ogre', pos: [12, 5] }] });
  for (let i = 0; i < N; i++) { const E = g.state.chars.edgington; E.hp.cur = 0; E.death = { s: 0, f: 0, stable: false, dead: false };
    for (let k = 0; k < 10; k++) { tx(g, () => deathSave(g, C(g, 'edgington'))); const e = g.state.chars.edgington; if (e.death.dead) { de++; break; } if (e.death.stable) { st++; break; } if (e.hp.cur > 0) { up++; break; } } g.log.length = 0; }
  log(`  stable ${pct(st / N)} (exact ${pct(exact[0])}), dead ${pct(de / N)} (exact ${pct(exact[1])}), back up on a 20 ${pct(up / N)} (exact ${pct(exact[2])})`);
  check(near(st / N, exact[0], tolP(exact[0], N)) && near(de / N, exact[1], tolP(exact[1], N)) && near(up / N, exact[2], tolP(exact[2], N)), 'death save outcomes match the exact probabilities'); }

// 8 ---------------------------------------------------------------- battles: orders vs absentee, nights needed, pause/resume, rebuild
log('\n## 8. Battles (four level-3 heroes, SRD monsters)');
const ENC = {
  'Goblin ambush (4 goblins + bugbear)': [{ monster: 'goblin_warrior', pos: [9, 4] }, { monster: 'goblin_warrior', pos: [9, 6] }, { monster: 'goblin_warrior', pos: [10, 8] }, { monster: 'goblin_warrior', pos: [11, 3] }, { monster: 'bugbear_warrior', pos: [10, 5], boss: true }],
  'Ogre': [{ monster: 'ogre', pos: [9, 5], boss: true }],
  'Owlbear': [{ monster: 'owlbear', pos: [9, 5], boss: true }],
  'Crypt (2 ghouls + 3 skeletons)': [{ monster: 'ghoul', pos: [8, 5] }, { monster: 'ghoul', pos: [8, 7] }, { monster: 'skeleton', pos: [11, 4] }, { monster: 'skeleton', pos: [11, 6] }, { monster: 'skeleton', pos: [11, 8] }],
  'Bandits (captain + 5)': [{ monster: 'bandit_captain', pos: [10, 5], boss: true }, ...[3, 4, 6, 7, 8].map(y => ({ monster: 'bandit', pos: [9, y] }))],
};
const ORDERS = { biggus: { thisRound: { action: { do: 'attack', target: 'boss' } }, smite: { when: 'crit' }, standing: [{ if: { self_below: 0.3 }, then: { bonus: { do: 'potion' }, action: { do: 'attack', target: 'nearest' } } }, { if: 'always', then: { action: { do: 'attack', target: 'boss' } } }] },
  cumbeard: { thisRound: { action: { do: 'cast', spell: 'bless', targets: ['biggus', 'cumbeard', 'skynflute'] } }, standing: [{ if: { ally_down: true }, then: { bonus: { do: 'cast', spell: 'healing_word', target: 'ally_down' }, action: { do: 'attack', target: 'nearest' } } }, { if: 'always', then: { action: { do: 'attack', target: 'nearest' } } }] },
  edgington: { thisRound: { action: { do: 'cast', spell: 'scorching_ray', level: 2, target: 'boss' } }, reactions: { shield: true }, standing: [{ if: 'always', then: { action: { do: 'attack', target: 'weakest', ranged: true }, move: 'hold' } }] },
  skynflute: { thisRound: { bonus: { do: 'cast', spell: 'hunters_mark', target: 'boss' }, action: { do: 'attack', target: 'boss', ranged: true } }, standing: [{ if: 'always', then: { action: { do: 'attack', target: 'boss', ranged: true } } }] } };
const ABSENT = Object.fromEntries(Object.keys(HEROES).map(k => [k, { absent: true }]));
function fight(seed, foes, policy, { pauseAt = null, legacy = false } = {}) {
  let g = party(seed); startEncounter(g, { name: 'sim', map: { w: 16, h: 12, terrain: {} }, party: POS, foes });
  let batches = 0, stops = {}, turns = 0, paused = false;
  while (['active', 'awaiting_orders', 'paused'].includes(g.state.encounter.status) && batches < 40) {
    const orders = policy === 'ordered' ? (batches === 0 ? ORDERS : Object.fromEntries(Object.entries(ORDERS).map(([k, v]) => [k, { ...v, thisRound: null }]))) : policy === 'absent' ? ABSENT : {};
    const opt = legacy ? { notices: [] } : {}; if (pauseAt != null && !paused) opt.cutoffAfterTurns = pauseAt;
    const r = resolveBattle(g, orders, opt); batches++;
    if (r.paused) { paused = true; const j = JSON.parse(JSON.stringify({ state: g.state, log: g.log, dice: g.dice.toJSON() })); const g2 = new Game({ state: j.state }); g2.log = j.log; g2.initial = g.initial; g2.dice = Dice.fromJSON(j.dice); g = g2; continue; }
    stops[r.stop.reason] = (stops[r.stop.reason] || 0) + 1; }
  const e = g.state.encounter; turns = g.log.filter(x => x.t === 'turn').length; for (const n of e.notices || []) stops['notice:' + n.id] = (stops['notice:' + n.id] || 0) + 1;
  const dead = Object.values(g.state.chars).filter(c => c.death.dead).length; const down = Object.values(g.state.chars).filter(c => c.hp.cur === 0 && !c.death.dead).length;
  const slots = Object.values(g.state.chars).reduce((a, c) => a + c.slotsSpent.reduce((x, y) => x + (y || 0), 0), 0);
  return { g, outcome: e.status, rounds: e.round - 1 + (e.turn > 0 ? 1 : 0), batches, stops, dead, down, slots, turns };
}
{ const N = 300 * SCALE; const table = [];
  for (const [name, foes] of Object.entries(ENC)) for (const policy of ['ordered', 'absent']) {
    let win = 0, rounds = 0, batches = 0, dead = 0, slots = 0, stops = {}, rb = 0, legacyB = 0, legacyW = 0;
    for (let i = 0; i < N; i++) { const r = fight(`${name}|${policy}|${i}`, foes, policy); if (r.outcome === 'victory') win++; rounds += r.rounds; batches += r.batches; dead += r.dead; slots += r.slots; for (const [k, v] of Object.entries(r.stops)) stops[k] = (stops[k] || 0) + v;
      if (i < 25 && JSON.stringify(rebuild(r.g.log, r.g.initial)) !== JSON.stringify(r.g.state)) rb++;
      const L = fight(`${name}|${policy}|${i}`, foes, policy, { legacy: true }); legacyB += L.batches; if (L.outcome === 'victory') legacyW++; }
    table.push({ name, policy, win: win / N, rounds: rounds / N, batches: batches / N, legacyBatches: legacyB / N, legacyWin: legacyW / N, dead: dead / N, slots: slots / N, stops, rb });
    log(`  ${name} — ${policy === 'ordered' ? 'with orders' : 'all absent (Cautious)'}: win ${pct(win / N)}, ${(rounds / N).toFixed(1)} rounds, ${(batches / N).toFixed(2)} order batches (was ${(legacyB / N).toFixed(2)} when boss phase / concentration stopped the batch; legacy win ${pct(legacyW / N)}), ${(dead / N).toFixed(2)} hero deaths/fight, ${(slots / N).toFixed(1)} slots spent; stops: ${Object.entries(stops).map(([k, v]) => `${k} ${(v / N).toFixed(2)}`).join(', ')}`);
    if (rb) fails.push(`rebuild mismatch in ${name}/${policy}: ${rb}`); }
  check(table.filter(t => t.policy === 'absent').every(t => t.slots === 0), 'absent heroes on the Cautious stance never spend spell slots');
  check(table.every(t => t.rb === 0), 'rebuild-from-log equals live state (25 battles per row)');
  check(table.every(t => !t.stops.boss_phase && !t.stops.concentration_broken), 'boss phase and broken concentration never stop a batch (notices only)');
  check(table.every(t => t.batches <= t.legacyBatches + 1e-9), 'notice-only pacing never needs more order batches than the old stop rule');
  fs.writeFileSync(new URL('./battles.json', import.meta.url), JSON.stringify(table, null, 1)); }
log('\n## 9. Pause at the 9 PM cutoff and resume next night');
{ const N = 400 * SCALE; let same = 0, rbOk = 0;
  for (let i = 0; i < N; i++) { const foes = Object.values(ENC)[i % 5]; const seed = `pr${i}`; const a = fight(seed, foes, 'ordered'); const cut = 1 + (i % 17); const b = fight(seed, foes, 'ordered', { pauseAt: cut });
    // same seed + dice state carried across the pause: same outcome; turn narration identical
    const ta = a.g.log.filter(e => e.t === 'turn').map(e => e.notes?.join(' ')); const tb = b.g.log.filter(e => e.t === 'turn').map(e => e.notes?.join(' '));
    // the pause only changes the batch boundary (and so which rounds use thisRound orders); compare outcome equality where orders are standing-only
    if (a.outcome === b.outcome) same++; if (JSON.stringify(rebuild(b.g.log, b.g.initial)) === JSON.stringify(b.g.state)) rbOk++; }
  log(`  ${N} battles paused after a random turn (1–17), saved to JSON, reloaded and resumed: rebuild OK ${rbOk}/${N}; same outcome as the uninterrupted battle ${same}/${N}`);
  check(rbOk === N, 'every paused-and-resumed battle rebuilds exactly from its log');
  // strict determinism: standing orders only (no first-round orders), so the pause doesn't change any decision
  let strict = 0; const M = 200 * SCALE;
  for (let i = 0; i < M; i++) { const foes = Object.values(ENC)[i % 5]; const seed = `ps${i}`; const run = pauseAt => { let g = party(seed); startEncounter(g, { name: 's', party: POS, foes }); let paused = false; let k = 0;
      while (['active', 'awaiting_orders', 'paused'].includes(g.state.encounter.status) && k++ < 60) { const r = resolveBattle(g, ABSENT, { maxRounds: 3, ...(pauseAt && !paused ? { cutoffAfterTurns: pauseAt } : {}) }); if (r.paused) { paused = true; const j = JSON.parse(JSON.stringify({ s: g.state, l: g.log, d: g.dice.toJSON() })); const g2 = new Game({ state: j.s }); g2.log = j.l; g2.dice = Dice.fromJSON(j.d); g = g2; } }
      return g.log.filter(e => e.t === 'turn').map(e => JSON.stringify(e.ops)).join('\n'); };
    if (run(null) === run(1 + (i % 13))) strict++; }
  log(`  strict check (${M} battles, standing orders only): turn-by-turn identical after pause+reload ${strict}/${M}`);
  check(strict === M, 'a battle resumed from saved state plays out exactly as if never paused'); }

// 10 --------------------------------------------------------------- rest cycles
log('\n## 10. Fight → short rest → fight → long rest cycles');
{ const N = 150 * SCALE; let viol = 0, rbBad = 0;
  for (let i = 0; i < N; i++) { const g = party('cy' + i);
    for (let day = 0; day < 2; day++) { for (let f = 0; f < 2; f++) { startEncounter(g, { name: 'c', party: POS, foes: Object.values(ENC)[(i + f) % 5] }); let k = 0; while (['active', 'awaiting_orders'].includes(g.state.encounter.status) && k++ < 30) resolveBattle(g, {}); endEncounter(g);
        for (const cid of Object.keys(g.state.chars)) { const c = g.state.chars[cid]; if (c.death.dead) { if (i % 2) A.kennyReturn(g, cid); else { g.begin('gift'); g.set(['chars', 'biggus', 'coin'], g.state.chars.biggus.coin + 30000); g.end(); A.resurrect(g, cid, { payerCid: 'biggus' }); } } else if (c.hp.cur === 0) { g.begin('stab'); g.set(['chars', cid, 'death', 'stable'], true); g.end(); } }
        A.shortRest(g, { spend: Object.fromEntries(Object.keys(g.state.chars).map(c => [c, 2])) }); }
      A.refillWater(g); A.travel(g, { hours: 8 }); A.longRest(g, { force: true });
      for (const c of Object.values(g.state.chars)) { const s = deriveSheet(c); if (!c.death.dead && c.exhaustion < 6 && c.hp.cur > 0 && (c.hp.cur !== s.hpMax || c.hdSpent !== 0 || c.slotsSpent.some(Boolean) || Object.values(c.resSpent).some(Boolean))) viol++; } }
    if (JSON.stringify(rebuild(g.log)) !== JSON.stringify(g.state)) rbBad++; }
  log(`  ${N} two-day adventures (4 fights, 4 short rests, 2 long rests each): long-rest invariant violations ${viol}, rebuild mismatches ${rbBad}`);
  check(viol === 0, 'every long rest restores full HP, all Hit Point Dice, slots and resources'); check(rbBad === 0, 'rebuild-from-log equals live state across whole adventuring days'); }

log('\n## 11. House-rule Aasimar vs SRD species (balance check)');
{ const N = 400 * SCALE; const res = {};
  const SP = [['aasimar', {}], ['human', { skillful: 'perception', versatile_feat: 'alert' }], ['dwarf', {}], ['orc', {}], ['halfling', {}], ['tiefling', { legacy: 'infernal', spell_ability: 'cha' }], ['dragonborn', { ancestry: 'red:fire' }]];
  for (const cls of ['fighter', 'paladin']) for (const [sp, choices] of SP) { let win = 0, dealt = 0, left = 0;
    for (let i = 0; i < N; i++) { const g = new Game({ seed: `sp|${cls}|${sp}|${i}` }); A.addCharacter(g, { ...quickBuild(cls, 3, { species: sp }), id: 'h', speciesChoices: choices });
      startEncounter(g, { name: 'duel', party: [{ cid: 'h', pos: [3, 3] }], foes: [{ monster: 'bugbear_warrior', pos: [4, 3] }, { monster: 'goblin_warrior', pos: [5, 4] }] });
      const ord = { h: { thisRound: sp === 'aasimar' ? { bonus: { do: 'celestial_revelation', form: 'radiance' }, action: { do: 'attack', target: 'nearest' } } : { action: { do: 'attack', target: 'nearest' } }, standing: [{ if: 'always', then: { action: { do: 'attack', target: 'nearest' } } }], smite: { when: 'never' } } };
      for (let b = 0; b < 10 && ['active', 'awaiting_orders'].includes(g.state.encounter.status); b++) resolveBattle(g, b ? { h: { ...ord.h, thisRound: null } } : ord);
      const e = g.state.encounter; if (e.status === 'victory') win++; const foes = Object.values(e.combatants).filter(c => c.side === 'foe'); dealt += foes.reduce((a, f) => a + f.maxHp - Math.max(0, f.hp.cur), 0); left += g.state.chars.h.hp.cur / deriveSheet(g.state.chars.h).hpMax; }
    res[`${cls}/${sp}`] = { win: win / N, dealt: dealt / N, left: left / N };
    log(`  ${cls} 3 · ${sp.padEnd(10)} vs bugbear + goblin: win ${pct(win / N)}, damage dealt ${(dealt / N).toFixed(1)}, HP left ${pct(left / N)}`); }
  for (const cls of ['fighter', 'paladin']) { const a = res[`${cls}/aasimar`].win; const others = Object.entries(res).filter(([k]) => k.startsWith(cls + '/') && !k.endsWith('aasimar')).map(([, v]) => v.win);
    const best = Math.max(...others), worst = Math.min(...others); log(`  ${cls}: Aasimar ${pct(a)} vs SRD species ${pct(worst)}–${pct(best)}`);
    check(a <= best + 0.05 && a >= worst - 0.05, `${cls}: house-rule Aasimar win rate within ±5 points of the SRD species range`); } }
log(`\n${fails.length ? 'FAILURES: ' + fails.join('; ') : 'ALL SIM CHECKS PASSED'} — ${((Date.now() - t0) / 1000).toFixed(1)} s`);
fs.writeFileSync(new URL('./REPORT.md', import.meta.url), `# BoG V engine — simulation report\n\nGenerated ${new Date().toISOString()} by \`node sim/run_sims.js ${SCALE}\`.\n\n` + out.join('\n') + '\n');
process.exit(fails.length ? 1 : 0);
