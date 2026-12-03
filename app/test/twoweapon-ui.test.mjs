// The off-hand attack is wired into the orders card and the Gear tab, from Night 60 on only (source-level check: the UI needs a browser).
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const table = readFileSync(new URL('../table.js', import.meta.url), 'utf8'), gear = readFileSync(new URL('../gear.js', import.meta.url), 'utf8');
test('orders card: the off-hand chip is gated on the two-weapon night and saved as a plain top-level flag', () => {
  assert.match(table, /if \(!allOn\(\) && \(T\.n \|\| 0\) < TWO_WEAPON_NIGHT\) return ''/); // L.A.I.D.: allRulesOn opens it from Night 1
  assert.match(table, /\.\.\.\(o\.offhand \? \{ offhand: true \} : \{\}\)/);
  assert.match(table, /if \(k === 'offhand'\) T\.orders\.offhand = v === '1'/);
});
test('gear tab: "Equip off hand" appears only from the two-weapon night and sends an equip line for the off slot', () => {
  assert.match(gear, /TWO_WEAPON_NIGHT/); assert.match(gear, /equipoff/); assert.match(gear, /const off = v === 'equipoff'/); assert.match(gear, /slot: 'off'/);
});
