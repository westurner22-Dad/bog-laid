import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const chromeBin = ['/usr/local/bin/google-chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']
  .find(p => existsSync(p));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webp': 'image/webp',
  '.ttf': 'font/ttf',
  '.svg': 'image/svg+xml',
};

function startStatic() {
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/slideshow-harness.html') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/app/app.css"><style>body{width:390px;margin:0}</style></head><body>
<script type="module">
import { compilePlayback, playCompiled, splitRecapCaptions } from '/app/playback.js';
const manifest = await fetch('/app/assets/cutins/manifest.json').then(r => r.json());
const result = {
  narration: 'Previously: The party pushed into the Wet Whistle.\\n\\nBiggus held the Wet Whistle door and cut Sergeant Brask across the boards. The sergeant swung and missed, and sawdust hung in the lamplight. Yäest of Nutrient lifted a hand and Starry Wisp burst across the chamber, a pale spark that clung to the last grey sash.\\n\\nMajor Image unfolded like a second doorway, and the stamp clerks hesitated. Shatter rolled through the floorboards in a thunderclap that rattled teeth. A stool scraped across the boards, and the notice stayed nailed to the wood.',
  battle: {
    name: 'Wet Whistle scrap', round: 1, status: 'awaiting_orders',
    combatants: [
      { uid: 'hero-p1', cid: 'hero-p1', name: 'Biggus Dickus', kind: 'pc', side: 'party', hp: 22, max: 28 },
      { uid: 'hero-p2', cid: 'hero-p2', name: 'Yäest of Nutrient', kind: 'pc', side: 'party', hp: 18, max: 21 },
      { uid: 'hero-p3', cid: 'hero-p3', name: 'Boobington', kind: 'pc', side: 'party', hp: 20, max: 26 },
      { uid: 'hero-p4', cid: 'hero-p4', name: 'Gorlock the Queerslayer', kind: 'pc', side: 'party', hp: 24, max: 28 },
      { uid: 'f1', name: 'Sergeant Brask', kind: 'npc', side: 'foe', hp: 8, max: 22 },
    ],
    lines: [
      'Biggus Dickus → Sergeant Brask (Longsword): d20 18 +6 = 24 vs AC 15 — hit. 8 slashing.',
      'Sergeant Brask → Biggus Dickus (Mace): d20 12 +5 = 17 vs AC 19 — miss.',
      'Yäest of Nutrient casts Healing Word.',
      'Biggus Dickus regains 7 HP (Healing Word).',
      'Yäest of Nutrient casts Phantasmal Force.',
      'Sergeant Brask fails (6 vs DC 13): 5 psychic.',
      'Yäest of Nutrient casts Shatter.',
      'Sergeant Brask fails (8 vs DC 14): 4 thunder.',
      'Biggus Dickus casts Bless.',
      'Boobington casts Burning Hands.',
      'Sergeant Brask fails (7 vs DC 13): 6 fire.',
      'Gorlock the Queerslayer → Sergeant Brask (Club): d20 18 +5 = 23 vs AC 15 — hit. 5 bludgeoning.',
    ],
  },
};
const compiled = compilePlayback(result, manifest);
const captions = splitRecapCaptions(result.narration);
const summaryHtml = \`<div class="pb-end" data-pbend="1">
  <div class="eyebrow">Night 4 · the recap</div>
  <div class="title">Wet Whistle scrap</div>
  <div class="card"><h2>Sheet changes</h2><ul class="list"><li><span style="flex:1">Biggus · HP</span><span class="r warn">−4</span></li></ul>
  <h2 style="margin-top:12px">New in the story</h2><ul class="list"><li>✦ The grey sashes left a notice</li></ul></div>
  <div class="pb-end-actions">
    <button type="button" class="btn gold" data-pbback="1">Back to the table</button>
    <button type="button" class="btn" data-pbreplay="1">Replay</button>
    <button type="button" class="btn ghost" data-pbread="1">Read full recap</button>
  </div>
</div>\`;
window.__boot = { compiled, captions, summaryHtml };
window.__play = () => playCompiled(compiled, { recapMode: true, captions, summaryHtml, reducedMotion: false });
window.__ready = true;
</script></body></html>`);
      return;
    }
    const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    const file = join(root, rel);
    if (!file.startsWith(root) || !existsSync(file)) { res.writeHead(404); res.end('no'); return; }
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(readFileSync(file));
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function waitFor(fn, ms = 8000, step = 50) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const v = await fn();
    if (v) return v;
    await new Promise(r => setTimeout(r, step));
  }
  throw new Error('timeout');
}

class Cdp {
  constructor(ws) { this.ws = ws; this.id = 0; this.pending = new Map(); this.ws.addEventListener('message', ev => {
    const msg = JSON.parse(ev.data);
    if (msg.id && this.pending.has(msg.id)) {
      const { resolve, reject } = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    }
  }); }
  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text || 'eval failed');
    return r.result?.value;
  }
}

async function withPage(fn) {
  const server = await startStatic();
  const port = server.address().port;
  const dbg = 9200 + Math.floor(Math.random() * 400);
  const profile = mkdtempSync(join(tmpdir(), 'pb-slideshow-'));
  const chrome = spawn(chromeBin, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    `--remote-debugging-port=${dbg}`, `--user-data-dir=${profile}`,
    '--window-size=390,844', 'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    const version = await waitFor(async () => {
      try { return await fetch(`http://127.0.0.1:${dbg}/json/version`).then(r => r.json()); } catch { return null; }
    });
    const ws = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.addEventListener('open', resolve); ws.addEventListener('error', reject); });
    const browser = new Cdp(ws);
    const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
    const session = {
      send(method, params = {}) {
        const id = ++browser.id;
        browser.ws.send(JSON.stringify({ id, method, params, sessionId }));
        return new Promise((resolve, reject) => browser.pending.set(id, { resolve, reject }));
      },
      async eval(expression) {
        const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || 'eval failed');
        return r.result?.value;
      },
    };
    await session.send('Page.enable');
    await session.send('Runtime.enable');
    await session.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await session.send('Page.navigate', { url: `http://127.0.0.1:${port}/slideshow-harness.html` });
    await waitFor(() => session.eval('window.__ready === true'));
    await fn(session);
    ws.close();
  } finally {
    chrome.kill('SIGKILL');
    server.close();
    try { rmSync(profile, { recursive: true, force: true }); } catch {}
  }
}

test('slideshow overlay holds after animation and advances only with Next, Back, Skip, and Replay', async (t) => {
  if (!chromeBin) {
    t.skip('Chrome is required for slideshow overlay tests');
    return;
  }
  await withPage(async (page) => {
    await page.eval('window.__play()');
    await waitFor(() => page.eval('!!document.querySelector(".pb-overlay")'));
    const first = await page.eval(`({
      caption: document.querySelector('.pb-caption')?.textContent || '',
      count: document.querySelector('[data-pbcount]')?.textContent || '',
      next: document.querySelector('[data-pbnext]')?.textContent || '',
      backDisabled: !!document.querySelector('[data-pbprev]')?.disabled,
      skip: !!document.querySelector('[data-pbskip]'),
    })`);
    assert.match(first.caption, /Wet Whistle door/);
    assert.match(first.count, /^1 \/ [4-6]$/);
    assert.equal(first.next, 'Next →');
    assert.equal(first.backDisabled, true);
    assert.equal(first.skip, true);
    const layout = await page.eval(`(() => {
      const cap = document.querySelector('.pb-caption');
      const nav = document.querySelector('[data-pbnav]');
      const board = document.querySelector('.pb-board');
      const back = document.querySelector('[data-pbprev]');
      const cr = cap.getBoundingClientRect();
      const nr = nav.getBoundingClientRect();
      const br = board.getBoundingClientRect();
      return {
        overlapNav: cr.bottom > nr.top + 1,
        overlapBoard: cr.top < br.bottom - 1,
        backColor: getComputedStyle(back).color,
        sentences: (cap.textContent || '').split(/(?<=[.!?])\\s+/).filter(Boolean).length,
      };
    })()`);
    assert.equal(layout.overlapNav, false);
    assert.equal(layout.overlapBoard, false);
    assert.match(layout.backColor, /244,\s*231,\s*200/);
    assert.ok(layout.sentences >= 2, 'first recap slide should carry fuller multi-sentence narration');

    await new Promise(r => setTimeout(r, 3200));
    const held = await page.eval(`({
      count: document.querySelector('[data-pbcount]')?.textContent || '',
      ended: !!document.querySelector('[data-pbend]'),
      caption: document.querySelector('.pb-caption')?.textContent || '',
    })`);
    assert.equal(held.ended, false, 'slideshow must not auto-advance to the closing card');
    assert.equal(held.count, first.count, 'slideshow must hold on the current slide');
    assert.equal(held.caption, first.caption);

    await page.eval('document.querySelector("[data-pbnext]").click()');
    const second = await page.eval(`({
      count: document.querySelector('[data-pbcount]')?.textContent || '',
      caption: document.querySelector('.pb-caption')?.textContent || '',
      backDisabled: !!document.querySelector('[data-pbprev]')?.disabled,
    })`);
    assert.match(second.count, /^2 \/ \d+$/);
    assert.equal(second.backDisabled, false);
    assert.notEqual(second.caption, first.caption);

    await page.eval('document.querySelector("[data-pbprev]").click()');
    const back = await page.eval('document.querySelector("[data-pbcount]")?.textContent || ""');
    assert.equal(back, first.count);

    await page.eval('document.querySelector("[data-pbnext]").click()');
    await page.eval('document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }))');
    const afterKeys = await page.eval('document.querySelector("[data-pbcount]")?.textContent || ""');
    assert.match(afterKeys, /^3 \/ \d+$/);

    const total = Number((await page.eval('document.querySelector("[data-pbcount]")?.textContent || ""')).split('/')[1]);
    assert.ok(total >= 4 && total <= 6, `expected 4-6 slides, got ${total}`);
    while ((await page.eval('document.querySelector("[data-pbcount]")?.textContent || ""')) !== '1 / ' + total) {
      await page.eval('document.querySelector("[data-pbprev]").click()');
    }
    let sawYaest = false;
    let sawActionStill = false;
    for (let n = 1; n <= total; n++) {
      const src = await page.eval('document.querySelector(".pb-media")?.getAttribute("src") || ""');
      if (src.includes('cutins/yaest/')) sawYaest = true;
      if (/spell_heal_inspire|spell_psychic_hex|signature_lute_drop|buff_sacred_aura|spell_aoe_fire|heal_lay_on_hands/.test(src)) sawActionStill = true;
      if (n < total) await page.eval('document.querySelector("[data-pbnext]").click()');
    }
    assert.equal(sawYaest, true, 'Yäest cut-in photo should appear in the recap');
    assert.equal(sawActionStill, true, 'slideshow should show at least one action-specific still');
    const last = await page.eval(`({
      count: document.querySelector('[data-pbcount]')?.textContent || '',
      next: document.querySelector('[data-pbnext]')?.textContent || '',
      caption: document.querySelector('.pb-caption')?.textContent || '',
    })`);
    assert.equal(last.count, `${total} / ${total}`);
    assert.equal(last.next, 'Summary →');
    assert.match(last.caption, /stool scraped|lamplight|grey sash|sergeant|Wet Whistle|Shatter|Major Image/i);

    await page.eval('document.querySelector("[data-pbnext]").click()');
    const end = await page.eval(`({
      ended: !!document.querySelector('[data-pbend]'),
      replay: !!document.querySelector('[data-pbreplay]'),
      back: document.querySelector('[data-pbback]')?.textContent || '',
      read: document.querySelector('[data-pbread]')?.textContent || '',
      sheet: document.body.textContent.includes('Sheet changes'),
      story: document.body.textContent.includes('New in the story'),
      hp: getComputedStyle(document.querySelector('.r.warn')).color,
      navHidden: document.querySelector('[data-pbnav]')?.hidden === true || !document.querySelector('[data-pbnext]'),
    })`);
    assert.equal(end.ended, true);
    assert.equal(end.replay, true);
    assert.match(end.back, /Back to the table/);
    assert.match(end.read, /Read full recap/);
    assert.equal(end.sheet, true);
    assert.equal(end.story, true);
    assert.match(end.hp, /255,\s*176,\s*137/);

    await page.eval('document.querySelector("[data-pbreplay]").click()');
    const replayed = await page.eval(`({
      count: document.querySelector('[data-pbcount]')?.textContent || '',
      ended: !!document.querySelector('[data-pbend]'),
      caption: document.querySelector('.pb-caption')?.textContent || '',
    })`);
    assert.equal(replayed.ended, false);
    assert.equal(replayed.count, first.count);
    assert.equal(replayed.caption, first.caption);

    await page.eval('document.querySelector("[data-pbskip]").click()');
    assert.equal(await page.eval('!!document.querySelector("[data-pbend]")'), true);

    await page.eval('document.querySelector("[data-pbreplay]").click()');
    await page.eval('document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))');
    assert.equal(await page.eval('!!document.querySelector("[data-pbend]")'), true);
  });
});

test('tapping Next during a beat animation cancels it and shows the next slide cleanly', async (t) => {
  if (!chromeBin) {
    t.skip('Chrome is required for slideshow overlay tests');
    return;
  }
  await withPage(async (page) => {
    await page.eval('window.__play()');
    await waitFor(() => page.eval('!!document.querySelector(".pb-animating, .pb-overlay")'));
    await page.eval('document.querySelector("[data-pbnext]").click()');
    const state = await page.eval(`({
      count: document.querySelector('[data-pbcount]')?.textContent || '',
      stages: document.querySelectorAll('.pb-stage').length,
      captions: document.querySelectorAll('.pb-caption').length,
    })`);
    assert.match(state.count, /^2 \/ \d+$/);
    assert.equal(state.stages, 1);
    assert.equal(state.captions, 1);
    await new Promise(r => setTimeout(r, 1800));
    const later = await page.eval('document.querySelector("[data-pbcount]")?.textContent || ""');
    assert.equal(later, state.count);
  });
});
