"""Captures du Blind test (1366×768 + mobile 390) : création avec logos, salon, écoute, révélation, fin.
Usage : PORT=3113 node docs/preview-server.js &  puis  python3 docs/shoot_blindtest.py
(Chrome lit vraiment les vidéos YouTube : il faut une connexion internet.)"""
import json, os, time
from playwright.sync_api import sync_playwright

BASE = os.environ.get('BASE', 'http://localhost:3113')
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'captures') + '/'
os.makedirs(OUT, exist_ok=True)
BY_YT = {t['yt']: t for t in json.load(open(os.path.join(HERE, '..', 'data', 'blindtest-tracks.json'), encoding='utf-8'))['tracks']}

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True,
                          args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
    def page(w, h, touch=False):
        ctx = b.new_context(viewport={'width': w, 'height': h}, locale='fr-FR', has_touch=touch, is_mobile=touch)
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: print('PAGEERROR', e))
        return pg

    def current_track(pg):
        """Titre de la vidéo chargée (lu dans le lecteur YouTube, pour que l'hôte « trouve » la réponse)."""
        for f in pg.frames:
            if 'youtube' in f.url:
                try:
                    vid = f.evaluate("() => { const m = document.querySelector('#movie_player'); return m && m.getVideoData ? m.getVideoData().video_id : null }")
                    if vid in BY_YT: return BY_YT[vid]
                except Exception:
                    pass
        return None

    def answer(pg, text, pick=0):
        pg.fill('#bt-answer', ''); pg.type('#bt-answer', text, delay=40); time.sleep(0.4)
        n = pg.locator('.bt-drop button').count()
        if n: pg.locator('.bt-drop button').nth(min(pick, n - 1)).click(timeout=5000)
        time.sleep(0.3)

    host = page(1366, 768)
    host.goto(BASE); host.wait_for_selector('#pseudo'); host.fill('#pseudo', 'Krile')
    host.evaluate("document.querySelector('.game-blindtest').scrollIntoView({block: 'center'})"); time.sleep(0.4)
    host.screenshot(path=OUT + 'bt-0-accueil-1366x768.png')
    host.click('.game-blindtest'); time.sleep(0.3)
    host.click('[data-act=bt-create-exp][data-exp=hw]'); host.click('[data-act=bt-create-exp][data-exp=shb]')
    time.sleep(0.4); host.mouse.move(5, 5)
    host.screenshot(path=OUT + 'bt-1-creation-logos-1366x768.png')
    host.click('[data-act=bt-create-exp][data-exp=hw]'); host.click('[data-act=bt-create-exp][data-exp=shb]')
    host.click('form[data-form=home-create] button.primary')
    host.wait_for_selector('.share .big')
    code = host.inner_text('.share .big').strip()

    def joiner(name, w=1366, h=768, touch=False):
        pg = page(w, h, touch); pg.goto(f'{BASE}/room/{code}')
        pg.wait_for_selector('input[name=name]'); pg.fill('input[name=name]', name)
        pg.click('form[data-form=join] button'); pg.wait_for_selector('.players'); return pg
    alph = joiner('Alphinaud')
    phone = joiner('Tataru', 390, 844, True)
    host.click('[data-act=add-bot]'); time.sleep(0.4)
    for _ in range(2):
        host.click('[data-act="game:config"][aria-label=Moins]'); time.sleep(0.3)  # 15 → 5 musiques
    host.click('[data-act="game:config"][data-guess-sec="15"]'); time.sleep(0.4)
    host.mouse.move(5, 5)
    host.evaluate("document.querySelector('.bt-exps').closest('.panel').scrollIntoView({block: 'start'}); window.scrollBy(0, -40)"); time.sleep(0.3)
    host.screenshot(path=OUT + 'bt-2-salon-1366x768.png')
    host.click('[data-act="game:start"]')

    humans = (host, alph, phone)
    shots = {'guess': False, 'reveal': False}
    seen_round = set()
    deadline = time.time() + 300
    while time.time() < deadline and not host.query_selector('.bt-end'):
        st = host.inner_text('.statusline') if host.query_selector('.statusline') else ''
        rnd = st.split('/')[0].split()[-1] if 'Musique' in st else ''
        if host.query_selector('#bt-answer:not([disabled])') and host.query_selector('#bt-count') and rnd not in seen_round:
            seen_round.add(rnd)
            time.sleep(3)
            t = current_track(host)
            if t and rnd in ('1', '3', '4'):
                answer(alph, t['title'][:6])
            answer(phone, 'ul', 1)
            phone.keyboard.press('Escape') if False else None
            if t and rnd != '2':
                if not shots['guess']:
                    host.click('#bt-answer'); host.type('#bt-answer', t['title'][:5].lower(), delay=70); time.sleep(0.8)
                    host.mouse.move(5, 5)
                    host.screenshot(path=OUT + 'bt-3-ecoute-1366x768.png')
                    phone.screenshot(path=OUT + 'bt-3-ecoute-mobile-390.png')
                    shots['guess'] = True
                answer(host, t['title'][:5].lower())
            for pg in humans:
                try: pg.click('[data-act="game:skip"]', timeout=5000)
                except Exception as e: print("skip", e.__class__.__name__)
        if host.query_selector('.bt-reveal') and not shots['reveal']:
            time.sleep(4); host.mouse.move(5, 5)
            host.screenshot(path=OUT + 'bt-4-revelation-1366x768.png')
            phone.screenshot(path=OUT + 'bt-4-revelation-mobile-390.png')
            shots['reveal'] = True
        if host.query_selector('.bt-reveal'):
            for pg in humans:
                btn = pg.query_selector('[data-act="game:skip"].ghost')
                if btn:
                    try: btn.click()
                    except Exception: pass
        time.sleep(0.5)
    time.sleep(1); host.mouse.move(5, 5)
    host.screenshot(path=OUT + 'bt-5-fin-1366x768.png')
    print('ok', shots)
    b.close()
