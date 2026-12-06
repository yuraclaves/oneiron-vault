"""Captures accueil / inscription / profil. La photo de test est une silhouette tracée (chocobo) sur un rond uni.
Usage : node -e "require('./server').start(3111)" &  puis  python3 docs/shoot_compte.py"""
import os, time
from playwright.sync_api import sync_playwright
BASE = 'http://localhost:3111'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'docs', 'captures') + '/'
PHOTO = '/tmp/ov-photo-silhouette.png'
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
    # photo de profil = silhouette de chocobo sur fond bleu uni (carré 640×480 pour tester le recadrage)
    pg = b.new_page(viewport={'width': 640, 'height': 480})
    pg.goto(BASE + '/'); pg.set_content("""<body style="margin:0;background:#7fb2ff;width:640px;height:480px;display:grid;place-items:center">
      <div style="width:330px;height:330px;background:#231558;-webkit-mask:url(%s/img/sil/chocobo-b.svg) center/contain no-repeat;mask:url(%s/img/sil/chocobo-b.svg) center/contain no-repeat"></div></body>""" % (BASE, BASE))
    time.sleep(0.5); pg.screenshot(path=PHOTO); pg.close()

    ctx = b.new_context(viewport={'width': 1366, 'height': 768}, locale='fr-FR')
    host = ctx.new_page(); host.on('pageerror', lambda e: print('PAGEERROR', e))
    host.goto(BASE); host.wait_for_selector('#pseudo'); host.fill('#pseudo', "Y'shtola"); time.sleep(0.8)
    host.screenshot(path=OUT + 'v4-accueil-1366x768.png')
    host.click('[data-act=open-auth][data-tab=signup]'); host.wait_for_selector('form[data-form=signup]')
    host.fill('#modal-focus', "Y'shtola"); host.fill('#auth-pwd', 'matoya123'); time.sleep(0.3)
    host.screenshot(path=OUT + 'v4-inscription-1366x768.png')
    host.click('form[data-form=signup] button')
    host.wait_for_selector('#avatar-file', state='attached')
    host.set_input_files('#avatar-file', PHOTO)
    host.wait_for_selector('.modal .profile-head .av img'); time.sleep(0.8)
    host.screenshot(path=OUT + 'v4-profil-1366x768.png')
    b.close()
