# BoG V engine — simulation report

Generated 2026-11-11T16:54:52.763Z by `node sim/run_sims.js 1`.

## 1. +X weapons (fighter 5, longsword, vs AC 15 dummy)
  +0: to-hit +7, hit 65.4% (expected 65.0%), dmg/attack 8.00, dmg/hit 12.23
  +1: to-hit +8, hit 70.5% (expected 70.0%), dmg/attack 9.23, dmg/hit 13.09
  +2: to-hit +9, hit 75.1% (expected 75.0%), dmg/attack 10.58, dmg/hit 14.08
  +3: to-hit +10, hit 79.9% (expected 80.0%), dmg/attack 12.00, dmg/hit 15.01
  PASS hit rates match (21 − (AC − bonus)) / 20 (within 3.5 standard errors)
  PASS each +1 adds exactly +1 damage per hit (damage per hit minus X: 12.23, 12.09, 12.08, 12.01)
  PASS damage per attack strictly increases with +X

## 2. Armor Class (ogre +6 vs heroes with different armor)
  no armor: AC 11, hit 80.1% (expected 80.0%)
  leather: AC 12, hit 74.6% (expected 75.0%)
  chain mail: AC 16, hit 55.0% (expected 55.0%)
  chain + shield: AC 18, hit 45.1% (expected 45.0%)
  plate +1 + shield +1: AC 22, hit 25.0% (expected 25.0%)
  plate + shield + ring/cloak (attuned): AC 22, hit 25.5% (expected 25.0%)
  PASS monster hit rate falls by 5 points per AC point, every armor source

## 3. Resistances / vulnerability / immunity (10 000 fire bolts each)
  normal (ogre): 10.96 avg damage per 2d10 (11.0 raw)
  immune fire (young red dragon): 0.00 avg damage per 2d10 (11.0 raw)
  dwarf vs poison (resist): 5.25 avg damage per 2d10 (11.0 raw)
  skeleton vs bludgeoning (vulnerable): 22.02 avg damage per 2d10 (11.0 raw)
  PASS normal target takes full 2d10 (11.0)
  PASS immunity takes 0
  PASS resistance halves, rounded down (2d10 → 5.25)
  PASS vulnerability doubles (22.0)

## 4. Potions of Healing
  potion_of_healing: avg heal 7.03 (expected 7)
  PASS potion_of_healing heals 7 on average and is consumed
  potion_of_healing_greater: avg heal 13.95 (expected 14)
  PASS potion_of_healing_greater heals 14 on average and is consumed
  potion_of_healing_superior: avg heal 28.02 (expected 28)
  PASS potion_of_healing_superior heals 28 on average and is consumed
  potion_of_healing_supreme: avg heal 45.04 (expected 45)
  PASS potion_of_healing_supreme heals 45 on average and is consumed

## 5. Supplies: 30-day journeys
  full supplies (rations each day, water refilled daily, 2 skins): died 0.0%, avg final Exhaustion 0.00, first Exhaustion on day —
  PASS fully supplied heroes never gain Exhaustion
  one waterskin, refilled daily (half a gallon/day): died 0.0%, avg final Exhaustion 0.00, first Exhaustion on day —
  PASS half a gallon a day avoids Dehydration (but never clears it) — SRD
  food runs out on day 10, water ok: died 100.0%, avg final Exhaustion 6.00, first Exhaustion on day 12.8
  PASS starvation kills within 30 days (CON saves days 11–14, then +1 a day from day 15)
  water only every 3rd day: died 100.0%, avg final Exhaustion 6.00, first Exhaustion on day 2.0
  PASS irregular water causes Dehydration
  torches: 7.5 h of light used 8 torches (expected 8), 0.5 h left on the lit one
  PASS torches burn exactly 1 hour each

## 6. Concentration (Cumbeard, CON save +1, no Bless)
  4 damage → DC 10: kept 59.5% (expected 60.0%)
  12 damage → DC 10: kept 60.2% (expected 60.0%)
  20 damage → DC 10: kept 59.8% (expected 60.0%)
  22 damage → DC 11: kept 55.3% (expected 55.0%)
  30 damage → DC 15: kept 35.0% (expected 35.0%)
  60 damage → DC 30: kept 0.0% (expected 0.0%)
  PASS concentration retention matches DC = max(10, ½ damage), capped at 30

## 7. Death saves (dying hero left alone)
  stable 40.7% (exact 41.4%), dead 41.3% (exact 40.5%), back up on a 20 18.0% (exact 18.1%)
  PASS death save outcomes match the exact probabilities

## 8. Battles (four level-3 heroes, SRD monsters)
  Goblin ambush (4 goblins + bugbear) — with orders: win 100.0%, 4.8 rounds, 2.33 order batches (was 3.13 when boss phase / concentration stopped the batch; legacy win 100.0%), 0.05 hero deaths/fight, 2.1 slots spent; stops: round_limit 0.80, ally_down 0.43, victory 1.00, notice:boss_phase 0.99, notice:concentration_broken 0.37, order_impossible 0.10
  Goblin ambush (4 goblins + bugbear) — all absent (Cautious): win 99.7%, 8.8 rounds, 3.88 order batches (was 4.52 when boss phase / concentration stopped the batch; legacy win 99.7%), 0.33 hero deaths/fight, 0.0 slots spent; stops: round_limit 1.57, ally_down 1.31, victory 1.00, notice:boss_phase 0.98, defeat 0.00
  Ogre — with orders: win 100.0%, 2.4 rounds, 1.07 order batches (was 2.10 when boss phase / concentration stopped the batch; legacy win 100.0%), 0.00 hero deaths/fight, 2.0 slots spent; stops: victory 1.00, notice:boss_phase 0.99, notice:concentration_broken 0.08, ally_down 0.06, round_limit 0.01
  Ogre — all absent (Cautious): win 100.0%, 4.5 rounds, 2.11 order batches (was 2.56 when boss phase / concentration stopped the batch; legacy win 100.0%), 0.03 hero deaths/fight, 0.0 slots spent; stops: victory 1.00, notice:boss_phase 1.00, ally_down 0.51, round_limit 0.60
  Owlbear — with orders: win 99.7%, 2.6 rounds, 1.57 order batches (was 2.61 when boss phase / concentration stopped the batch; legacy win 99.7%), 0.02 hero deaths/fight, 1.9 slots spent; stops: victory 1.00, notice:boss_phase 0.99, ally_down 0.55, notice:concentration_broken 0.24, defeat 0.00, round_limit 0.02
  Owlbear — all absent (Cautious): win 99.0%, 5.0 rounds, 2.80 order batches (was 3.56 when boss phase / concentration stopped the batch; legacy win 99.0%), 0.17 hero deaths/fight, 0.0 slots spent; stops: victory 0.99, notice:boss_phase 1.00, ally_down 1.47, round_limit 0.33, defeat 0.01
  Crypt (2 ghouls + 3 skeletons) — with orders: win 95.7%, 5.3 rounds, 2.98 order batches (was 3.17 when boss phase / concentration stopped the batch; legacy win 96.7%), 0.25 hero deaths/fight, 2.2 slots spent; stops: ally_down 1.30, victory 0.96, notice:concentration_broken 0.54, round_limit 0.54, defeat 0.04, order_impossible 0.14
  Crypt (2 ghouls + 3 skeletons) — all absent (Cautious): win 87.7%, 8.8 rounds, 4.61 order batches (was 4.61 when boss phase / concentration stopped the batch; legacy win 87.7%), 0.64 hero deaths/fight, 0.0 slots spent; stops: round_limit 1.32, ally_down 2.29, victory 0.88, defeat 0.12
  Bandits (captain + 5) — with orders: win 96.3%, 6.5 rounds, 3.50 order batches (was 4.67 when boss phase / concentration stopped the batch; legacy win 95.3%), 0.20 hero deaths/fight, 2.5 slots spent; stops: ally_down 1.32, victory 0.96, notice:boss_phase 1.00, notice:concentration_broken 0.58, round_limit 0.83, order_impossible 0.35, defeat 0.04
  Bandits (captain + 5) — all absent (Cautious): win 95.0%, 11.8 rounds, 5.28 order batches (was 5.74 when boss phase / concentration stopped the batch; legacy win 95.0%), 0.56 hero deaths/fight, 0.0 slots spent; stops: ally_down 2.08, round_limit 2.20, victory 0.95, notice:boss_phase 0.98, defeat 0.05
  PASS absent heroes on the Cautious stance never spend spell slots
  PASS rebuild-from-log equals live state (25 battles per row)
  PASS boss phase and broken concentration never stop a batch (notices only)
  PASS notice-only pacing never needs more order batches than the old stop rule

## 9. Pause at the 9 PM cutoff and resume next night
  400 battles paused after a random turn (1–17), saved to JSON, reloaded and resumed: rebuild OK 400/400; same outcome as the uninterrupted battle 396/400
  PASS every paused-and-resumed battle rebuilds exactly from its log
  strict check (200 battles, standing orders only): turn-by-turn identical after pause+reload 200/200
  PASS a battle resumed from saved state plays out exactly as if never paused

## 10. Fight → short rest → fight → long rest cycles
  150 two-day adventures (4 fights, 4 short rests, 2 long rests each): long-rest invariant violations 0, rebuild mismatches 0
  PASS every long rest restores full HP, all Hit Point Dice, slots and resources
  PASS rebuild-from-log equals live state across whole adventuring days

## 11. House-rule Aasimar vs SRD species (balance check)
  fighter 3 · aasimar    vs bugbear + goblin: win 58.0%, damage dealt 34.6, HP left 24.5%
  fighter 3 · human      vs bugbear + goblin: win 54.3%, damage dealt 34.2, HP left 22.1%
  fighter 3 · dwarf      vs bugbear + goblin: win 60.3%, damage dealt 36.0, HP left 24.0%
  fighter 3 · orc        vs bugbear + goblin: win 70.5%, damage dealt 38.3, HP left 21.3%
  fighter 3 · halfling   vs bugbear + goblin: win 59.3%, damage dealt 35.1, HP left 26.0%
  fighter 3 · tiefling   vs bugbear + goblin: win 54.3%, damage dealt 33.7, HP left 21.1%
  fighter 3 · dragonborn vs bugbear + goblin: win 51.5%, damage dealt 33.0, HP left 22.0%
  paladin 3 · aasimar    vs bugbear + goblin: win 70.8%, damage dealt 35.8, HP left 37.5%
  paladin 3 · human      vs bugbear + goblin: win 62.7%, damage dealt 34.2, HP left 31.9%
  paladin 3 · dwarf      vs bugbear + goblin: win 69.5%, damage dealt 36.3, HP left 34.2%
  paladin 3 · orc        vs bugbear + goblin: win 78.5%, damage dealt 38.2, HP left 33.2%
  paladin 3 · halfling   vs bugbear + goblin: win 67.0%, damage dealt 35.4, HP left 36.0%
  paladin 3 · tiefling   vs bugbear + goblin: win 60.0%, damage dealt 32.9, HP left 29.9%
  paladin 3 · dragonborn vs bugbear + goblin: win 61.8%, damage dealt 33.3, HP left 32.2%
  fighter: Aasimar 58.0% vs SRD species 51.5%–70.5%
  PASS fighter: house-rule Aasimar win rate within ±5 points of the SRD species range
  paladin: Aasimar 70.8% vs SRD species 60.0%–78.5%
  PASS paladin: house-rule Aasimar win rate within ±5 points of the SRD species range

ALL SIM CHECKS PASSED — 78.3 s
