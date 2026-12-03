// Issue log on the emulator: a player files from the app (rules enforced), the host seat decides once triaged.
//   node emulator-issues.mjs file   → prints the new issue id
//   node emulator-issues.mjs decide <id> <pick>
import { RtdbRest, Bog5Store } from '../storage.js'; import { emuToken } from './emu-token.mjs'; import * as I from '../issues.js';
const as = pid => new Bog5Store(new RtdbRest({ base: 'http://127.0.0.1:9000', ns: 'c-thug-default-rtdb', auth: async () => ({ query: { auth: emuToken(pid) } }) }), { owner: pid });
const [mode, id, pick] = process.argv.slice(2);
if (mode === 'file') { const i = I.newIssue({ by: 'p2', cat: 'rules', text: 'Thorga\u2019s Second Wind healed 1d10+2 but she is level 3, so it should be 1d10+3.', ctx: { screen: 'night', n: 1 } }); await as('p2').fileIssue(i); console.log(i.id); }
else if (mode === 'decide') { let early = false; try { await as('p2').decideIssue(id, pick); } catch { early = true; } if (!early) { console.error('FAIL non-host decided'); process.exit(1); }
  await as('p1').decideIssue(id, pick, 'B, and add a test'); const v = I.readIssue(await as('p1').p.get(['issues', id])); if (v.status !== 'decided') { console.error('FAIL status ' + v.status); process.exit(1); } console.log(`ok   Wes (host seat) picked ${pick}; a non-host seat was refused`); }
