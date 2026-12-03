// Players' side of the emulator loop: each acts as themselves (ID-token auth; rules enforced by the emulator).
import { RtdbRest, Bog5Store, LockedError } from '../storage.js';
import { emuToken } from './emu-token.mjs';
const as = pid => new Bog5Store(new RtdbRest({ base: 'http://127.0.0.1:9000', ns: 'c-thug-default-rtdb', auth: async () => ({ query: { auth: emuToken(pid) } }) }), { owner: pid });
const ok = (c, m) => { if (!c) { console.error('FAIL ' + m); process.exit(1); } console.log('ok   ' + m); };
const sc = await as('p1').scene(1); ok(sc && sc.status === 'open' && /^[0-9a-f]{64}$/.test(sc.commit), 'players read the open scene + seed hash');
await as('p1').putAction(1, { kind: 'move', moveId: 'sigil', say: 'Waukeen, itemise this.', locked: true });
await as('p2').putAction(1, { kind: 'move', moveId: 'haggle', locked: true });
await as('p3').putAction(1, { kind: 'free', text: 'I audit the bill line by line.', locked: true });
ok(true, 'three players locked moves (p4 absent)');
let denied = false; try { await as('p2').putAction(1, { kind: 'move', moveId: 'slip', locked: true }, 'p1'); } catch (e) { denied = /401|403|denied|Permission/i.test(String(e.message || e)); }
ok(denied, 'p2 cannot write p1\u2019s action');
let lockedOut = false; try { await as('p1').putHero({ id: 'hero-p1', owner: 'p1', spec: {}, json: '' }); } catch (e) { lockedOut = e instanceof LockedError || /401|403|denied/i.test(String(e.message || e)); }
ok(lockedOut, 'Reforge locked once the adventure started');
let peek = null; try { peek = await as('p2').p.get(['nights', 1, 'actions', 'p1']); } catch { peek = 'denied'; }
ok(peek && peek !== 'denied', 'party seats read each other\u2019s action while the night is open (Phase 5 note 3)');
