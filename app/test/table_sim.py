#!/usr/bin/env python3
"""Phase 3-4 headless run: 3 simulated nights (plus the Night 4 resume) with 4 players, one absent on nights 1 and 3.
Phone viewport 390x844 (mobile, touch, 2x). Players act through the real app against the local dev server
(rules enforced); the GM runs app/gm/gm.mjs. The clock is simulated: dev server, GM tool and pages agree.
Screens -> app/shots/table/NN-name.png ; log -> app/shots/table/run.log ; report -> app/shots/table/report.json"""
import json, os, subprocess, sys, time, urllib.request, shutil, re
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')); APP = os.path.join(ROOT, 'app')
OUT = os.path.join(APP, 'shots', 'table'); SIM = os.path.join(APP, 'test', 'sim'); PORT = 8770
BASE = f'http://127.0.0.1:{PORT}'; LOG = []; REPORT = {'nights': {}, 'checks': []}
def log(*a): s = ' '.join(str(x) for x in a); print(s); LOG.append(s)
def check(name, ok, detail=''): REPORT['checks'].append({'name': name, 'ok': bool(ok), 'detail': detail}); log(('PASS ' if ok else 'FAIL ') + name + (f' ({detail})' if detail else ''))
def iso(day, hm): return f'2026-11-{day:02d}T{hm}:00-08:00'
def ms(s): return int(time.mktime(time.strptime(s[:19], '%Y-%m-%dT%H:%M:%S')) * 1000)  # box clock is Pacific
def admin(): return open(os.path.join(APP, 'gm', 'work', 'dev-admin-token')).read().strip()
def clock(t):
    req = urllib.request.Request(f'{BASE}/__dev/clock', data=json.dumps({'now': ms(t)}).encode(), method='PUT', headers={'Authorization': 'Bearer ' + admin(), 'content-type': 'application/json'})
    urllib.request.urlopen(req).read()
def gm(*args, now, ok=True):
    r = subprocess.run(['node', os.path.join(APP, 'gm', 'gm.mjs'), *map(str, args), '--now', now], cwd=ROOT, capture_output=True, text=True)
    out = (r.stdout + r.stderr).strip(); log(f'$ gm {" ".join(map(str, args))}  [{now[11:16]} PT]\n' + '\n'.join('    ' + l for l in out.splitlines()))
    if ok and r.returncode: raise SystemExit(f'gm {args} failed: {out}')
    return r.returncode, out
def url(pid, t, **kw): q = '&'.join([f'player={pid}', 'store=dev', f'now={ms(t)}'] + [f'{k}={v}' for k, v in kw.items()]); return f'{BASE}/app/index.html?{q}'

def main():
    shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT); shutil.rmtree(os.path.join(APP, 'gm', 'work', 'dev'), ignore_errors=True)
    srv = subprocess.Popen(['node', os.path.join(APP, 'dev-server.mjs'), '--port', str(PORT), '--fresh'], cwd=ROOT, stdout=subprocess.PIPE, text=True); srv.stdout.readline()
    try: run()
    finally:
        srv.terminate(); open(os.path.join(OUT, 'run.log'), 'w').write('\n'.join(LOG)); json.dump(REPORT, open(os.path.join(OUT, 'report.json'), 'w'), indent=1)
    bad = [c for c in REPORT['checks'] if not c['ok']]; log(f'\n{len(REPORT["checks"]) - len(bad)}/{len(REPORT["checks"])} checks passed'); sys.exit(1 if bad else 0)

def run():
    gm('init', now=iso(10, '20:00'))
    log(subprocess.run(['node', os.path.join(APP, 'test', 'seed_heroes.mjs')], cwd=ROOT, capture_output=True, text=True, check=True).stdout.strip())
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type == 'error' and errs.append(m.text)); pg.on('dialog', lambda d: (errs.append('dialog: ' + d.message) if not d.message.startswith('The table') else None, d.dismiss()))
        def go(u, wait='#app main'): pg.goto(u); pg.wait_for_selector(wait); pg.wait_for_timeout(350)
        def shot(name, sel=None, full=False, block='start'):
            if full: pg.evaluate("document.body.classList.add('fullshot')")
            if sel: pg.evaluate("([s,b])=>{const e=document.querySelector(s); e.scrollIntoView({block:b}); if(b==='start') window.scrollBy(0,-10); if(b==='end') window.scrollBy(0,84)}", [sel, block]); pg.wait_for_timeout(150)
            else: pg.evaluate('window.scrollTo(0,0)')
            pg.screenshot(path=os.path.join(OUT, name + '.png'), full_page=full); pg.evaluate("document.body.classList.remove('fullshot')"); log('  shot', name)
        def tap(sel): el = pg.locator(sel).first; el.evaluate("e=>e.scrollIntoView({block:'center'})"); el.click(); pg.wait_for_timeout(250)

        # ---- Session 0 tail: the Forge before the adventure (Reforge open) ----
        clock(iso(10, '20:10')); go(url('p1', iso(10, '20:10')), '#app'); tap('[data-a="roster"]'); tap('[data-a="hero"][data-v="hero-p1"]')
        check('before Night 1 the hero view offers Reforge', pg.locator('[data-a="edit"]').count() == 1); shot('00-forge-before-adventure', '[data-a="edit"]', block='center')

        # ================= NIGHT 1 · The Altar Bill (Pip absent) =================
        gm('open', 1, '--date', '2026-11-11', '--seed', 'bog5-sim-night-1', now=iso(11, '09:00'))
        t = iso(11, '17:30'); clock(t); go(url('p1', t))
        check('after Night 1 opens the app goes to the table', pg.locator('.band').count() == 1)
        shot('01-n1-scene'); shot('02-n1-moves', '.move', block='start')
        tap('[data-t="move"][data-v="sigil"]'); pg.fill('textarea[data-f="say"]', 'Is that a second coin under the coin? Coins all the way down?')
        tap('[data-t="lock"]'); check('p1 locked a suggested move', pg.locator('text=Locked at').count() == 1)
        t = iso(11, '18:10'); clock(t); go(url('p2', t)); tap('[data-t="move"][data-v="haggle"]'); pg.fill('textarea[data-f="say"]', 'I died for this kingdom. Twice, technically. Itemize THAT.'); tap('[data-t="lock"]')
        shot('03-n1-lock-status', '#lockcard', block='end')
        t = iso(11, '19:02'); clock(t); go(url('p3', t)); pg.fill('textarea[data-f="text"]', 'I audit the bill. Line by line. With a quill and a terrible look in my eye.'); pg.wait_for_timeout(150)
        shot('04-n1-free-text', 'textarea[data-f="text"]', block='center'); tap('[data-t="lock"]')
        code, out = gm('resolve', 1, now=iso(11, '20:30'), ok=False); check('GM cannot resolve before 9 PM while a player is missing', code != 0 and 'still open' in out)
        t = iso(11, '21:00'); clock(t); go(url('p2', t)); check('after 9 PM the move list is disabled', pg.locator('[data-t="unlock"]').count() == 0)
        shot('05-n1-table-locked', '#lockcard', block='end')
        # Pip (absent) cannot sneak in after cutoff: rules refuse the write
        go(url('p4', t)); disabled = pg.locator('[data-t="move"]').first.is_disabled(); check('absent player cannot act after the cutoff (UI)', disabled)
        gm('plan', 1, now=iso(11, '21:05'))
        plan_p = os.path.join(APP, 'gm', 'work', 'dev', 'plan-1.json'); plan = json.load(open(plan_p))
        for e in plan['entries']:
            if e['pid'] == 'p3': e['success'] = {'text': 'Three arithmetic errors, all in the temple\u2019s favor. Tallymere goes pale, mutters about \u201cthe intern\u201d and refunds two gold to each of you.', 'effects': [{'coin': 200, 'who': 'party', 'why': 'audit refund'}, {'xp': 25, 'who': 'self', 'why': 'out-accounted an accountant'}]}; e['failure'] = {'text': 'The math is correct. Horrifyingly, upsettingly correct. Tallymere thanks you for the free audit and bills you for his time: one gold.', 'effects': [{'coin': -100, 'who': 'self', 'why': 'audit fee'}]}
        json.dump(plan, open(plan_p, 'w'), indent=1); log('  GM edited plan-1.json: outcomes for p3\'s free text')
        code, out = gm('call', 1, 'p3', 'Very Hard', 'too tough', now=iso(11, '21:05'), ok=False); check('P3-1: an off-scale DC word is refused', code != 0 and 'Easy' in out)
        gm('call', 1, 'p3', 'Medium', 'a careful audit of a long bill; the temple clerks are sloppy', '--skill', 'investigation', now=iso(11, '21:05'))
        gm('award', 1, '--coin', '2400', '--items', 'longsword+1?,potion_of_healing,gem_50', '--why', 'the altar offering plate (Tallymere looked away)', now=iso(11, '21:05'))
        gm('resolve', 1, now=iso(11, '21:06')); night_publish(1, iso(11, '21:20'), bad_first=True)
        t = iso(11, '21:30'); clock(t); go(url('p1', t)); pg.wait_for_selector('text=matches the hash')
        check('resolution verifies the revealed seed against the posted hash', pg.locator('text=matches the hash posted').count() == 1)
        shot('06-n1-resolution'); shot('07-n1-resolution-full', full=True)
        check('free-text result shows the GM\'s DC call with its reason', pg.locator('.called', has_text='Medium (DC 14)').count() == 1 and pg.locator('.called', has_text='temple clerks are sloppy').count() == 1)
        check('GM award shows in the night\'s loot card', pg.locator('text=GM award').count() >= 1)
        tap('[data-t="recap"]'); shot('08-n1-recap'); shot('08b-n1-recap-full', full=True)
        # ---- the issue log: Vex reports from the results screen; the GM triages; Wes picks (host seat)
        go(url('p3', t, view='night', k=1)); tap('[data-t="report"]'); tap('[data-t="reportcat"][data-v="rules"]')
        pg.fill('textarea[data-f="report"]', 'My audit used Investigation, but isn\u2019t reading a bill closer to an Intelligence (History) check? Not sure which the SRD prefers.'); shot('35-issue-report', '#report', block='center')
        tap('[data-t="fileissue"]'); check('issue filed through the rules', pg.locator('text=Filed as #').count() == 1)
        ids = json.loads(urllib.request.urlopen(f'{BASE}/rtdb/bog_laid/issues.json?auth=dev:p3').read()); iid = list(ids)[0]
        code, out = gm('build', iid, now=iso(11, '21:40'), ok=False); check('GM cannot build before Wes picks', code != 0 and 'hasn' in out)
        opts = os.path.join(SIM, 'issue-opts.json'); json.dump([
            {'key': 'A', 'text': 'Keep Investigation for audits and ledgers', 'why': 'SRD: Investigation is finding clues and making deductions from details; a bill is details.', 'rec': True},
            {'key': 'B', 'text': 'Let the player pick between Investigation and History', 'why': 'More choice, but the GM call becomes a negotiation every night.'},
            {'key': 'C', 'text': 'Map audits to History', 'why': 'History is recalling lore; it fits old records better than fresh bills.'}], open(opts, 'w'), indent=1)
        gm('triage', iid, '--file', opts, now=iso(11, '21:41'))
        go(url('p1', iso(11, '21:45'), view='issues')); shot('36-issues-wes-queue'); shot('36b-issues-full', full=True)
        check('Wes\'s queue shows the issue with a recommended option', pg.locator('.opt.rec').count() == 1 and pg.locator('[data-t="decide"]').count() >= 3)
        go(url('p2', iso(11, '21:45'), view='issues')); check('a non-host seat sees the issue but no pick buttons', pg.locator('[data-t="decide"]').count() == 0 and pg.locator('text=Awaiting Wes').count() >= 1)
        go(url('p1', iso(11, '21:46'), view='issues')); tap('[data-t="decide"][data-v="A"]'); pg.wait_for_selector('text=Wes picked', timeout=5000); check('Wes picked A', pg.locator('text=Wes picked').count() >= 1); shot('36c-issues-picked')
        gm('build', iid, now=iso(11, '21:50')); gm('release', iid, now=iso(11, '21:51')); gm('issues', '--all', now=iso(11, '21:52'))

        # ================= NIGHT 2 · Last Orders (all four in → early resolve) =================
        gm('open', 2, '--date', '2026-11-12', '--seed', 'bog5-sim-night-2', now=iso(12, '09:00'))
        for pid, mv, when, say in [('p4', 'stranger', '17:05', 'One drink, two hours. I respect it. I also suspect it.'), ('p1', 'mags', '18:20', 'Mags, I died. I am SO sorry. Also, the usual?'), ('p3', 'board', '19:10', ''), ('p2', 'shelf', '19:38', '')]:
            t = iso(12, when); clock(t); go(url(pid, t))
            if pid == 'p4': shot('09-n2-scene'); shot('09b-n2-last-night-link', '.ribbon', block='start')
            if pid == 'p2':
                check('loot to divide shows on the table', pg.locator('#loot').count() == 1); tap('[data-t="lootpick"][data-v="need"][data-k="L1"]'); tap('[data-t="lootpick"][data-v="pass"][data-k="L2"]'); shot('30-n2-loot-needgreed', '#loot', block='center')
                tap('[data-t="go"][data-v="gear"]'); shot('31-n2-gear'); shot('31b-n2-gear-full', full=True)
                shot('31c-n2-doll', '.doll', block='center'); shot('32-n2-shop-foryou', '#shop', block='start')
                tap('[data-t="shoptab"][data-v="supplies"]'); tap('[data-t="buy"][data-v="rations"]'); tap('[data-t="buy"][data-v="torch"]')
                tap('[data-t="shoptab"][data-v="weapons"]'); jv = pg.locator('[data-t="buy"][data-v="javelin"]')
                if jv.count(): tap('[data-t="buy"][data-v="javelin"]')
                shot('33-n2-cart', '#cart', block='start'); check('cart saved with tonight\'s action', pg.locator('#cart').count() == 1)
                tap('[data-t="go"][data-v="table"]')
            if pid == 'p3':
                check('a wizard can\'t Need an (unidentified) longsword: it is visibly a longsword', pg.locator('[data-v="need"][data-k="L1"]').count() == 0 and pg.locator('text=can\u2019t Need: not proficient').count() >= 1)
                tap('[data-t="lootpick"][data-v="greed"][data-k="L1"]')
            if pid == 'p1': tap('[data-t="lootpick"][data-v="need"][data-k="L2"]'); shot('37-n2-quests', '#quests', block='center') if pg.locator('#quests').count() else None
            tap(f'[data-t="move"][data-v="{mv}"]')
            if say: pg.fill('textarea[data-f="say"]', say)
            tap('[data-t="lock"]')
        shot('10-n2-all-in', '#lockcard', block='end'); check('all four locked shows early resolve', pg.locator('text=Everyone is in').count() == 1)
        code, out = gm('status', 2, now=iso(12, '19:40')); check('GM sees EARLY RESOLVE before 9 PM', 'EARLY RESOLVE' in out)
        gm('resolve', 2, now=iso(12, '19:41')); night_publish(2, iso(12, '19:55'))
        t = iso(12, '20:00'); clock(t); go(url('p2', t)); check('night 2 resolution says resolved early', pg.locator('text=Resolved early').count() == 1)
        shot('11-n2-resolution-full', full=True); shot('12-n2-battle-starts', '.card.dark .map', block='center')
        res2 = json.load(open(os.path.join(APP, 'gm', 'work', 'dev', 'result-2.json')))
        cart2 = next(e for e in res2['entries'] if e['pid'] == 'p2').get('cart', [])
        check('night 2 batch applied Thorga\'s cart as sheet events', any(l['ok'] for l in cart2) and any(c['cid'] == 'hero-p2' and c['what'] == 'Coin' for c in res2['sheetChanges']), json.dumps([l.get('what') or l.get('why') for l in cart2]))
        check('Need / Greed divided the loot (Need beats Greed, d20 ties)', len(res2['lootDivide']) == 2 and all(d.get('winner') or d.get('toStash') for d in res2['lootDivide']))
        check('the gem was cashed at full value at Bucky\'s', res2['cashed'] == 5000)
        shot('34-n2-loot-result', '#lootres', block='start')

        # ================= NIGHT 3 · Battle orders (Pip absent → Cautious) =================
        gm('open', 3, '--date', '2026-11-13', '--seed', 'bog5-sim-night-3', now=iso(13, '09:00'))
        t = iso(13, '18:00'); clock(t); go(url('p2', t)); shot('13-n3-battle'); shot('14-n3-map', '.map', block='center')
        tap('[data-t="ord"][data-k="move"][data-v="cell"]'); tap('.cell[data-x="3"][data-y="6"]'); tap('[data-t="ord"][data-k="tgt"][data-v="boss"]')
        if pg.locator('[data-t="ord"][data-k="surge"]').count(): tap('[data-t="ord"][data-k="surge"]')
        tap('[data-t="preset"][data-v="guard"]'); shot('15-n3-orders', '#orders', block='start')
        pg.fill('textarea[data-f="say"]', 'FOR THE TAPS!'); tap('[data-t="lockorders"]'); shot('16-n3-orders-locked', '#orders', block='start')
        t = iso(13, '18:40'); clock(t); go(url('p1', t)); tap('[data-t="ord"][data-k="act"][data-v="cast:sacred_flame"]'); tap('[data-t="ord"][data-k="tgt"][data-v="boss"]'); tap('[data-t="ord"][data-k="move"][data-v="hold"]')
        if pg.locator('[data-t="preset"][data-v="healer"]').count(): tap('[data-t="preset"][data-v="healer"]')
        tap('[data-t="lockorders"]')
        t = iso(13, '19:15'); clock(t); go(url('p3', t)); tap('[data-t="ord"][data-k="act"][data-v="cast:fire_bolt"]'); tap('[data-t="ord"][data-k="tgt"][data-v="weakest"]'); tap('[data-t="ord"][data-k="move"][data-v="hold"]'); tap('[data-t="lockorders"]')
        shot('17-n3-lock-status', '#lockcard', block='end')
        gm('resolve', 3, now=iso(13, '21:04')); night_publish(3, iso(13, '21:20'))
        res3 = json.load(open(os.path.join(APP, 'gm', 'work', 'dev', 'result-3.json')))
        check('night 3 battle ran one round and is saved unfinished', res3['battle']['unfinished'] and res3['battle']['round'] <= 2, f"status {res3['battle']['status']}, round {res3['battle']['round']}, stop {res3['battle'].get('stop', {}).get('reason')}")
        check('absent Pip fought on the Cautious default', any(l.startswith('Pip Underfoot (Cautious stance)') for l in res3['battle']['lines']))
        t = iso(13, '21:30'); clock(t); go(url('p3', t)); shot('18-n3-resolution'); shot('19-n3-resolution-full', full=True)
        shot('20-n3-battle-log', '.pbp', block='start')
        # ================= NIGHT 4 opens: the battle resumes exactly where it stopped =================
        gm('open', 4, '--date', '2026-11-14', '--seed', 'bog5-sim-night-4', now=iso(14, '09:00'))
        t = iso(14, '12:00'); clock(t); go(url('p1', t)); check('night 4 shows the saved battle with a stop/pause banner', pg.locator('text=Battle stopped').count() + pg.locator('text=Battle paused').count() >= 1)
        shot('21-n4-battle-resumes'); shot('22-n4-battle-resumes-map', '.map', block='center')
        # ---- party, hero, chronicle, Reforge lock ----
        tap('[data-t="go"][data-v="chron"]'); shot('23-chronicle'); tap('[data-t="recap"][data-v="3"]'); shot('24-n3-recap-full', full=True)
        tap('[data-t="go"][data-v="hero"]'); tap('[data-t="go"][data-v="party"]'); shot('25-party-sheets'); tap('[data-t="sheet"][data-v="p2"]'); shot('26-party-sheet-thorga')
        go(url('p4', t)); tap('[data-t="go"][data-v="hero"]'); tap('[data-t="stance"][data-v="support"]'); shot('27-hero-stance-locked', '.card.locked', block='end')
        check('Reforge is gone after the adventure starts', pg.locator('[data-a="edit"]').count() == 0 and pg.locator('text=Sheet locked').count() == 1)
        stance = json.loads(urllib.request.urlopen(f'{BASE}/rtdb/bog_laid/stances/p4.json?auth=dev:p4').read()); check('stance saved through the rules', stance == 'support')
        # a direct rules-level attempt to overwrite a locked hero is refused
        req = urllib.request.Request(f'{BASE}/rtdb/bog_laid/heroes/hero-p1.json?auth=dev:p1', data=json.dumps({'id': 'hero-p1', 'owner': 'p1', 'json': '{}'}).encode(), method='PUT')
        try: urllib.request.urlopen(req); denied = False
        except urllib.error.HTTPError as e: denied = e.code == 401
        check('rules refuse a hero overwrite after the adventure started', denied)
        go(url('p2', t), '#app'); tap('[data-t="go"][data-v="gear"]'); shot('38-n4-gear-in-battle'); check('unidentified longsword shows as unidentified magic', pg.locator('text=unidentified magic').count() + pg.locator('text=Unidentified').count() >= 1)
        pg.goto(f'{BASE}/app/index.html?store=emulator'); pg.wait_for_selector('.signin'); pg.wait_for_timeout(300); shot('39-signin-google')
        check('emulator mode asks for Google sign-in first', pg.locator('[data-a="google"]').count() == 1)
        check('no page errors', not errs, '; '.join(errs[:5]))
        b.close()

def night_publish(n, now, bad_first=False):
    f = os.path.join(SIM, f'narration-n{n}.txt')
    if bad_first:  # show the validator catching a contradiction
        r = json.load(open(os.path.join(APP, 'gm', 'work', 'dev', f'result-{n}.json'))); lost = next((e for e in r['entries'] if e.get('check') and not e['check']['ok']), None)
        if lost:
            bad = os.path.join(SIM, f'bad-n{n}.txt'); open(bad, 'w').write(f"{lost['name'].split()[0]} succeeds magnificently and walks off with 900 gp.")
            code, out = gm('narrate', n, '--file', bad, now=now, ok=False); check('validator rejects narration that contradicts the engine', code == 2 and 'FAILED' in out and '900 gp' in out)
    if not os.path.exists(f):
        code, out = gm('draft', n, now=now); open(f, 'w').write(out.strip() + '\n'); log(f'  (no hand-written narration yet: using the draft for night {n})')
    gm('narrate', n, '--file', f, now=now); gm('publish', n, now=now); code, out = gm('verify', n, now=now)
    check(f'night {n}: seed, DC hash, free-text DC calls and log replay verify', code == 0 and out.count('true') == 4)
    REPORT['nights'][n] = json.load(open(os.path.join(APP, 'gm', 'work', 'dev', f'result-{n}.json')))
if __name__ == '__main__': main()
