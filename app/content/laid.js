// BoG: L.A.I.D. · Lutes, Alibis & Illicit Dungeons · Act 1 "The Shuttered Circuit" · nights as data the nightly loop plays.
// Player-safe content only: each night is added here when the GM opens it. The GM campaign bible lives outside this repo.
// Every check is SRD 5.2.1 (skill + DC); authored DCs are difficulty words (9 Easy / 14 Medium / 19 Hard), remapped on open
// to the current v3 scale (Easy 6 / Medium 11 / Hard 16). Effects are engine events (xp, coin in cp, item, flag, inspiration).
export const ADVENTURE = { id: 'laid1', arc: 1, title: 'Act 1 \u00b7 The Shuttered Circuit', level: 3,
  blurb: 'Yäest\u2019s favorite house on Lantern Row has been boarded up overnight. Biggus has opinions about that.' };

export const NIGHTS = [
  { n: 1, id: 'laid1n1', adventure: 'laid1', title: 'Last Call for the Gilded Lily', place: 'Lantern Row \u00b7 Gildmoor', bg: 'city', time: 'Dusk',
    prose: [
      'For the first time anyone in Gildmoor can remember, Y\u00e4est of Nutrient is not singing.',
      'The Brass Bedpost is a riverside tavern that smells of fried onions and wet rope, and on any other night Y\u00e4est would be standing on its best table by now, halfway through a ballad nobody asked for. Tonight he is slumped in the corner booth with his lute across his knees and every one of its strings hanging loose, staring into a cider that went flat an hour ago. Biggus notices because the room is quiet enough to hear the dice game in the back, and in his experience a quiet room around Y\u00e4est is never good news.',
      'When Biggus slides into the booth and asks what is wrong, Y\u00e4est lets out the long, theatrical sigh of a man who has been waiting all evening for someone to ask. The Gilded Lily, his favorite house on Lantern Row and, in his words, \u201cthe only establishment in this town that ever appreciated my bridge sections,\u201d was boarded up overnight with no warning and no farewell. Biggus listens, and somewhere between the second sigh and the third the matter stops being only about his friend. A house that pays its taxes and keeps its customers happy has been shut without a fair hearing, and Waukeen teaches that honest trade, freely made, is a sacred thing. Biggus drains his ale, stands, and tells Y\u00e4est to fetch his coat.',
      'Lantern Row is three streets uphill, and tonight half of its red lamps are dark. The Gilded Lily sits on the corner with fresh pine boards across its gilded door and a closure notice nailed at eye height, though a faint light still burns behind the shutters upstairs. Before Biggus can raise a fist to knock, a woman in a green silk robe on the next stoop over drops her pipe, points straight at Y\u00e4est, and shrieks his name loud enough to wake the whole street.',
    ],
    quote: { who: 'Rosie Thorne, on the stoop beside the Gilded Lily', text: '\u201cY\u00c4EST! You still owe me for the sonnet! Fourteen lines and not one of them rhymed with my name, and I framed it anyway. Get over here, you menace.\u201d' },
    moves: [
      { id: 'proprietor', label: 'Knock until the proprietor answers, and ask who shut the Lily', tags: ['talk'], check: { skill: 'persuasion', dc: 14 }, hint: 'Someone is still upstairs. A paladin\u2019s honest face and a bard\u2019s very familiar one might get the door open.',
        success: { text: 'Madame Odette Velour opens the side door just wide enough to be persuaded, and then all the way. Over cold tea in the shuttered parlor she tells you the Lily is not the only one: two other houses on the Row have been boarded up in a fortnight, each with the same notice, and every proprietor who argued had a visit the next night from men in grey sashes. Nobody will say who pays them.', effects: [{ flag: 'circuit_closures', flagText: 'Madame Odette says three houses on Lantern Row have closed in a fortnight under the same notice, and grey-sashed men visit anyone who argues' }, { xp: 25, who: 'self', why: 'got Madame Odette to open the door' }] },
        failure: { text: 'Madame Odette speaks only through the letterbox and will not open the door to anyone tonight, not even Y\u00e4est. She says it is not just the Lily, that it is not safe to ask about it in the street, and that you should come back when the Row is quieter.', effects: [{ flag: 'odette_spooked', flagText: 'Madame Odette is too frightened to open the Lily\u2019s door; she says it is not just her house' }] } },
      { id: 'notice', label: 'Read the closure notice nailed to the boards', tags: ['lore'], check: { skill: 'investigation', dc: 9 }, hint: 'Official-looking, freshly nailed, and very sure of itself.',
        success: { text: 'The notice cites a \u201cGildmoor Ordinance on Public Decency,\u201d carries a wax seal shaped like a closed eye, and is signed on behalf of a magistrate. The ink is a week old, but the seal was pressed in a hurry: the wax sits on top of the signature, as if the seal came first and somebody filled in the name afterward.', effects: [{ flag: 'closed_eye_seal', flagText: 'the closure notice bears a closed-eye seal pressed before the magistrate\u2019s name was signed' }, { xp: 25, who: 'self', why: 'read the closure notice closely' }] },
        failure: { text: 'It is very long and very official, and by the third \u201cwhereas\u201d your eyes slide right off it. You do notice that it matches, word for word, the notice two doors down.', effects: [] } },
      { id: 'rosie', label: 'Catch up with Rosie on the stoop and let her talk', tags: ['talk'], check: { skill: 'persuasion', dc: 9 }, hint: 'She clearly knows Y\u00e4est very well. Whether she is happy to see him is still being decided.',
        success: { text: 'Rosie forgives the sonnet, mostly, and tells you what the Row is too frightened to say out loud. The grey sashes call themselves the Decency Wardens, they turned up the same week the first house closed, and not one of them has ever been seen buying anything on Lantern Row, which in her professional opinion is the most suspicious thing about them.', effects: [{ flag: 'decency_wardens', flagText: 'Rosie says the grey sashes call themselves the Decency Wardens and arrived the week the first house closed' }, { xp: 25, who: 'self', why: 'let Rosie talk' }] },
        failure: { text: 'Rosie spends the whole conversation on the sonnet, then on the two other times Y\u00e4est promised her a sequel, and by the time she remembers there is a crisis on the street she has to go inside. She winks at Biggus on her way in, which does not help.', effects: [] } },
      { id: 'watch', label: 'Watch the dark end of the Row while the others talk', tags: ['notice'], check: { skill: 'perception', dc: 14 }, hint: 'Half the lamps are out. Someone might be counting who comes to knock.',
        success: { text: 'Two figures in grey sashes are leaning in an alley mouth across the street, pretending to share a pipe while they watch the Lily\u2019s door. When they see you watching back they leave without hurrying, heading toward the river, and one of them stops to nail another notice to a lamppost on the way.', effects: [{ flag: 'wardens_seen', flagText: 'two grey-sashed watchers left Lantern Row toward the river, posting notices as they went' }, { xp: 25, who: 'self', why: 'spotted the watchers on the Row' }] },
        failure: { text: 'The dark end of the Row stays dark. If anyone is out there, they are better at waiting than you are at looking.', effects: [] } },
    ],
    freeDc: 14, absentText: 'Stays a step behind on Lantern Row, nodding along while the others do the talking. No roll.',
    after: { effects: [] },
    next: 'Next: whatever the Lily\u2019s proprietor knows, and how far the closures reach along Lantern Row.' },
  { n: 2, id: 'laid1n2', adventure: 'laid1', title: 'The Rumor Mill', place: 'Lantern Row \u00b7 Gildmoor', bg: 'city', time: 'Evening', shop: 'wet_whistle',
    prose: [
      'Previously: Biggus read the Lily\u2019s closure notice and caught a closed-eye seal that had been pressed before the magistrate\u2019s name was signed, Y\u00e4est talked Madame Odette into opening the side door, and she said two other houses on the Row have been boarded up the same way, with men in grey sashes visiting anyone who argues.',
      'The walk down Lantern Row is short and strangely quiet. The Velvet Glove is already behind boards, its sign still swinging, and on the stoop a woman in a high collar and too many rings is smoking as if the closure were a personal insult. She takes one look at Y\u00e4est, lifts an eyebrow, and says, \u201cLifetime,\u201d in a tone that could cut glass. This is Countess Coco LaCroupe, and she is not finished with him.',
      'Two doors farther on, the Wet Whistle is still open, though a fresh notice marked \u201cpending\u201d has been nailed beside the lamp. The twins Juniper and Jasmine are sharing a stool in the doorway, and Old Marge Mallow is behind the back-bar stall with a ledger and a look that has taught more than one young musician how to hold a lute. The room smells of cheap perfume and fried onions, and the owner, Cal \u201cCork\u201d Merriweather, is trying to look like a man who has not already started packing.',
    ],
    quote: { who: 'Cork Merriweather, wiping a clean glass for the third time', text: '\u201cIf you\u2019re here to sing, the stage is closed. If you\u2019re here to spend, the bar is open. If you\u2019re here about that notice, keep your voice down.\u201d' },
    moves: [
      { id: 'pattern', label: 'Compare the closure notices and see if they follow a pattern', tags: ['lore'], check: { skill: 'insight', dc: 14 }, hint: 'Odette said the same notice went up on three houses. The order of it may mean something.',
        success: { text: 'Laid side by side, the notices are not random. They follow the order of a certain bard\u2019s old circuit down the Row, house by house, as if someone had a playbill and a grudge. The Wet Whistle is next if the pattern holds.', effects: [{ flag: 'closure_circuit', flagText: 'the closures follow the order of Yäest\u2019s old gigs down Lantern Row, and the Wet Whistle is next' }, { xp: 25, who: 'self', why: 'read the pattern in the closures' }] },
        failure: { text: 'The notices are ugly, official, and almost identical, and if there is a pattern in the dates it does not want to be seen tonight.', effects: [] } },
      { id: 'paymaster', label: 'Ask around about who pays the men in the grey sashes', tags: ['notice'], check: { skill: 'investigation', dc: 14 }, hint: 'Somebody is funding a very tidy campaign of notices. Coin leaves a trail, even when people are frightened.',
        success: { text: 'A barman who does not want his name used says the grey sashes collect their pay from a clerk, not from the town watch, and that the chits he has glimpsed were stamped by a house farther up the Row, one that is still open and still taking coin. He will not say which house in front of a full room.', effects: [{ flag: 'pay_chits', flagText: 'the grey sashes are paid by a clerk, with chits stamped by a still-open house farther up the Row' }, { xp: 25, who: 'self', why: 'traced who pays the grey sashes' }] },
        failure: { text: 'People go quiet when the sashes are mentioned, or they laugh too loudly, and the only thing you learn is that fear is cheaper than information tonight.', effects: [] } },
      { id: 'stakeout', label: 'Talk Cork into letting you stay and watch the Whistle', tags: ['talk'], check: { skill: 'persuasion', dc: 14 }, hint: 'A pending notice means the sashes may be back. Cork would rather not be alone when they are.',
        success: { text: 'Cork has been hoping someone with a sword and someone with a mouth would offer. He agrees to keep the back room open and the front lamps lit, and he will not throw you out if trouble comes to serve that notice.', effects: [{ flag: 'whistle_stakeout', flagText: 'Cork Merriweather will let the party stay and watch the Wet Whistle' }, { xp: 25, who: 'self', why: 'talked Cork into a stakeout' }] },
        failure: { text: 'Cork thanks you for your concern and asks you, very politely, not to make his pending notice worse by looking like trouble. You may drink, you may shop the back bar, and you may come back tomorrow.', effects: [] } },
      { id: 'coco', label: 'Let Coco have her say on the Velvet Glove\u2019s stoop', tags: ['talk'], check: { skill: 'persuasion', dc: 9 }, hint: 'She already has a nickname for Yäest, and she is not going inside until she has used it.',
        success: { text: 'Coco is willing, after a sufficient amount of theater, to talk about more than old scores. She confirms the Glove went up the same week as the Lily, and she has seen the grey sashes collect something that looked like pay, though she was too angry to follow them.', effects: [{ flag: 'glove_same_week', flagText: 'Coco says the Velvet Glove was boarded the same week as the Lily, and she saw the grey sashes collect what looked like pay' }, { xp: 25, who: 'self', why: 'let Coco talk' }] },
        failure: { text: 'Coco would rather rehearse an old argument than discuss a crisis, and by the time she has finished you know a great deal about a disputed lifetime pass and very little about the boards on her door.', effects: [] } },
    ],
    freeDc: 14, absentText: 'Stays at the Whistle\u2019s bar, lets the others do the asking, and tries not to catch Marge\u2019s eye. No roll.',
    after: { effects: [],
      startBattle: {
        name: 'Notice Served', kind: 'brawl',
        map: { w: 10, h: 8, terrain: {
          '0,2': 'wall', '1,2': 'wall', '2,2': 'wall',
          '0,6': 'wall', '1,6': 'wall', '2,6': 'wall',
          '0,3': 'wall', '0,4': 'wall', '0,5': 'wall',
          '2,3': 'wall', '2,6': 'wall',
          '4,6': 'difficult', '7,2': 'difficult'
        } },
        partyPos: [[1, 4], [1, 5]],
        foes: [
          { monster: 'tough', name: 'Sergeant Brask', pos: [6, 4], uid: 'brask', tier: 'Easy', acAdj: 0, defeatText: 'Sergeant Brask has had enough of this door and is already backing into the dark, one hand on a pay chit.' },
          { monster: 'bandit', name: 'Warden Thug', pos: [5, 3], uid: 'thug1', tier: 'Easy', acAdj: -1, defeatText: 'The first grey sash sits down hard in the street and lets go of his hammer and his notice.' },
          { monster: 'bandit', name: 'Warden Thug', pos: [5, 5], uid: 'thug2', tier: 'Easy', acAdj: -1, defeatText: 'The second grey sash drops his notice in a puddle and looks as if he would rather be paid somewhere else.' }
        ]
      }
    },
    next: 'Next: the grey sashes have come to serve the pending notice, and the Wet Whistle\u2019s door is the argument.' },


  { n: 3, id: 'laid1n3', adventure: 'laid1', title: 'Notice Served', place: 'The Wet Whistle \u00b7 Lantern Row', bg: 'city', time: 'Night', battle: true,
    prose: [
      'Previously: Biggus talked Cork into keeping the Wet Whistle open and the lamps lit, Y\u00e4est learned the grey sashes are paid by a clerk with chits stamped by a still-open house farther up the Row, and then three men in grey sashes arrived to board the door tonight.',
      'They are in the street with a hammer and a fresh notice already thick with wax. Sergeant Brask stands in the middle of the way; his two thugs have taken the flanks. Biggus and Y\u00e4est are just inside the doorway, which is still, for the moment, a door.',
      'This is a street fight, not a war, on ten-foot squares. The sashes are here to nail that notice up, and if two notices go on the door the Wet Whistle is shut. Set where you move, what you do, and a standing order for when things go wrong. One round plays tonight, then the table stops for new orders.',
    ],
    quote: { who: 'Sergeant Brask, holding the notice like a warrant', text: '\u201cBy order of the magistrate, this establishment is closed. Stand aside and hold the door.\u201d' },
    playerNote: 'The grey sashes will try to nail closure notices to the Wet Whistle\u2019s door. If two notices land, the house is shut (a complication, not the end of the road). Sergeant Brask is the larger man with the mace.',
    moves: [], freeDc: 14, absentText: 'Fights on their preset stance.',
    after: { effects: [] },
    next: 'The fight for the door goes on. Orders for the next rounds stay open until everyone locks.' },

  { n: 4, id: 'laid1n4', adventure: 'laid1', title: 'Notice Served', place: 'The Wet Whistle \u00b7 Lantern Row', bg: 'city', time: 'Night', battle: true,
    prose: [
      'Previously: Biggus set Shield of Faith on Y\u00e4est and shot the north sash, then cut the south sash down as that man ran for the door; Y\u00e4est\u2019s Vicious Mockery washed off Brask and the remaining sash, who still put the first closure notice on the Wet Whistle, and Brask\u2019s mace did not land.',
      'Round 2. Biggus is just outside the doorway at the south jamb. Y\u00e4est is still just inside, and the blessing is still on him. The south sash is down in the street. The north sash is at the door, hurt, with one of the two notices already in the wood. Sergeant Brask has closed to striking distance, mace in hand.',
      'This is still a street fight on ten-foot squares. If a second notice goes on the door, the Wet Whistle is shut. Set where you move, what you do, and a standing order for when things go wrong. One round plays tonight, then the table stops for new orders.',
    ],
    quote: { who: 'Cork Merriweather, from inside the Whistle', text: '\u201cThat is one notice too many already. Do not let them hang the second.\u201d' },
    playerNote: 'One closure notice is already on the Wet Whistle\u2019s door. If a second notice lands, the house is shut (a complication, not the end of the road). Shield of Faith is still up on Y\u00e4est, with Biggus concentrating. Sergeant Brask is the larger man with the mace; the south sash is down.',
    moves: [], freeDc: 14, absentText: 'Fights on their preset stance.',
    after: { effects: [] },
    next: 'The fight for the door goes on. Orders for the next rounds stay open until everyone locks.' },

  { n: 5, id: 'laid1n5', adventure: 'laid1', title: 'Notice Served', place: 'The Wet Whistle \u00b7 Lantern Row', bg: 'city', time: 'Night', battle: true,
    prose: [
      'Previously: Biggus landed Searing Smite on Sergeant Brask; Y\u00e4est\u2019s True Strike dropped the last thug before a second notice could go up; Brask burned, failed to throw the fire off, and missed Biggus with the mace.',
      'Round 3. Both grey sashes are down in the street. One closure notice is already on the Wet Whistle\u2019s door. Sergeant Brask is still standing, still burning, still close enough to swing at Biggus. Biggus is at the south jamb. Y\u00e4est has come up into the doorway, and Shield of Faith is still on him.',
      'This is still a street fight on ten-foot squares. Set where you move, what you do, and a standing order for when things go wrong. One round plays tonight, then the table stops for new orders.',
    ],
    quote: { who: 'Sergeant Brask, the fire still on his sash', text: '\u201cIt is one door and one man. Hold the line.\u201d' },
    playerNote: 'Only Sergeant Brask remains. One closure notice is already on the door. Shield of Faith is still up on Y\u00e4est, with Biggus concentrating. Searing Smite is still burning on Brask.',
    moves: [], freeDc: 14, absentText: 'Fights on their preset stance.',
    after: { effects: [] },
    next: 'The fight for the door goes on. Orders for the next rounds stay open until everyone locks.' },

  { n: 6, id: 'laid1n6', adventure: 'laid1', title: 'The Pearl & Paddle', place: 'The Pearl & Paddle \u00b7 Lantern Row', bg: 'city', time: 'Night',
    prose: [
      'Previously: Biggus\u2019s Divine Smite put Sergeant Brask to flight with a pay chit in his hand; the chit slipped in the street, stamped by the Pearl & Paddle; Fennick the Fop pulled them off the lane before the watch arrived and gave Y\u00e4est The Silk Blindfold of Night Sight.',
      'The Pearl & Paddle is farther up the Row and still open, its lamp a steady red, its door unboarded, and no grey sash in sight. Mother Gussetta Pringle meets them on the threshold with one gold tooth and no patience, and she looks at a paladin and a bard the way a retired pirate looks at weather she has not asked for. Behind her the house is warm and noisy, as if it has not heard that anyone is closing Lantern Row.',
      'Delphine Dewdrop is at the end of the bar with a glass she is not drinking, and she smiles at Y\u00e4est as if they once shared a stage and have not quite settled the bill. Hortensia \u201cHorny\u201d Hollyhock has a goat on a ribbon near the cellar stair, or the goat has her, and the goat is already eyeing someone\u2019s sheet music. Customers keep stepping down toward the wine cellar and coming back tired and happy without, so far as the till is concerned, having paid upstairs.',
    ],
    quote: { who: 'Mother Gussetta Pringle, not moving from the doorway', text: '\u201cWe are not for sale, we are not closed, and I have not decided whether you are staying. Talk or drink. Do not loiter like a writ.\u201d' },
    playerNote: 'The pay chit recovered from Brask is stamped by this house. Mother Gussetta is suspicious of everyone. Delphine and Hortensia clearly know Y\u00e4est. The cellar traffic is odd, and the house has had no notice yet.',
    moves: [
      { id: 'gussetta', label: 'Talk Mother Gussetta into letting you look around', tags: ['talk'], check: { skill: 'persuasion', dc: 11 }, hint: 'She has already decided you might be a problem. A paladin\u2019s honesty, or a bard she has heard of, might make you a different kind of problem.',
        success: { text: 'Gussetta hears them out, gold tooth and all, and decides that a paladin asking after forged notices is at least a more interesting problem than a buyer she has already refused. She will not give them the run of the house, but she will not throw them out, and she will answer a question if it is a good one.', effects: [{ flag: 'gussetta_tolerates', flagText: 'Mother Gussetta will tolerate the party in the Pearl & Paddle, for now' }, { xp: 25, who: 'self', why: 'talked Gussetta into letting them stay' }] },
        failure: { text: 'Gussetta is unmoved. They may drink at the bar like anyone else, and they may keep their questions to a volume that does not frighten the till.', effects: [] } },
      { id: 'delphine', label: 'Sit with Delphine Dewdrop and let her talk', tags: ['talk'], check: { skill: 'performance', dc: 11 }, hint: 'She lights up when she sees Y\u00e4est, as if they once shared a stage and the song is not finished.',
        success: { text: 'Delphine is delighted to see him, and then she is mid-story before anyone has ordered. They sang backup together at a noble\u2019s engagement ball years ago, a number she still calls the banned ballad, and they were both shown the gate for life. She cannot remember the noble\u2019s name. She calls him the Marquis of Something, and she laughs, and she does not know why it would matter now.', effects: [{ flag: 'banned_ballad', flagText: 'Delphine and Y\u00e4est were banned for life from a noble\u2019s engagement ball for a song she calls the banned ballad; she remembers him only as the Marquis of Something' }, { xp: 25, who: 'self', why: 'heard Delphine\u2019s ballad story' }] },
        failure: { text: 'Delphine is warm, and busy, and she squeezes Y\u00e4est\u2019s hand and says they will catch up properly when the room is less full. The story, whatever it is, stays in her glass.', effects: [] } },
      { id: 'hortensia', label: 'Help Hortensia with the goat before it eats someone\u2019s music', tags: ['talk'], check: { skill: 'animal_handling', dc: 11 }, hint: 'The goat on the ribbon is already committed to a career in sheet music. Hortensia looks as if this has happened before, and as if Y\u00e4est had something to do with it.',
        success: { text: 'The goat, whose name is Reginald, is persuaded to leave the music alone for a minute, which Hortensia treats as a miracle and a reunion. She is glad to see Y\u00e4est and will say so at length, and she will keep Reginald off the stairs long enough for a closer look at the house if anyone needs one.', effects: [{ flag: 'reginald_settled', flagText: 'Hortensia and Reginald will help keep the cellar stair clear' }, { xp: 25, who: 'self', why: 'settled Reginald, briefly' }] },
        failure: { text: 'Reginald eats a corner of a playbill and looks proud of himself. Hortensia sighs in a way that suggests this, too, is Y\u00e4est\u2019s fault, and she does not have a free hand for introductions.', effects: [] } },
      { id: 'buyout', label: 'Ask why this house has had no notice, and whether anyone has made an offer', tags: ['lore'], check: { skill: 'insight', dc: 11 }, hint: 'The Lily and the Glove are boarded. The Pearl & Paddle is not. Someone may have tried a friendlier kind of pressure first.',
        success: { text: 'Gussetta, or a bartender who likes living here, will admit that a polite buyer has already come around with a \u201cbuyout\u201d so generous it felt like a threat. She refused. There has been no notice yet, and she talks as if those two facts are related and she does not trust the relationship.', effects: [{ flag: 'paddle_buyout', flagText: 'the Pearl & Paddle has been offered a buyout and has had no closure notice yet' }, { xp: 25, who: 'self', why: 'learned about the buyout offer' }] },
        failure: { text: 'People here are proud of still being open, and pride is a poor source of detail. If there is an offer on the table, nobody wants to be the one who names it tonight.', effects: [] } },
      { id: 'cellar', label: 'Watch the wine-cellar traffic and see why the till is not sharing in it', tags: ['notice'], check: { skill: 'perception', dc: 11 }, hint: 'Customers go down tired and come back happy, and the upstairs book does not seem to know they went.',
        success: { text: 'The cellar door is busy in a way a wine cellar is not, usually, unless the wine is doing work no bottle should have to do. People go down with coin and come back without, looking tired and pleased, and they do not stop at the rooms upstairs. Whatever is under the Pearl & Paddle, it is not only vintage.', effects: [{ flag: 'cellar_traffic', flagText: 'customers vanish into the Pearl & Paddle wine cellar and come back tired and happy without paying upstairs' }, { xp: 25, who: 'self', why: 'noticed the cellar traffic' }] },
        failure: { text: 'The house is crowded, the lamp is red, and people go up and down stairs in any house like this. If the cellar is odd, it is odd in a way that hides in ordinary busy-ness.', effects: [] } },
    ],
    freeDc: 11, absentText: 'Drinks, listens, and keeps an ear on the cellar stair.',
    after: { effects: [] },
    next: 'The Pearl & Paddle is still open, and the chit led them here. What they learn tonight will decide how they go on.' },
];
