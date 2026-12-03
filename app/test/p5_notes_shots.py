#!/usr/bin/env python3
"""Phase 5 notes (Wes's playtest sign-off, Nov 13 2026): desktop screenshots (1280x800) of the four built notes on the
local dev server (bog5 rules enforced). Night 1 prose (note 1), teammates' moves and party lines live (note 3), the
Spells tab with summaries and one expanded spell (note 4), 75 gp after gear (note 6), plus the battle-orders party card.
  python3 app/test/p5_notes_shots.py   -> app/shots/p5-notes/*.png + report.json"""
import json, os, subprocess, sys, shutil
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')); APP = os.path.join(ROOT, 'app')
OUT = os.path.join(APP, 'shots', 'p5-notes'); PORT = 8784; BASE = f'http://127.0.0.1:{PORT}'; CHECKS = []
def check(name, ok, detail=''): CHECKS.append({'name': name, 'ok': bool(ok), 'detail': detail}); print(('PASS ' if ok else 'FAIL ') + name + (f' ({detail})' if detail else ''))
def gm(*a):
    r = subprocess.run(['node', os.path.join(APP, 'gm', 'gm.mjs'), *map(str, a), '--target', 'dev', '--base', f'{BASE}/rtdb'], cwd=ROOT, capture_output=True, text=True)
    if r.returncode: raise SystemExit(f'gm {a}: {r.stdout}{r.stderr}')
    return r.stdout
def node(*a, inp=None):
    r = subprocess.run(['node', *a], cwd=ROOT, capture_output=True, text=True, input=inp)
    if r.returncode: raise SystemExit(f'node {a}: {r.stdout}{r.stderr}')
    return r.stdout
ACT = """import { botStore } from './app/test/bots.mjs'; const [n, pid, json] = process.argv.slice(1);
await botStore(pid, { base: '%s/rtdb' }).putAction(+n, JSON.parse(json));""" % BASE
def act(n, pid, a): node('--input-type=module', '-e', ACT, str(n), pid, json.dumps(a))
DATE = '2026-11-20'
def main():
    shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT); shutil.rmtree(os.path.join(APP, 'gm', 'work', 'dev'), ignore_errors=True)
    srv = subprocess.Popen(['node', os.path.join(APP, 'dev-server.mjs'), '--port', str(PORT), '--fresh'], cwd=ROOT, stdout=subprocess.PIPE, text=True); srv.stdout.readline()
    try: run()
    finally: srv.terminate(); srv.wait()
    json.dump(CHECKS, open(os.path.join(OUT, 'report.json'), 'w'), indent=1)
    bad = [c for c in CHECKS if not c['ok']]; print(f'{len(CHECKS) - len(bad)}/{len(CHECKS)} checks passed'); sys.exit(1 if bad else 0)
def run():
    gm('init', '--players', "p1:Wes,p2:Thorga's player,p3:Vex's player,p4:Pip's player", '--adventure', 'test')
    node(os.path.join(APP, 'test', 'seed_heroes.mjs'), '--base', f'{BASE}/rtdb')
    gm('open', 1, '--date', DATE, '--seed', 'p5-notes-1')
    # teammates mid-decision: one locked with a party line, one still thinking (free text + whisper), one not started
    act(1, 'p2', {'kind': 'move', 'moveId': 'scout', 'say': 'Leave the sergeant to me. I want a word about that stamp.', 'sayMode': 'say', 'locked': True})
    act(1, 'p3', {'kind': 'free', 'text': 'I chat up the refugee with the goat and ask which clerk is the nervous one.', 'say': 'Ledgerton, keep the Mother talking.', 'sayMode': 'whisper', 'locked': False})
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = b.new_context(viewport={'width': 1280, 'height': 800}).new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type == 'error' and 'Failed to load resource' not in m.text and errs.append(m.text))
        def go(q=''): pg.goto(f'{BASE}/app/index.html?store=dev&player=p1&now={DATE}T18:29:00-08:00{q}'); pg.wait_for_selector('#app main'); pg.wait_for_timeout(700)
        def shot(name, sel=None, block='start'):
            if sel: pg.evaluate("([s,b])=>{const e=document.querySelector(s); e.scrollIntoView({block:b}); if(b==='start') window.scrollBy(0,-12)}", [sel, block])
            else: pg.evaluate('window.scrollTo(0,0)')
            pg.wait_for_timeout(300); pg.screenshot(path=os.path.join(OUT, name + '.png')); print('  shot', name)
        def shotl(name, loc): loc.first.evaluate("e=>e.scrollIntoView({block:'center'})"); pg.wait_for_timeout(300); pg.screenshot(path=os.path.join(OUT, name + '.png')); print('  shot', name)
        def tap(sel, n=0): el = pg.locator(sel).nth(n); el.evaluate("e=>e.scrollIntoView({block:'center'})"); el.click(); pg.wait_for_timeout(400)
        # note 1: Night 1 prose (Wes's approved opening, verbatim)
        go(); prose = pg.locator('.prose').first.inner_text()
        check('night 1 opens with the approved Merchant Crab-voice opening', prose.startswith('The road out of Teslandia wandered the way good roads do'), prose[:60])
        check('Grudge Bridge and the Mother of Grudges keep their bold markup', pg.locator('.prose b', has_text='Grudge Bridge').count() >= 1 and pg.locator('.prose b', has_text='Mother of Grudges').count() >= 1)
        shot('01-night1-prose', '.band')
        # note 3: teammates' moves and party lines, live
        card = pg.locator('#partycard'); t = card.inner_text()
        check('party card shows Thorga\u2019s locked move and party line', 'Scout the tollhouse' in t and 'Leave the sergeant to me' in t and 'locked' in t, t[:200])
        check('party card shows Vex still thinking, with free text and a whisper', 'chat up the refugee' in t and 'Whispers to the party' in t and 'thinking' in t)
        check('party card shows Pip has not picked yet', 'Hasn\u2019t picked yet' in t)
        check('no foe plans on the party card', 'Toll Sergeant' not in t.replace('Leave the sergeant', ''))
        shot('02-table-teammates', '#partycard')
        act(1, 'p4', {'kind': 'move', 'moveId': 'ledger', 'say': 'Forty pages? Lovely. Pass me the tea.', 'sayMode': 'say', 'locked': True})
        pg.wait_for_timeout(9500); t2 = pg.locator('#partycard').inner_text()
        check('Pip\u2019s new pick appears without a reload (8 s refresh)', 'Read the toll notice' in t2 and 'Pass me the tea' in t2, t2[-160:])
        check('lock count updated live', '2/4' in pg.locator('#lockcard').inner_text())
        shot('02b-table-teammates-live', '#partycard')
        # note 4: Spells tab summaries + one expanded spell
        tap('[data-t="go"][data-v="spells"]')
        if not pg.locator('.spellrow', has_text='Cure Wounds').count(): tap('[data-t="sptab"][data-v="list"]')
        rows = pg.locator('.spellrow'); n = rows.count(); summ = pg.locator('.spellrow .tiny').count()
        check('every spell row has a one-line summary', n > 0 and summ >= n, f'{summ}/{n}')
        cure = pg.locator('.spellrow', has_text='Cure Wounds')
        check('Cure Wounds summary reads plainly', cure.count() >= 1 and 'heal 2d8 + your spellcasting modifier' in cure.first.inner_text())
        cure.first.locator('[data-t="toggle"]').click(); pg.wait_for_timeout(400); ct = pg.locator('.spellrow', has_text='Cure Wounds').first.inner_text()
        check('tap expands the full SRD rules text', 'Casting Time:' in ct and 'regains a number of Hit Points equal to 2d8' in ct and 'Using a Higher-Level Spell Slot' in ct, ct[:120])
        shotl('03-spells-summary-expanded', pg.locator('.spellrow', has_text='Cure Wounds'))
        # note 6: 75 gp after gear
        tap('[data-t="go"][data-v="gear"]'); gt = pg.inner_text('#app')
        check('gear tab shows 75 gp coin', 'Coin 75 gp' in gt)
        check('party gold is 4 x 75 = 300', 'Party gold 300' in pg.locator('.supplies').inner_text().replace('\n', ' '), pg.locator('.supplies').inner_text())
        shotl('04-gear-75gp', pg.locator('.card', has_text='Coin 75 gp'))
        tap('[data-t="go"][data-v="hero"]'); shot('04b-hero-sheet')
        # battle orders: party card shows teammates' orders (night 2)
        act(1, 'p1', {'kind': 'move', 'moveId': 'grudge', 'locked': True})
        act(1, 'p3', {'kind': 'move', 'moveId': 'refugees', 'locked': True})
        gm('plan', 1); gm('resolve', 1); d = gm('draft', 1); f = os.path.join(APP, 'gm', 'work', 'dev', 'narration-1.txt'); open(f, 'w').write(d)
        gm('narrate', 1, '--file', f); gm('publish', 1); gm('open', 2, '--date', '2026-11-21', '--seed', 'p5-notes-2')
        act(2, 'p2', {'kind': 'orders', 'orders': {'thisRound': {'move': None, 'action': {'do': 'attack', 'target': 'boss'}}, 'standing': [], 'preset': 'none'}, 'say': 'Stamp THIS.', 'sayMode': 'say', 'locked': True})
        pg.goto(f'{BASE}/app/index.html?store=dev&player=p1&now=2026-11-21T18:29:00-08:00'); pg.wait_for_selector('#app main'); pg.wait_for_timeout(700)
        bt = pg.locator('#partycard').inner_text() if pg.locator('#partycard').count() else ''
        check('battle orders view shows a teammate\u2019s orders and line', 'Action:' in bt and 'Stamp THIS' in bt, bt[:200])
        shot('05-battle-teammates-orders', '#partycard')
        # the Forge: spell step summaries + full rules, gear step stipend (Brother Ledgerton's draft, memory store)
        pg.goto(f'{BASE}/app/index.html?store=memory'); pg.wait_for_selector('#app main'); pg.wait_for_timeout(500)
        def forge_step(k): pg.evaluate("async k => { const { simParty } = await import('/engine/test/fixtures.js'); const B = window.__bog5; B.S.draft = simParty()[0].draft; B.S.step = ['forge','name','species','class','background','abilities','skills','spells','equipment','keepsake','look','party'].indexOf(k); B.render(); }", k); pg.wait_for_timeout(500)
        forge_step('spells'); fs = pg.inner_text('#app main')
        check('Forge spells step shows one-line summaries', 'Touch a creature to heal 2d8 + your spellcasting modifier' in fs or 'add 1d4 to their attack rolls' in fs, fs[:120])
        tap('[data-a="sprules"][data-v="guiding_bolt"]') if pg.locator('[data-a="sprules"][data-v="guiding_bolt"]').count() else tap('[data-a="sprules"]')
        check('Forge: tap opens the full SRD text under the group', pg.locator('main .note', has_text='Casting Time:').count() >= 1)
        shotl('06-forge-spells', pg.locator('main .note', has_text='Casting Time:'))
        forge_step('equipment'); et = pg.inner_text('#app main')
        check('Forge gear step explains King Elon’s stipend up to 75 gp', 'stipend' in et and '75 gp' in et, et[-260:])
        shotl('07-forge-gear-stipend', pg.locator('.card.dark', has_text='Your pack'))
        check('no page errors', not errs, '; '.join(errs[:3])); b.close()
main()
