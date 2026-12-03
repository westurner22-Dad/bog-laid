# BoG V · The narration voice (locked Phase 5 note 1, Wes, Nov 13 2026)

Wes, after his solo playtest: keep the humor, but make the narrative feel more natural, with an easy flow and a
comfort flair, in the style of **Merchant Crab** by H0st (Royal Road, https://www.royalroad.com/fiction/68106/merchant-crab).
He approved the Night 1 opening of "The Toll at Grudge Bridge" (`app/content/testadv.js`) as the target, verbatim
("Yes. I like it", 3:22 PM PT). Every scene, result, recap and Session 0 line is written in this voice.

## The voice in seven rules
1. **Unhurried and cozy.** Open on warm sensory detail (a kettle, the light, the smell of a place) before the problem.
   Let sentences run long and loose, joined with commas and "and", rather than stacking short punchlines.
2. **Close third person** on the people in the scene (and "you" for the heroes in scenes and results). Stay with one
   character's small pride, small pleasures and small worries at a time.
3. **Humor comes from character**, never from the narrator mugging: an NPC's dignity, a goat's opinions, a clerk's love of
   forms. The narrator is wry and kind, and notices things ("which was rude ... which was ruder").
4. **Wholesome at heart.** Kindness gets noticed and paid back. Villains are petty and bureaucratic; they are funny, never
   cruel on the page. Adult humor (SETTING.md) is still allowed in NPC dialogue, used lightly. Soros is never the joke.
5. **Facts stay exact.** The voice never changes a name, number, DC, effect, flag or outcome. A failure still clearly fails
   and a success clearly succeeds; the narration validator (`engine/src/night.js`) must pass.
6. **Short results still flow.** Move results may be one to three sentences, but each reads as a small moment with a
   gentle landing, not a one-liner.
7. **Instructions stay plain.** Cutoffs, rests and orders ("Battle orders are due tomorrow by 9:00 PM PT") are said
   clearly; the warmth goes around them, not into them.

## The target (Night 1 opening, approved verbatim)
> The road out of Teslandia wandered the way good roads do, in no particular hurry, until it reached a river the color of
> weak tea and simply stopped, as if it had decided it had done enough for one day. The only way across was Grudge Bridge,
> an old stone thing worn soft in the middle by a few hundred years of carts. On the near bank, under a patched tarp hung
> with saucepans that clinked whenever the breeze felt chatty, the Mother of Grudges was minding the last honest stall
> before the gray. She had a kettle on. She always had a kettle on, partly for the tea and partly because nothing makes a
> customer feel welcome like steam.

## Before and after (a move result)
- Before: "The goat wins. You spend the evening smelling of goat, which is at least honest."
- After: "The goat has the better of the argument, as goats usually do, and you spend the rest of the evening smelling
  faintly of goat. It is, at least, an honest smell, and the children think it is the funniest thing they have seen all week."

## Where it applies
- Scene prose, quotes, move success/failure texts, absent texts, rest interruptions and "next" teasers in `app/content/*.js`.
- Session 0 narration in `app/forge-text.js`.
- The GM's nightly narration: `gm draft <n>` prints a skeleton in this voice; the GM rewrites it in this voice and runs
  `gm narrate <n> --file ...` (the validator checks the facts, not the style).
- Status: `content/testadv.js`, `forge-text.js`, the `gm draft` skeleton and the engine's default texts are rewritten.
  `content/arc1.js` and `content/sidequests.js` (the friends' campaign) get the same pass when Arc 1 is prepared.
