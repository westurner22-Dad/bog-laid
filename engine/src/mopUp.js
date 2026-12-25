// Non-boss mop-up finisher: pure checks over a battle snapshot. No dice, no resource spend.
// Combat calls this at round end; tests import it directly.

const GOON_RE = /\b(goon|clerk|thug|guard|watchman|collector|enforcer|doorman|bandit|tough|cultist|scout|spy|pirate|bandit captain)\b/i;
const BEAST_RE = /\b(beast|drake|dragon|ooze|construct|undead|skeleton|zombie|wolf|rat|spider|troll|ogre|hag|wight|armor|golem|wyrmling)\b/i;
const BEAST_TYPES = new Set(['beast', 'dragon', 'ooze', 'construct', 'undead', 'monstrosity', 'plant', 'elemental']);

const hpCur = c => (typeof c?.hp === 'number' ? c.hp : (c?.hp?.cur ?? 0));
const hpMax = c => c?.maxHp ?? c?.max ?? hpCur(c);
const isPc = c => c && (c.kind === 'pc' || c.side === 'pc' || c.side === 'party');
const isFoe = c => c && !isPc(c) && (c.side === 'foe' || c.kind === 'npc' || c.side !== 'party');
const listOf = battle => {
  const raw = battle?.combatants;
  if (!raw) return [];
  return Array.isArray(raw) ? raw : Object.values(raw);
};
const squares = (a, b) => {
  if (!a || !b) return Infinity;
  return Math.max(Math.abs((a[0] ?? 0) - (b[0] ?? 0)), Math.abs((a[1] ?? 0) - (b[1] ?? 0)));
};

export function isBossEncounter(battle) {
  if (!battle) return false;
  if (battle.isBoss === true || battle.boss === true || battle.scene?.boss === true || battle.kind === 'boss') return true;
  return listOf(battle).some(c => c?.boss === true);
}

export function canSurrender(foe) {
  if (!foe) return false;
  if (foe.canSurrender === true || foe.sentient === true) return true;
  if (foe.canSurrender === false || foe.sentient === false) return false;
  const type = String(foe.type || '').toLowerCase();
  if (BEAST_TYPES.has(type)) return false;
  const blob = `${foe.name || ''} ${foe.monster || ''} ${foe.type || ''}`;
  if (BEAST_RE.test(blob) && !GOON_RE.test(foe.name || '')) return false;
  return GOON_RE.test(blob);
}

function standingHeroes(battle) {
  return listOf(battle).filter(c => isPc(c) && hpCur(c) > 0 && !c.fled && !c.surrendered);
}

function livingFoes(battle) {
  return listOf(battle).filter(c => isFoe(c) && hpCur(c) > 0 && !c.fled && !c.surrendered);
}

function heroCritical(c) {
  const max = hpMax(c) || 1;
  return hpCur(c) <= 0 || hpCur(c) <= Math.ceil(max * 0.25);
}

export function mopUpBlockedWhy(battle) {
  if (!battle) return 'no battle';
  if (isBossEncounter(battle)) return 'boss encounter';
  const foes = livingFoes(battle);
  if (foes.length !== 1) return foes.length === 0 ? 'no living foe' : 'more than one living foe';
  const foe = foes[0];
  const hp = hpCur(foe), max = hpMax(foe) || 1;
  if (!(hp > 0)) return 'foe already down';
  if (!(hp <= Math.floor(max * 0.15) || hp <= 5)) return 'foe above mop-up threshold';
  const heroes = listOf(battle).filter(isPc);
  if (heroes.some(h => hpCur(h) <= 0 && !h.fled)) return 'a hero is unconscious';
  if (heroes.some(h => !h.fled && heroCritical(h) && hpCur(h) > 0)) return 'a hero is at critical HP';
  if (!standingHeroes(battle).length) return 'no standing hero';
  return null;
}

function pickMode(battle, foe, heroes, roundLog) {
  const near = heroes.filter(h => squares(h.pos, foe.pos) <= 2);
  if (canSurrender(foe)) {
    const mvp = near[0] || heroes[0];
    return {
      mode: 'comedic_surrender',
      label: 'I QUIT!',
      mvpUid: mvp?.uid || mvp?.cid || null,
      mvpName: mvp?.name || null,
      participants: (near.length ? near : heroes).map(h => h.uid || h.cid),
    };
  }
  if (near.length >= 2) {
    return {
      mode: 'party_pile_on',
      label: 'Pile on!',
      mvpUid: near[0].uid || near[0].cid,
      mvpName: near[0].name,
      participants: near.map(h => h.uid || h.cid),
    };
  }
  const dmg = roundLog?.damageBy || {};
  const ranked = [...heroes].sort((a, b) => (dmg[b.uid || b.cid] || 0) - (dmg[a.uid || a.cid] || 0) || squares(a.pos, foe.pos) - squares(b.pos, foe.pos));
  const squared = near[0];
  const mvp = squared || ranked[0] || heroes[0];
  return {
    mode: 'solo_mvp',
    label: 'Finisher',
    mvpUid: mvp?.uid || mvp?.cid || null,
    mvpName: mvp?.name || null,
    participants: mvp ? [mvp.uid || mvp.cid] : [],
  };
}

function summaryLine(mode, foe, mvpName, participants) {
  const foeName = foe.name || foe.uid;
  if (mode === 'comedic_surrender') return `${foeName} throws down arms and yells "I QUIT!"`;
  if (mode === 'party_pile_on') return `The party piles on ${foeName} and ends the fight.`;
  return `${mvpName || 'A hero'} finishes ${foeName} with a clean mop-up.`;
}

// Returns a structured mopUp object when every trigger passes, otherwise null.
export function evaluateMopUp(battle, roundLog = {}) {
  if (mopUpBlockedWhy(battle)) return null;
  const foe = livingFoes(battle)[0];
  const heroes = standingHeroes(battle);
  const pick = pickMode(battle, foe, heroes, roundLog);
  return {
    mode: pick.mode,
    label: pick.label,
    foeUid: foe.uid,
    foeName: foe.name || foe.uid,
    foeHpBefore: hpCur(foe),
    foeMaxHp: hpMax(foe),
    mvpUid: pick.mvpUid,
    mvpName: pick.mvpName,
    participants: pick.participants,
    resourcesSpent: false,
    summary: summaryLine(pick.mode, foe, pick.mvpName, pick.participants),
  };
}

export function chebyshevSquares(a, b) { return squares(a, b); }
