#!/usr/bin/env node
// BoG V · Phase 5 solo playtest, one command. Local only: the dev server (default) or the Firebase emulator
// (demo project, offline). Never touches live Firebase; publishes nothing outside this machine.
//
//   node app/playtest.mjs              Wes plays p1 (Brother Ledgerton, pre-forged); three test seats are bots
//   node app/playtest.mjs --forge      Wes forges his own hero for p1 first (the Forge, then the table)
//   node app/playtest.mjs --emulator   same, on the Firebase RTDB + Auth emulators (Google sign-in card, auto-linked)
//   node app/playtest.mjs --auto       nobody waits: p1 is a bot too (a smoke test of the whole adventure)
//   node app/playtest.mjs --lan        also serve on this computer's Wi-Fi address, so a phone on the same Wi-Fi can play
//   options: --port 8770 · --nights 10 (safety cap; one-round battle batches can stretch the bridge fight) · --watch (in --auto, p1 keeps watch on the camp night)
//
// Hands-free: each night resolves by itself as soon as all four seats are locked (the bots lock at once, so: when you
// lock). Pressing Enter in this window resolves early anyway (missing seats play their absentee stance).
//
// The adventure is the Phase 5 test adventure "The Toll at Grudge Bridge" (app/content/testadv.js): a talk/scout
// night with the Mother of Grudges' shop, the battle on the bridge (short rest after victory, 1,800 XP: level 4),
// and a camp night with a long rest the Toll Inspector may interrupt. Each night: the bots lock, you play in the
// browser, you press Enter here, and the GM side runs plan → resolve → draft → narrate → publish → verify → open.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import readline from 'node:readline'; import { spawn, spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { RtdbRest, Bog5Store, unpack } from './storage.js';
import * as N from '../engine/src/night.js';
import { deriveSheet } from '../engine/src/index.js';
import { emuToken } from './test/emu-token.mjs';
import * as B from './test/bots.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url)); const ROOT = path.resolve(HERE, '..');
const argv = process.argv.slice(2); const has = k => argv.includes('--' + k); const opt = (k, d) => argv.includes('--' + k) ? argv[argv.indexOf('--' + k) + 1] : d;
const LANF = has('lan') && !has('emulator'); const EMU = has('emulator'), AUTO = has('auto'), FORGE = has('forge') && !AUTO; const PORT = Number(opt('port', 8770)); const MAXN = Number(opt('nights', 10));
const TARGET = EMU ? 'emulator' : 'dev'; const BASE = `http://127.0.0.1:${PORT}`; const WORK = path.join(HERE, 'gm', 'work', TARGET);
const BOTS = FORGE || !AUTO ? ['p2', 'p3', 'p4'] : ['p1', 'p2', 'p3', 'p4'];
const kids = []; const LOG = path.join(HERE, 'gm', 'work', `playtest-${TARGET}.log`);
const say = (...a) => console.log(...a); const dim = s => `\x1b[2m${s}\x1b[0m`; const bold = s => `\x1b[1m${s}\x1b[0m`;
let stopping = false; function bye(code = 0) { stopping = true; for (const k of kids) try { k.kill('SIGTERM'); } catch {} process.exit(code); }
process.on('SIGINT', () => { say('\nstopping the local servers. Bye!'); bye(0); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function up(url, tries = 120) { for (let i = 0; i < tries; i++) { try { const r = await fetch(url); if (r.status < 500) return true; } catch {} await sleep(500); } return false; }
function gm(...args) { const a = [path.join(HERE, 'gm', 'gm.mjs'), ...args.map(String), '--target', TARGET, ...(PORT !== 8770 && !EMU ? ['--base', `${BASE}/rtdb`] : [])];
  const r = spawnSync('node', a, { cwd: ROOT, encoding: 'utf8' }); const out = (r.stdout + r.stderr).trim(); fs.appendFileSync(LOG, `$ gm ${args.join(' ')}\n${out}\n`);
  return { ok: r.status === 0, out }; }
function gmOk(...args) { const r = gm(...args); if (!r.ok) { say(`\n✗ gm ${args.join(' ')} failed:\n${r.out}`); bye(1); } return r.out; }
const store = pid => new Bog5Store(new RtdbRest(EMU ? { base: 'http://127.0.0.1:9000', ns: 'c-thug-default-rtdb', auth: async () => ({ query: { auth: emuToken(pid) } }) } : { base: `${BASE}/rtdb`, auth: async () => ({ query: { auth: 'dev:' + pid } }) }), { owner: pid });
const rl = AUTO ? null : readline.createInterface({ input: process.stdin, output: process.stdout, terminal: false });
// one shared pending line: polling and prompts never steal each other's Enter (works with no terminal attached, too)
let lineP = null; const nextLine = () => lineP ||= new Promise(r => rl.once('line', l => { lineP = null; r(l); }));
const ask = q => { if (AUTO) return Promise.resolve(''); process.stdout.write(q); return nextLine(); };
const lineOr = ms => Promise.race([nextLine(), sleep(ms).then(() => null)]);
function lanUrls() { return Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address)).map(i => i.address); }
// the next 9 PM Pacific cutoff that is still ahead (the table stays open until then)
function pacificDate(ms) { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms)); }
function nightDate(k) { const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', hourCycle: 'h23' }).format(new Date())); return pacificDate(Date.now() + ((h >= 20 ? 1 : 0) + k - 1) * 86400000); }

async function startDev() {
  const k = spawn('node', [path.join(HERE, 'dev-server.mjs'), '--port', String(PORT), '--fresh', ...(LANF ? ['--lan'] : [])], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] }); kids.push(k);
  k.stderr.on('data', d => fs.appendFileSync(LOG, d)); k.on('exit', () => { if (!stopping) { say(`\n✗ the dev server stopped (is port ${PORT} already in use? try --port 8771). Details: ${path.relative(ROOT, LOG)}`); bye(1); } });
  await sleep(400); if (!(await up(`${BASE}/app/index.html`, 40))) { say(`✗ the dev server did not start on port ${PORT} (is something else using it? try --port 8771)`); bye(1); } }
async function startEmu() {
  const E = path.join(ROOT, 'firebase', 'emulator'); const b5 = JSON.parse(fs.readFileSync(path.join(ROOT, 'firebase', 'bog_laid.rules.json')));
  fs.writeFileSync(path.join(E, 'test.rules.json'), JSON.stringify({ rules: { '.read': false, '.write': false, bog4: { '.read': false, '.write': false, _note: { '.validate': 'false' } }, ...b5 } }, null, 1));
  const env = { ...process.env, PATH: `${ROOT}/tools-local/jdk-21.0.13+9-jre/bin:${ROOT}/tools-local/node_modules/.bin:${process.env.PATH}` };
  if (!(await up('http://127.0.0.1:9000/.json?ns=c-thug-default-rtdb', 1))) { say(dim('starting the Firebase emulators (demo-c-thug, offline)…'));
    const k = spawn('firebase', ['emulators:start', '--project', 'demo-c-thug', '--only', 'database,auth'], { cwd: E, env, stdio: ['ignore', 'pipe', 'pipe'] }); kids.push(k);
    k.stdout.on('data', d => fs.appendFileSync(LOG, d)); k.stderr.on('data', d => fs.appendFileSync(LOG, d));
    if (!(await up('http://127.0.0.1:9000/.json?ns=c-thug-default-rtdb')) || !(await up('http://127.0.0.1:9099/'))) { say('✗ the emulators did not start (see ' + path.relative(ROOT, LOG) + ')'); bye(1); } }
  await fetch('http://127.0.0.1:9000/bog_laid.json?ns=c-thug-default-rtdb', { method: 'DELETE', headers: { Authorization: 'Bearer owner' } }); }
// emulator: link the first Google (Auth emulator) account that signs in to seat p1
async function autoLink() { for (let i = 0; i < 600; i++) {
  try { const r = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-c-thug/accounts:query', { method: 'POST', headers: { Authorization: 'Bearer owner', 'content-type': 'application/json' }, body: '{}' }); const j = await r.json();
    const u = (j.userInfo || [])[0]; if (u) { gmOk('link', u.localId, 'p1'); say(`  linked ${u.email || u.localId} to seat p1 (reload the page if it still says "Almost in")`); return; } } catch {}
  await sleep(1000); } say('  (no sign-in seen in 10 minutes; run: node app/gm/gm.mjs link <uid> p1 --target emulator)'); }

const game = () => N.loadGame(JSON.parse(fs.readFileSync(path.join(WORK, 'game.json'), 'utf8')));
const botsAct = async n => (await B.botsAct(n, { pids: BOTS, emulator: EMU, base: `${BASE}/rtdb`, watch: AUTO && has('watch') ? 'p1' : null, work: WORK })).done;
const url = EMU ? `${BASE}/app/index.html?store=emulator` : `${BASE}/app/index.html?store=dev&player=p1`;

async function main() {
  fs.mkdirSync(path.dirname(LOG), { recursive: true }); fs.writeFileSync(LOG, `playtest ${new Date().toISOString()} target=${TARGET}\n`);
  say(bold('BoG V · Phase 5 playtest') + dim(` · ${EMU ? 'Firebase emulator (offline demo project)' : 'local dev server'} · nothing leaves this machine`));
  fs.rmSync(WORK, { recursive: true, force: true }); await startDev(); if (EMU) await startEmu();
  gmOk('init', '--players', "p1:Wes,p2:Thorga's player,p3:Vex's player,p4:Pip's player", '--adventure', 'test');
  const seed = spawnSync('node', [path.join(HERE, 'test', 'seed_heroes.mjs'), ...(EMU ? ['--target', 'emulator'] : ['--base', `${BASE}/rtdb`]), ...(FORGE ? ['--only', 'p2,p3,p4'] : [])], { cwd: ROOT, encoding: 'utf8' });
  if (seed.status) { say('✗ seeding heroes failed\n' + seed.stderr); bye(1); }
  const fu = url;
  say(`\n${bold('Open this in a browser on this computer:')}\n  ${fu}\n` + (LANF ? lanUrls().map(ip => `${bold('or on your phone (same Wi-Fi):')}\n  ${fu.replace('127.0.0.1', ip)}\n`).join('') + dim('  (--lan: anyone on this Wi-Fi could open it while it runs; it is a local test game, nothing private in it)\n') : '') + (EMU ? dim('  (sign in on the Google card: it is the Auth emulator, any name/email works; you are linked to seat p1 automatically)\n') : ''));
  if (EMU && !AUTO) autoLink();
  if (FORGE) { say(`Forge your hero in the browser ("Forge a new hero" … "Forge this hero"). The other three seats are already forged.`);
    say(dim('  (waiting for your hero; this window carries on by itself once it is saved)'));
    for (;;) { const hs = await store('p1').listHeroes(); if (hs.some(h => h.owner === 'p1')) { say('  your hero is saved.'); break; } await lineOr(3000); } }
  let n = 1, scene = null, contentIdx = 1;
  for (; n <= MAXN; n++) {
    const sceneArg = contentIdx !== n ? ['--scene', ['t1n1', 't1n2', 't1n3'][contentIdx - 1]] : [];
    say(bold(`\n— Night ${n} —`)); say(dim('  ' + gmOk('open', n, '--date', nightDate(n), '--seed', `playtest-${Date.now()}-${n}`, ...sceneArg).split('\n').at(-1)));
    scene = unpack(await store('p2').scene(n)); const bots = await botsAct(n); for (const b of bots) say(dim('  bot ' + b));
    if (!AUTO) { say(`  Your turn: ${url}\n  ${dim('Pick a move (or free text), anything in the Gear/Spells tabs, a level-up or rest choice, then Lock. Ask the GM works too.')}`);
      say(dim(`  Night ${n} resolves by itself when you lock (the three bots already have). Enter here = resolve now, "q" = quit.`));
      let last = '';
      for (;;) { const s = gm('status', n).out; const head = s.split('\n')[0]; if (head !== last) { say(dim('  ' + head)); last = head; }
        if (/EARLY RESOLVE|ready to resolve|waiting for Wes/.test(s)) { say('  everyone is locked: resolving.'); break; }
        const ans = await lineOr(3000); if (ans === null) continue; const a = ans.trim().toLowerCase(); if (a === 'q') bye(0);
        const y = (await ask('  Not everyone is locked (you?). Resolve anyway, counting missing seats as absent? [y/N] ')).trim().toLowerCase(); if (y === 'y') break; } }
    const after = !/EARLY RESOLVE|ready to resolve|waiting for Wes/.test(gm('status', n).out) ? ['--now', `${nightDate(n)}T21:01:00-08:00`] : [];
    gmOk('plan', n, ...after); const res = gmOk('resolve', n, '--wes-said-so', 'playtest harness: dev/emulator target only', ...after); say('  ' + res.split('\n').at(-1).replace(' Next: draft / narrate / publish.', ''));
    const draft = gmOk('draft', n, ...after); const f = path.join(WORK, `narration-${n}.txt`); fs.writeFileSync(f, draft);
    gmOk('narrate', n, '--file', f, ...after); gmOk('publish', n, ...after); const v = gmOk('verify', n, ...after); say(dim('  ' + v.split('\n').at(-1)));
    const r = JSON.parse(fs.readFileSync(path.join(WORK, `result-${n}.json`), 'utf8'));
    for (const e of r.entries) for (const b of e.between || []) say(`  ${e.name.split(' ')[0]} · ${b.what}: ${b.ok ? 'done' : 'refused (' + b.why + ')'}`);
    if (r.rest) say(`  rest: ${r.rest.kind}${r.rest.interrupted ? ', interrupted' + (r.rest.resumed ? ' and resumed' : '') : ''}${r.rest.prevented ? ', the watch kept it quiet' : ''} → ${r.rest.error ? 'not taken: ' + r.rest.error : (r.rest.benefit || r.rest.kind) + ' benefits'}`);
    const g = game(); say(dim('  party: ' + g.state.party.order.map(cid => { const c = g.state.chars[cid]; return `${c.name.split(' ')[0]} L${c.level} ${c.hp.cur}/${deriveSheet(c).hpMax} HP ${c.xp} XP`; }).join(' · ')));
    const asks = gm('asks').out; if (!/no (open )?questions/.test(asks)) say(`  questions for the GM:\n${asks}\n  ${dim('answer with: node app/gm/gm.mjs answer <id> --text "..." --target ' + TARGET)}`);
    // the bridge fight (t1n2) can take more than one night (a batch is one round, and stops early if an ally drops): replay it until it ends
    const battleOn = !!g.state.encounter; if (!(battleOn && contentIdx === 2)) contentIdx++;
    if (contentIdx > 3) break; say(dim(battleOn ? '  the battle goes on: next night continues it' : ''));
  }
  say(bold(`\nThe test adventure is over after ${Math.min(n, MAXN)} nights.`) + ` Read it all in the app's Chronicle. GM log: ${path.relative(ROOT, LOG)}`);
  if (AUTO) bye(0); say('The app stays up so you can read the Chronicle. Press Enter (or Ctrl-C) here to stop the local servers.'); await nextLine(); bye(0);
}
main().catch(e => { console.error('playtest:', e.stack || e.message); bye(1); });
