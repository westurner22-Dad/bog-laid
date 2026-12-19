// Foe fix audit (Wes, Dec 6 2026 8:33 AM PT): every foe the content can put on the table, built the way a Night 81+ battle builds it,
// has a working attack (to-hit, damage dice and type, reach/range), a speed, and an AC inside its tier band.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { monsterTemplate } from '../../engine/src/monsters.js';
import { flattenFoe } from '../../engine/src/combat.js';
const MODS = ['laid'];  // BoG: L.A.I.D. content (the Velvet Trapdoor foes are checked in engine/test/laid-foefix.test.js)
function collect(o, out, seen = new Set()) {
  if (!o || typeof o !== 'object' || seen.has(o)) return; seen.add(o);
  if (typeof o.monster === 'string' && Array.isArray(o.pos)) out.push(o);
  for (const v of Object.values(o)) collect(v, out, seen);
}
test('every content foe has a real attack, a speed and a tier AC from the fix night', async () => {
  const foes = [];
  for (const m of MODS) { const mod = await import(`../content/${m}.js`); collect(mod, foes); }
  assert.ok(foes.length >= 3, `found ${foes.length} foes`);
  const band = f => (f.tier === 'Easy' ? [11, 12] : f.tier === 'Hard' || (!f.tier && f.boss) ? [13, 14] : [12, 13]);
  for (const f of foes) {
    const t = flattenFoe(monsterTemplate(f.monster, {}, { fixed: true }), f, true, true); const who = `${f.name || f.monster} (${f.monster})`;
    assert.ok(t.attacks.length >= 1, `${who} has an attack`);
    for (const a of t.attacks) {
      const maxHit = (f.tier === 'Hard' || f.boss) ? 7 : 6; assert.ok(a.toHit >= 3 && a.toHit <= maxHit, `${who} ${a.name} to-hit +${a.toHit}`);
      assert.ok(a.dice && a.type, `${who} ${a.name} damage`); assert.ok(a.melee ? a.reach >= 5 : a.range >= 20, `${who} ${a.name} reach/range`);
    }
    assert.ok(t.speed >= 20, `${who} speed ${t.speed}`);
    const [lo, hi] = band(f); assert.ok(t.ac >= lo && t.ac <= hi, `${who} AC ${t.ac} in ${lo}-${hi}`);
  }
});
