#!/usr/bin/env bash
# Télécharge les 4 images de référence (rendus avec fond transparent) dans le dossier donné (défaut : /tmp/sil).
# Elles ne sont PAS versionnées : ce sont des visuels © Square Enix, utilisés uniquement pour en extraire la forme.
set -euo pipefail
D="${1:-/tmp/sil}"; mkdir -p "$D"
B=https://static.wikia.nocookie.net/finalfantasy/images
curl -fsSL -A "Mozilla/5.0" -o "$D/fd_ARR_Moogles.png"                       "$B/7/7f/ARR_Moogles.png"
curl -fsSL -A "Mozilla/5.0" -o "$D/fd_FFXIV_-_Wild_Chocobo_render.png"       "$B/1/10/FFXIV_-_Wild_Chocobo_render.png"
curl -fsSL -A "Mozilla/5.0" -o "$D/fd2_WotV__FFT_-_Chocobo_render.png"       "$B/b/b5/WotV_%26_FFT_-_Chocobo_render.png"
curl -fsSL -A "Mozilla/5.0" -o "$D/fd2_Chocobo_Chick-ffxiii-render.png"      "$B/4/46/Chocobo_Chick-ffxiii-render.png"
echo "OK -> $D ; puis : python3 tools/make_silhouettes.py $D public/img/sil"
