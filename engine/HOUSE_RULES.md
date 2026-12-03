# BoG V house rules

These are the only rules in BoG V that are **not** from SRD 5.2.1. Each one was approved by Wes and is labeled `houseRule: true` in the engine.

## Aasimar (species) · approved by Wes on Nov 10, 2026
*Our own wording and numbers. Aasimar is not in SRD 5.2.1, so nothing here is copied from a non-SRD book.*

Aasimar are mortals with a spark of the heavens in them. In BoG V they are souls that came back brighter than they left.

**Creature type:** Humanoid · **Size:** Medium or Small (your choice) · **Speed:** 30 ft

| Trait | What it does | Engine |
|---|---|---|
| **Darkvision** | You see in dim light within 60 ft as if it were bright light, and in darkness as if it were dim light (shades of gray). | sheet |
| **Celestial Resistance** | You have Resistance to Radiant and Necrotic damage. | automated |
| **Healing Hands** | Magic action: touch a creature and roll a number of d4s equal to your Proficiency Bonus. The creature regains that many Hit Points. Once per Long Rest. | automated (in and out of battle) |
| **Light Bearer** | You know the *Light* cantrip. Charisma is your spellcasting ability for it. | automated (known, castable) |
| **Celestial Revelation** (level 3+) | Bonus action: for 1 minute (10 rounds) your celestial nature shows. Pick a form each time you use it. **Heavenly Wings:** you gain a Fly Speed equal to your Speed. **Inner Radiance:** you shed Bright Light in a 10-ft radius and Dim Light for another 10 ft. **Necrotic Shroud:** your eyes turn to pools of shadow. Each enemy within 10 ft must make a Wisdom save (DC 8 + your CHA modifier + PB) or be Frightened of you until the start of your next turn. **All forms:** once on each of your turns, when you hit with an attack roll, the target takes extra damage equal to your PB (Radiant, or Necrotic for the Shroud). Once per Long Rest. | automated (wings' flight is tracked by the GM; the damage rider applies to attack rolls only) |

**Balance pass (sim §11 in `sim/REPORT.md`).** In the first draft, Inner Radiance also burned every enemy within 10 ft at the end of each of your turns. A level-3 Aasimar paladin then won 83.8% of a bugbear + goblin duel, more than 5 points above the best SRD species (Orc, 78.5%). The aura was cut. Now:

| Level 3, vs bugbear + goblin (400 duels each) | Aasimar | SRD species range |
|---|---|---|
| Fighter | 58.0% | 51.5% (Dragonborn) – 70.5% (Orc) |
| Paladin | 70.8% | 60.0% (Tiefling) – 78.5% (Orc) |

**Caveat:** the duel spends Celestial Revelation in a single fight, which is the best case for a once-per-day power. The Dragonborn breath weapon and the Tiefling and Goliath powers are not used by orders in that sim, so their numbers are understated. Over an adventuring day Aasimar sits mid-pack.

**Comparable SRD budgets:**
- Tiefling: Darkvision, one resistance, a cantrip plus two spells.
- Dragonborn: Darkvision, one resistance, a breath weapon per PB, flight at level 5.

Aasimar trades the spells for a second resistance, one heal, and one strong minute per day.

**Not in BoG V:** the name, art and flavor of any non-SRD book version. The engine only knows the traits above.

## Post-Dylan-fight list (Wes, Nov 19 2026; from Night 20 on)

Gate: `RULES_V2_NIGHT = 20` in `src/combat.js`. Battles that start on Night 20 or later (and spells cast from Night 20 on) use these rules. Nights 1-19 were played on the old rules; their logs replay from recorded ops, so nothing about them changes.

| # | Rule | Engine |
|---|---|---|
| 3 | **10-ft squares.** A 30 ft speed moves 3 squares. Speeds round to whole squares (halves round up: 25 ft = 3, 5 ft = 1); difficult terrain costs 2 squares' worth. Touching squares count as 5 ft, so melee reach and every "within 5 ft" rule work as before; beyond that each square is 10 ft (a 30 ft range reaches 3 squares, 120 ft reaches 12). | `squareFt`, `D()`, `moveToward` |
| 4 | **Enemy AC by difficulty:** Easy 8, Medium 10, Hard 13. Each attack bonus drops by the same amount the AC dropped, but never below +0 (Wes, Nov 19 2026 8:55 PM PT: "Instead of going to -3, have them go to +0"); a bonus already at +0 or lower stays as it is, and bonuses are never raised when the AC goes up. Example: guard AC 16 → 10, +3 → +0; animated armor (boss) AC 18 → 13, +4 → +0. A foe in scene content can carry `tier: 'Easy' \| 'Medium' \| 'Hard'`; untagged bosses are Hard and everyone else is Medium. | `flattenFoe`, `ENEMY_AC` |
| 5 | **True Strike** (SRD 5.2.1): one attack with a weapon you are proficient with, using your spellcasting modifier for the attack and damage rolls instead of STR/DEX. Damage is Radiant (or the weapon's type if the target resists Radiant); +1d6 / 2d6 / 3d6 Radiant at levels 5 / 11 / 17. | `castSpell` case `true_strike` |
| 6 | **Heat Metal:** the creature touching the object always takes the fire damage. Its CON save only decides whether it drops the object: on a failure it drops it and can't be burned again; on a success it keeps hold and has Disadvantage on attack rolls until the start of the caster's next turn. A creature that *is* the metal (animated armor, animated flying sword, iron golem, shield guardian, or any foe marked `metal: true` in scene content) can't drop itself: a failed save never ends the effect, it always has the Disadvantage, and it keeps burning each turn while the caster keeps it going (Wes agreed, Nov 19 2026 8:55 PM PT). While concentrating, the caster burns it again with a bonus action each turn (the "keep it going" order). **Magic Missile:** darts never go to a fallen target; leftover darts fly to the nearest foe still up within range, or stay unfired. | `heatMetalBurn`, `isMetalBody`, `METAL_FOES`, `keepConcentration`, case `auto_hit` |
| 7 | **Casting times** show on each spell in the battle orders. A spell with a 1-minute casting time takes 10 rounds: the caster keeps casting each round (the default order) until it goes off; picking another action, or losing concentration, loses the spell with no slot spent (2024 rule). Longer casting times can't be used in a fight. Concentration spells show "Keep it going / Let it end". | `startLongCast`, `longCastTurn`, `castRounds` |
| 8 | **Poison Spray is a Constitution save** (house rule, replacing the Dylan-fight-only override): 1d12 poison (cantrip scaling) on a failed save vs the caster's spell save DC, nothing on a success, no attack roll and so no disadvantage. Range stays 30 ft. SRD 5.2.1 prints it as a ranged spell attack; Wes ruled the save. | `spellModelForCast` |
| 9 | **Margin-of-success damage** (Wes, Dec 1 2026; Night 67 on, `MARGIN_DAMAGE_NIGHT`). Both sides. On an attack hit, margin = attack total - AC; on a failed damaging save, margin = DC - save total. Margin 4 or less: -2 damage (never below 1). 5 to 9: no change. 10 or more: +2 damage (stacks on a crit). A natural-20 auto-hit that did not beat the AC counts as margin 5 (never glancing). Half damage on a successful save is unchanged. Heat Metal and Searing Smite burns are not save-gated damage, so they are unchanged. The combat line ends with `[glancing|solid|heavy, margin N: +/-2 damage]`. | engine |
| 10 | **Enemy AC by hit rate** (Wes, Dec 1 2026; battles started on Night 67 on, `ENEMY_AC_V3`). For a +5 attacker the hit rate is (26 - AC) / 20: Easy / side-board fights 70% = AC 12, main-quest fights 65% = AC 13, boss fights 60% = AC 14. A foe can carry `acAdj` (-1, 0, +1) to vary by type (a side-board crowd runs AC 11 to 12). Attack bonuses still drop by whatever the AC fell from the template, never below +0. Battles started on Nights 20 to 66 keep rule 4. | engine |
| 11 | **Quest-completion XP** (Wes, Dec 1 2026; Night 67 on, `QUEST_XP_NIGHT`). Finishing a guild-board battle job pays +100 XP to each hero (`GUILD_QUEST_XP`) on top of the monster XP (+50% guild bonus), the bounty and the two board-table rolls. Content tags the effect `fromNight: 67`, so earlier nights (False Hold-Marks included) are untouched. Main quests and character quests will pay +250 to +400 XP each, set in their own adventure Pages. The short one-night board notices keep their 25 XP skill-check reward. | engine |
