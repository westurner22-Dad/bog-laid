// BoG V · Phase 4 · gold economy sim, levels 3→5. Uses the engine's own treasure tables (src/loot.js), SRD 5.2.1
// XP budgets per character (Low/Moderate/High: L3 150/225/400, L4 250/375/500, L5 500/750/1,100), SRD monster XP and
// CR, SRD prices (src/shop.js) and the real level-3 party's starting coin. Writes sim/economy.json; ECONOMY.md
// reports it. Run: node sim/economy.mjs [runs] [seed]
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { Dice } from '../src/dice.js'; import * as L from '../src/loot.js'; import { MONSTERS } from '../src/monsters.js';
import { itemDef, sellValue } from '../src/rules/items.js'; import * as SH from '../src/shop.js';
import * as F from '../src/forge.js'; import { Game, actions as A } from '../src/index.js'; import { partyDrafts } from '../test/fixtures.js';
const HERE = path.dirname(fileURLToPath(import.meta.url)); const RUNS = +(process.argv[2] || 400); const SEED = process.argv[3] || 'bog5-economy';
const BUDGET = { 3: [150, 225, 400], 4: [250, 375, 500], 5: [500, 750, 1100] }; const NEXT = { 3: 2700, 4: 6500 };
const MIX = [[0.3, 0], [0.8, 1], [1, 2]];  // 30% low, 50% moderate, 20% high
const ENC_PER_ADVENTURE = 5;              // one hoard per adventure (the boss's strongbox / vault / payout)
const SIDE_QUESTS = [{ at: 3, coinEach: 5000, hoard: '0-4', items: [{ id: 'cloak_of_protection' }] }, { at: 3, coinEach: 7500, items: [{ id: 'sending_stones' }] }]; // content/sidequests.js
// the party's starting coin after Forge purchases (the real simulated heroes)
const g0 = new Game({}); for (const h of partyDrafts()) A.addCharacter(g0, F.toSpec(h.draft)); const START = Object.values(g0.state.chars).map(c => c.coin);
const cr = m => typeof m.cr === 'number' ? m.cr : String(m.cr).includes('/') ? 1 / +String(m.cr).split('/')[1] : +m.cr;
const POOL = Object.values(MONSTERS).filter(m => m.xp > 0);
// upkeep per encounter for the party (cp): potions drunk, ammo, rations, torches; Revivify diamond reserve at L5
const UPKEEP = { potionChance: 0.35, potion: 5000, ammo: 60, rations: 100, torches: 4 };
const WISH = [['Half plate (fighter)', 75000], ['Cloak of Protection', 40000], ['+1 weapon', 41500], ['2 × Potion of Greater Healing', 40000], ['Diamond for Revivify (300 GP)', 30000], ['Bag of Holding', 40000]];
function pickFoes(dice, budget, level) {
  const maxCr = level <= 3 ? 2 : level === 4 ? 3 : 4; const out = []; let left = budget; let guard = 0;
  while (left >= 25 && guard++ < 40) { const humanoid = dice.roll('1d100').total <= 65;
    const opts = POOL.filter(m => cr(m) <= maxCr && m.xp <= left && (humanoid ? /^(Humanoid|Undead|Fiend|Giant|Monstrosity)/i.test(m.type) : /^(Beast|Ooze|Plant|Elemental|Construct)/i.test(m.type)));
    if (!opts.length) break; const m = opts[dice.roll(`1d${opts.length}`).total - 1]; out.push(m); left -= m.xp; if (out.length >= 8) break; }
  return out;
}
function run(i) {
  const dice = new Dice(`${SEED}-${i}`); const g = { roll: (e) => dice.roll(e) };
  const coin = [...START]; const xp = [900, 900, 900, 900]; let level = 3; const src = { purse: 0, hoard: 0, valuables: 0, sales: 0, quests: 0 }; const spent = { upkeep: 0 };
  const snaps = {}; let enc = 0, encAt = { 3: 0, 4: 0 }, items = []; let questsDone = 0;
  const add = (cp, k) => { const each = Math.floor(cp / 4); for (let j = 0; j < 4; j++) coin[j] += each; src[k] += each * 4; };
  const takeItems = list => { for (const it of list) { const d = itemDef(it); if (d.kind === 'valuable') { add(d.cost, 'valuables'); continue; }
    // the party keeps ~2/3 of usable magic and sells the rest (half price, after identifying it on a short rest)
    if (dice.roll('1d3').total === 1) add(sellValue({ ...it, unid: false }) || 0, 'sales'); else items.push(d.name); } };
  while (level < 5) {
    // side quests at level 3 (optional; most tables take them)
    if (level === 3 && questsDone < SIDE_QUESTS.length && enc >= 2 + questsDone * 2) { const q = SIDE_QUESTS[questsDone++]; for (let j = 0; j < 4; j++) { coin[j] += q.coinEach; xp[j] += 150; } src.quests += q.coinEach * 4;
      if (q.hoard) { const h = L.rollHoard(g, q.hoard); add(h.coin, 'hoard'); takeItems(h.items); } takeItems(q.items || []); }
    const r = dice.roll('1d100').total / 100; const tier = MIX.find(([p]) => r <= p)[1]; const budget = BUDGET[level][tier] * 4;
    const foes = pickFoes(dice, budget, level); const xpEach = Math.floor(foes.reduce((a, m) => a + m.xp, 0) / 4) + 20; // + story-scene milestones
    for (let j = 0; j < 4; j++) xp[j] += xpEach; enc++; encAt[level]++;
    for (const m of foes) { const p = L.rollIndividual(g, m.cr, m.type); add(p.coin, 'purse'); takeItems(p.items); }
    if (enc % ENC_PER_ADVENTURE === 0) { const h = L.rollHoard(g, '0-4'); add(h.coin, 'hoard'); takeItems(h.items); }
    const up = (dice.roll('1d100').total <= UPKEEP.potionChance * 100 ? UPKEEP.potion : 0) + UPKEEP.ammo + UPKEEP.rations + UPKEEP.torches; for (let j = 0; j < 4; j++) coin[j] -= up / 4; spent.upkeep += up;
    if (xp[0] >= NEXT[level]) { snaps[level + 1] = { coin: [...coin], items: [...items], enc }; level++; }
  }
  return { snaps, src, spent, encAt, start: START };
}
const res = Array.from({ length: RUNS }, (_, i) => run(i));
const q = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const gp = cp => Math.round(cp / 100);
const report = { runs: RUNS, seed: SEED, startCoinGp: START.map(gp), tables: { individual: L.TABLES.individual, hoard0_4: L.TABLES.hoard['0-4'] }, levels: {} };
for (const lv of [4, 5]) {
  const all = res.flatMap(r => r.snaps[lv].coin); const enc = res.map(r => r.snaps[lv].enc);
  const afford = WISH.map(([name, cost]) => [name, gp(cost), Math.round(100 * all.filter(c => c >= cost).length / all.length)]);
  const nAff = all.map(c => { let left = c, n = 0; for (const [, cost] of [...WISH].sort((a, b) => a[1] - b[1])) if (left >= cost) { left -= cost; n++; } return n; });
  const itemsFound = res.map(r => r.snaps[lv].items.length);
  report.levels[lv] = { encounters: { median: q(enc, 0.5) }, gpPerHero: { p10: gp(q(all, 0.1)), median: gp(q(all, 0.5)), p90: gp(q(all, 0.9)) }, affordPct: afford,
    wishlistItemsAffordable: { median: q(nAff, 0.5), p90: q(nAff, 0.9), allSix: Math.round(100 * nAff.filter(n => n >= WISH.length).length / nAff.length) }, magicItemsKeptByParty: { median: q(itemsFound, 0.5) } };
}
const tot = res.reduce((a, r) => { for (const k in r.src) a[k] = (a[k] || 0) + r.src[k]; return a; }, {}); const sum = Object.values(tot).reduce((a, b) => a + b, 0);
report.incomeShare = Object.fromEntries(Object.entries(tot).map(([k, v]) => [k, Math.round(100 * v / sum) + '%']));
report.upkeepGpPerHeroToL5 = gp(res.reduce((a, r) => a + r.spent.upkeep, 0) / res.length / 4);
fs.writeFileSync(path.join(HERE, 'economy.json'), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report.levels, null, 1)); console.log('income share', report.incomeShare, 'upkeep/hero to L5', report.upkeepGpPerHeroToL5, 'gp; start', report.startCoinGp);
