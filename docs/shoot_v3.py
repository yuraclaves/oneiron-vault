"""Captures de l'écran de partie (rangée de plaques) : indices et vote, 1366×768 et 390 px.
Usage : node -e "require('./server').start(3111,{botDelayMs:[700,1100]})" &  puis  python3 docs/shoot_v3.py"""
import os, time
from playwright.sync_api import sync_playwright

BASE = 'http://localhost:3111'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'captures') + '/'
os.makedirs(OUT, exist_ok=True)
WORDS = ['Pompon', 'Kupo', 'Ailes', 'Courrier', 'Mignon', 'Lumière', 'Jaune', 'Plume']

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
    def page(w, h, touch=False):
        ctx = b.new_context(viewport={'width': w, 'height': h}, locale='fr-FR', has_touch=touch, is_mobile=touch)
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: print('PAGEERROR', e))
        return pg

    host = page(1366, 768)
    host.goto(BASE); host.wait_for_selector('#pseudo'); host.fill('#pseudo', "Y'shtola")
    host.click('[data-act=mode-create]'); host.click('form[data-form=home-create] button.primary')
    host.wait_for_selector('.share .big')
    code = host.inner_text('.share .big').strip()
    def joiner(name, w=1366, h=768, touch=False):
        pg = page(w, h, touch); pg.goto(f'{BASE}/room/{code}')
        pg.wait_for_selector('input[name=name]'); pg.fill('input[name=name]', name)
        pg.click('form[data-form=join] button'); pg.wait_for_selector('.players'); return pg
    alph = joiner('Alphinaud')
    phone = joiner('Thancred', 390, 844, True)
    host.click('[data-act=add-bot]'); time.sleep(0.2); host.click('[data-act=add-bot]'); time.sleep(0.4)
    host.click('[data-act="game:start"]')
    host.wait_for_selector('.plates')
    humans = [host, alph, phone]
    n = {'i': 0}
    shot = {'clue_pc': False, 'clue_phone': False}
    def play():
        for pg in humans:
            if pg.query_selector('#clue-input'):
                if pg is host and not shot['clue_pc']:
                    host.mouse.move(5, 5); time.sleep(0.5)
                    host.screenshot(path=OUT + 'v3-indices-1366x768.png'); shot['clue_pc'] = True
                if pg is phone and not shot['clue_phone']:
                    time.sleep(0.5); phone.screenshot(path=OUT + 'v3-indices-mobile-390.png', full_page=True); shot['clue_phone'] = True
                pg.fill('#clue-input', WORDS[n['i'] % len(WORDS)]); n['i'] += 1
                pg.click('.pl-form button'); return
    deadline = time.time() + 60
    while time.time() < deadline and not host.query_selector('button.pl-head'):
        play(); time.sleep(0.4)
    # indices du tour 2 en cours -> capture "tour 2" avec indices empilés avant le vote
    host.wait_for_selector('button.pl-head')
    host.click('button.pl-head >> nth=1')
    alph.click('button.pl-head >> nth=2')
    time.sleep(1.8)
    host.mouse.move(5, 5)
    host.screenshot(path=OUT + 'v3-vote-1366x768.png')
    phone.screenshot(path=OUT + 'v3-vote-mobile-390.png', full_page=True)
    # finir le vote (revote éventuel) -> résultat
    deadline = time.time() + 40
    while time.time() < deadline and not host.query_selector('.plate.is-victim'):
        for pg in humans:
            if pg.query_selector('button.pl-head') and not pg.query_selector('.plate.is-picked'):
                pg.click('button.pl-head >> nth=0')
        time.sleep(0.5)
    time.sleep(0.8)
    host.screenshot(path=OUT + 'v3-resultat-1366x768.png')
    host.click('[data-act="game:continue"]')
    time.sleep(1.2)
    host.screenshot(path=OUT + 'v3-manche2-1366x768.png')
    b.close()
