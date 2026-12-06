"""Captures de l'accueil avec le classement : 1366×768 et 390 px.
Usage : PORT=3112 node docs/preview-server.js &  puis  python3 docs/shoot_home.py [base]"""
import os, sys, time
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3112'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'captures') + '/'
os.makedirs(OUT, exist_ok=True)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
    errors = []
    for (w, h, touch, tag) in [(1366, 768, False, '1366x768'), (390, 844, True, 'mobile-390')]:
        ctx = b.new_context(viewport={'width': w, 'height': h}, locale='fr-FR', has_touch=touch, is_mobile=touch, timezone_id='Europe/Paris')
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.goto(BASE)
        pg.wait_for_selector('.board-row.r1')
        time.sleep(0.4)
        pg.screenshot(path=OUT + f'accueil-{tag}.png', full_page=touch)
        # le tooltip des règles, sur l'écran large seulement
        if not touch:
            pg.hover('.board-q')
            time.sleep(0.25)
            pg.screenshot(path=OUT + 'accueil-regles-1366x768.png')
            pg.mouse.move(5, 5)
    print('errors', errors)
    b.close()
