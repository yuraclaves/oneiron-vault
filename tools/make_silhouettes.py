#!/usr/bin/env python3
"""Extrait des silhouettes plates (SVG, un seul <path>) depuis les rendus officiels FFXIV
(canal alpha des PNG transparents) : seuil -> composantes connexes -> lissage -> contour -> Bézier.
Usage : python3 tools/make_silhouettes.py <dossier_sources> <dossier_sortie>
Aucune génération par IA : la forme vient uniquement des pixels de l'image d'origine."""
import sys, os, numpy as np, cv2
from PIL import Image
from skimage import measure

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)

def alpha(fn):
    return np.array(Image.open(os.path.join(SRC, fn)).convert('RGBA'))[:, :, 3]

def clean(mask, up=3, blur=2.2):
    m = cv2.resize(mask.astype(np.uint8) * 255, None, fx=up, fy=up, interpolation=cv2.INTER_CUBIC)
    m = cv2.GaussianBlur(m, (0, 0), blur * up / 2)
    m = (m > 128).astype(np.uint8)
    # remplit les trous (silhouette pleine)
    cnts, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    big = max(cnts, key=cv2.contourArea)
    out = np.zeros_like(m); cv2.drawContours(out, [big], -1, 1, -1)
    return out

def to_svg(mask, name, simplify=1.8):
    ys, xs = np.where(mask)
    y0, y1, x0, x1 = ys.min() - 4, ys.max() + 4, xs.min() - 4, xs.max() + 4
    m = np.pad(mask[y0:y1, x0:x1], 1)
    c = max(measure.find_contours(m.astype(float), 0.5), key=len)
    c = measure.approximate_polygon(c, simplify)[:-1]
    pts = [(p[1] - 1, p[0] - 1) for p in c]
    n = len(pts)
    # Catmull-Rom -> Bézier cubique fermé (arrondit sans gonfler)
    d = f"M{pts[0][0]:.1f} {pts[0][1]:.1f}"
    for i in range(n):
        p0, p1, p2, p3 = pts[(i - 1) % n], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]
        c1 = (p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)
        c2 = (p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)
        d += f"C{c1[0]:.1f} {c1[1]:.1f} {c2[0]:.1f} {c2[1]:.1f} {p2[0]:.1f} {p2[1]:.1f}"
    d += "Z"
    w, h = m.shape[1] - 2, m.shape[0] - 2
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" '
           f'role="img" aria-label="{name}"><path fill="currentColor" d="{d}"/></svg>\n')
    open(os.path.join(OUT, name + '.svg'), 'w').write(svg)
    print(name, w, h, len(pts), 'pts', len(svg), 'octets')

# --- Moogles : composantes connexes du rendu ARR Moogles
a = alpha('fd_ARR_Moogles.png') > 100
n, lab, st, cen = cv2.connectedComponentsWithStats(a.astype(np.uint8), connectivity=8)
comps = sorted([i for i in range(1, n) if st[i, cv2.CC_STAT_AREA] > 1500], key=lambda i: st[i, cv2.CC_STAT_LEFT])
print('moogle comps', [(i, tuple(st[i][:4])) for i in comps])
def comp(i): return lab == i
# gauche (petit), centre, droite-bas
byleft = {tuple(st[i][:2]): i for i in comps}
names = {}
for i in comps:
    x, y, w, h, ar = st[i]
    if w > 160 and y + h >= a.shape[0] - 3: continue         # gros moogle coupé par le bord : ignoré
    if y < 40 and x > 400: continue                          # moogle vu de dos, pas lisible
    names[i] = (x, y)
labels = ['mog-a', 'mog-b', 'mog-c']
for k, i in enumerate(sorted(names, key=lambda i: names[i][0])[:3]):
    to_svg(clean(comp(i)), labels[k])

# --- Chocobo 1 : « Wild Chocobo » (rendu FFXIV, déjà détouré)
a = alpha('fd_FFXIV_-_Wild_Chocobo_render.png') > 100
n, lab, st, _ = cv2.connectedComponentsWithStats(a.astype(np.uint8), connectivity=8)
big = 1 + np.argmax(st[1:, cv2.CC_STAT_AREA])
to_svg(clean(lab == big), 'chocobo-a')

# --- Chocobo 2 : rendu « Chocobo » (WotV & FFT), pose élancée tête haute
def largest(fn, thr=100):
    a = alpha(fn) > thr
    n, lab, st, _ = cv2.connectedComponentsWithStats(a.astype(np.uint8), connectivity=8)
    return lab == 1 + np.argmax(st[1:, cv2.CC_STAT_AREA])
to_svg(clean(largest('fd2_WotV__FFT_-_Chocobo_render.png')), 'chocobo-b')

# --- Chocobo 3 : poussin (rendu FFXIII)
to_svg(clean(largest('fd2_Chocobo_Chick-ffxiii-render.png')), 'chocobo-c')
