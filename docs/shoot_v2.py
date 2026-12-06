"""Captures 1366×768 : accueil, inscription, profil, salon avec bots, phase d'indices, tuiles de vote.
Usage : node -e "require('./server').start(3111,{botDelayMs:[500,900]})" &  puis  python3 docs/shoot_v2.py"""
import os, time
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

BASE = 'http://localhost:3111'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'captures') + '/'
os.makedirs(OUT, exist_ok=True)

# photo de profil de démonstration (dégradé + formes), non carrée pour tester le recadrage
img = Image.new('RGB', (640, 480))
d = ImageDraw.Draw(img)
for y in range(480):
    d.line([(0, y), (640, y)], fill=(255 - y // 3, 120 + y // 5, 200))
d.ellipse([220, 120, 420, 320], fill=(255, 230, 120))
d.polygon([(270, 140), (300, 40), (320, 150)], fill=(250, 250, 255))
d.polygon([(330, 150), (350, 40), (375, 140)], fill=(250, 250, 255))
d.ellipse([270, 200, 295, 225], fill=(60, 30, 90)); d.ellipse([345, 200, 370, 225], fill=(60, 30, 90))
PHOTO = '/tmp/ov-demo-avatar.png'
img.save(PHOTO)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
    def page(w=1366, h=768):
        ctx = b.new_context(viewport={'width': w, 'height': h}, locale='fr-FR')
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: print('PAGEERROR', e))
        pg.on('console', lambda m: m.type == 'error' and print('CONSOLE', m.text))
        return pg

    host = page()
    host.goto(BASE)
    host.wait_for_selector('#pseudo')
    host.fill('#pseudo', "Y'shtola")
    time.sleep(0.8)
    host.screenshot(path=OUT + 'v2-accueil-1366x768.png')

    host.click('[data-act=open-auth][data-tab=signup]')
    host.wait_for_selector('form[data-form=signup]')
    host.fill('#modal-focus', "Y'shtola")
    host.fill('#auth-pwd', 'matoya123')
    time.sleep(0.3)
    host.screenshot(path=OUT + 'v2-inscription-1366x768.png')
    host.click('form[data-form=signup] button')
    host.wait_for_selector('#avatar-file', state='attached')
    host.set_input_files('#avatar-file', PHOTO)
    host.wait_for_selector('.modal .profile-head .av img')
    time.sleep(0.6)
    host.screenshot(path=OUT + 'v2-profil-1366x768.png')
    host.click('.modal-x')

    host.click('[data-act=mode-create]')
    host.click('form[data-form=home-create] .seg label:nth-child(1)')
    host.click('form[data-form=home-create] button.primary')
    host.wait_for_selector('.share .big')
    code = host.inner_text('.share .big').strip()
    print('code', code)
    others = []
    for n in ['Alphinaud', 'Thancred']:
        pg = page()
        pg.goto(f'{BASE}/room/{code}')
        pg.wait_for_selector('input[name=name]')
        pg.fill('input[name=name]', n)
        pg.click('form[data-form=join] button')
        pg.wait_for_selector('.players')
        others.append(pg)
    host.click('[data-act=add-bot]')
    time.sleep(0.3)
    host.click('[data-act="game:config"][data-tours="3"]')
    time.sleep(0.5)
    host.mouse.move(5, 5)
    host.screenshot(path=OUT + 'v2-salon-bots-1366x768.png')
    host.click('[data-act="game:config"][data-tours="2"]')
    time.sleep(0.3)

    host.click('[data-act="game:start"]')
    host.wait_for_selector('.clueboard')
    allp = [host] + others
    words = ['Pompon', 'Kupo', 'Ailes', 'Courrier', 'Mignon', 'Lumière']
    n = 0
    def step():
        global n
        for pg in allp:
            if pg.query_selector('#clue-input'):
                pg.fill('#clue-input', words[n % len(words)]); n += 1
                pg.click('.clue-form button')
                return True
        return False
    # premier tour complet + début du second
    deadline = time.time() + 20
    while time.time() < deadline and len(host.query_selector_all('.cb-cell.done')) < 5:
        step(); time.sleep(0.35)
    time.sleep(0.4)
    host.mouse.move(5, 5)
    host.screenshot(path=OUT + 'v2-indices-1366x768.png')

    deadline = time.time() + 30
    while time.time() < deadline and not host.query_selector('.vote-grid'):
        step(); time.sleep(0.35)
    host.wait_for_selector('.vote-grid')
    host.click('button.vote-tile >> nth=1')
    others[0].click('button.vote-tile >> nth=0')
    time.sleep(0.6)
    host.mouse.move(5, 5)
    host.screenshot(path=OUT + 'v2-vote-1366x768.png')
    host.screenshot(path=OUT + 'v2-vote-full-1366.png', full_page=True)

    mob = page(390, 844)
    mob.goto(f'{BASE}/room/{code}')
    mob.wait_for_selector('input[name=name]')
    mob.fill('input[name=name]', 'Spectatrice')
    mob.click('form[data-form=join] button')
    mob.wait_for_selector('.vote-grid')
    time.sleep(0.5)
    mob.screenshot(path=OUT + 'v2-vote-mobile-390.png', full_page=True)
    b.close()
