// Bundles srd/data/*.json into one ES module (srd/data/srd.js) so the engine loads the same way in Node and in a browser.
import fs from 'node:fs'; import path from 'node:path';
const D = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../srd/data');
const parts = ['classes', 'spells', 'weapons', 'armor', 'gear', 'magic_items', 'monsters'];
const obj = Object.fromEntries(parts.map(p => [p, JSON.parse(fs.readFileSync(path.join(D, p + '.json'), 'utf8'))]));
// spell text is large; keep it (players see real effect text), but trim whitespace
fs.writeFileSync(path.join(D, 'srd.js'), '// GENERATED from SRD 5.2.1 (CC-BY-4.0). Do not edit; run npm run build:data.\nexport default ' + JSON.stringify(obj) + ';\n');
console.log('srd.js', (fs.statSync(path.join(D, 'srd.js')).size / 1024).toFixed(0) + ' KB');
