// Bot players for the playtest and the Phase 5 sim. They act exactly like a phone would: as themselves, through
// the bog5 rules (dev server or emulator). A sensible move each (never the camp "watch": that one is the human's),
// stance orders in a battle, the suggested level-up picks when they can level, 1 Hit Point Die on a short rest (used only if hurt).
//   node app/test/bots.mjs <night> --pids p2,p3,p4 [--target emulator] [--base http://127.0.0.1:8770/rtdb] [--watch p1]
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { RtdbRest, Bog5Store, unpack } from '../storage.js';
import * as N from '../../engine/src/night.js';
import { suggestPicks, levelUpPlan } from '../../engine/src/levelup.js';
import { deriveSheet } from '../../engine/src/index.js';
import { emuToken } from './emu-token.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
export const botStore = (pid, { emulator = false, base = 'http://127.0.0.1:8770/rtdb' } = {}) => new Bog5Store(new RtdbRest(emulator ? { base: 'http://127.0.0.1:9000', ns: 'c-thug-default-rtdb', auth: async () => ({ query: { auth: emuToken(pid) } }) } : { base, auth: async () => ({ query: { auth: 'dev:' + pid } }) }), { owner: pid });
export const STANCE = { p1: 'support', p2: 'aggressive', p3: 'aggressive', p4: 'aggressive' };
export async function botsAct(n, { pids, emulator = false, base, watch = null, work = path.join(HERE, '..', 'gm', 'work', emulator ? 'emulator' : 'dev') }) {
  const st = pid => botStore(pid, { emulator, base }); const scene = unpack(await st(pids[0]).scene(n)); const camp = await st(pids[0]).campaign();
  const g = N.loadGame(JSON.parse(fs.readFileSync(path.join(work, 'game.json'), 'utf8'))); const taken = new Set(); const done = [];
  for (const pid of pids) { const cid = camp.players?.[pid]?.cid; const c = g.state.chars[cid]; if (!c) continue; const a = { say: '', locked: true };
    if (scene.battle) Object.assign(a, { kind: 'orders', orders: {} });
    else { const mv = (watch === pid && scene.moves.find(m => m.id === 'watch')) || scene.moves.find(m => !taken.has(m.id) && m.id !== 'watch') || scene.moves.find(m => m.id !== 'watch'); taken.add(mv.id); Object.assign(a, { kind: 'move', moveId: mv.id }); }
    if (levelUpPlan(c).canLevel) a.levelUp = suggestPicks(c);
    const rest = N.restInfo(scene); if (rest?.kind === 'short' && deriveSheet(c).hitDice.left > 0) a.rest = { hitDice: 1 };   // the engine stops at full HP
    await st(pid).putStance(STANCE[pid] || 'aggressive'); await st(pid).putAction(n, a);
    done.push(`${pid} ${c.name.split(' ')[0]}: ${a.kind === 'orders' ? 'fights on stance' : 'move ' + a.moveId}${a.levelUp ? ' + level-up picks' : ''}${a.rest ? ' + 1 Hit Die' : ''}`); }
  return { scene, done };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = k => process.argv.includes('--' + k) ? process.argv[process.argv.indexOf('--' + k) + 1] : null;
  const r = await botsAct(Number(process.argv[2]), { pids: (arg('pids') || 'p2,p3,p4').split(','), emulator: arg('target') === 'emulator', base: arg('base') || undefined, watch: arg('watch') });
  console.log(r.done.join('\n'));
}
