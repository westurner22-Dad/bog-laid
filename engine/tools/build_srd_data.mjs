// Parses the SRD 5.2.1 markdown (CC-BY-4.0, see srd/ATTRIBUTION.md) into JSON used by the engine.
// Usage: node tools/build_srd_data.mjs   (writes srd/data/*.json)
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SRC = path.join(ROOT, 'srd/source'), OUT = path.join(ROOT, 'srd/data');
const read = f => fs.readFileSync(path.join(SRC, f), 'utf8');
const strip = s => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const slug = s => s.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

export function tables(md) {
  const out = []; const re = /<table>([\s\S]*?)<\/table>/g; let m;
  while ((m = re.exec(md))) {
    const before = md.slice(Math.max(0, m.index - 400), m.index);
    const t = [...before.matchAll(/\*\*([^*\n]+)\*\*\s*$/gm)].pop();
    const title = t ? t[1].trim() : null;
    const head = (m[1].match(/<thead>([\s\S]*?)<\/thead>/) || [, ''])[1];
    const body = (m[1].match(/<tbody>([\s\S]*?)<\/tbody>/) || [, m[1]])[1];
    const hrows = [...head.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(r => [...r[1].matchAll(/<th([^>]*)>([\s\S]*?)<\/th>/g)].map(c => ({ span: +((c[1].match(/colspan="(\d+)"/) || [, 1])[1]), text: strip(c[2]) })));
    let headers = [];
    if (hrows.length) {
      headers = []; for (const c of hrows[0]) for (let i = 0; i < c.span; i++) headers.push(c.span > 1 ? null : c.text);
      if (hrows[1]) { let j = 0; headers = headers.map(h => { const sub = hrows[1][j++]; return h ?? ('slot' + (sub ? sub.text : '')); }); }
    }
    const rows = [...body.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(r => [...r[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map(c => strip(c[1])));
    out.push({ title, headers, rows, index: m.index });
  }
  return out;
}
const num = s => { const v = String(s).replace(/[,+]/g, ''); return /^-?\d+$/.test(v) ? +v : (s === '—' || s === '-' ? 0 : s); };
const cost = s => { const m = String(s).replace(/,/g, '').match(/([\d.]+)\s*(CP|SP|EP|GP|PP)/i); if (!m) return null; const k = { CP: 1, SP: 10, EP: 50, GP: 100, PP: 1000 }[m[2].toUpperCase()]; return Math.round(+m[1] * k); };
const weight = s => { const m = String(s).match(/([\d.\/]+)\s*lb/); if (!m) return 0; return m[1].includes('/') ? eval(m[1]) : +m[1]; };

// ---------- classes ----------
function classes() {
  const md = read('classes.md'); const res = {};
  const names = ['Barbarian', 'Bard', 'Cleric', 'Druid', 'Fighter', 'Monk', 'Paladin', 'Ranger', 'Rogue', 'Sorcerer', 'Warlock', 'Wizard'];
  const tbs = tables(md);
  for (const n of names) {
    const core = tbs.find(t => t.title === `Core ${n} Traits`);
    const feat = tbs.find(t => t.title === `${n} Features`);
    const traits = Object.fromEntries(core.rows.map(r => [slug(r[0]), r[1]]));
    const levels = feat.rows.map(r => { const o = {}; feat.headers.forEach((h, i) => { o[slug(h || 'x' + i)] = num(r[i]); }); return o; });
    const start = md.indexOf('\n## ' + n + '\n'); const nextIdx = names.indexOf(n) + 1;
    const end = nextIdx < names.length ? md.indexOf('\n## ' + names[nextIdx] + '\n') : md.length;
    const sec = md.slice(start, end);
    const feats = [], sub = { name: null, features: [], spells: {} };
    let inSub = false;
    for (const chunk of sec.split(/^(?=### |#### )/m)) {
      const h3 = chunk.match(/^### (.+)/); if (h3) { inSub = / Subclass: /.test(h3[1]); if (inSub) sub.name = h3[1].split(': ')[1].trim(); if (!/ Subclass: | Class Features/.test(h3[1])) inSub = inSub && false; continue; }
      const h4 = chunk.match(/^#### Level (\d+): (.+)/); if (!h4) continue;
      const text = chunk.split('\n').slice(1).join(' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      const f = { level: +h4[1], name: h4[2].trim(), id: slug(h4[2]), text: text.slice(0, 1200) };
      (inSub ? sub.features : feats).push(f);
      if (inSub) { const st = tables(chunk)[0]; if (st && /Spells/.test(h4[2])) for (const r of st.rows) { const lv = parseInt(r[0]); if (lv) sub.spells[lv] = r[1].split(',').map(x => slug(x)); } }
    }
    res[slug(n)] = { name: n, traits, levels, features: feats, subclass: sub };
  }
  return res;
}
// ---------- spells ----------
function spells() {
  const md = read('spells.md'); const parts = md.split(/^#### /m).slice(1); const out = {};
  for (const p of parts) {
    const lines = p.split('\n'); const name = lines[0].trim();
    const hdr = (p.match(/^_([^_]+)_\s*$/m) || [])[1]; if (!hdr) continue;
    let level, school, classes = [];
    let m = hdr.match(/^Level (\d) (\w+) \(([^)]+)\)/); if (m) { level = +m[1]; school = m[2]; classes = m[3].split(',').map(s => slug(s)); }
    else { m = hdr.match(/^(\w+) Cantrip \(([^)]+)\)/); if (!m) continue; level = 0; school = m[1]; classes = m[2].split(',').map(s => slug(s)); }
    const field = k => { const r = p.match(new RegExp('\\*\\*' + k + ':\\*\\*\\s*([^\\n]+)')); return r ? r[1].trim() : ''; };
    const ct = field('Casting Time'), range = field('Range'), comps = field('Components'), dur = field('Duration');
    const body = p.split(/\*\*Duration:\*\*[^\n]*\n/)[1] || '';
    const text = body.replace(/\s+/g, ' ').trim();
    const mat = comps.match(/M \(([^)]*)\)/); const gp = mat && /(\d[\d,]*)\+? GP/i.test(mat[1]) ? +mat[1].match(/(\d[\d,]*)\+? GP/i)[1].replace(/,/g, '') : 0;
    const consumed = mat ? /consume/i.test(mat[1]) : false;
    const s = { id: slug(name), name, level, school, classes, castingTime: ct, ritual: /Ritual/.test(ct), range, components: comps, materialGp: gp, materialConsumed: consumed, duration: dur, concentration: /Concentration/.test(dur), text };
    // automatic mechanics extraction (overridable in src/data/spellEffects.js)
    const dmg = text.match(/(\d+d\d+(?: \+ \d+)?) (Acid|Bludgeoning|Cold|Fire|Force|Lightning|Necrotic|Piercing|Poison|Psychic|Radiant|Slashing|Thunder) damage/);
    const save = text.match(/(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) saving throw/);
    const atk = /(melee|ranged) spell attack/i.test(text);
    const heal = text.match(/regains? (?:a number of )?Hit Points equal to (\d+d\d+)/);
    const up = text.match(/Using a Higher-Level Spell Slot\._?\s*The (?:damage|healing) increases by (\d+d\d+) for each spell slot level above (\d)/);
    const cantripUp = text.match(/Cantrip Upgrade\._?\s*The damage increases by (\d+d\d+) when you reach levels 5 \((\d+d\d+)\), 11 \((\d+d\d+)\), and 17 \((\d+d\d+)\)/);
    s.auto = {
      damage: dmg ? { dice: dmg[1].replace(/ /g, ''), type: dmg[2].toLowerCase() } : null,
      save: save ? save[1].slice(0, 3).toLowerCase() : null,
      half: /half as much damage/.test(text),
      attack: atk ? (/melee spell attack/i.test(text) ? 'melee' : 'ranged') : null,
      heal: heal ? heal[1] : null, healAddsMod: /plus your spellcasting ability modifier/.test(text),
      upcast: up ? { dice: up[1], above: +up[2] } : null,
      cantrip: cantripUp ? [dmg && dmg[1], cantripUp[2], cantripUp[3], cantripUp[4]] : null,
    };
    out[s.id] = s;
  }
  return out;
}
// ---------- equipment ----------
function equipment() {
  const md = read('equipment.md'); const tbs = tables(md);
  const w = tbs.find(t => t.title === 'Weapons'); const weapons = {}; let cat = null;
  for (const r of w.rows) {
    if (r.length < 3) { cat = r[0]; continue; }
    if (/^(Simple|Martial)/.test(r[0]) && !r[1]) { cat = r[0]; continue; }
    const [name, dmg, props, mastery, wt, price] = r; const dm = dmg.match(/(\d+d\d+|\d+) (\w+)/);
    const p = props === '—' ? [] : props.split(/,\s*(?![^()]*\))/).map(x => x.trim());
    const pr = { list: p.map(x => slug(x.replace(/\(.*\)/, ''))) };
    for (const x of p) { let mm; if ((mm = x.match(/Versatile \((\d+d\d+)\)/))) pr.versatile = mm[1]; if ((mm = x.match(/\(Range (\d+)\/(\d+)/))) pr.range = [+mm[1], +mm[2]]; if ((mm = x.match(/Ammunition \(Range (\d+)\/(\d+); (\w+)/))) pr.ammo = slug(mm[3]); }
    weapons[slug(name)] = { id: slug(name), name, category: cat, simple: /Simple/.test(cat), melee: /Melee/.test(cat), dice: dm ? dm[1] : dmg, type: dm ? dm[2].toLowerCase() : null, properties: pr.list, versatile: pr.versatile || null, range: pr.range || null, ammo: pr.ammo || null, mastery: slug(mastery), weight: weight(wt), cost: cost(price) };
  }
  const a = tbs.find(t => t.title === 'Armor'); const armor = {}; cat = null;
  for (const r of a.rows) {
    if (r.length < 3 || !r[1]) { cat = r[0]; continue; }
    const [name, ac, str, stealth, wt, price] = r;
    const am = ac.match(/^(\d+)/); const plus = ac.match(/^\+(\d+)/);
    armor[slug(name)] = { id: slug(name), name, category: /Shield/.test(cat) ? 'shield' : cat.split(' ')[0].toLowerCase(), base: am ? +am[1] : null, bonus: plus ? +plus[1] : null, dexMax: /max 2/.test(ac) ? 2 : (/Dex/.test(ac) ? 99 : 0), strReq: /Str (\d+)/.test(str) ? +str.match(/Str (\d+)/)[1] : 0, stealthDis: /Disadvantage/.test(stealth), weight: weight(wt), cost: cost(price), category_raw: cat };
  }
  const g = tbs.find(t => t.title === 'Adventuring Gear'); const gear = {};
  for (const r of g.rows) { if (r.length < 3) continue; gear[slug(r[0])] = { id: slug(r[0]), name: r[0], weight: weight(r[1]), cost: cost(r[2]) }; }
  return { weapons, armor, gear };
}
// ---------- magic items ----------
function magicItems() {
  const md = read('magic-items.md'); const parts = md.split(/^#### /m).slice(1); const out = {};
  for (const p of parts) {
    const name = p.split('\n')[0].trim(); const hdr = (p.match(/^_([^_]+)_\s*$/m) || [])[1]; if (!hdr) continue;
    if (!/(Common|Uncommon|Rare|Very Rare|Legendary|Artifact|Rarity Varies)/.test(hdr)) continue;
    out[slug(name)] = { id: slug(name), name, header: hdr, type: hdr.split(',')[0].trim(), rarity: (hdr.match(/(Very Rare|Uncommon|Common|Rare|Legendary|Artifact|Rarity Varies)/) || [])[1], attunement: /Requires Attunement/.test(hdr) };
  }
  return out;
}
// ---------- monsters ----------
function monsters() {
  const md = read('monsters-A-Z.md') + '\n' + read('animals.md').replace(/^### /gm, '#### ').replace(/^## /gm, '### '); /* animals.md is one heading level higher */ const parts = md.split(/^### /m).slice(1); const out = {};
  const AB = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
  for (const p of parts) {
    const name = p.split('\n')[0].trim(); if (!/\*\*AC\*\*/.test(p)) continue;
    const g = re => (p.match(re) || [])[1];
    const ab = {}; const t = tables(p)[0]; if (t) for (const r of t.rows) for (let i = 0; i < r.length; i += 4) { const k = r[i].toLowerCase(); if (AB.includes(k)) ab[k] = { score: +r[i + 1], save: +String(r[i + 3]).replace('+', '') }; }
    const meta = g(/^_([^_]+)_/m) || '';
    const crs = g(/\*\*CR\*\* ([^ ]+)/); const xp = g(/XP ([\d,]+)/); const pb = g(/PB \+(\d)/);
    const list = k => (g(new RegExp('\\*\\*' + k + '\\*\\* ([^<\\n]+)')) || '').trim();
    const attacks = [...p.matchAll(/\*\*_([^.]+)\._\*\* _(Melee|Ranged|Melee or Ranged) Attack Roll:_ \+(\d+),[^_]*_Hit:_ \d+ \(([^)]+)\) (\w+) damage(?: plus \d+ \(([^)]+)\) (\w+) damage)?/g)]
      .map(m => ({ name: m[1], kind: m[2].toLowerCase().startsWith('melee') ? 'melee' : 'ranged', bonus: +m[3], dice: m[4].replace(/ /g, ''), type: m[5].toLowerCase(), extra: m[6] ? { dice: m[6].replace(/ /g, ''), type: m[7].toLowerCase() } : null }));
    const multi = p.match(/\*\*_Multiattack\._\*\* [^\n]*?makes (two|three|four) ([^.]*?)attacks/);
    out[slug(name)] = { id: slug(name), name, meta, size: (meta.match(/^(Tiny|Small|Medium|Large|Huge|Gargantuan)/) || [])[1] || 'Medium', type: (meta.match(/(Aberration|Beast|Celestial|Construct|Dragon|Elemental|Fey|Fiend|Giant|Humanoid|Monstrosity|Ooze|Plant|Undead)/) || [])[1] || null,
      ac: +g(/\*\*AC\*\* (\d+)/), init: +(g(/\*\*Initiative\*\* ([+-]\d+)/) || 0), hp: +g(/\*\*HP\*\* (\d+)/), hpFormula: g(/\*\*HP\*\* \d+ \(([^)]+)\)/) || null, speed: +(g(/\*\*Speed\*\* (\d+)/) || 30),
      abilities: ab, cr: crs, xp: xp ? +xp.replace(/,/g, '') : 0, pb: pb ? +pb : 2,
      resistances: list('Resistances'), immunities: list('Immunities'), vulnerabilities: list('Vulnerabilities'),
      attacks, multiattack: multi ? { count: { two: 2, three: 3, four: 4 }[multi[1]] } : null };
  }
  return out;
}
fs.mkdirSync(OUT, { recursive: true });
const all = { classes: classes(), spells: spells(), ...equipment(), magic_items: magicItems(), monsters: monsters() };
for (const [k, v] of Object.entries(all)) fs.writeFileSync(path.join(OUT, k + '.json'), JSON.stringify(v, null, 1));
console.log(Object.fromEntries(Object.entries(all).map(([k, v]) => [k, Object.keys(v).length])));
