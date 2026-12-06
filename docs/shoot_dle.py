"""Captures d'Eorzéadle : partie en cours et victoire, 1366×768 et 390 px (+ carte d'accueil).
Usage : PORT=3112 node server/index.js &  puis  python3 docs/shoot_dle.py [base]"""
import os, sys, json, subprocess, time
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3112'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'docs', 'captures') + '/'
os.makedirs(OUT, exist_ok=True)
# perso du jour, calculé avec le même code que le serveur (pour pouvoir capturer une victoire)
target = json.loads(subprocess.check_output(['node', '-e', "const d=require('./server/games/dle');console.log(JSON.stringify(d.dailyCharacter()))"], cwd=ROOT))
WRONG = [n for n in ['Estinien', 'Nanamo Ul Namo', 'Ryne', 'Zenos', "Y'shtola", 'Wuk Lamat', 'Hien', 'Lyse'] if n != target['name']]

def guess(pg, name, typed=None):
    pg.fill('#dle-input', '')
    pg.type('#dle-input', typed or name[:5], delay=30)
    pg.wait_for_selector('.dle-sugs button')
    btn = pg.locator('.dle-sugs button', has_text=name).first
    btn.click()
    pg.wait_for_function('(n) => [...document.querySelectorAll(".dle-name")].some(e => e.textContent.trim() === n)', arg=name)
    time.sleep(0.9)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
    errors = []
    def page(w, h, touch=False):
        ctx = b.new_context(viewport={'width': w, 'height': h}, locale='fr-FR', has_touch=touch, is_mobile=touch, timezone_id='Europe/Paris')
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errors.append(str(e)))
        return pg

    # accueil : carte du jeu
    pc = page(1366, 768)
    pc.goto(BASE); pc.wait_for_selector('.game-dle')
    pc.screenshot(path=OUT + 'dle-accueil-1366x768.png')
    pc.click('.game-dle'); pc.wait_for_selector('#dle-input')
    assert pc.url.endswith('/eorzeadle')

    for (w, h, touch, tag) in [(1366, 768, False, '1366x768'), (390, 844, True, 'mobile-390')]:
        pg = pc if w == 1366 else page(w, h, touch)
        if pg is not pc:
            pg.goto(BASE + '/eorzeadle'); pg.wait_for_selector('#dle-input')
        for name in WRONG[:6]:
            guess(pg, name)
        # indice dispo après 5 essais
        pg.click('[data-act=dle-hint]'); pg.wait_for_selector('.dle-hint')
        # suggestions ouvertes pour montrer l'autocomplétion
        pg.type('#dle-input', 'Al', delay=40); pg.wait_for_selector('.dle-sugs button')
        if not touch:
            pg.hover('.dle-hc[data-tip]:nth-child(3)')
        time.sleep(0.4)
        pg.screenshot(path=OUT + f'dle-encours-{tag}.png', full_page=touch)
        pg.keyboard.press('Escape')
        guess(pg, target['name'], typed=target['name'][:6])
        pg.wait_for_selector('.dle-win'); time.sleep(2.6)
        pg.screenshot(path=OUT + f'dle-victoire-{tag}.png', full_page=touch)
        text = pg.inner_text('.dle-win')
        assert target['name'] in text, text
    # partie libre : une manche rapide pour vérifier le flux
    pc.click('[data-act=dle-mode][data-mode=free]'); pc.wait_for_selector('#dle-input')
    guess(pc, 'Alphinaud', typed='Alph')
    print('target', target['name'], '| errors', errors)
    b.close()
