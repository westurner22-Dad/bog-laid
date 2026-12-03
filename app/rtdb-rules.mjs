// A small evaluator for the Firebase Realtime Database security-rules subset used in firebase/bog_laid.rules.json,
// so the local dev server enforces the SAME rules file the emulator tests and that would be merged into live.
// Supported: .read/.write cascade (a grant at any ancestor applies), .validate on written nodes, $wildcards,
// auth, now, root/data/newData with child() val() exists() hasChild(ren)() isString() isNumber() isBoolean(),
// .val().length, .val().matches(/re/), and JS operators. Anything else throws (fail closed).
const SAFE = /^[\w\s.'"()!=<>&|?:+\-*/,$[\]^]*$/;
class Snap {
  constructor(v) { this.v = v === undefined ? null : v; }
  child(p) { let o = this.v; for (const s of String(p).split('/').filter(Boolean)) o = o == null || typeof o !== 'object' ? null : o[s]; return new Snap(o); }
  val() { return this.v === null ? null : (typeof this.v === 'object' ? JSON.parse(JSON.stringify(this.v)) : this.v); }
  matches(re) { return typeof this.v === 'string' && re.test(this.v); }  // from ".val().matches(/re/)"
  exists() { return this.v !== null; }
  hasChild(p) { return this.child(p).exists(); }
  hasChildren(ks) { return this.v !== null && typeof this.v === 'object' && (ks || []).every(k => this.child(k).exists()); }
  isString() { return typeof this.v === 'string'; } isNumber() { return typeof this.v === 'number'; } isBoolean() { return typeof this.v === 'boolean'; }
}
function compile(expr, vars) {
  if (typeof expr === 'boolean') return () => expr;
  if (!SAFE.test(expr.replace(/\/\^[^/]*\$\//g, '""'))) throw new Error('unsupported rule expression: ' + expr);
  const body = expr.replace(/\.val\(\)\.matches\(/g, '.matches(');
  const fn = new Function('auth', 'now', 'root', 'data', 'newData', ...vars, `"use strict"; return (${body});`);
  return fn;
}
// walk the rules tree along a path, collecting the rule nodes and wildcard bindings
function chain(rules, segs) {
  const out = [{ node: rules, path: [], vars: {} }]; let node = rules, vars = {};
  for (let i = 0; i < segs.length; i++) { if (!node) { out.push({ node: null, path: segs.slice(0, i + 1), vars }); continue; }
    let next = node[segs[i]]; if (next === undefined) { const w = Object.keys(node).find(k => k.startsWith('$')); if (w) { next = node[w]; vars = { ...vars, [w]: segs[i] }; } }
    node = next || null; out.push({ node, path: segs.slice(0, i + 1), vars }); }
  return out;
}
function evalRule(expr, ctx, vars) {
  const names = Object.keys(vars); const fn = compile(expr, names);
  return fn(ctx.auth, ctx.now, ctx.root, ctx.data, ctx.newData, ...names.map(n => vars[n])) === true;
}
const getAt = (tree, segs) => { let o = tree; for (const s of segs) o = o == null || typeof o !== 'object' ? null : o[s]; return o === undefined ? null : o; };
export function setAt(tree, segs, v) { if (!segs.length) return v == null ? {} : JSON.parse(JSON.stringify(v)); const t = JSON.parse(JSON.stringify(tree || {})); let o = t;
  for (const s of segs.slice(0, -1)) { if (o[s] == null || typeof o[s] !== 'object') o[s] = {}; o = o[s]; } if (v == null) delete o[segs.at(-1)]; else o[segs.at(-1)] = JSON.parse(JSON.stringify(v)); return t; }
export class Rules {
  constructor(rulesJson) { this.rules = rulesJson.rules || rulesJson; }
  canRead(tree, segs, auth, now) { const ctx = { auth, now, root: new Snap(tree) };
    for (const c of chain(this.rules, segs)) { const r = c.node?.['.read']; if (r !== undefined && evalRule(r, { ...ctx, data: new Snap(getAt(tree, c.path)) }, c.vars)) return true; } return false; }
  canWrite(tree, segs, value, auth, now) {
    const after = setAt(tree, segs, value); const ctx = { auth, now, root: new Snap(tree) }; let ok = false;
    for (const c of chain(this.rules, segs)) { const w = c.node?.['.write']; if (w !== undefined && evalRule(w, { ...ctx, data: new Snap(getAt(tree, c.path)), newData: new Snap(getAt(after, c.path)) }, c.vars)) { ok = true; break; } }
    if (!ok) return false; if (value == null) return true;
    // .validate at the written node and every rule-bearing descendant present in the new data
    const check = (node, path, vars) => { if (!node) return true; const nv = getAt(after, path); if (nv == null) return true;
      if (node['.validate'] !== undefined && !evalRule(node['.validate'], { ...ctx, data: new Snap(getAt(tree, path)), newData: new Snap(nv) }, vars)) return false;
      if (typeof nv === 'object') for (const k of Object.keys(nv)) { let child = node[k], v2 = vars; if (child === undefined) { const w = Object.keys(node).find(x => x.startsWith('$')); if (w) { child = node[w]; v2 = { ...vars, [w]: k }; } } if (child && !check(child, [...path, k], v2)) return false; }
      return true; };
    const last = chain(this.rules, segs).at(-1); return check(last.node, segs, last.vars);
  }
}
