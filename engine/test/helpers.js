import { Game, Dice, actions as A, startEncounter } from '../src/index.js';
import { HEROES } from '../samples/heroes.js';
import { quickBuild } from '../src/builder.js';
// Dice that return queued faces first (for exact rule tests), then fall back to the seeded stream
export class Rigged extends Dice { constructor(seed = 'rig') { super(seed); this.q = []; } push(...f) { this.q.push(...f); return this; } die(s) { if (this.q.length) { const f = this.q.shift(); if (f < 1 || f > s) throw new Error(`rigged face ${f} for d${s}`); return f; } return super.die(s); } }
export function party(seed = 'test', dice) { const g = new Game({ seed, dice }); for (const h of Object.values(HEROES)) A.addCharacter(g, h); return g; }
export function solo(spec, dice) { const g = new Game({ seed: 'solo', dice }); A.addCharacter(g, spec); return g; }
export const PARTY_POS = [{ cid: 'biggus', pos: [2, 5] }, { cid: 'cumbeard', pos: [2, 6] }, { cid: 'edgington', pos: [1, 4] }, { cid: 'skynflute', pos: [1, 7] }];
export function duel(g, cid, monster, { pos = [3, 3], fpos = [4, 3], over = {} } = {}) { return startEncounter(g, { name: 'duel', party: [{ cid, pos }], foes: [{ monster, pos: fpos, ...over }] }); }
export { quickBuild, A, HEROES };
