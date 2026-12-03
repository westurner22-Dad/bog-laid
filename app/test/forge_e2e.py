#!/usr/bin/env python3
"""BoG V Phase 2 end-to-end: drive the Forge in headless Chrome (Playwright) at 390x844 for several heroes,
screenshot every step, and check the saved sheet against the engine. Serve /workspace/bog-laid first:
  cd /workspace/bog-laid && python3 -m http.server 8765
  python3 app/test/forge_e2e.py   -> app/shots/<hero>/NN-step.png, app/shots/report.json"""
import json, os, sys
from playwright.sync_api import sync_playwright
BASE = os.environ.get('BOG5_URL', 'http://localhost:8765/app/index.html')
OUT = os.path.join(os.path.dirname(__file__), '..', 'shots')
HEROES = [
  dict(slug='1-ledgerton', name='Brother Ledgerton', pronouns='he/him', player='Wes', species='aasimar', cls='cleric', bg='acolyte', method='array', bonus=('wis', 'cha'),
       prefs={'ch.divineOrder': ['protector'], 'skills': ['medicine', 'persuasion'], 'cantrips': ['guidance', 'sacred_flame', 'spare_the_dying'], 'prepared': ['healing_word', 'shield_of_faith', 'guiding_bolt', 'spiritual_weapon', 'command', 'prayer_of_healing'], 'mi.cantrips': ['thaumaturgy', 'toll_the_dead'], 'mi.spell': ['sanctuary'], 'mi.ability': ['wis']},
       gear=('A', 'A'), keepsake=1, look={'hairStyle': 'swept', 'beard': 'short', 'emblem': 'coin', 'cape': '#2F4FA8'}),
  dict(slug='2-thorga', name='Thorga Ironbelch', pronouns='she/her', player='Player 2', species='dwarf', cls='fighter', bg='soldier', method='pointbuy', bonus=('str', 'con'),
       prefs={'ch.fightingStyle': ['great_weapon_fighting'], 'ch.masteries': ['greatsword', 'javelin', 'longbow'], 'skills': ['perception', 'survival']},
       gear=('A', 'A'), keepsake=2, look={'hairStyle': 'cropped', 'beard': 'long', 'hair': '#B5462E', 'glow': 'ember'}),
  dict(slug='3-vex', name='Vex Quillfeather', pronouns='they/them', player='Player 3', species='tiefling', cls='wizard', bg='sage', method='array', bonus='1-1-1',
       prefs={'sc.legacy': ['infernal'], 'sc.spell_ability': ['int'], 'skills': ['investigation', 'insight'], 'expertise': ['arcana'], 'cantrips': ['minor_illusion', 'ray_of_frost', 'mage_hand'],
              'spellbook': ['magic_missile', 'shield', 'sleep', 'detect_magic', 'mage_armor', 'misty_step', 'web', 'scorching_ray', 'thunderwave', 'feather_fall'],
              'prepared': ['magic_missile', 'shield', 'mage_armor', 'misty_step', 'web', 'thunderwave'], 'mi.cantrips': ['light', 'message'], 'mi.spell': ['find_familiar'], 'mi.ability': ['int']},
       gear=('B', 'A'), buy=['quarterstaff', 'spellbook', 'dagger'], keepsake=0, look={'hairStyle': 'long', 'glow': 'violet', 'emblem': 'star', 'prop': 'spell'}),
  dict(slug='4-pip', name='Pip Underfoot', pronouns='he/him', player='Player 4', species='halfling', cls='rogue', bg='criminal', method='pointbuy', bonus=('dex', 'con'),
       prefs={'skills': ['acrobatics', 'perception', 'deception', 'insight'], 'expertise': ['stealth', 'perception'], 'ch.masteries': ['shortsword', 'shortbow']},
       gear=('A', 'A'), keepsake=4, look={'hairStyle': 'hood', 'cape': '#2B1C12'}),
  dict(slug='5-scorchy', name='Scorchy McSmolder', pronouns='he/him', player='Player 5', species='dragonborn', cls='sorcerer', bg='acolyte', method='array', bonus=('cha', 'wis'),
       prefs={'sc.ancestry': ['red:fire'], 'ch.dragon': ['red:fire'], 'ch.metamagic': ['quickened', 'twinned'], 'skills': ['intimidation', 'arcana'], 'cantrips': ['fire_bolt', 'prestidigitation', 'mage_hand', 'light'],
              'prepared': ['burning_hands', 'shield', 'magic_missile', 'scorching_ray', 'misty_step', 'detect_magic'], 'mi.cantrips': ['guidance', 'thaumaturgy'], 'mi.spell': ['cure_wounds'], 'mi.ability': ['cha']},
       gear=('A', 'B'), keepsake=3, look={'glow': 'ember', 'cape': '#5A1420'}),
]
JS_GROUPS = "s => __bog5.F.choiceGroups(__bog5.S.draft).filter(g => g.step === s).map(g => ({key: g.key, n: g.n, value: g.value, options: g.options.map(o => o.id)}))"
def click(pg, sel):
    el = pg.locator(sel).first; el.evaluate("e => e.scrollIntoView({block: 'center'})"); el.click()
def fill(pg, step, prefs):
    for _ in range(60):
        todo = [g for g in pg.evaluate(JS_GROUPS, step) if len(g['value']) < g['n'] and g['options']]
        if not todo: return
        g = todo[0]; want = [x for x in prefs.get(g['key'], []) if x in g['options'] and x not in g['value']]
        pick = want[0] if want else next(o for o in g['options'] if o not in g['value'])
        click(pg, f'[data-a=pick][data-k="{g["key"]}"][data-v="{pick}"]')
    raise RuntimeError('groups did not fill on ' + step)
def shot(pg, d, n, step, full=True):
    pg.wait_for_timeout(120); p = os.path.join(d, f'{n:02d}-{step}.png'); pg.screenshot(path=p, full_page=full); return p
def next_(pg):
    btn = pg.locator('.dock [data-a=next], .dock [data-a=save]').first
    assert btn.is_enabled(), 'Next is disabled: ' + pg.locator('.needs').first.inner_text() if pg.locator('.needs').count() else 'Next disabled'
    btn.click(); pg.wait_for_timeout(80)
def run(h, pg):
    d = os.path.join(OUT, h['slug']); os.makedirs(d, exist_ok=True); shots = []
    step = lambda: pg.evaluate("() => document.body.dataset.step")
    shots.append(shot(pg, d, 1, 'forge')); next_(pg)
    assert pg.locator('.dock [data-a=next]').is_disabled(), 'name step must block an empty name'
    pg.fill('[data-f=name]', h['name']); click(pg, f'[data-a=field][data-k=pronouns][data-v="{h["pronouns"]}"]'); pg.fill('[data-f=player]', h['player'])
    shots.append(shot(pg, d, 2, 'name')); next_(pg)
    click(pg, f'[data-a=field][data-k=species][data-v={h["species"]}]'); fill(pg, 'species', h['prefs']); shots.append(shot(pg, d, 3, 'species')); next_(pg)
    click(pg, f'[data-a=field][data-k=cls][data-v={h["cls"]}]'); fill(pg, 'class', h['prefs']); shots.append(shot(pg, d, 4, 'class')); next_(pg)
    click(pg, f'[data-a=field][data-k=background][data-v={h["bg"]}]')
    if h['bonus'] == '1-1-1': click(pg, '[data-a=field][data-k=bonusMode][data-v="1-1-1"]')
    else: click(pg, f'[data-a=plus2][data-v={h["bonus"][0]}]'); click(pg, f'[data-a=plus1][data-v={h["bonus"][1]}]')
    shots.append(shot(pg, d, 5, 'background')); next_(pg)
    if h['method'] == 'pointbuy':
        click(pg, '[data-a=field][data-k=method][data-v=pointbuy]')
        for _ in range(3): click(pg, '[data-a=pb][data-v="1"]')  # a few manual taps first (STR +3)
        assert pg.locator('.dock [data-a=next]').is_disabled(), 'unspent points must block Next'
    click(pg, '[data-a=suggest]')
    if h['method'] == 'pointbuy':
        left = pg.locator('.budget').inner_text(); assert left.startswith('0 points'), left
        if h['slug'].startswith('4'):  # trade CON down to raise WIS: lower then raise, budget must hold at 27
            click(pg, '[data-a=pb][data-k=con][data-v="-1"]'); assert pg.locator('.budget').inner_text().startswith('2 points'), pg.locator('.budget').inner_text()
            click(pg, '[data-a=pb][data-k=wis][data-v="1"]')
        assert pg.locator('[data-a=pb][data-v="1"]:not([disabled])').count() == 0, 'every + must be disabled at 0 points'
    shots.append(shot(pg, d, 6, 'abilities')); next_(pg)
    fill(pg, 'skills', h['prefs']); shots.append(shot(pg, d, 7, 'skills')); next_(pg)
    fill(pg, 'spells', h['prefs']); shots.append(shot(pg, d, 8, 'spells')); next_(pg)
    click(pg, f'[data-a=gear][data-k=cls][data-v={h["gear"][0]}]'); click(pg, f'[data-a=gear][data-k=bg][data-v={h["gear"][1]}]')
    for it in h.get('buy', []):
        sec = pg.locator(f'details.shopsec:has([data-k={it}])').first
        if not sec.evaluate('e => e.open'): click(pg, f'details.shopsec:has([data-k={it}]) summary'); pg.wait_for_timeout(60)
        click(pg, f'[data-a=buy][data-k={it}][data-v="1"]')
    if h.get('buy'):
        click(pg, 'details.shopsec:has([data-k=plate_armor]) summary'); pg.wait_for_timeout(60)
        assert pg.locator('[data-a=buy][data-k=plate_armor][data-v="1"]').is_disabled(), 'unaffordable items must be disabled'
    shots.append(shot(pg, d, 9, 'equipment')); next_(pg)
    click(pg, f'[data-a=keep][data-v="{h["keepsake"]}"]'); shots.append(shot(pg, d, 10, 'keepsake')); next_(pg)
    for k, v in h['look'].items(): click(pg, f'[data-a=look][data-k={k}][data-v="{v}"]')
    shots.append(shot(pg, d, 11, 'look')); next_(pg)
    shots.append(shot(pg, d, 12, 'party'))
    click(pg, '.dock [data-a=drawer]'); pg.wait_for_timeout(150); shots.append(shot(pg, d, 13, 'drawer', full=False)); click(pg, '[data-a=closedrawer]')
    next_(pg); pg.wait_for_timeout(300); shots.append(shot(pg, d, 14, 'forged'))
    shots.append(shot(pg, d, 15, 'forged-top', full=False))
    hero = pg.evaluate("async id => await __bog5.store.getHero(id)", pg.evaluate("() => __bog5.S.hero.id"))
    chk = pg.evaluate("""h => { const r = __bog5.F.evaluate(h.draft); return { ok: r.ok, errs: [...r.errors, ...r.ruleErrors], hp: r.sheet.hpMax, ac: r.sheet.ac.v, cls: r.sheet.className, sub: r.sheet.subclass,
        cantrips: r.ch.cantrips.length, prepared: r.ch.prepared.length, scores: r.sheet.scores, coin: r.ch.coin, keepsake: (r.ch.inventory.find(i => i.id === 'keepsake') || {}).name }; }""", hero)
    assert chk['ok'], chk['errs']
    return dict(hero=h['name'], shots=[os.path.relpath(s, os.path.join(OUT, '..', '..')) for s in shots], sheet=chk)
def main():
    os.makedirs(OUT, exist_ok=True); report = []; errors = []
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e))); pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        pg.goto(BASE); pg.wait_for_function("() => window.__bog5"); pg.evaluate("() => localStorage.clear()"); pg.reload(); pg.wait_for_function("() => window.__bog5")
        for h in HEROES:
            report.append(run(h, pg)); print('ok', h['name'], report[-1]['sheet'])
            click(pg, '.dock [data-a=newhero]')
        d = os.path.join(OUT, 'party'); os.makedirs(d, exist_ok=True); click(pg, '[data-a=roster]'); pg.wait_for_timeout(200); report.append(dict(hero='party', shots=[shot(pg, d, 1, 'roster')]))
        pd = os.path.join(OUT, 'portraits'); os.makedirs(pd, exist_ok=True)
        for hh in pg.evaluate("async () => (await __bog5.store.listHeroes()).map(h => ({ name: h.ch.name, svg: h.portraitSvg }))"):
            open(os.path.join(pd, hh['name'].split()[0].lower() + '.svg'), 'w').write(hh['svg'])
        pg.reload(); pg.wait_for_function("() => window.__bog5"); n = pg.evaluate("async () => (await __bog5.store.listHeroes()).length")
        assert n == len(HEROES), f'heroes persisted: {n}'
        b.close()
    json.dump(dict(heroes=report, pageErrors=errors), open(os.path.join(OUT, 'report.json'), 'w'), indent=1)
    print('page errors:', errors); sys.exit(1 if errors else 0)
if __name__ == '__main__': main()
