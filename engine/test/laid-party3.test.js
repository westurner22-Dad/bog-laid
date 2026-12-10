import { test } from 'node:test'; import assert from 'node:assert/strict';
import { partyStarts } from '../src/night.js';
const b = { map: { w: 10, h: 8, terrain: { '2,5': 'wall' } }, partyPos: [[2, 3], [2, 4]], foes: [{ pos: [6, 4] }] };
test('two heroes keep their listed squares exactly', () => assert.deepEqual(partyStarts(['a', 'b'], b), [{ cid: 'a', pos: [2, 3] }, { cid: 'b', pos: [2, 4] }]));
test('a third hero gets a free square, not a reused one, and never a wall', () => { const r = partyStarts(['a', 'b', 'c'], b); const k = r.map(x => x.pos.join(',')); assert.equal(new Set(k).size, 3); assert.notEqual(k[2], '2,5'); assert.deepEqual(r[0].pos, [2, 3]); });
test('three listed squares are used as written', () => assert.deepEqual(partyStarts(['a', 'b', 'c'], { ...b, partyPos: [[1, 3], [1, 4], [1, 5]] }).map(x => x.pos), [[1, 3], [1, 4], [1, 5]]));
