#!/usr/bin/env python3
"""Vérifie que les vidéos du Blind test existent encore et sont lisibles en intégré.

Usage : python3 tools/check_blindtest_tracks.py [--sleep 1.5]
Besoin de yt-dlp (pip install yt-dlp ; option --js-runtimes node si YouTube le demande).
Affiche les musiques à remplacer dans data/blindtest-tracks.json ; code de sortie 1 s'il y en a.
"""
import json, os, subprocess, sys, time, urllib.request, urllib.error

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data', 'blindtest-tracks.json')
sleep = float(sys.argv[sys.argv.index('--sleep') + 1]) if '--sleep' in sys.argv else 1.5


def oembed(yt):
    url = f'https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v={yt}'
    try:
        with urllib.request.urlopen(url, timeout=15) as r:
            return r.status
    except urllib.error.HTTPError as e:
        return e.code
    except Exception:
        return 0


def meta(yt):
    cmd = ['yt-dlp', '--js-runtimes', 'node', '-j', '--skip-download', '--no-warnings', f'https://www.youtube.com/watch?v={yt}']
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    if r.returncode != 0:
        return None, r.stderr.strip().splitlines()[-1:] or ['erreur']
    return json.loads(r.stdout), None


def main():
    tracks = json.load(open(DATA, encoding='utf-8'))['tracks']
    bad = []
    for i, t in enumerate(tracks, 1):
        code = oembed(t['yt'])
        m, err = meta(t['yt'])
        problems = []
        if code != 200:
            problems.append(f'oEmbed {code}')
        if err:
            problems.append(err[0])
        elif m:
            if m.get('playable_in_embed') is False:
                problems.append('intégration interdite')
            if m.get('availability') not in (None, 'public', 'unlisted'):
                problems.append(f"disponibilité {m.get('availability')}")
            if (m.get('age_limit') or 0) > 0:
                problems.append('limite d\'âge')
        status = 'OK' if not problems else ' / '.join(problems)
        print(f"[{i:3}/{len(tracks)}] {t['exp']:3} {t['yt']} {t['title'][:40]:40} {status}", flush=True)
        if problems:
            bad.append((t, problems))
        time.sleep(sleep)
    print(f'\n{len(tracks) - len(bad)} OK, {len(bad)} à remplacer')
    for t, p in bad:
        print(f"  - {t['id']} ({t['yt']}) : {', '.join(p)}")
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
