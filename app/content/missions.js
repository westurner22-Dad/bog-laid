// BoG V · Current Missions, Teslandia guild-hall board stock, and write-in suggestions.
// Derived from content + existing story flags / story.quests. No new save fields.
import { questBoard } from './sidequests.js';
import { GUILD_QUEST_XP, QUEST_XP_NIGHT } from '../../engine/src/character.js';

export const SIDE_QUEST_CAP = 2;
export const GUILD_SHOP_ID = 'capital'; // The Guildhall Bazaar, Teslandia · the capital
// BoG: L.A.I.D. main quest (player-safe wording only; the GM bible lives outside this repo).
export const MAIN_QUEST_ID = 'shuttered_circuit';
// Done only when a future resolve sets this flag.
export const MAIN_QUEST_DONE = 'market_reopened';

export const MAIN_QUEST = {
  id: MAIN_QUEST_ID,
  kind: 'main',
  title: 'The Shuttered Circuit',
  pitch: "Find out why the pleasure houses of Gildmoor's Lantern Row are being boarded up one by one, and get Y\u00e4est's favorite one, the Gilded Lily, open for honest business again.",
  place: 'Gildmoor \u00b7 Lantern Row',
  writeIn: 'Head to the boarded-up Gilded Lily and ask the proprietor who shut it down.',
};

// Guild battle jobs (Wes, Nov 28 2026): five board quests that each end in a fight under the Night 20 combat rules
// (10-ft squares, enemy AC Easy 8 / Medium 10 / Hard 13, attack bonuses floor at +0, one round per lock).
// Night 1 is a short prep scene (three skill moves, 25 XP on a success) whose resolve starts the fight; the next night
// plays round 1, and a new night follows each round until it ends. Foes are SRD templates with name overlays, sized for the
// 4-hero level-3 party (about 2 to 3 rounds). A win pays the foes' XP (+50% guild battle bonus from Night 55 on, see
// engine BATTLE_XP_BOOST), the foes' purses, a guild bounty, and two rolls on the engine's BOARD_TABLE (low-level enchanted gear).
// Enemy AC from Night 67 on (engine ENEMY_AC_V3, by hit rate for a +5 party attacker): side-board 'Easy' foes 70% = AC 12, main-quest foes 65% = AC 13,
// bosses 60% = AC 14, and acAdj (-1/0/+1) varies it by enemy type. The three unplayed board jobs below are tagged Easy: Foreman Garrow AC 12, the
// Lookout and Crew Hands AC 11 (melt_day); Clerk-Armor and Letter-Opener AC 12, Pen-Wiper AC 11 (day_book); Cellar Spider AC 12, Cellar Rats AC 11 (cellar_rats).
// Fights already played (Nights 1-66) keep their stored AC.
export const BATTLE_JOB_BOARD_ROLLS = 2;
export const BATTLE_JOB_ROUNDS = 6; // continuation scenes available per fight (the GM opens the next one each night)
const bounty = cp => ({ coin: cp, who: 'party', why: 'guild bounty' });
const PARTY_POS = [[2, 3], [2, 4], [2, 5], [1, 4]];
export const BATTLE_JOBS = {
  melt_day: {
    prep: { time: 'Evening', bg: 'city',
      prose: ['The guild assay annex keeps the seized plate in a strongroom behind one night door and one night clerk, and at dawn the melt crew lights the furnace. Someone on the capital market has noticed how thin the night watch is. A foreman who used to work the furnace has been seen counting the annex windows.',
        'Tonight is for getting the annex ready. The fight, if it comes, starts at first light, in the stacks between the strongroom and the furnace yard.'],
      quote: { who: 'The assay annex night clerk', text: '\u201cThe plate is condemned, the door is locked, and the watch is me. I would like very much for that to change.\u201d' },
      moves: [
        { id: 'watch', label: 'Watch the annex windows from across the street', skill: 'perception', hint: 'See who has been counting windows.', edge: 'the crew has been seen casing the windows' },
        { id: 'rekey', label: 'Re-pin the strongroom lock so a copied key will not turn', skill: 'sleight_of_hand', hint: 'A good lock costs a thief a minute.', edge: 'the strongroom lock was re-pinned' },
        { id: 'clerk', label: 'Talk the night clerk into leaving every lamp lit', skill: 'persuasion', hint: 'Thieves hate a bright room.', edge: 'the annex lamps are all lit' },
      ] },
    fight: { name: 'The Melt Day', place: 'Teslandia \u00b7 the guild assay annex', bg: 'city', time: 'Dawn',
      map: { w: 12, h: 9, terrain: { '5,2': 'difficult', '5,6': 'difficult' } },
      foes: [
        { monster: 'tough', name: 'Foreman Garrow', pos: [7, 4], uid: 'garrow', tier: 'Easy', acAdj: 0, defeatText: 'Foreman Garrow sits down hard on a crate of condemned spoons and puts his hands up.' },
        { monster: 'scout', name: 'Furnace-Yard Lookout', pos: [8, 2], uid: 'lookout', tier: 'Easy', acAdj: -1, defeatText: 'The lookout comes down off the gantry a good deal faster than she went up.' },
        { monster: 'bandit', name: 'Crew Hand', pos: [6, 3], uid: 'hand1', tier: 'Easy', acAdj: -1, defeatText: 'The crew hand drops his sack of spoons and runs out of ideas.' },
        { monster: 'bandit', name: 'Crew Hand', pos: [6, 5], uid: 'hand2', tier: 'Easy', acAdj: -1, defeatText: 'The second crew hand sits on his sack and lets the guild have the rest.' } ],
      opening: ['It is first light at the guild assay annex, and the crew came in through the furnace yard instead of the night door. Foreman Garrow is at the strongroom with his crew, and a lookout has taken the gantry over the stacks.',
        'It is a short, ugly fight in a room that smells of hot lead. Set where you move, what you do, and a standing order for when things go wrong.'],
      quote: { who: 'Foreman Garrow', text: '\u201cIt is going in the melt anyway. We are only moving the melt a little to the left.\u201d' },
      victory: 'The crew is bound with assay twine, the plate stays in the strongroom, and the annex clerks hold a very small celebration with the lamps still lit.' },
    xp: 250, bountyCp: 1000,
    hook: 'Someone has been counting the windows of the guild assay annex, and seized plate melts at dawn.',
    pitch: 'Stand watch over the seized plate in the annex the night before the melt, and stop whoever comes for it.',
    writeIn: "I'll take the annex watch job: guard the seized plate the night before the melt and stop whoever comes for it.",
    place: 'Teslandia \u00b7 the guild assay annex' },
  hold_marks: {
    prep: { time: 'Afternoon', bg: 'city',
      prose: ['Someone is chalking official-looking hold-marks on honest wagons in the guild yard, and two grain carters have already lost a week to a hold that no clerk ever wrote. The marks are good. The hand behind them is better than anyone in the yard likes.',
        'Tonight is for working out whose hand it is and which of the yard guards is taking money to look away. The forger is expected back at dusk tomorrow, and the guards will be with him.'],
      quote: { who: 'A guild yard carter', text: '\u201cThe chalk says hold. The clerk says he never wrote it. The wagon says nothing, and it is my wagon.\u201d' },
      moves: [
        { id: 'hand', label: 'Compare the chalk marks against the guild stamp book', skill: 'investigation', hint: 'A forger has habits.', edge: 'the forger\u2019s hand is known' },
        { id: 'guard', label: 'Watch the yard guards and see which one is not looking', skill: 'insight', hint: 'Bought men look away on a schedule.', edge: 'the bought guards are marked' },
        { id: 'loft', label: 'Spend the night in the wagon-loft, quiet and out of sight', skill: 'stealth', hint: 'See the forger come in before the forger sees you.', edge: 'the party holds the wagon-loft' },
      ] },
    fight: { name: 'False Hold-Marks', place: 'Teslandia \u00b7 the guild yard', bg: 'city', time: 'Dusk',
      map: { w: 12, h: 9, terrain: { '4,2': 'wall', '4,6': 'wall', '7,7': 'difficult' } },
      foes: [
        { monster: 'spy', name: 'The Chalk Hand', pos: [8, 4], uid: 'chalk', tactics: { flee: true }, defeatText: 'The Chalk Hand drops the chalk, then the ledger, then the act, and sits down in the yard.' },
        { monster: 'guard', name: 'Bought Guard', pos: [6, 3], uid: 'guard1', defeatText: 'The bought guard takes off his badge and hands it over like a man returning a coat.' },
        { monster: 'guard', name: 'Bought Guard', pos: [6, 5], uid: 'guard2', defeatText: 'The second bought guard decides this is not worth what he was paid.' },
        { monster: 'bandit', name: 'Yard Hand', pos: [7, 2], uid: 'yard1', defeatText: 'The yard hand leaves his chalk bucket where it fell.' } ],
      previously: { 5: 'Previously: Boobington\u2019s Scorching Ray dropped the Chalk Hand, and only the Yard Hand (2 of 11) is still standing in the guild yard.', 4: 'Previously: both Bought Guards are down, the Chalk Hand cut Biggus to 6 before he healed back up, Yäest\u2019s Suggestion never cast, and Boobington still has his turn to take in round 2.', 3: 'Previously: Boobington\u2019s Ice Knife missed the Chalk Hand, but its frost burst caught Biggus (9 cold, Shield of Faith lost) and the Yard Hand (2 of 11 left); one Bought Guard is down, the other has 6, and the Chalk Hand is unhurt.', 2: 'Previously: the forger and his crew met the party in the guild yard at dusk, one Bought Guard fell to Gorlock and Biggus, the other is hurt, Biggus holds the gap at E4, and Boobington has yet to take his turn.' },
      opening: ['Previously: Biggus sprinted the yard and mostly learned that paladins are noticed, but an invisible Boobington trailed the forger and a disguised Yäest found the two bought guards at the east gate, so the party knows whose hand it is and who looks away.',
        'Dusk settles on the guild yard, and the forger came in the way the yard guards were paid to let him. The Chalk Hand stands among the wagons with a ledger under one arm, two bought guards in front of him and a yard hand with a bucket behind.',
        'It is a fight between hay carts and chalk dust. Set where you move, what you do, and a standing order for when things go wrong.'],
      quote: { who: 'The Chalk Hand', text: '\u201cIt is a perfectly valid hold. I wrote it myself, for a good reason, which is money.\u201d' },
      victory: 'The Chalk Hand and the bought guards are in the yard cells before the lamps are lit, and the carters get their wagons and an apology in the same breath.' },
    xp: 275, bountyCp: 1000,
    hook: 'Someone is chalking official hold-marks on honest wagons in the guild yard, and the yard guards are not looking.',
    pitch: 'Find the forger and the guards who look away, then catch them in the yard when they come back.',
    writeIn: "I'll take the hold-marks job: find the forger in the guild yard and catch him when he comes back.",
    place: 'Teslandia \u00b7 the guild yard' },
  day_book: {
    prep: { time: 'Afternoon', bg: 'city',
      prose: ['A clerk\u2019s day-book walked out of the guild annex last week and has been seen since, a long way from its shelf, apparently under its own power. The annex keeps a back stack of old filing armor and enchanted letter-openers from a clerk-mage\u2019s tidy-up spell, and every one of them has the same bad habit now: they guard whatever they are standing next to.',
        'Tonight is for tracking the day-book to the annex\u2019s dusty back stacks and working out what the tidy-up spell actually did. The stacks come alive after the last bell tomorrow.'],
      quote: { who: 'A guild annex clerk', text: '\u201cThe tidy-up spell was only meant to put things back. Nobody told it where \u2018back\u2019 was.\u201d' },
      moves: [
        { id: 'ward', label: 'Read the half-faded tidy-up ward on the stack door', skill: 'arcana', hint: 'Old clerk magic is mostly bureaucracy.', edge: 'the tidy-up ward has been read' },
        { id: 'ink', label: 'Follow the ink trail the day-book left across the annex floor', skill: 'investigation', hint: 'A book leaves a trail.', edge: 'the ink trail leads straight to the stacks' },
        { id: 'prop', label: 'Wedge the stack door so it opens inward, quietly', skill: 'athletics', hint: 'Go in under your own terms.', edge: 'the stack door is wedged open' },
      ] },
    fight: { name: 'The Walking Day-Book', place: 'Teslandia \u00b7 the guild annex back stacks', bg: 'city', time: 'Evening',
      map: { w: 12, h: 9, terrain: { '5,1': 'wall', '5,2': 'wall', '5,6': 'wall', '5,7': 'wall', '8,4': 'difficult' } },
      foes: [
        { monster: 'animated_armor', name: 'The Clerk-Armor', pos: [8, 3], uid: 'clerkarmor', tier: 'Easy', acAdj: 0, defeatText: 'The Clerk-Armor folds up with a long clerical sigh, and a day-book slides out from under its breastplate.' },
        { monster: 'animated_flying_sword', name: 'Letter-Opener', pos: [7, 5], uid: 'opener', tier: 'Easy', acAdj: 0, defeatText: 'The letter-opener clatters to the floor, unopened to the last.' },
        { monster: 'homunculus', name: 'Pen-Wiper', pos: [9, 5], uid: 'penwiper', tier: 'Easy', acAdj: -1, defeatText: 'The pen-wiper goes still, mid-flap, on top of the day-book.' } ],
      opening: ['The back stacks of the guild annex come alive after the last bell. A suit of filing armor stands over a day-book that is plainly trying to leave, a letter-opener hovers with the air of a very small guard, and an ink-stained homunculus the clerks call the pen-wiper keeps flapping between them.',
        'It is a fight in the aisles, between shelves that do not want to be knocked over. Set where you move, what you do, and a standing order for when things go wrong.'],
      quote: { who: 'The Clerk-Armor', text: '\u201cNO ONE LEAVES WITH A DAY-BOOK THAT HAS NOT BEEN SIGNED OUT.\u201d' },
      victory: 'The day-book is home on its shelf, the stack door is shut, and the clerks have already begun to form a committee about the tidy-up spell.' },
    xp: 260, bountyCp: 800,
    hook: 'A clerk\u2019s day-book has walked out of the guild annex and its old filing armor is guarding it.',
    pitch: 'Follow the day-book to the annex\u2019s back stacks and take it back from whatever the tidy-up spell woke up.',
    writeIn: "I'll take the day-book job: follow the walking day-book to the annex stacks and take it back.",
    place: 'Teslandia \u00b7 the guild annex' },
  cellar_rats: {
    prep: { time: 'Afternoon', bg: 'underground',
      prose: ['Previously: three of the four chose Something Under the Bazaar off the guild board, Boobington won the unidentified dust and potion, Yäest got a stall-keeper\u2019s guess about them, and Biggus stocked up on rations and bullets.',
        'Three stall cellars under the Guildhall Bazaar have lost their stock in a week, and the stall-keepers say the cellars are full of scratching. The Bazaar steward would like it dealt with before the next market day, quietly, because customers dislike the word \u201cspider\u201d.',
        'Tonight is for working out what is actually down there, and how to get a party of four and a lot of barrels into the cellar without bringing the Bazaar down on everyone.'],
      quote: { who: 'The Bazaar steward', text: '\u201cThere is a small matter below the stalls. Small is the word I would like you to keep using.\u201d' },
      moves: [
        { id: 'webs', label: 'Read the webbing and the droppings at the cellar stair', skill: 'nature', hint: 'Tell how many, and how big.', edge: 'the nest has been read' },
        { id: 'barrels', label: 'Shift the stacked barrels so the cellar stair opens wide', skill: 'athletics', hint: 'More room to swing a weapon.', edge: 'the cellar stair is cleared' },
        { id: 'scratch', label: 'Follow the scratching through the cellars with a shuttered lantern', skill: 'perception', hint: 'It should lead to the nest.', edge: 'the nest has been found' },
      ] },
    fight: { name: 'Something Under the Bazaar', place: 'Teslandia \u00b7 the Bazaar cellars', bg: 'underground', time: 'Night',
      map: { w: 12, h: 9, terrain: { '5,3': 'difficult', '5,5': 'difficult', '6,1': 'wall', '6,7': 'wall' } },
      foes: [
        { monster: 'giant_spider', name: 'The Cellar Spider', pos: [8, 4], uid: 'spider', tier: 'Easy', acAdj: 0, defeatText: 'The cellar spider curls up under a barrel with a last, offended click.' },
        { monster: 'giant_rat', name: 'Cellar Rat', pos: [6, 3], uid: 'rat1', tier: 'Easy', acAdj: -1, defeatText: 'The first cellar rat bolts for the wall and does not make it.' },
        { monster: 'giant_rat', name: 'Cellar Rat', pos: [6, 5], uid: 'rat2', tier: 'Easy', acAdj: -1, defeatText: 'The second cellar rat goes the way of the first.' },
        { monster: 'giant_rat', name: 'Cellar Rat', pos: [7, 6], uid: 'rat3', tier: 'Easy', acAdj: -1, defeatText: 'The last cellar rat gives up and looks very much like a rat that wanted to be somewhere else.' } ],
      opening: ['Previously: the urchins and the stall-keepers told the same story, three small scratchers and one big one by the far arch, Biggus paid 5 sp for it, and Boobington re-prepared his spells.',
        'The Bazaar cellars are low and cold and full of stacked barrels. A big spider has webbed the far arch, and three rats the size of dogs are doing the thing rats do when something larger is in charge.',
        'It is a fight between barrels and webs, in the dark. Set where you move, what you do, and a standing order for when things go wrong.'],
      quote: { who: 'The Bazaar steward (from the top of the stair)', text: '\u201cKeep it down. The stalls are open above you.\u201d' },
      previously: { 2: 'Previously: Boobington\u2019s Fire Bolt dropped the first cellar rat, a second rat bit him down to 22, Biggus has Bless on Gorlock, Boobington and Yäest, and the spider and two rats are still closing in through the barrels.', 3: 'Previously: Biggus and Boobington dropped the last two cellar rats, the Cellar Spider is still unhurt up along the north wall, Boobington is at 17 after two more bites, and Bless is still on Gorlock, Boobington and Yäest.' },
      victory: 'The cellars are clear, the barrels are back upright, and the steward is already telling the stalls it was a leaky pipe.' },
    xp: 275, bountyCp: 1200,
    hook: 'Three Bazaar cellars have lost their stock, and the stall-keepers say the cellars are full of scratching.',
    pitch: 'Clear whatever is nesting under the Guildhall Bazaar before the next market day, and keep the word spider out of it.',
    writeIn: "I'll take the Bazaar cellar job: clear whatever is nesting under the Guildhall Bazaar before market day.",
    place: 'Teslandia \u00b7 the Bazaar cellars' },
  grain_wagons: {
    prep: { time: 'Morning', bg: 'forest',
      prose: ['Three guild grain wagons were stopped on the grain road a mile outside Teslandia\u2019s walls and politely relieved of their grain. The raiders left a receipt, which is how the guild knows they are goblins. The guild wants the next convoy to arrive, and the raiders to be stopped, in that order.',
        'Tonight is for riding the wagons out, picking where the road is narrow, and calming the draft horses. The wagon-master takes any hands the party brings, signed on the board or not, and the raiders will come at the narrow point once the convoy reaches it.'],
      quote: { who: 'The guild wagon-master', text: '\u201cThe receipt says \u2018free trade\u2019. I would like to meet the goblin who thinks the road is free.\u201d' },
      moves: [
        { id: 'horses', label: 'Calm the draft horses and park the wagons crosswise', skill: 'animal_handling', hint: 'A wagon-wall is a very good wall.', edge: 'the wagons are parked crosswise' },
        { id: 'road', label: 'Read the road for the narrow point where raiders would wait', skill: 'survival', hint: 'Goblins are not original.', edge: 'the ambush point is known' },
        { id: 'line', label: 'Talk the wagoneers into holding the line instead of running', skill: 'persuasion', hint: 'A brave carter is worth three guards.', edge: 'the wagoneers will hold the line' },
      ] },
    fight: { name: 'The Grain Wagons', place: 'Teslandia \u00b7 the grain road outside the walls', bg: 'forest', time: 'Morning',
      map: { w: 12, h: 9, terrain: { '4,3': 'difficult', '4,5': 'difficult', '6,0': 'wall', '6,8': 'wall' } },
      foes: [
        { monster: 'goblin_boss', name: 'Boss Snagtooth', pos: [8, 4], uid: 'snagtooth', defeatText: 'Boss Snagtooth throws down his receipt book and takes cover behind a grain sack.' },
        { monster: 'goblin_warrior', name: 'Wagon Raider', pos: [6, 3], uid: 'raider1', defeatText: 'The first wagon raider goes over the hedge head first.' },
        { monster: 'goblin_warrior', name: 'Wagon Raider', pos: [6, 5], uid: 'raider2', defeatText: 'The second wagon raider decides the free-trade business was not for him.' },
        { monster: 'goblin_warrior', name: 'Wagon Raider', pos: [7, 6], uid: 'raider3', defeatText: 'The third wagon raider drops his sack of grain and is not seen again.' } ],
      opening: ['Morning on the grain road, a mile out from the capital\u2019s walls. The goblins came out of the hedge at the narrow bend: Boss Snagtooth stands in the road at 8, 4 with a receipt book in one hand and a short sword in the other, and his three wagon raiders are in front of him at 6, 3, 6, 5 and 7, 6. The horses are still skittish, and the spooked wagon has left the road at 3, 4 rough going.',
        'The party is ready for them. Biggus is at 2, 3, Gorlock at 2, 4 and Y\u00e4est at 1, 4. Boobington is hidden in the hedge at 5, 1, ahead of the others and out of sight of the goblins, and he acts first. Y\u00e4est has rigged the trees on both sides of the narrow bend: at the start of round 1 they come down on the raiders. It is a fight around a pair of wagons, on a road with a hedge on both sides. Set where you move, what you do, and a standing order for when things go wrong.'],
      quote: { who: 'Boss Snagtooth', text: '\u201cNothing personal. It is only a toll, and we are the toll.\u201d' },
      victory: 'The grain gets through to Teslandia, the goblins get a long walk with a guild escort, and the wagon-master gets his receipt book back, to everyone\u2019s irritation.' },
    xp: 350, bountyCp: 1500,
    hook: 'Goblin raiders are stopping guild grain wagons a mile outside the capital and leaving receipts.',
    pitch: 'Escort the next grain convoy out of Teslandia and stop the raiders at the narrow bend of the road.',
    writeIn: "I'll take the grain road job: escort the next convoy out of Teslandia and stop the raiders at the narrow bend.",
    place: 'Teslandia \u00b7 the grain road outside the walls' },
};
const BATTLE_ORDER = ['melt_day', 'hold_marks', 'day_book', 'cellar_rats', 'grain_wagons'];
// base XP of a fight and the +50% guild bonus, split four ways (what each hero banks on a win)
export const battleXpEach = (base, heroes = 4) => Math.floor(Math.floor(base * 1.5) / heroes);

// Short 1–2 night jobs for the Teslandia guild board. Authored DCs use the v2 numbers (9/14/19);
// applyDcScale remaps them when a scene is opened (v3: Easy 6 / Medium 11 / Hard 16 from Night 38 on).
export const BOARD_QUESTS = [
  ...BATTLE_ORDER.map(id => { const j = BATTLE_JOBS[id]; const t = { melt_day: 'The Melt Day', hold_marks: 'False Hold-Marks', day_book: 'The Walking Day-Book', cellar_rats: 'Something Under the Bazaar', grain_wagons: 'The Grain Wagons' }[id];
    const gp = j.bountyCp / 100;
    return { id, title: t, nights: 3, span: 'about 3 nights (a prep night, then the fight)', battle: true, place: j.place, hook: j.hook, pitch: j.pitch,
      skill: j.prep.moves[0].skill, dc: 14, word: 'Medium', xp: j.xp, bountyCp: j.bountyCp,
      reward: `a battle \u00b7 ${battleXpEach(j.xp)} XP each (incl. +50%), plus ${GUILD_QUEST_XP} XP each for finishing it \u00b7 ${gp} gp each \u00b7 ${BATTLE_JOB_BOARD_ROLLS} rolls on the guild gear table`,
      writeIn: j.writeIn, needs: 'guild_hall', scenes: [`q_board_${id}`, ...Array.from({ length: BATTLE_JOB_ROUNDS }, (_, i) => `q_board_${id}_f${i + 1}`)] }; }),
  { id: 'late_hours', title: 'Office Hours', nights: 1, place: 'Teslandia \u00b7 a tavern near the guild hall',
    hook: 'A junior guild clerk will talk about the Bazaar if someone buys the next round.',
    pitch: 'Learn when Tally Brisk keeps the guild store, and when the Teslandia board is posted.',
    skill: 'persuasion', dc: 14, word: 'Medium', reward: '25 XP and a clear read on store hours',
    writeIn: "I'll buy a junior guild clerk a drink and learn when Tally keeps the guild store, and when the board is posted.",
    needs: 'guild_hall', scenes: ['q_board_late_hours'] },
  { id: 'short_weights', title: 'Short Weights', nights: 1, place: 'Teslandia \u00b7 the market',
    hook: 'A baker on the capital market swears the guild\'s grain weights come up light.',
    pitch: 'Check the guild\'s grain weights against an honest measure and see who has been shorting the sacks.',
    skill: 'investigation', dc: 14, word: 'Medium', reward: '25 XP and 2 gp',
    writeIn: "I'll check the baker's complaint that the guild's grain weights come up light.",
    needs: 'guild_hall', scenes: ['q_board_short_weights'] },
  { id: 'pump_rights', title: 'The Pump Dispute', nights: 1, place: 'Teslandia \u00b7 the Bazaar well',
    hook: 'Two stalls claim the same hour at the well under the Guildhall Bazaar and are about to come to blows.',
    pitch: 'Settle the well-hour dispute before someone tips a stall into the trough.',
    skill: 'persuasion', dc: 14, word: 'Medium', reward: '25 XP and a quieter Bazaar',
    writeIn: "I'll settle the dispute between the two stalls that both claim the same hour at the Bazaar well.",
    needs: 'guild_hall', scenes: ['q_board_pump_rights'] },
  { id: 'lame_horse', title: 'A Lame Horse in the Yard', nights: 1, place: 'Teslandia \u00b7 the guild yard',
    hook: 'A carter\'s horse went lame in the guild yard and will not take the afternoon post.',
    pitch: 'See to the lame horse, and earn a favor that still keeps the party in the capital.',
    skill: 'medicine', dc: 14, word: 'Medium', reward: '25 XP and a carter\'s favor',
    writeIn: "I'll see to the lame horse in the guild yard and get it standing if I can.",
    needs: 'guild_hall', scenes: ['q_board_lame_horse'] },
  { id: 'night_stamp', title: 'The Dusk Stamp', nights: 1, place: 'Teslandia \u00b7 the guild hall',
    hook: 'A traveler needs a guild stamp before the doors close, and the clerks have already gone in.',
    pitch: 'Get a guild-hall stamp for a traveler before dusk, by asking or by slipping in.',
    skill: 'persuasion', dc: 14, word: 'Medium', reward: '25 XP and 1 gp',
    writeIn: "I'll try to get a guild stamp for the traveler who needs one before the doors close at dusk.",
    needs: 'guild_hall', scenes: ['q_board_night_stamp'] },
]


function sceneTxt(q, part = 1) {
  const dc = q.dc;
  const last = part === q.nights || q.nights === 1;
  const id = q.scenes[part - 1] || (q.scenes[0] + '_2');
  return {
    id, quest: q.id, board: true, adventure: 'a1', title: last && q.nights > 1 ? q.title + ' (finish)' : q.title, place: q.place, bg: /inn/.test(q.place) ? 'tavern' : 'city', time: 'Afternoon',
    prose: [
      part === 1 ? (q.hook + ' ' + q.pitch) : ('The job is still open: ' + q.pitch),
      'This is a short guild-board job in Teslandia\u2019s capital. Harold is already home. Take the job, wrap it in a night or two, and come back to the board when you want another.',
    ],
    quote: { who: 'A guild notice', text: `\u201c${q.title}. ${q.nights === 1 ? 'A day\'s work.' : 'A day or two, no more.'} Pay on proof.\u201d` },
    moves: [
      { id: 'job', label: q.writeIn, check: { skill: q.skill, dc }, success: { text: last ? 'The job comes off, more or less the way a short job should.' : 'You get a solid start on the job. One more short night should finish it.', effects: [{ xp: 25, who: 'self', why: 'guild-board job' }] }, failure: { text: 'It does not come off today, though the notice is still on the board tomorrow.', effects: [] } },
    ],
    freeDc: dc, absentText: 'Stays with the party and keeps an eye on the street.',
    after: { effects: [{ quest: { id: q.id, status: last ? 'done' : 'started', title: q.title } }] },
    next: last ? 'Back to the guild hall, and the board, when they want another short job.' : 'One more short night should finish this, then back to the guild hall.',
  };
}
// A battle job: scene 1 is the prep night (skill moves; its resolve starts the fight), then one scene per round.
// Every fight scene carries the same victory pay-out, so the quest closes on whichever night the last foe falls.
function battleScenes(q) {
  const j = BATTLE_JOBS[q.id]; const f = j.fight;
  const victory = { effects: [
    { quest: { id: q.id, status: 'done', title: q.title } },
    { xp: GUILD_QUEST_XP, who: 'party', why: 'guild quest complete', fromNight: QUEST_XP_NIGHT }, // +100 XP each from Night 67 on
    bounty(j.bountyCp),
    { flag: q.id + '_done', flagText: f.victory },
  ] };
  const loot = { board: BATTLE_JOB_BOARD_ROLLS };
  const startBattle = { name: f.name, kind: 'battle', loot, map: f.map, partyPos: PARTY_POS, foes: f.foes, ...(f.script ? { script: f.script } : {}) };
  const prep = {
    id: q.scenes[0], quest: q.id, board: true, adventure: 'a1', title: q.title, place: j.place, bg: j.prep.bg, time: j.prep.time,
    prose: [...j.prep.prose, 'This is a guild-board job in Teslandia\u2019s capital with a fight at the end of it. Tonight is the prep; the fight starts when this night resolves, and battle orders are due the night after.'],
    quote: j.prep.quote,
    moves: j.prep.moves.map(m => ({ id: m.id, label: m.label, check: { skill: m.skill, dc: 14 }, hint: m.hint,
      success: { text: 'That goes well, and the fight to come will start on better terms.', effects: [{ xp: 25, who: 'self', why: 'job prep' }, { flag: q.id + '_edge_' + m.id, flagText: m.edge }] },
      failure: { text: 'It does not quite come off, though no harm done. The fight will start on the terms it starts on.', effects: [] } })),
    freeDc: 14, absentText: 'Stays with the party and helps carry things. No roll.',
    after: { effects: [{ quest: { id: q.id, status: 'started', title: q.title } }], startBattle },
    next: `Tomorrow: ${f.name}. Battle orders stay open until everyone locks.`,
  };
  const rounds = q.scenes.slice(1).map((id, i) => {
    const r = i + 1;
    return {
      id, quest: q.id, board: true, adventure: 'a1', battle: true, title: r === 1 ? f.name : `${f.name} (cont.)`, place: f.place, bg: f.bg, time: f.time,
      prose: r === 1 ? [...f.opening] : [...(f.previously?.[r] ? [f.previously[r]] : []), `The fight (${f.name}) goes on at ${f.place}. The table has stopped for new orders: set where you move, what you do, and a standing order for when things go wrong. The fight picks up where it stopped and plays to the end of that round, then the table stops again.`],
      ...(r === 1 ? { quote: f.quote } : {}),
      moves: [], freeDc: 14, absentText: 'Fights on their preset stance.',
      after: { victory },
      next: `The fight goes on. Orders for the next round are due after this one resolves.`,
    };
  });
  return [prep, ...rounds];
}
function allBoardScenes() {
  const out = [];
  for (const q of BOARD_QUESTS) {
    if (q.battle) { out.push(...battleScenes(q)); continue; }
    const scenes = q.scenes.slice();
    if (q.nights > 1 && scenes.length < 2) scenes.push(scenes[0] + '_2');
    q.scenes = scenes;
    for (let part = 1; part <= q.nights; part++) out.push(sceneTxt(q, part));
  }
  return out;
}
export const BOARD_SCENES = allBoardScenes();

// A guild-board day (Wes, Nov 29 2026: "start a new guild quest the next day"). Same pattern as Night 55: the party is at the capital's
// guild hall with the Guildhall Bazaar open (shop: 'capital'), nobody has picked a job yet, and the table chooses from the board (Gear tab,
// tap a job to fill the write-in box) or by writing it in. The GM opens the picked job's prep night after this one resolves.
// It starts no quest, sets no flag, awards nothing and starts no battle: picking is the players' call.
export const GUILD_BOARD_DAY_SCENE = {
  id: 'a2_board_day', adventure: 'a1', title: 'The Guild Board', place: 'Teslandia \u00b7 the guild hall', bg: 'city', time: 'Morning', shop: 'capital',
  prose: [
    'Previously: False Hold-Marks is done. The Chalk Hand and his bought guards are in the yard cells, the carters have their wagons back, and the party was paid 10 gp and 103 XP each.',
    'The party wakes at the Leaking Tankard II to a bright capital morning, rested and fed and (mostly) in one piece. The guild yard is quiet, the chalk has been scrubbed off every wagon, and the guild hall has the pleasantly busy sound of a place that has just caught a forger.',
    'The mission board on the wall of the Bazaar has been rearranged. The False Hold-Marks notice is gone. Three battle jobs are left on it: **The Melt Day**, **The Walking Day-Book**, and **Something Under the Bazaar**. There are a few short one-night notices pinned among them too.',
    'Nothing is signed. Look the board over, spend some coin at the Bazaar if you like, and tell the table which job you want. Tap a job on the board in the Gear tab to put it in tonight\u2019s write-in box, or write your own. Whichever job the table picks is the next night.',
  ],
  quote: { who: 'The guild hall clerk, pinning up a notice', text: '\u201cTake your time, but not all of it. The notices that get read first get taken first, and the Melt Day does not wait for anyone.\u201d' },
  moves: [],
  freeDc: 14, absentText: 'Reads the board with the others and lets the table decide. No roll.',
  after: { effects: [] },
  next: 'Whichever job the table picks, its prep night is next.',
};
export const GUILD_BOARD_SCENES = [GUILD_BOARD_DAY_SCENE];

export const TOWN_LOOT = {
  fenwick: { shop: 'fenwick', typical: 'Common village stock; two potions of healing; no uncommon magic.', coinHint: 'A light purse if a job pays in town, 1\u20132 gp each.' },
  tollford: { shop: 'tollford', typical: 'Post-town stock, a cure-wounds scroll, two potions of healing; no uncommon magic.', coinHint: 'A clerk\'s purse or a post-bag spill, 2\u20134 gp each.' },
};

export function inSettlement(scene = {}) {
  const shops = Array.isArray(scene.shops) && scene.shops.length ? scene.shops : (scene.shop ? [scene.shop] : []);
  const p = `${scene.place || ''} ${shops.join(' ')} ${scene.bg || ''}`.toLowerCase();
  return !!(shops.length || /thimbleby|capital|tankard|guild|city|town|hamlet|fenwick|tollford|square|inn|bazaar/.test(p));
}

// The Teslandia mission board is only at the capital guild hall, never in Thimbleby or "any town".
// Gate on the scene's place/title (or a content-only scene.guildHall flag). shop: 'capital' is the
// Guildhall Bazaar and is not enough. Nothing is written to the save.
export function atGuildHall(scene = {}) {
  if (scene && scene.guildHall === true) {
    return !/thimbleby/i.test(`${scene.place || ''} ${scene.title || ''}`);
  }
  const p = `${scene.place || ''} ${scene.title || ''}`.toLowerCase();
  if (!p || /thimbleby/.test(p) || /bazaar/.test(p)) return false;
  return /guild\s*hall|guildhall/.test(p);
}

// The job list is only under the Teslandia guild shop catalog (shop id capital), never by place alone.
export function atGuildShop(scene = {}) {
  const shops = Array.isArray(scene.shops) && scene.shops.length ? scene.shops : (scene.shop ? [scene.shop] : []);
  return shops.includes(GUILD_SHOP_ID);
}

export function mainQuestStatus(story = {}) {
  const f = story.flags || {};
  return f[MAIN_QUEST_DONE] ? 'done' : 'started';
}

export function startedSideCount(story = {}) {
  const longform = questBoard(story).filter(q => q.status === 'started').length;
  const q = story.quests || {};
  const board = BOARD_QUESTS.filter(b => q[b.id]?.status === 'started').length;
  return longform + board;
}

export function boardQuestStatus(q, story = {}, scene = {}) {
  const st = story.quests?.[q.id]?.status;
  if (st) return st;
  const open = (q.needs === 'guild_hall' || q.needs === 'settlement') ? atGuildShop(scene) : (q.needs || []).every(k => story.flags?.[k]);
  return open ? 'available' : 'locked';
}

export function listedBoardQuests(story = {}, scene = {}) {
  return BOARD_QUESTS.map(q => ({ ...q, kind: 'side', status: boardQuestStatus(q, story, scene) }));
}

export function currentMissions(story = {}, scene = {}) {
  const main = { ...MAIN_QUEST, status: mainQuestStatus(story) };
  const longform = questBoard(story).filter(q => q.status === 'started').map(q => ({
    id: q.id, kind: 'side', title: q.title, pitch: q.pitch, reward: q.reward, status: q.status,
    writeIn: `We take the job: ${q.title}.`,
  }));
  const board = listedBoardQuests(story, scene);
  const sides = [...longform, ...board.filter(q => q.status === 'started' || q.status === 'available')];
  const started = sides.filter(q => q.status === 'started');
  const available = board.filter(q => q.status === 'available');
  const cap = SIDE_QUEST_CAP;
  return { main, active: started, available: atGuildShop(scene) ? available : [], cap, atCap: started.length >= cap, startedCount: started.length, showBoard: atGuildShop(scene) };
}

export function ideaById(id, story = {}, scene = {}) {
  return suggestedIdeas(story, scene).find(x => x.id === id) || listedBoardQuests(story, scene).find(x => x.id === id) || null;
}

export function suggestedIdeas(story = {}, scene = {}) {
  const m = currentMissions(story, scene);
  const out = [];
  const moves = Array.isArray(scene?.moves) ? scene.moves : [];
  if (m.main.status !== 'done' && moves.length) {
    for (const mv of moves.slice(0, 3)) {
      out.push({ id: 'move:' + mv.id, kind: 'idea', missionId: MAIN_QUEST_ID, mission: 'Main quest', label: mv.label, hint: mv.hint || m.main.pitch, text: mv.label });
    }
  }
  if (!out.length && m.main.status !== 'done') {
    out.push({ id: 'main', kind: 'idea', missionId: MAIN_QUEST_ID, mission: 'Main quest', label: m.main.writeIn, hint: m.main.pitch, text: m.main.writeIn });
  }
  for (const q of m.active) {
    if (out.length >= 3) break;
    const text = q.writeIn || `We keep at the job: ${q.title}.`;
    out.push({ id: 'side:' + q.id, kind: 'idea', missionId: q.id, mission: q.title, label: text, hint: q.pitch, text });
  }
  return out.slice(0, 3);
}

export function pickWriteIn(id, story = {}, scene = {}) {
  const idea = ideaById(id, story, scene);
  if (idea?.text) return idea.text;
  if (idea?.writeIn) return idea.writeIn;
  return '';
}

const SKILL_NAME = { athletics: 'Athletics', acrobatics: 'Acrobatics', sleight_of_hand: 'Sleight of Hand', stealth: 'Stealth', arcana: 'Arcana', history: 'History', investigation: 'Investigation', nature: 'Nature', religion: 'Religion', animal_handling: 'Animal Handling', insight: 'Insight', medicine: 'Medicine', perception: 'Perception', survival: 'Survival', deception: 'Deception', intimidation: 'Intimidation', performance: 'Performance', persuasion: 'Persuasion' };

export function skillName(skill) {
  const s = String(skill || '').trim();
  if (!s) return '';
  return SKILL_NAME[s] || s.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

// Recap line: "Stealth \u00b7 Medium (DC 11)"
export function ruledCheckLine(entry) {
  const c = entry?.check; if (!c) return null;
  const skill = skillName(c.skill || c.label);
  const word = entry.dcCall?.word || c.word;
  const dc = entry.dcCall?.dc ?? c.dc;
  if (!skill || word == null || dc == null) return null;
  return `${skill} \u00b7 ${word} (DC ${dc})`;
}

export function recapScope(result = {}) {
  const entries = result.entries || [];
  const battle = result.battle;
  const bigBattle = !!(battle && (battle.started || battle.round || battle.status || battle.cleared));
  const nat = entries.some(e => e.check && (e.check.nat === 20 || e.check.nat === 1));
  const namedBoss = /gulpwell|tally brisk|dylan|counting thing|director of subversion/i.test(`${battle?.name || ''} ${result.title || ''}`);
  if (bigBattle || namedBoss || nat) return 'full';
  return 'short';
}

export function isBossFight(result = {}, scene = {}) {
  if (scene?.battle && (scene.after?.startBattle?.foes || []).some(f => f.boss)) return true;
  const name = `${result?.battle?.name || ''} ${scene?.title || ''} ${result?.title || ''}`;
  return /gulpwell|director of subversion|counting thing/i.test(name) || !!(result?.battle && (result.battle.boss || result.battle.hasBoss));
}
