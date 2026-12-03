#!/usr/bin/env python3
"""Phase 5 headless run at phone size (390x844, mobile, touch, 2x) against the local dev server (bog5 rules enforced).
Wes (p1) plays through the real app; p2-p4 are bots (app/test/bots.mjs); the GM side is app/gm/gm.mjs.
The test adventure: Mother of Grudges (shop, Ask the GM, Spells tab) -> the bridge fight (short-rest card) ->
camp (level-up screen, long-rest risk). Screens -> app/shots/phase5/NN-name.png ; report -> report.json"""
import json, os, subprocess, sys, time, shutil, re
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')); APP = os.path.join(ROOT, 'app')
OUT = os.path.join(APP, 'shots', 'phase5'); PORT = 8776; BASE = f'http://127.0.0.1:{PORT}'; LOG = []; REPORT = {'checks': []}
def log(*a): s = ' '.join(str(x) for x in a); print(s); LOG.append(s)
def check(name, ok, detail=''): REPORT['checks'].append({'name': name, 'ok': bool(ok), 'detail': detail}); log(('PASS ' if ok else 'FAIL ') + name + (f' ({detail})' if detail else ''))
CLOCK = {'n': 1}   # the app's ?now= follows the open night (6:29 PM PT that day), so the lock timer reads like a real evening
def gm(*args, ok=True):
    if args and args[0] == 'open': CLOCK['n'] = int(args[1])
    r = subprocess.run(['node', os.path.join(APP, 'gm', 'gm.mjs'), *map(str, args), '--target', 'dev', '--base', f'{BASE}/rtdb'], cwd=ROOT, capture_output=True, text=True)
    out = (r.stdout + r.stderr).strip(); log(f'$ gm {" ".join(map(str, args))}\n' + '\n'.join('    ' + l for l in out.splitlines()[-6:]))
    if ok and r.returncode: raise SystemExit(f'gm {args} failed: {out}')
    return out
def node(*args): r = subprocess.run(['node', *args], cwd=ROOT, capture_output=True, text=True); log('  ' + (r.stdout + r.stderr).strip().replace('\n', '\n  ')); assert r.returncode == 0, r.stderr; return r.stdout
def bots(n, pids='p2,p3,p4'): return node(os.path.join(APP, 'test', 'bots.mjs'), str(n), '--pids', pids, '--base', f'{BASE}/rtdb')
DATE = lambda n: f'2026-11-{19 + n:02d}'
def night_close(n):
    gm('plan', n); gm('resolve', n); d = gm('draft', n); f = os.path.join(APP, 'gm', 'work', 'dev', f'narration-{n}.txt')
    open(f, 'w').write(subprocess.run(['node', os.path.join(APP, 'gm', 'gm.mjs'), 'draft', str(n), '--target', 'dev', '--base', f'{BASE}/rtdb'], cwd=ROOT, capture_output=True, text=True).stdout)
    gm('narrate', n, '--file', f); gm('publish', n); v = gm('verify', n); check(f'night {n} verifies (seed, DCs, replay)', 'replays to the same state: true' in v)
    return json.load(open(os.path.join(APP, 'gm', 'work', 'dev', f'result-{n}.json')))

def main():
    shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT); shutil.rmtree(os.path.join(APP, 'gm', 'work', 'dev'), ignore_errors=True)
    srv = subprocess.Popen(['node', os.path.join(APP, 'dev-server.mjs'), '--port', str(PORT), '--fresh'], cwd=ROOT, stdout=subprocess.PIPE, text=True); srv.stdout.readline()
    try: run()
    finally:
        srv.terminate(); open(os.path.join(OUT, 'run.log'), 'w').write('\n'.join(LOG)); json.dump(REPORT, open(os.path.join(OUT, 'report.json'), 'w'), indent=1)
    bad = [c for c in REPORT['checks'] if not c['ok']]; log(f'\n{len(REPORT["checks"]) - len(bad)}/{len(REPORT["checks"])} checks passed'); sys.exit(1 if bad else 0)

def run():
    gm('init', '--players', "p1:Wes,p2:Thorga's player,p3:Vex's player,p4:Pip's player", '--adventure', 'test')
    node(os.path.join(APP, 'test', 'seed_heroes.mjs'), '--base', f'{BASE}/rtdb')
    gm('open', 1, '--date', DATE(1), '--seed', 'phase5-sim-1')
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type == 'error' and 'Failed to load resource' not in m.text and errs.append(m.text)); pg.on('dialog', lambda d: (errs.append('dialog: ' + d.message), d.dismiss()))
        def go(pid, wait='#app main'): pg.goto(f'{BASE}/app/index.html?store=dev&player={pid}&now={DATE(CLOCK["n"])}T18:29:00-08:00'); pg.wait_for_selector(wait); pg.wait_for_timeout(500)
        def shot(name, sel=None, full=False, block='start'):
            if full: pg.evaluate("document.body.classList.add('fullshot')")
            if sel: pg.evaluate("([s,b])=>{const e=document.querySelector(s); e.scrollIntoView({block:b}); if(b==='start') window.scrollBy(0,-10); if(b==='end') window.scrollBy(0,84)}", [sel, block]); pg.wait_for_timeout(200)
            else: pg.evaluate('window.scrollTo(0,0)')
            pg.wait_for_timeout(250); pg.screenshot(path=os.path.join(OUT, name + '.png'), full_page=full); pg.evaluate("document.body.classList.remove('fullshot')"); log('  shot', name)
        def tap(sel, n=0): el = pg.locator(sel).nth(n); el.evaluate("e=>e.scrollIntoView({block:'center'})"); el.click(); pg.wait_for_timeout(350)
        def painted(): return pg.evaluate("[...document.querySelectorAll('.av')].filter(e=>/assets\\/portraits\\//.test(e.getAttribute('style')||'')).length")

        # ===== NIGHT 1 · The Mother of Grudges (shop, Ask the GM, Spells) =====
        go('p1'); check('night 1 table opens with painted portraits in the header', painted() >= 4, f'{painted()} painted avatars')
        shot('01-n1-table'); check('Ask the GM card on the table', pg.locator('textarea[data-f="ask"]').count() == 1)
        pg.fill('textarea[data-f="ask"]', 'If I Shove the Toll Sergeant toward the river, does he fall in or just get pushed?'); tap('[data-t="asksend"]')
        check('the question is stored and the card confirms it', pg.locator('text=Sent. The answer shows up here').count() >= 1)
        shot('02-ask-the-gm', 'textarea[data-f="ask"]', block='center')
        tap('[data-t="go"][data-v="spells"]'); check('Spells tab opens (mockup 05)', pg.locator('text=Save DC').count() >= 1); shot('03-spells-cleric'); shot('03b-spells-cleric-list', '.spellrow', block='start')
        if pg.locator('[data-t="spprepedit"]').count():
            tap('[data-t="spprepedit"]'); shot('04-prepare-editor', '[data-t="spprepsave"]', block='center'); tap('[data-t="spprepcancel"]')
        tap('[data-t="go"][data-v="hero"]'); shot('05-hero-portrait'); check('Hero view leads with the painted portrait', 'assets/portraits/' in (pg.locator('.heroart .portrait').get_attribute('style') or '')); check('Hero view links to the party sheets', pg.locator('[data-t="go"][data-v="party"]').count() >= 1)
        tap('[data-t="go"][data-v="party"]'); shot('06-party-portraits')
        tap('[data-t="go"][data-v="table"]'); tap('[data-t="move"][data-v="grudge"]'); tap('[data-t="lock"]'); check('p1 locked a move', pg.locator('text=Locked at').count() >= 1)
        bots(1)
        asks = gm('asks'); qid = re.search(r'\?(\S+) asked', asks); check('the GM sees the question in gm asks', bool(qid), asks.splitlines()[0] if asks else '')
        if qid: gm('answer', qid.group(1), '--text', 'He gets pushed 5 feet. The bridge rail stops a fall, unless you Shove him through the loose plank: then he is in the river.', '--srd', 'Rules Glossary: Unarmed Strike')
        night_close(1)
        go('p1'); shot('07-n1-resolution', full=False)
        tap('[data-t="go"][data-v="table"]') if pg.locator('[data-t="go"][data-v="table"]').count() else None

        # ===== the bridge fight (one or more nights) =====
        n = 2; scene_arg = []
        while True:
            gm('open', n, '--date', DATE(n), '--seed', f'phase5-sim-{n}', *scene_arg); go('p1')
            if n == 2:
                if pg.locator('.map').count(): shot('08a-battle-orders', '.map', block='start')
                check('battle night shows the short-rest card (if you win)', pg.locator('[data-t="resthd"]').count() >= 1)
                if pg.locator('[data-t="resthd"]').count(): tap('[data-t="resthd"][data-v="1"]') if pg.locator('[data-t="resthd"][data-v="1"]').count() else tap('[data-t="resthd"]', 1)
                shot('08-battle-rest-card', '[data-t="resthd"]', block='center')
            bots(n, 'p1,p2,p3,p4'); r = night_close(n)
            if r.get('battle', {}).get('cleared'): break
            n += 1; scene_arg = ['--scene', 't1n2']
            if n > 6: check('the bridge fight ends within 5 nights', False); return
        check('the bridge fight was won', r['battle']['cleared'] == 'victory'); check('short rest after the victory', (r.get('rest') or {}).get('kind') == 'short' and (r.get('rest') or {}).get('benefit') == 'short', json.dumps(r.get('rest'))[:120])
        go('p1'); shot('09-fight-resolution'); shot('09b-fight-map', '.map', block='start') if pg.locator('.map').count() else None; shot('10-between-scenes', '#lootres', block='start') if pg.locator('#lootres').count() else None

        # ===== camp: level-up + long rest =====
        n += 1; gm('open', n, '--date', DATE(n), '--seed', f'phase5-sim-{n}', '--scene', 't1n3'); go('p1')
        check('the level-up ribbon shows (2,700 XP reached)', pg.locator('.ribbon.lvl').count() >= 1); shot('11-camp-table')
        check('long-rest card warns about the risk', pg.locator('text=interrupt').count() + pg.locator('text=Interrupt').count() >= 1)
        tap('.ribbon.lvl'); check('level-up screen opens', pg.locator('[data-t="lusave"]').count() == 1); shot('12-levelup-cleric')
        shot('12b-levelup-cleric-picks', '[data-t="lumode"]', block='start') if pg.locator('[data-t="lumode"]').count() else None
        tap('[data-t="lusuggest"]'); shot('13-levelup-suggested', '[data-t="lusave"]', block='end'); tap('[data-t="lusave"]')
        check('level-up picks saved for tonight\u2019s batch', pg.locator('text=saved').count() + pg.locator('text=Saved').count() >= 1)
        tap('[data-t="go"][data-v="table"]'); tap('[data-t="move"][data-v="watch"]'); tap('[data-t="lock"]')
        # Vex (wizard) levels up by hand on their own phone: 2 spellbook spells + a feat
        go('p3'); tap('.ribbon.lvl'); shot('14-levelup-wizard'); shot('14b-levelup-wizard-full', full=True)
        tap('[data-t="lusuggest"]'); tap('[data-t="lusave"]')
        tap('[data-t="go"][data-v="spells"]'); shot('15-spells-wizard')
        tap('[data-t="go"][data-v="table"]'); tap('[data-t="move"][data-v="pray"]'); tap('[data-t="lock"]'); check('p3 locked with level-up picks saved', pg.locator('text=Locked at').count() >= 1)
        bots(n, 'p2,p4')
        lv = gm('levelups', n); check('gm levelups: saved picks pass the engine', 'REFUSED' not in lv and lv.count('legal') >= 2, lv.replace('\n', ' | ')[:200])
        dry = gm('resolve', n, '--dry-run'); check('gm resolve --dry-run writes nothing', '[dry-run] would' in dry)
        r = night_close(n)
        lv_ok = [b for e in r['entries'] for b in e.get('between', []) if b['what'].startswith('Level')]
        check('all four heroes reached level 4 through the engine', len(lv_ok) == 4 and all(b['ok'] for b in lv_ok), '; '.join(b['what'] + (' ok' if b['ok'] else ' ' + b.get('why', '')) for b in lv_ok))
        rest = r.get('rest') or {}; check('the long rest happened (watch kept it quiet, or it was interrupted and resumed)', rest.get('kind') == 'long' and rest.get('benefit') == 'long', json.dumps(rest)[:160])
        go('p1'); shot('16-camp-resolution'); shot('17-camp-between', '#lootres', block='start') if pg.locator('#lootres').count() else None
        tap('[data-t="go"][data-v="hero"]'); shot('18-hero-level4'); check('hero sheet shows level 4', pg.locator('text=4').count() >= 1)
        tap('[data-t="go"][data-v="chron"]'); shot('19-chronicle')
        go('p1'); 
        check('the GM answer is shown in the app (words only)', pg.locator('text=loose plank').count() >= 1); shot('20-asks-answered', '#ask', block='start')
        # portrait contact sheet + an upgrade (+1 plate & magic weapon) at phone width
        pg.goto(f'{BASE}/app/tools/portrait-lab.html?cols=3'); pg.wait_for_selector('body[data-ready]'); pg.wait_for_timeout(1200); pg.screenshot(path=os.path.join(OUT, '21-portrait-contact-sheet.png'), full_page=True); log('  shot 21-portrait-contact-sheet')
        pg.goto(f'{BASE}/app/tools/portrait-lab.html?cols=2&only=p1,p2,p3,p4&upgrade=1'); pg.wait_for_selector('body[data-ready]'); pg.wait_for_timeout(1200); pg.screenshot(path=os.path.join(OUT, '22-portrait-upgrades.png'), full_page=True); log('  shot 22-portrait-upgrades')
        pg.goto(f'{BASE}/app/tools/portrait-lab.html?cols=3&mode=svg'); pg.wait_for_selector('body[data-ready]'); pg.wait_for_timeout(600); pg.screenshot(path=os.path.join(OUT, '23-portrait-offline-fallback.png'), full_page=True); log('  shot 23-portrait-offline-fallback')
        check('no page errors', not errs, '; '.join(errs[:4]))
main() if __name__ == '__main__' else None
