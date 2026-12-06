"""Captures accueil (1366×768 + mobile 390) et phase d'indices (1366×768).
Usage : PORT=3111 node server/index.js &  puis  python3 docs/shoot_home.py"""
import time
from playwright.sync_api import sync_playwright
BASE = 'http://localhost:3111'
OUT = '/workspace/ffxiv-jeux/docs/captures/'
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
    def page(w=1366, h=768):
        ctx = b.new_context(viewport={'width': w, 'height': h}, locale='fr-FR')
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: print('PAGEERROR', e))
        return pg
    host = page()
    host.goto(BASE)
    host.wait_for_selector('#pseudo')
    host.fill('#pseudo', "Y'shtola")
    time.sleep(1.0)
    host.screenshot(path=OUT + 'accueil-1366x768.png')
    mob = page(390, 844)
    mob.goto(BASE)
    mob.wait_for_selector('#pseudo')
    mob.fill('#pseudo', "Y'shtola")
    time.sleep(0.6)
    mob.screenshot(path=OUT + 'accueil-mobile-390.png', full_page=True)
    host.click('[data-act=mode-create]')
    host.click('form[data-form=home-create] button')
    host.wait_for_selector('.share .big')
    code = host.inner_text('.share .big').strip()
    print('code', code)
    others = []
    for n in ['Alphinaud', 'Thancred', 'Urianger', 'Estinien']:
        pg = page()
        pg.goto(f'{BASE}/room/{code}')
        pg.wait_for_selector('input[name=name]')
        pg.fill('input[name=name]', n)
        pg.click('form[data-form=join] button')
        pg.wait_for_selector('.players')
        others.append(pg)
    time.sleep(0.3)
    host.click('[data-act="game:start"]')
    time.sleep(0.6)
    allp = [host] + others
    for i in range(2):
        for pg in allp:
            if pg.query_selector('#clue-input'):
                pg.fill('#clue-input', ['Kupo', 'Pompon'][i])
                pg.click('.clue-form button')
                break
        time.sleep(0.3)
    host.mouse.move(5, 5)
    time.sleep(0.4)
    host.screenshot(path=OUT + 'indices-1366x768.png')
    b.close()
