import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../table.js', import.meta.url), 'utf8');
test('resolution view: narration, sheet changes, new in the story, then action cards last', () => {
  const i = src.indexOf('function resolutionView(k)'); const body = src.slice(i, src.indexOf('\n}\n', i));
  const ret = body.slice(body.indexOf('return head'));
  const pos = s => ret.indexOf(s);
  assert.ok(pos('narr') < pos('changes'), 'narration before sheet changes');
  assert.ok(pos('changes') < pos('New in the story'), 'sheet changes before new in the story');
  assert.ok(pos('New in the story') < pos('entryCard'), 'story before action cards');
  assert.ok(pos('lootResult') < pos('entryCard'), 'action cards last');
});
test('recap popup: narration, then sheet changes and new in the story, then write-in checks', () => {
  const i = src.indexOf('function recapPopupHtml(k, r)'); const body = src.slice(i, src.indexOf('\n}\n', i));
  const ret = body.slice(body.indexOf('return `<div class="recappop-in"'));
  assert.ok(ret.indexOf('${narr}') < ret.indexOf('${recapSheetHtml(r)}'));
  assert.ok(ret.indexOf('${recapSheetHtml(r)}') < ret.indexOf('${ruled}'));
  assert.ok(ret.indexOf('${fight}') < ret.indexOf('${narr}'), 'battle replay sits above the narration');
  assert.match(src, /function recapSheetHtml\(r\)[\s\S]*Sheet changes[\s\S]*New in the story/);
});
test('recap view puts Replay Round under the night header, above the prose', () => {
  const i = src.indexOf('function recapView(k)'); const body = src.slice(i, src.indexOf('\n}\n', i));
  const ret = body.slice(body.indexOf('return `${reel}'));
  assert.ok(ret.indexOf('${fight}') < ret.indexOf('class="prose"'), 'fight summary and replay sit above the prose');
});
