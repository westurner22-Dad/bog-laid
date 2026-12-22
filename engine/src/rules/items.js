// Item catalogue: SRD 5.2.1 weapons/armor/gear (parsed) + magic-item mechanics the engine applies.
// Values: SRD equipment table costs; magic items at SRD "Magic Item Rarities and Values" (consumables other than
// Spell Scrolls at half; Spell Scroll = 2x scribing cost). Costs are in copper pieces.
import SRD from '../../srd/data/srd.js';
export const RARITY_VALUE = { common: 10000, uncommon: 40000, rare: 400000, very_rare: 4000000, legendary: 20000000 };
export const SCROLL_VALUE = [3000, 5000, 20000, 30000, 200000, 300000, 2000000, 2500000, 3000000, 10000000]; // 2x scribe cost by level 0..9
const R = r => r.toLowerCase().replace(' ', '_');

const base = {};
for (const w of Object.values(SRD.weapons)) base[w.id] = { kind: 'weapon', ...w };
for (const a of Object.values(SRD.armor)) base[a.id] = { kind: a.category === 'shield' ? 'shield' : 'armor', ...a, armorType: a.category };
for (const g of Object.values(SRD.gear)) if (!base[g.id]) base[g.id] = { kind: 'gear', ...g };
// gear the engine treats specially
Object.assign(base, {
  rations: { ...base.rations, kind: 'supply', supply: 'food', perUnitDays: 1 },
  waterskin: { ...base.waterskin, kind: 'supply', supply: 'water', capacityPints: 4 },
  torch: { ...base.torch, kind: 'supply', supply: 'light', burnHours: 1 },
  arrows: { id: 'arrows', name: 'Arrow', kind: 'ammo', ammo: 'arrow', weight: 0.05, cost: 5 },
  bolts: { id: 'bolts', name: 'Bolt', kind: 'ammo', ammo: 'bolt', weight: 0.075, cost: 5 },
  sling_bullets: { id: 'sling_bullets', name: 'Sling Bullet', kind: 'ammo', ammo: 'bullet', weight: 0.075, cost: 0.2 },
  firearm_bullets: { id: 'firearm_bullets', name: 'Firearm Bullet', kind: 'ammo', ammo: 'firearm', weight: 0.2, cost: 30 },
  needles: { id: 'needles', name: 'Blowgun Needle', kind: 'ammo', ammo: 'needle', weight: 0.02, cost: 2 },
  potion_of_healing: { id: 'potion_of_healing', name: 'Potion of Healing', kind: 'consumable', weight: 0.5, cost: 5000, use: { heal: '2d4+2', action: 'bonus' }, rarity: 'common' },
  potion_of_healing_greater: { id: 'potion_of_healing_greater', name: 'Potion of Healing (greater)', kind: 'consumable', weight: 0.5, cost: RARITY_VALUE.uncommon / 2, use: { heal: '4d4+4', action: 'bonus' }, rarity: 'uncommon' },
  potion_of_healing_superior: { id: 'potion_of_healing_superior', name: 'Potion of Healing (superior)', kind: 'consumable', weight: 0.5, cost: RARITY_VALUE.rare / 2, use: { heal: '8d4+8', action: 'bonus' }, rarity: 'rare' },
  potion_of_healing_supreme: { id: 'potion_of_healing_supreme', name: 'Potion of Healing (supreme)', kind: 'consumable', weight: 0.5, cost: RARITY_VALUE.very_rare / 2, use: { heal: '10d4+20', action: 'bonus' }, rarity: 'very_rare' },
  healers_kit: { ...(base.healers_kit || { id: 'healers_kit', name: "Healer's Kit", weight: 3, cost: 500 }), kind: 'consumable', charges: 10, use: { stabilize: true, action: 'action' } },
  antitoxin: { ...(base.antitoxin || { id: 'antitoxin', name: 'Antitoxin', weight: 0, cost: 5000 }), kind: 'consumable', use: { effect: 'antitoxin', action: 'bonus' } },
  alchemists_fire: { ...(base.alchemists_fire || { id: 'alchemists_fire', name: "Alchemist's Fire", weight: 1, cost: 5000 }), kind: 'consumable', use: { throw: { save: 'dex', dcFrom: 'dex', dice: '1d4', type: 'fire', burning: true }, action: 'action' } },
  holy_water: { ...(base.holy_water || { id: 'holy_water', name: 'Holy Water', weight: 1, cost: 2500 }), kind: 'consumable', use: { throw: { save: 'dex', dcFrom: 'dex', dice: '2d8', type: 'radiant', only: ['Fiend', 'Undead'] }, action: 'action' } },
  holy_symbol: { id: 'holy_symbol', name: 'Holy Symbol', kind: 'focus', slot: 'neck', weight: 0, cost: 500 },
  arcane_focus: { id: 'arcane_focus', name: 'Arcane Focus (wand)', kind: 'focus', slot: 'main', weight: 1, cost: 1000 },
  // tools and kits named by SRD 5.2.1 starting equipment (Tools table costs/weights); no engine mechanics beyond carry weight
  thieves_tools: { id: 'thieves_tools', name: "Thieves' Tools", kind: 'tool', weight: 1, cost: 2500 },
  calligraphers_supplies: { id: 'calligraphers_supplies', name: "Calligrapher's Supplies", kind: 'tool', weight: 5, cost: 1000 },
  gaming_set: { id: 'gaming_set', name: 'Gaming Set (dice)', kind: 'tool', weight: 0, cost: 10 },
  herbalism_kit: { id: 'herbalism_kit', name: 'Herbalism Kit', kind: 'tool', weight: 3, cost: 500 },
  musical_instrument: { id: 'musical_instrument', name: 'Musical Instrument (lute)', kind: 'tool', weight: 2, cost: 3500 },
  artisans_tools: { id: 'artisans_tools', name: "Artisan's Tools (smith's)", kind: 'tool', weight: 8, cost: 2000 },
  spellbook: { id: 'spellbook', name: 'Spellbook', kind: 'gear', weight: 3, cost: 5000 },
  travelers_clothes: { ...(base.clothes_travelers || {}), id: 'travelers_clothes', name: "Traveler's Clothes", kind: 'gear' },
  // BoG V (Lock C5): a keepsake from the old life. Name is free text; no weight, no value, no mechanics.
  keepsake: { id: 'keepsake', name: 'Keepsake', kind: 'keepsake', weight: 0, cost: 0, noStats: true },
  diamond_300: { id: 'diamond_300', name: 'Diamond (300 GP)', kind: 'gear', weight: 0, cost: 30000 },
  diamond_500: { id: 'diamond_500', name: 'Diamond (500 GP)', kind: 'gear', weight: 0, cost: 50000 },
});
// Mundane wearables for the existing paperdoll slots (Wes, Nov 28 2026). Flavor only: no AC, no other bonuses.
// Prices sit on the SRD clothing scale (robe 1 gp, traveler's clothes 2 gp, costume 5 gp, fine clothes 15 gp).
Object.assign(base, {
  gloves: { id: 'gloves', name: 'Gloves', kind: 'gear', slot: 'hands', weight: 0.5, cost: 100, note: 'A plain pair of gloves. Flavor only.' },
  leather_gauntlets: { id: 'leather_gauntlets', name: 'Leather Gauntlets', kind: 'gear', slot: 'hands', weight: 1, cost: 200, note: 'Heavy leather for the hands slot. Not armor; they do not change Armor Class.' },
  fine_gloves: { id: 'fine_gloves', name: 'Fine Gloves', kind: 'gear', slot: 'hands', weight: 0.5, cost: 500, note: 'Soft gloves for town. Flavor only.' },
  leather_cap: { id: 'leather_cap', name: 'Leather Cap', kind: 'gear', slot: 'head', weight: 0.5, cost: 50, note: 'A soft cap for the head slot. Flavor only; it does not change Armor Class.' },
  helmet: { id: 'helmet', name: 'Helmet', kind: 'gear', slot: 'head', weight: 3, cost: 500, note: 'A plain steel cap for the head slot. Not armor; it does not change Armor Class (a suit of armor already includes a helm).' },
  boots: { id: 'boots', name: 'Boots', kind: 'gear', slot: 'feet', weight: 1, cost: 200, note: 'A sturdy pair of boots. Flavor only.' },
  fine_boots: { id: 'fine_boots', name: 'Fine Boots', kind: 'gear', slot: 'feet', weight: 1, cost: 1000, note: 'Well-made boots. Flavor only.' },
  cloak: { id: 'cloak', name: 'Cloak', kind: 'gear', slot: 'cloak', weight: 2, cost: 100, note: 'A plain cloak. Flavor only.' },
  winter_cloak: { id: 'winter_cloak', name: 'Winter Cloak', kind: 'gear', slot: 'cloak', weight: 4, cost: 500, note: 'A heavy cloak. Flavor only; it does not grant resistance to cold.' },
  belt: { id: 'belt', name: 'Belt', kind: 'gear', slot: 'belt', weight: 0.5, cost: 50, note: 'A plain belt. Flavor only.' },
});

// magic items with mechanics. bonus: AC/save/attack/damage; setScore; resist; attune.
const MAGIC = {
  weapon_plus: { name: '+N Weapon', kind: 'weapon_plus' },
  armor_plus: { name: '+N Armor', kind: 'armor_plus' },
  shield_plus: { name: '+N Shield', kind: 'shield_plus' },
  ring_of_protection: { name: 'Ring of Protection', kind: 'wondrous', slot: 'ring', attune: true, rarity: 'rare', bonus: { ac: 1, saves: 1 } },
  cloak_of_protection: { name: 'Cloak of Protection', kind: 'wondrous', slot: 'cloak', attune: true, rarity: 'uncommon', bonus: { ac: 1, saves: 1 } },
  bracers_of_defense: { name: 'Bracers of Defense', kind: 'wondrous', slot: 'hands', attune: true, rarity: 'rare', bonus: { acUnarmored: 2 } },
  gauntlets_of_ogre_power: { name: 'Gauntlets of Ogre Power', kind: 'wondrous', slot: 'hands', attune: true, rarity: 'uncommon', setScore: { str: 19 } },
  amulet_of_health: { name: 'Amulet of Health', kind: 'wondrous', slot: 'neck', attune: true, rarity: 'rare', setScore: { con: 19 } },
  headband_of_intellect: { name: 'Headband of Intellect', kind: 'wondrous', slot: 'head', attune: true, rarity: 'uncommon', setScore: { int: 19 } },
  ring_of_resistance: { name: 'Ring of Resistance', kind: 'wondrous', slot: 'ring', attune: true, rarity: 'rare', resistChoice: true },
  boots_of_elvenkind: { name: 'Boots of Elvenkind', kind: 'wondrous', slot: 'feet', attune: false, rarity: 'uncommon', advSkill: ['stealth'] },
  gloves_of_thievery: { name: 'Gloves of Thievery', kind: 'wondrous', slot: 'hands', attune: false, rarity: 'uncommon', skillBonus: { sleight_of_hand: 5 } },
  sending_stones: { name: 'Sending Stones', kind: 'wondrous', slot: null, attune: false, rarity: 'uncommon' },
  potion_of_resistance: { name: 'Potion of Resistance', kind: 'consumable', rarity: 'uncommon', use: { effect: 'resistance_potion', hours: 1, action: 'bonus' } },
};
for (const [id, m] of Object.entries(MAGIC)) {
  if (m.kind === 'weapon_plus' || m.kind === 'armor_plus' || m.kind === 'shield_plus') continue;
  const srd = SRD.magic_items[id];
  base[id] = { id, ...m, srd: !!srd, attune: srd ? srd.attunement : !!m.attune, weight: 1, cost: m.kind === 'consumable' ? RARITY_VALUE[m.rarity] / 2 : RARITY_VALUE[m.rarity] };
}
// ---- Phase 4: costly spell components (SRD 5.2.1 spell text "worth N+ GP"; price = the stated worth)
export const COMPONENTS = {
  identify: { id: 'pearl_100', name: 'Pearl (100 GP)', gp: 100 }, chromatic_orb: { id: 'diamond_50', name: 'Diamond (50 GP)', gp: 50 },
  revivify: { id: 'diamond_300', name: 'Diamond (300 GP)', gp: 300, consumed: true }, find_familiar: { id: 'incense_10', name: 'Burning Incense (10 GP)', gp: 10, consumed: true },
  arcane_lock: { id: 'gold_dust_25', name: 'Gold Dust (25 GP)', gp: 25, consumed: true }, augury: { id: 'divination_tokens_25', name: 'Divination Tokens (25 GP)', gp: 25 },
  continual_flame: { id: 'ruby_dust_50', name: 'Ruby Dust (50 GP)', gp: 50, consumed: true }, glyph_of_warding: { id: 'powdered_diamond_200', name: 'Powdered Diamond (200 GP)', gp: 200, consumed: true },
  nondetection: { id: 'diamond_dust_25', name: 'Diamond Dust (25 GP)', gp: 25, consumed: true }, magic_circle: { id: 'silver_salt_100', name: 'Salt and Powdered Silver (100 GP)', gp: 100, consumed: true },
  magic_mouth: { id: 'jade_dust_10', name: 'Jade Dust (10 GP)', gp: 10, consumed: true }, illusory_script: { id: 'ink_10', name: 'Fine Ink (10 GP)', gp: 10, consumed: true },
  clairvoyance: { id: 'glass_eye_100', name: 'Jeweled Focus (100 GP)', gp: 100 }, warding_bond: { id: 'platinum_rings_50', name: 'Platinum Rings, pair (50 GP each)', gp: 100 },
  protection_from_evil_and_good: { id: 'holy_water', name: 'Holy Water (25 GP)', gp: 25, consumed: true },
};
for (const [spell, c] of Object.entries(COMPONENTS)) if (!base[c.id]) base[c.id] = { id: c.id, name: c.name, kind: 'component', forSpell: spell, consumed: !!c.consumed, weight: 0, cost: c.gp * 100 };
export const componentFor = spell => COMPONENTS[spell] || null;
// ---- valuables: SRD "trade goods and valuables like gems and art objects retain their full value" (no SRD table,
// so these generic denominations are engine-owned; the loot tables name them for flavor)
for (const [id, name, gp] of [['gem_10', 'Gemstone (10 GP)', 10], ['gem_50', 'Gemstone (50 GP)', 50], ['gem_100', 'Gemstone (100 GP)', 100], ['gem_500', 'Gemstone (500 GP)', 500], ['art_25', 'Art Object (25 GP)', 25], ['art_250', 'Art Object (250 GP)', 250]])
  base[id] = { id, name, kind: 'valuable', weight: 0, cost: gp * 100, fullValue: true };
// Flavor valuable for the Guildhall Bazaar after the Gulpwell fight (Wes, Nov 27 2026): Mags and Gulpwell's grey-lands ale. Same shape as art objects; sells at full value. No new use-effect.
base.cask_of_tankard_export_ale = { id: 'cask_of_tankard_export_ale', name: 'Cask of Tankard Export Ale', kind: 'valuable', weight: 0, cost: 2500, fullValue: true };
// BoG: L.A.I.D. custom bases for awarded gifts (mechanics only; player-facing names are RESKINS).
base.laid_ring_of_ample_lubrication = { id: 'laid_ring_of_ample_lubrication', name: 'Jade Ring', kind: 'wondrous', slot: 'ring', attune: false, rarity: 'common', weight: 0, cost: 5000, gm: true };
base.laid_choker_of_sweet_nothings = { id: 'laid_choker_of_sweet_nothings', name: 'Velvet Choker', kind: 'wondrous', slot: 'neck', attune: false, rarity: 'common', weight: 0, cost: 5000, advSkill: ['performance'] };
base.laid_harness_of_unshakable_footing = { id: 'laid_harness_of_unshakable_footing', name: 'Leather Harness', kind: 'wondrous', slot: 'belt', attune: false, rarity: 'common', weight: 1, cost: 5000, advSkill: ['athletics'], gm: true };
base.laid_nipple_ring_of_the_spare_spark = { id: 'laid_nipple_ring_of_the_spare_spark', name: 'Nipple Ring', kind: 'wondrous', slot: 'ring', attune: false, rarity: 'uncommon', weight: 0, cost: 5000, gm: true };
base.laid_hat_of_protection = { id: 'laid_hat_of_protection', name: 'Hat of Protection', kind: 'wondrous', slot: 'head', attune: false, rarity: 'uncommon', weight: 0.5, cost: 5000, gm: true };
// BoG: L.A.I.D. — The Heir of Doesn't Stink Island + Fabrizio's Arcane Haberdashery
base.laid_robe_of_eternal_pressing = { id: 'laid_robe_of_eternal_pressing', name: 'Robe of Eternal Pressing', kind: 'wondrous', slot: null, attune: false, rarity: 'uncommon', weight: 2, cost: 5000, gm: true };
base.laid_cloak_of_the_dramatic_billow = { id: 'laid_cloak_of_the_dramatic_billow', name: 'Cloak of the Dramatic Billow', kind: 'wondrous', slot: 'cloak', attune: false, rarity: 'uncommon', weight: 2, cost: 5000, gm: true };
base.laid_signet_pin_of_the_unbothered_heir = { id: 'laid_signet_pin_of_the_unbothered_heir', name: 'Signet Pin of the Unbothered Heir', kind: 'wondrous', slot: null, attune: false, rarity: 'uncommon', weight: 0, cost: 5000, gm: true };
base.laid_pointed_hat_of_the_seventeenth = { id: 'laid_pointed_hat_of_the_seventeenth', name: 'Pointed Hat of the Seventeenth', kind: 'wondrous', slot: 'head', attune: false, rarity: 'uncommon', weight: 0.5, cost: 10000, gm: true };
base.laid_slippers_of_self_polishing_pride = { id: 'laid_slippers_of_self_polishing_pride', name: 'Slippers of Self-Polishing Pride', kind: 'wondrous', slot: 'feet', attune: false, rarity: 'uncommon', weight: 1, cost: 10000, gm: true };
base.laid_hand_mirror_of_narcissus = { id: 'laid_hand_mirror_of_narcissus', name: 'Hand-Mirror of Narcissus', kind: 'focus', slot: 'off', attune: false, rarity: 'uncommon', weight: 1, cost: 15000, gm: true };
base.laid_amulet_of_the_unyielding_jawline = { id: 'laid_amulet_of_the_unyielding_jawline', name: 'Amulet of the Unyielding Jawline', kind: 'wondrous', slot: 'neck', attune: false, rarity: 'uncommon', weight: 0.5, cost: 15000, gm: true };
base.laid_quill_of_the_burn_book = { id: 'laid_quill_of_the_burn_book', name: 'Quill of the Burn Book', kind: 'wondrous', slot: null, attune: false, rarity: 'uncommon', weight: 0.2, cost: 15000, gm: true };
base.laid_emblem_of_the_seventeenth = { id: 'laid_emblem_of_the_seventeenth', name: 'Emblem of the Seventeenth', kind: 'wondrous', slot: null, attune: false, rarity: 'uncommon', weight: 0.1, cost: 15000, gm: true };
// Fabrizio's Arcane Haberdashery (Teslandia Guild Hall sorcerer shop)
base.laid_bloodwell_vial_1 = { id: 'laid_bloodwell_vial_1', name: 'Bloodwell Vial (+1)', kind: 'wondrous', slot: null, attune: true, rarity: 'uncommon', weight: 0.5, cost: 40000, gm: true, note: '+1 bonus to sorcerer spell attack rolls and spell save DC; once per day on a short rest when you roll Hit Dice, regain up to 5 sorcery points (GM rules it).' };
base.laid_prism_of_draconic_poise = { id: 'laid_prism_of_draconic_poise', name: 'Prism of Draconic Poise', kind: 'focus', slot: 'off', attune: true, rarity: 'uncommon', weight: 1, cost: 25000, gm: true, note: 'Arcane focus. Once per short rest, shift one spell\u2019s elemental damage type to match your draconic ancestry (GM rules it).' };
base.laid_signet_of_quick_quips = { id: 'laid_signet_of_quick_quips', name: 'Signet of Quick Quips', kind: 'wondrous', slot: 'ring', attune: true, rarity: 'uncommon', weight: 0, cost: 30000, gm: true, note: 'Stores 1 extra sorcery point per long rest, usable on Subtle or Quickened Spell (GM rules it).' };
base.laid_vial_of_arcane_sheen = { id: 'laid_vial_of_arcane_sheen', name: 'Vial of Arcane Sheen', kind: 'consumable', slot: null, attune: false, rarity: 'common', weight: 0.5, cost: 5000, gm: true, note: 'Boutique consumable spritz. Grants a temporary +1 bonus to your next spell attack roll (GM rules it).' };
// Teslandia Guild Board contract rewards (Dockside Debt Collectors + Cask-Cellar Ooze)
base.laid_dockmasters_weighted_river_boots = { id: 'laid_dockmasters_weighted_river_boots', name: 'Dockmaster\u2019s Weighted River-Boots', kind: 'wondrous', slot: 'feet', attune: false, rarity: 'uncommon', weight: 3, cost: 10000, gm: true };
base.laid_brewers_reserve_flask = { id: 'laid_brewers_reserve_flask', name: 'Brewer\u2019s Reserve Flask', kind: 'wondrous', slot: null, attune: false, rarity: 'uncommon', weight: 1, cost: 10000, gm: true };
// BoG: L.A.I.D. — Arc 3: D.O.G.E. (Department of Guild Efficiency)
base.doge_gauntlets_of_the_first_mover = { id: 'doge_gauntlets_of_the_first_mover', name: 'Gauntlets of the First-Mover', kind: 'wondrous', slot: 'hands', attune: false, rarity: 'uncommon', weight: 1, cost: 15000, gm: true };
base.doge_sash_of_deregulated_arcana = { id: 'doge_sash_of_deregulated_arcana', name: 'Sash of Deregulated Arcana', kind: 'wondrous', slot: 'belt', attune: false, rarity: 'uncommon', weight: 0.5, cost: 15000, gm: true };
base.doge_silver_tongued_subpoena = { id: 'doge_silver_tongued_subpoena', name: 'The Silver-Tongued Subpoena', kind: 'wondrous', slot: null, attune: false, rarity: 'uncommon', weight: 0.2, cost: 15000, gm: true };
base.doge_rosewater_vanity_mirror = { id: 'doge_rosewater_vanity_mirror', name: 'Rosewater Vanity Mirror', kind: 'wondrous', slot: null, attune: false, rarity: 'uncommon', weight: 0.5, cost: 15000, gm: true };
base.doge_ink_proof_gloves_of_redaction = { id: 'doge_ink_proof_gloves_of_redaction', name: 'Ink-Proof Gloves of Redaction', kind: 'wondrous', slot: 'hands', attune: false, rarity: 'uncommon', weight: 0.5, cost: 15000, gm: true };
base.doge_schiffs_continental_ledger = { id: 'doge_schiffs_continental_ledger', name: 'Schiff\u2019s Continental Ledger', kind: 'wondrous', slot: null, attune: false, rarity: 'uncommon', weight: 2, cost: 0, gm: true };
base.doge_cloak_of_the_gigacastle = { id: 'doge_cloak_of_the_gigacastle', name: 'Cloak of the Gigacastle', kind: 'wondrous', slot: 'cloak', attune: false, rarity: 'uncommon', weight: 1, cost: 20000, gm: true };
base.doge_medallion_of_liquid_assets = { id: 'doge_medallion_of_liquid_assets', name: 'Medallion of Liquid Assets', kind: 'wondrous', slot: 'neck', attune: false, rarity: 'uncommon', weight: 0.2, cost: 20000, gm: true };
base.doge_contessa_velvet = { id: 'doge_contessa_velvet', name: 'Contessa Velvet (Talking Cat Companion)', kind: 'wondrous', slot: null, attune: false, rarity: 'uncommon', weight: 0, cost: 0, gm: true };
base.doge_prototype_stock_ticker_ring = { id: 'doge_prototype_stock_ticker_ring', name: 'Prototype Stock-Ticker Ring', kind: 'wondrous', slot: 'ring', attune: false, rarity: 'uncommon', weight: 0, cost: 15000, gm: true };

// ---- every other SRD 5.2.1 magic item with a single rarity: named, valued and slotted; effect is "GM rules it"
const CONSUMABLE = /^(potion|oil|philter|elixir|dust|bead|ammunition|feather token|universal solvent|sovereign glue)/i;
const SLOT_OF = t => /\bring\b/i.test(t) ? 'ring' : /cloak|cape|mantle|robe/i.test(t) ? 'cloak' : /boots|slippers|horseshoes/i.test(t) ? 'feet' : /gloves|gauntlets|bracers/i.test(t) ? 'hands' : /helm|hat|headband|circlet|goggles|eyes of|lenses/i.test(t) ? 'head' : /amulet|necklace|periapt|medallion|brooch|scarab|talisman/i.test(t) ? 'neck' : /belt/i.test(t) ? 'belt' : null;
for (const m of Object.values(SRD.magic_items)) {
  if (base[m.id]) continue; const r = R(m.rarity); if (!RARITY_VALUE[r]) continue;
  const cons = CONSUMABLE.test(m.name);
  base[m.id] = { id: m.id, name: m.name, kind: cons ? 'consumable' : 'magic', magicType: m.type, rarity: r, attune: !!m.attunement, srd: true, gm: true, slot: SLOT_OF(m.name), weight: 1, cost: cons ? RARITY_VALUE[r] / 2 : RARITY_VALUE[r] };
}
for (const id of Object.keys(MAGIC)) if (base[id]) base[id].magicItem = true;
for (const id of ['potion_of_healing', 'potion_of_healing_greater', 'potion_of_healing_superior', 'potion_of_healing_supreme']) base[id].magicItem = true;
export const ITEMS = base;
export const isMagic = d => !!(d && (d.plus || d.magicItem || d.kind === 'magic' || d.srd || (d.rarity && d.kind !== 'scroll')));
// what an item is called (and does) before it is identified (SRD: Identify, or a Short Rest focused on it)
const UNID_WORD = d => d.kind === 'consumable' ? (/oil/i.test(d.name) ? 'oil' : /dust/i.test(d.name) ? 'pouch of dust' : 'potion') : d.slot === 'ring' || d.slot === 'ring1' ? 'ring' : d.slot === 'cloak' ? 'cloak' : d.slot === 'feet' ? 'pair of boots' : d.slot === 'hands' ? 'pair of gloves' : d.slot === 'head' ? 'headpiece' : d.slot === 'neck' ? 'amulet' : d.slot === 'belt' ? 'belt' : /wand/i.test(d.name) ? 'wand' : /staff/i.test(d.name) ? 'staff' : /rod/i.test(d.name) ? 'rod' : 'trinket';
// selling: half the cost (SRD "Selling Equipment"); gems and art keep full value; keepsakes are not for sale
export function sellValue(inst) {
  const d = itemDef(inst); if (d.kind === 'keepsake') return null; if (inst.unid) return null;
  return d.fullValue ? d.cost : Math.floor(d.cost / 2);
}
// BoG flavor = name/description over an SRD item. Keep mechanics SRD.
export const RESKINS = {
  longsword_of_massive_girth: { name: 'Longsword of Massive Girth', base: 'longsword', plus: 1, note: 'Reskinned +1 Longsword (SRD "Weapon, +1", Uncommon).' },
  coin_of_waukeen: { name: 'Coin-stamped Holy Symbol of Waukeen', base: 'holy_symbol', note: 'Flavor holy symbol; mechanically an SRD Holy Symbol.' },
  // BoG: L.A.I.D. Night 1 gifts (only items handed over so far; later gifts stay out of this file until awarded)
  fuzzy_cuffs_of_slippery_fingers: { name: 'The Fuzzy Cuffs of Slippery Fingers', base: 'gloves_of_thievery', note: 'Reskinned Gloves of Thievery (SRD, Uncommon). Pink fur handcuff bracelets that never quite lock.' },
  thigh_high_boots_of_silent_seduction: { name: 'Thigh-High Boots of Silent Seduction', base: 'boots_of_elvenkind', note: 'Reskinned Boots of Elvenkind (SRD, Uncommon). Scarlet patent leather that somehow never squeaks.' },
  // Night 2 gifts
  feather_boa_of_protection: { name: 'The Feather Boa of Protection', base: 'cloak_of_protection', note: 'Reskinned Cloak of Protection (SRD, Uncommon, requires attunement). A six-foot marabou boa that flicks blows aside.' },
  ring_of_ample_lubrication: { name: 'The Ring of Ample Lubrication', base: 'laid_ring_of_ample_lubrication', note: 'A warm jade ring that is always faintly slick. Once per long rest, cast Grease (DC 12); the GM rules it.' },
  choker_of_sweet_nothings: { name: 'The Choker of Sweet Nothings', base: 'laid_choker_of_sweet_nothings', note: 'A velvet choker with a tiny silver bell. Advantage on Performance. When the wearer whispers, only a chosen creature can hear it (as Message).' },
  // Night 5 gift (awarded after Notice Served)
  silk_blindfold_of_night_sight: { name: 'The Silk Blindfold of Night Sight', base: 'goggles_of_night', note: 'Reskinned Goggles of Night (SRD, Uncommon, no attunement). A black silk blindfold you can see through better than without. Darkvision 60 ft.' },
  // Night 6 gifts (Pearl & Paddle)
  paddle_of_gentle_correction: { name: 'The Paddle of Gentle Correction', base: 'club', note: 'Reskinned Club (Light, simple) with common Moon-Touched flavor. A leather spanking paddle with NAUGHTY tooled backward so it reads correctly on the target. Sheds dim light 15 ft on command (GM rules it). A hit makes a thunderous SMACK, so the target cannot hide until its next turn (GM rules it). Usable as an off-hand weapon for two-weapon fighting.' },
  studded_leather_of_many_buckles: { name: 'Studded Leather of Many Buckles', base: 'studded_leather_armor', note: 'Reskinned Studded Leather (light armor, AC 12 + Dex) with common Cast-Off flavor. A harness-cut jerkin with 40 buckles; it can be doffed as an action (GM rules it).' },
  // Night 7 gifts (Pearl & Paddle cellar)
  good_vibrations: { name: 'Good Vibrations', base: 'dagger', plus: 1, note: 'Reskinned +1 Dagger (SRD, Uncommon). A dagger whose blade hums with a faint buzz. The buzz grows louder when a hidden door is within 10 ft (GM rules it: advantage to find secret doors).' },
  ring_of_slippery_swimming: { name: 'The Ring of Slippery Swimming', base: 'ring_of_swimming', note: 'Reskinned Ring of Swimming (SRD, Uncommon, no attunement). A ring shaped like a rubber duck. Swim speed 40 ft (GM rules it).' },
  harness_of_unshakable_footing: { name: 'The Harness of Unshakable Footing', base: 'laid_harness_of_unshakable_footing', note: 'A leather strap-on harness (empty) worn as a belt. Advantage on Athletics checks, and advantage against being shoved or knocked prone (GM rules the shove and prone part).' },
  // Night 10 gift (Peaches Plunkett)
  slingshot_of_desire: { name: 'The Slingshot of Desire', base: 'sling', note: 'Reskinned Sling (simple ranged, 1d4, 30/120). A handsome sling with a suggestive curve. Comes with a pouch of Ben Wa Bullets that click together and return after a fight (GM rules it: no ammo tracking).' },
  ben_wa_bullets: { name: 'Ben Wa Bullets', base: 'sling_bullets', note: 'A pouch of twenty polished sling bullets that click together and return to the pouch after a fight (GM rules it: no ammo tracking).' },
  // Wing 3 Waukeen relic (Wes approved adding it, Dec 12 2026; awarded to Biggus only when he makes the free-trade decision)
  bulwark_of_the_open_market: { name: 'The Bulwark of the Open Market', base: 'shield', plus: 1, note: 'Reskinned +1 Shield (SRD "Armor, +1", Uncommon, no attunement). A coin-bossed shield stamped with Waukeen\u2019s face and the motto FAIR TERMS: +3 AC in all (+2 shield, +1 magic). Once per long rest, Invoke Fair Terms: as a reaction when the bearer or an ally within 30 ft is charmed or frightened, that creature can repeat the save with advantage (GM rules it).' },
  // Act 1 finale thank-you gifts (Night 81)
  nipple_ring_of_the_spare_spark: { name: 'Nipple Ring of the Spare Spark', base: 'laid_nipple_ring_of_the_spare_spark', note: 'Fills a ring slot. Grants one additional 1st-level spell per rest (GM rules it).' },
  hat_of_protection: { name: 'Hat of Protection', base: 'laid_hat_of_protection', note: 'A snug, ribbed cap that unmistakably looks like a condom. Lets the wearer cast their Shield spell one additional time per rest (GM rules it).' },
  // The Heir of Doesn't Stink Island rewards
  robe_of_eternal_pressing: { name: 'Robe of Eternal Pressing', base: 'laid_robe_of_eternal_pressing', note: 'Magical silk robe that is always spotless and refuses to wrinkle. Grants advantage on your first Persuasion or Intimidation check in a social encounter when acting absurdly posh (1/long rest, GM rules it).' },
  cloak_of_the_dramatic_billow: { name: 'Cloak of the Dramatic Billow', base: 'laid_cloak_of_the_dramatic_billow', note: 'Billows heroically even indoors with zero wind. Resistance to thunder damage from your own spells and +1 to Dexterity saving throws against area effects that would mess up your posture (GM rules it).' },
  signet_pin_of_the_unbothered_heir: { name: 'Signet Pin of the Unbothered Heir', base: 'laid_signet_pin_of_the_unbothered_heir', note: 'A gleaming miniature lordship lapel pin (non-ring trinket; does not use a ring slot). +1 to Charisma saving throws, and 1/short rest as a bonus action cast Prestidigitation to make your scales/eyes sparkle or cover a bad smell (GM rules it).' },
  ego_pricker: { name: 'The Ego-Pricker', base: 'dagger', plus: 1, note: 'Reskinned +1 Dagger shaped like a miniature golden quill. On a hit, whispers a petty insult in Aurelius\u2019s voice, giving the target a \u22121 penalty on its next attack roll before the end of its next turn (GM rules the penalty).' },
  pointed_hat_of_the_seventeenth: { name: 'Pointed Hat of the Seventeenth', base: 'laid_pointed_hat_of_the_seventeenth', note: 'A towering, star-spangled sorcerer\u2019s hat that makes you look six inches taller. +1 bonus to spell attack rolls; 1/long rest pull a tiny glowing comb from the brim (GM rules it).' },
  slippers_of_self_polishing_pride: { name: 'Slippers of Self-Polishing Pride', base: 'laid_slippers_of_self_polishing_pride', note: 'Velvet-lined leather boots that float a millimeter above mud and blood. Walking speed +5 ft, and ignore nonmagical difficult terrain from puddles, grease, or clutter (GM rules it).' },
  hand_mirror_of_narcissus: { name: 'Hand-Mirror of Narcissus', base: 'laid_hand_mirror_of_narcissus', note: 'Ornate silver-backed off-hand arcane focus. +1 to spell save DC; 1/short rest reaction when a creature misses you in melee to flash your reflection, giving it disadvantage on its next attack roll against you (GM rules it).' },
  amulet_of_the_unyielding_jawline: { name: 'Amulet of the Unyielding Jawline', base: 'laid_amulet_of_the_unyielding_jawline', note: 'A gleaming golden pendant. While worn, your Lay on Hands pool increases by 5 HP, and 1/long rest as a reaction gain resistance to bludgeoning, piercing, or slashing damage against one incoming attack (GM rules it).' },
  quill_of_the_burn_book: { name: 'Quill of the Burn Book', base: 'laid_quill_of_the_burn_book', note: 'A feathered silver arcane focus/instrument charm. +1 to spell attack rolls; when a creature fails its save against your Vicious Mockery, it takes an extra 1d4 psychic damage (GM rules it).' },
  emblem_of_the_seventeenth: { name: 'Emblem of the Seventeenth', base: 'laid_emblem_of_the_seventeenth', note: 'A glowing miniature gold crest that clips onto your hat or robe. 1/long rest as a bonus action regain 2 expended sorcery points while loudly reminding everyone how lucky they are to stand in your presence (GM rules it).' },
  // Teslandia Guild Board contract rewards
  dockmasters_weighted_river_boots: { name: 'Dockmaster\u2019s Weighted River-Boots', base: 'laid_dockmasters_weighted_river_boots', note: 'Heavy brass-toed riverfront boots (feet slot). +1 to Athletics checks; 1/short rest add +1d4 bludgeoning damage to a melee hit or shove (GM rules it).' },
  brewers_reserve_flask: { name: 'Brewer\u2019s Reserve Flask', base: 'laid_brewers_reserve_flask', note: 'A battered pewter hip-flask that refills each dawn with impossibly crisp dark ale (no equipment slot). 1/long rest drink as a bonus action to regain 1d8+2 HP and gain advantage on saving throws against poison for 1 hour (GM rules it).' },
  // Arc 3: D.O.G.E. rewards
  gauntlets_of_the_first_mover: { name: 'Gauntlets of the First-Mover', base: 'doge_gauntlets_of_the_first_mover', note: 'Chrome-plated prototype gauntlets stamped with a tiny barking hound crest (hands slot). Grants +1 to melee weapon damage rolls; once per short rest, gain +10 ft walking speed on round 1 of combat when moving toward a hostile creature (GM rules it).' },
  sash_of_deregulated_arcana: { name: 'Sash of Deregulated Arcana', base: 'doge_sash_of_deregulated_arcana', note: 'A gold-tasseled crimson silk sash gifted by Fabrizio (belt slot). Once per long rest, you can cast any prepared 1st-level sorcerer spell without expending a spell slot (GM rules it).' },
  silver_tongued_subpoena: { name: 'The Silver-Tongued Subpoena', base: 'doge_silver_tongued_subpoena', note: 'A heavy brass D.O.G.E. charm that clips right onto Y\u00e4est\u2019s lute strap without taking an equipment slot. Once per short rest, add +2 to your spell save DC against a humanoid target that spoke or monologued since your last turn (GM rules it).' },
  rosewater_vanity_mirror: { name: 'Rosewater Vanity Mirror', base: 'doge_rosewater_vanity_mirror', note: 'A silver-backed hand mirror rescued from the racks (tucks cleanly into belt pouch, no slot used). Once per long rest, flash it as a reaction to impose disadvantage on one incoming ranged spell attack or gaze effect (GM rules it).' },
  ink_proof_gloves_of_redaction: { name: 'Ink-Proof Gloves of Redaction', base: 'doge_ink_proof_gloves_of_redaction', note: 'Crisp black leather caster gloves lined with arcane silver thread (hands slot). Grants +1 to spell attack rolls against constructs or armored humanoids; once per long rest, touch a written glyph, contract, or non-magical decree to erase it cleanly (GM rules it).' },
  schiffs_continental_ledger: { name: 'Schiff\u2019s Continental Ledger', base: 'doge_schiffs_continental_ledger', note: 'Leather-bound continental ledger naming the four Committee Commissars funding subversion across the free states (quest item, no slot; GM rules it).' },
  cloak_of_the_gigacastle: { name: 'Cloak of the Gigacastle', base: 'doge_cloak_of_the_gigacastle', note: 'Sleek white-and-chrome paladin cloak (cloak slot). Grants +1 to saving throws against being charmed or frightened; once per long rest as a bonus action, trigger a chrome flash that gives you and allies within 10 ft +2 AC until the start of your next turn (GM rules it).' },
  medallion_of_liquid_assets: { name: 'Medallion of Liquid Assets', base: 'doge_medallion_of_liquid_assets', note: 'Platinum ticker-coin pendant from King Elon (neck slot). Once per long rest as a bonus action, burn 25 gp to instantly generate 2 temporary sorcery points (expires on next rest) (GM rules it).' },
  contessa_velvet: { name: 'Contessa Velvet', base: 'doge_contessa_velvet', note: 'Smart, sassy, seductive talking black cat ally (slotless companion). Once per long rest, grants Y\u00e4est advantage on one Charisma or Insight check via razor-sharp whispered gossip; once per combat, reaction to deliver a devastatingly snide purr that imposes \u22122 on one enemy\u2019s attack roll or saving throw (GM rules it).' },
  prototype_stock_ticker_ring: { name: 'Prototype Stock-Ticker Ring', base: 'doge_prototype_stock_ticker_ring', note: 'Gently buzzes when danger is near, granting +1 to initiative rolls (ring slot; GM rules it).' },
};


export function itemDef(inst) {
  if (!inst) return null;
  if (inst.reskin) {
    const r = RESKINS[inst.reskin];
    // Unknown reskin (stale cached catalog after a new gift publishes): fall back to the instance's base id so the table still loads.
    if (!r) return itemDef({ ...inst, reskin: null });
    const b = itemDef({ ...inst, reskin: null, id: r.base, plus: inst.plus ?? r.plus }); return { ...b, name: inst.name || r.name, reskin: inst.reskin, note: r.note };
  }
  if (inst.scroll && !ITEMS[inst.id]) inst = { ...inst, id: 'spell_scroll' };
  const b = inst.id === 'spell_scroll' ? { id: 'spell_scroll', kind: 'scroll', weight: 0 } : ITEMS[inst.id]; if (!b) throw new Error('unknown item ' + inst.id);
  const d = { ...b, plus: inst.plus || 0 }; if ((b.kind === 'keepsake' || b.kind === 'valuable') && inst.name) d.name = inst.name;
  if (d.plus) {
    d.magical = true;
    if (d.kind === 'weapon') { d.rarity = ['', 'uncommon', 'rare', 'very_rare'][d.plus]; d.cost = b.cost + RARITY_VALUE[d.rarity]; d.name = `${b.name}, +${d.plus}`; }
    if (d.kind === 'armor') { d.rarity = ['', 'rare', 'very_rare', 'legendary'][d.plus]; d.cost = b.cost + RARITY_VALUE[d.rarity]; d.name = `${b.name}, +${d.plus}`; }
    if (d.kind === 'shield') { d.rarity = ['', 'uncommon', 'rare', 'very_rare'][d.plus]; d.cost = b.cost + RARITY_VALUE[d.rarity]; d.name = `${b.name}, +${d.plus}`; }
  }
  if (inst.scroll) { const s = SRD.spells[inst.scroll]; d.kind = 'scroll'; d.name = `Spell Scroll (${s.name})`; d.spell = inst.scroll; d.level = s.level; d.cost = SCROLL_VALUE[s.level]; d.rarity = ['common', 'common', 'uncommon', 'uncommon', 'rare', 'rare', 'very_rare', 'very_rare', 'very_rare', 'legendary'][s.level]; d.weight = 0; }
  if (d.slot === undefined) d.slot = { weapon: d.melee ? 'main' : 'ranged', armor: 'armor', shield: 'off' }[d.kind] ?? null;
  if (inst.unid && isMagic(d)) { // unidentified: mundane base stats only, no magical properties, no attunement, no price
    if (['weapon', 'armor', 'shield'].includes(d.kind)) return { ...b, plus: 0, name: `${b.name} (unidentified magic)`, unid: true, trueId: d.id, slot: d.slot, magical: false };
    return { id: d.id, kind: d.kind === 'consumable' ? 'consumable' : 'magic', name: `Unidentified ${UNID_WORD(d)}`, slot: d.slot, weight: d.weight, cost: 0, unid: true, attune: false, rarity: null, use: null };
  }
  return d;
}
// scroll fixed DC/attack by level (SRD Spell Scroll table)
export const SCROLL_DC = [[13, 5], [13, 5], [13, 5], [15, 7], [15, 7], [17, 9], [17, 9], [18, 10], [18, 10], [19, 11]];
