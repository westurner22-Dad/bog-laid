// Simulation helper: the four players' Forge results (same heroes as the Phase 2 run), saved through the
// dev server AS EACH PLAYER (so the bog5 rules are enforced exactly as they would be for the phone app).
//   node app/test/seed_heroes.mjs [--target emulator] [--base http://127.0.0.1:8770/rtdb] [--only p2,p3,p4]
import * as F from '../../engine/src/forge.js';
import { simParty as partyDrafts } from '../../engine/test/fixtures.js';
import { RtdbRest, Bog5Store } from '../storage.js';
import * as P from '../portrait.js';
import { emuToken } from './emu-token.mjs';
const arg = k => process.argv.includes('--' + k) ? process.argv[process.argv.indexOf('--' + k) + 1] : null;
const EMU = arg('target') === 'emulator'; const base = arg('base') || (EMU ? 'http://127.0.0.1:9000' : 'http://127.0.0.1:8770/rtdb');
const authFor = pid => async () => ({ query: { auth: EMU ? emuToken(pid) : 'dev:' + pid } });
const LOOK = { p1: { hairStyle: 'bald', beard: 'long', glow: 'gold' }, p2: { hairStyle: 'long', glow: 'ember' }, p3: { hairStyle: 'swept', glow: 'violet' }, p4: { glow: 'green' } };
const ONLY = arg('only') ? arg('only').split(',') : null; // playtest: --only p2,p3,p4 when Wes forges his own hero
for (const h of partyDrafts()) { if (ONLY && !ONLY.includes(h.pid)) continue;
  const d = { ...h.draft, look: { ...(h.draft.look || {}), ...LOOK[h.pid] } }; const ev = F.evaluate(d); if (!ev.ok) throw new Error(h.pid + ' ' + ev.errors.join(';'));
  const svg = P.portraitFor(d, ev.ch);
  const s = new Bog5Store(new RtdbRest({ base, ns: EMU ? 'c-thug-default-rtdb' : null, auth: authFor(h.pid) }), { owner: h.pid });
  await s.putHero({ id: 'hero-' + h.pid, owner: h.pid, draft: d, spec: F.toSpec(d), ch: ev.ch, portraitSvg: svg, roles: F.rolesOf(ev.sheet, ev.ch), summary: `${ev.sheet.species} \u00b7 ${ev.sheet.className} 3 (${ev.sheet.subclass}) \u00b7 ${ev.sheet.background}`, savedAt: Date.now() });
  console.log(`${h.pid} forged ${ev.ch.name} (${ev.sheet.className}, AC ${ev.sheet.ac.v}, HP ${ev.sheet.hpMax})`);
}
