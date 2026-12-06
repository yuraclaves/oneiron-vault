"""Récupère les champs d'infobox (wiki Final Fantasy, Fandom) pour la liste de persos candidats.
Sortie : infobox.json (brut, pour vérification). Usage : python3 fetch_infobox.py"""
import json, re, time, urllib.request, urllib.parse
PAGES = open('candidates.txt').read().split('\n')
API = 'https://finalfantasy.fandom.com/api.php'
FIELDS = ['name', 'home', 'race', 'gender', 'affiliation', 'job', 'occupation', 'age', 'french', 'type']
def clean(v):
    v = re.sub(r'<ref[^>]*/>', '', v); v = re.sub(r'<ref.*?</ref>', '', v, flags=re.S)
    v = re.sub(r'<!--.*?-->', '', v, flags=re.S); v = re.sub(r'\{\{cite[^}]*\}\}', '', v, flags=re.I)
    v = re.sub(r'\[\[(?:[^|\]]*\|)?([^\]]*)\]\]', r'\1', v); v = re.sub(r'<br\s*/?>', ' / ', v)
    v = re.sub(r'\{\{([^|}]*\|)?([^}]*)\}\}', r'\2', v); v = re.sub(r"'''?", '', v)
    return re.sub(r'\s+', ' ', v).strip()
out = {}
for title in [p.strip() for p in PAGES if p.strip() and not p.startswith('#')]:
    q = urllib.parse.urlencode({'action': 'parse', 'page': title, 'prop': 'wikitext', 'format': 'json', 'formatversion': 2, 'redirects': 1})
    req = urllib.request.Request(f'{API}?{q}', headers={'User-Agent': 'OneironVault-research/1.0 (fan project)'})
    try:
        data = json.load(urllib.request.urlopen(req, timeout=20))
        wt = data['parse']['wikitext']
        box = wt[: wt.find('\n}}')] if '\n}}' in wt else wt[:4000]
        rec = {'page': data['parse']['title']}
        for f in FIELDS:
            m = re.search(r'^\|\s*' + f + r'\s*=(.*)$', box, flags=re.M)
            if m and clean(m.group(1)): rec[f] = clean(m.group(1))
        # première mention d'extension dans l'intro (aide à vérifier la première apparition)
        intro = wt[len(box): len(box) + 3000]
        rec['intro'] = clean(intro)[:600]
        out[title] = rec
    except Exception as e:
        out[title] = {'error': str(e)}
    time.sleep(0.25)
json.dump(out, open('infobox.json', 'w'), ensure_ascii=False, indent=1)
print(len(out), 'pages ;', sum('error' in v for v in out.values()), 'erreurs')
