# BoG V · Gold economy, levels 3–5 (Phase 4)

`node sim/economy.mjs 400` · 400 seeded campaigns · results in `sim/economy.json`.

## What the sim uses
- **Treasure tables**: the engine's own (`src/loot.js`). SRD 5.2.1 has no treasure-by-CR tables, so these are BoG's,
  built only from SRD pieces: SRD magic items and rarities, SRD values (Common 100, Uncommon 400, Rare 4,000 GP;
  consumables at half; Spell Scrolls by level), and the SRD rule that gems and art sell at full value.
  - Purse per foe: CR ≤ 1/4 3d6 sp · CR ≤ 1 2d6 gp · CR ≤ 4 4d6 gp (10% chance of a 10 GP gem from CR 1 up).
    Beasts, oozes, plants, elementals and constructs carry no coin.
  - Hoard, band 0–4 (one per adventure, ~5 fights): 3d6 × 25 gp, 1d4 gems/art, 1d2 magic items
    (d100: 1–60 common, 61–94 uncommon, 95–100 rare). Magic arrives unidentified.
- **XP**: SRD 5.2.1 XP budget per character: L3 150/225/400, L4 250/375/500 (Low/Moderate/High); mix 30/50/20;
  foes are SRD monsters (CR ≤ level − 1, 65% humanoid-type that carry purses) spent against that budget; +20 XP a fight
  for story moves. Level 4 at 2,700 XP, level 5 at 6,500 (SRD).
- **Side quests** (content/sidequests.js), both taken at level 3: 50 + 75 gp each, a 0–4 hoard, the Cloak and Sending Stones.
- **Selling**: the party keeps about 2 of 3 magic items and sells the rest at half (after identifying them).
- **Upkeep**: a potion drunk in 35% of fights, ammo, rations, torches.
- **Start**: 75 / 75 / 75 / 75 gp. Phase 5 note 6 (Wes, Nov 13 2026): King Elon's stipend tops every hero up to exactly
  75 gp after Forge gear (`STIPEND_CP` in `src/forge.js`; a purse already above 75 gp is left alone). Before the stipend the
  real level-3 party had 15 / 18 / 13 / 24 gp, so the party starts about 230 gp richer.

## Results (gold per hero if they buy nothing big)
| | fights to reach it | p10 | median | p90 |
|---|---|---|---|---|
| Level 4 | 7 | 357 gp | 424 gp | 518 gp |
| Level 5 | 18 | 566 gp | 661 gp | 915 gp |

Income share: hoards 38%, purses 18%, quests 17%, selling found items 17%, gems and art 10%. Upkeep to level 5 ≈ 86 gp a hero.
The party also keeps a median of 3 magic items by level 4 and 5 by level 5 (most of them potions and scrolls).

## Does gold force choices?
The wishlist: Half plate 750 · Cloak of Protection 400 · +1 weapon 415 · 2 Potions of Greater Healing 400 ·
Revivify diamond 300 · Bag of Holding 400.

| Can afford (share of heroes) | Half plate | Cloak | +1 weapon | 2 Greater Healing | Diamond 300 | Bag of Holding |
|---|---|---|---|---|---|---|
| at level 4 | 4% | 68% | 56% | 68% | 100% | 68% |
| at level 5 | 21% | 100% | 100% | 100% | 100% | 100% |

Buying the cheapest first, the median hero can afford **one** wishlist item at level 4 and at level 5 (two at the 90th
percentile at level 5; with the 75 gp start, about two in three heroes can buy the cloak *or* the potions at level 4 instead of one in three), and **no one** can afford all six. Each level-up is "the cloak *or* the +1 sword *or* potions and the
Revivify diamond", and plate stays a real goal. That is the target, so the tables ship as they are.

## Knobs (if Wes wants it richer or leaner)
- Hoards per adventure (the biggest lever, 38% of income): 1 → 2 roughly adds +40% gold.
- Purse dice for CR ≤ 4 (`4d6` gp).
- The guild discount (10%, the spy quest's reward) and Bucky's stock limits.
