#!/usr/bin/env node
// Portrait library tool (local only; writes app/assets/** and nothing else).
//   node app/tools/portraits.mjs prompts            # key + exact prompt for each hero in the representative set
//   node app/tools/portraits.mjs manifest           # rebuild app/assets/portraits/manifest.json from the files on disk
//   node app/tools/portraits.mjs add <key> <image>  # resize a painted image into the library as <key>.webp (python3 + Pillow)
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import * as F from '../../engine/src/forge.js'; import { simParty } from '../../engine/test/fixtures.js';
import * as A from '../portrait-art.js'; import { repSet } from './portrait-set.js';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); const PD = path.join(ROOT, 'assets', 'portraits'), GD = path.join(ROOT, 'assets', 'gear');
const [cmd, ...rest] = process.argv.slice(2);
function dims(file) { const out = execFileSync('python3', ['-c', 'import sys;from PIL import Image;print(*Image.open(sys.argv[1]).size)', file]).toString().trim().split(' ').map(Number); return out; }
export function buildManifest() {
  const old = fs.existsSync(path.join(PD, 'manifest.json')) ? JSON.parse(fs.readFileSync(path.join(PD, 'manifest.json'))) : { portraits: {} };
  const reps = Object.fromEntries(repSet(F, simParty).map(h => { const L = A.lookOf(h.d, h.ch); return [A.lookKey(L), { hero: h.d.name, look: L }]; }));
  const portraits = {}; for (const f of fs.readdirSync(PD).filter(f => f.endsWith('.webp')).sort()) { const key = f.replace(/\.webp$/, ''); const r = reps[key] || old.portraits[key] || {};
    portraits[key] = { file: f, hero: r.hero || null, look: r.look || null, prompt: r.look ? A.promptFor(r.look) : r.prompt || null }; }
  const gear = {}; for (const f of fs.readdirSync(GD).filter(f => f.endsWith('.webp')).sort()) gear[f.replace(/\.webp$/, '')] = dims(path.join(GD, f));
  const m = { note: 'BoG V painted portrait library (Lock 13). Keys = portrait-art.js lookKey(look). Built by app/tools/portraits.mjs manifest.', style: A.STYLE, portraits, gear };
  fs.writeFileSync(path.join(PD, 'manifest.json'), JSON.stringify(m, null, 1) + '\n'); return m;
}
if (cmd === 'prompts') for (const h of repSet(F, simParty)) { const L = A.lookOf(h.d, h.ch); console.log(`${h.pid}\t${h.d.name}\t${A.lookKey(L)}\n${A.promptFor(L)}\n`); }
else if (cmd === 'manifest') { const m = buildManifest(); console.log(`manifest: ${Object.keys(m.portraits).length} portraits, ${Object.keys(m.gear).length} gear sprites`); }
else if (cmd === 'add') { const [key, img] = rest; if (!/^[a-z]+-[a-z]+-[0-9a-f]{8}$/.test(key || '') || !img) { console.error('usage: add <key> <image>'); process.exit(2); }
  execFileSync('python3', ['-c', 'import sys;from PIL import Image;Image.open(sys.argv[1]).convert("RGB").resize((640,640),Image.LANCZOS).save(sys.argv[2],quality=82,method=6)', img, path.join(PD, key + '.webp')]);
  buildManifest(); console.log('added', key); }
else if (cmd) { console.error('unknown command ' + cmd); process.exit(2); }
