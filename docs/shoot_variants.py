"""Captures des 3 styles (A/B/C) : accueil + phase d'indices, 1366×768 (+ mobile 390).
Usage : (PORT=3111 node server/index.js &) puis python3 docs/shoot_variants.py"""
import time, sys
from playwright.sync_api import sync_playwright
BASE = 'http://localhost:3111'
OUT = '/workspace/ffxiv-jeux/docs/captures/'
THEMES = sys.argv[1:] or ['a', 'b', 'c']
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
    for T in THEMES:
        def page(w=1366, h=768):
            ctx = b.new_context(viewport={'width': w, 'height': h}, locale='fr-FR')
            ctx.add_init_script(f"localStorage.setItem('tavern.theme','{T}'); document.addEventListener('DOMContentLoaded',()=>document.documentElement.classList.add('no-switch'));")
            pg = ctx.new_page()
            pg.on('pageerror', lambda e: print('PAGEERROR', e))
            return pg
        host = page()
        host.goto(BASE); host.wait_for_selector('#pseudo'); time.sleep(1.0)
        host.fill('#pseudo', "Y'shtola")
        host.hover('[data-act=mode-join]')
        time.sleep(0.6)
        host.screenshot(path=f'{OUT}variant-{T.upper()}-accueil.png')
        host.click('[data-act=mode-create]')
        host.click('form[data-form=home-create] button')
        host.wait_for_selector('.share .big')
        code = host.inner_text('.share .big').strip()
        others = []
        for n in ['Alphinaud', 'Thancred', 'Urianger', 'Estinien']:
            pg = page(390, 844) if n == 'Thancred' else page()
            pg.goto(f'{BASE}/room/{code}'); pg.wait_for_selector('input[name=name]')
            pg.fill('input[name=name]', n)
            pg.click('form[data-form=join] button'); pg.wait_for_selector('.players')
            others.append(pg)
        time.sleep(0.4)
        host.screenshot(path=f'{OUT}variant-{T.upper()}-salon.png')
        host.click('[data-act="game:start"]'); time.sleep(0.6)
        allp = [host] + others
        for i in range(2):
            for pg in allp:
                if pg.query_selector('#clue-input'):
                    pg.fill('#clue-input', ['Kupo', 'Pompon'][i]); pg.click('.clue-form button'); break
            time.sleep(0.3)
        host.mouse.move(5, 5); time.sleep(0.5)
        host.screenshot(path=f'{OUT}variant-{T.upper()}-indices.png')
        others[1].screenshot(path=f'{OUT}variant-{T.upper()}-indices-mobile.png', full_page=True)
        for pg in allp: pg.context.close()
    b.close()
