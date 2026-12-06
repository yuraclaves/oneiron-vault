"""Captures d'écran de contrôle (Playwright + Chrome). Usage : node server/index.js (PORT=3111) puis python3 docs/shoot.py"""
import sys, time
from playwright.sync_api import sync_playwright
BASE = 'http://localhost:3111'
OUT = '/workspace/ffxiv-jeux/docs/captures/'
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
    def page(w=1366, h=768, name=None):
        ctx = b.new_context(viewport={'width': w, 'height': h}, locale='fr-FR')
        pg = ctx.new_page()
        pg.on('console', lambda m: print('console', m.type, m.text) if m.type in ('error',) else None)
        pg.on('pageerror', lambda e: print('PAGEERROR', e))
        return pg
    host = page()
    host.goto(BASE)
    host.wait_for_selector('#pseudo')
    time.sleep(1.2)
    host.hover('[data-act=mode-create]')
    host.screenshot(path=OUT + '01-accueil-1366x768.png')
    host.fill('#pseudo', "Y'shtola")
    host.click('[data-act=mode-create]')
    host.fill('#pwd-create', 'miaou')
    host.screenshot(path=OUT + '02-accueil-creer.png')
    host.click('form[data-form=home-create] button')
    host.wait_for_selector('.share .big')
    code = host.inner_text('.share .big').strip()
    print('code', code)
    others = []
    for n in ['Alphinaud', 'Thancred', 'Urianger', 'Estinien']:
        pg = page(1366, 768) if n != 'Thancred' else page(390, 844)
        pg.goto(f'{BASE}/room/{code}')
        pg.wait_for_selector('input[name=name]')
        pg.fill('input[name=name]', n)
        pg.fill('input[name=password]', 'miaou')
        if n == 'Alphinaud':
            pg.screenshot(path=OUT + '03-rejoindre-via-lien.png')
        pg.click('form[data-form=join] button')
        pg.wait_for_selector('.players')
        others.append(pg)
    time.sleep(0.4)
    host.click('[data-act="game:config"][data-mrwhite="true"]')
    time.sleep(0.2)
    host.screenshot(path=OUT + '04-salon-hote-1366x768.png')
    others[1].screenshot(path=OUT + '05-salon-mobile-390.png', full_page=True)
    host.click('[data-act="game:start"]')
    time.sleep(0.5)
    allp = [host] + others
    host.screenshot(path=OUT + '06-partie-indices-hote-1366x768.png')
    others[1].screenshot(path=OUT + '07-partie-indices-mobile-390.png', full_page=True)
    # joue les indices
    for i in range(5):
        for pg in allp:
            if pg.query_selector('#clue-input'):
                pg.fill('#clue-input', ['Kupo', 'Pompon', 'Ailes', 'Bave', 'Rond'][i])
                pg.click('.clue-form button')
                break
        time.sleep(0.25)
    time.sleep(0.3)
    host.mouse.move(0, 0)
    time.sleep(0.15)
    host.screenshot(path=OUT + '08-vote-1366x768.png')
    # tout le monde vote le 1er candidat disponible différent de soi
    for pg in allp:
        btns = pg.query_selector_all('[data-act="game:vote"]')
        if btns:
            btns[0].click()
        time.sleep(0.15)
    time.sleep(0.5)
    host.screenshot(path=OUT + '09-resultat-1366x768.png')
    host.click('[data-act="game:continue"]')
    time.sleep(0.5)
    host.screenshot(path=OUT + '10-fin-de-partie-1366x768.png')
    others[1].screenshot(path=OUT + '11-fin-mobile-390.png', full_page=True)
    b.close()
