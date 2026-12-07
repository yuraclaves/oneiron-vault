# Crédits

## Silhouettes de mogs et de chocobos (`public/img/sil/*.svg`)

**Rien n'est généré par IA ni dessiné à la main.** Chaque silhouette est extraite des pixels d'une image existante :
canal alpha du PNG détouré → seuil → composante connexe → remplissage → lissage → contour → courbes de Bézier
(un seul `<path>`, couleur unie). Le script est `tools/make_silhouettes.py` (OpenCV + scikit-image) ;
les images de référence se téléchargent avec `tools/fetch_sources.sh` (elles ne sont pas dans le dépôt).

| Fichier | Sujet | Image de référence (Final Fantasy Wiki / Fandom) | Téléversée par |
|---|---|---|---|
| `mog-a.svg`, `mog-b.svg`, `mog-c.svg` | trois moogles de *FFXIV: A Realm Reborn* (pompon, oreilles, ailes de chauve-souris) | [`ARR Moogles.png`](https://finalfantasy.fandom.com/wiki/File:ARR_Moogles.png) — un moogle isolé par composante connexe | Lycropath |
| `chocobo-a.svg` | chocobo sauvage de *FFXIV* (de profil, queue en plumes) | [`FFXIV - Wild Chocobo render.png`](https://finalfantasy.fandom.com/wiki/File:FFXIV_-_Wild_Chocobo_render.png) | Maualexandre |
| `chocobo-b.svg` | chocobo élancé, tête haute (*WotV / FFT*) | [`WotV & FFT - Chocobo render.png`](https://finalfantasy.fandom.com/wiki/File:WotV_%26_FFT_-_Chocobo_render.png) | Maualexandre |
| `chocobo-c.svg` | poussin de chocobo (*FFXIII*) | [`Chocobo Chick-ffxiii-render.png`](https://finalfantasy.fandom.com/wiki/File:Chocobo_Chick-ffxiii-render.png) | DrakeyC |

**Licence — à lire honnêtement.** Les personnages, designs et rendus d'origine sont © SQUARE ENIX CO., LTD. Il n'existe pas
de silhouette de moogle/chocobo sous licence libre (recherches faites : Wikimedia Commons, game-icons.net, OpenGameArt,
OpenClipart, SVG Repo — seulement un logo Moogle CC BY-SA et des photos de cosplay). Les silhouettes sont donc des
œuvres dérivées de visuels officiels, utilisées ici comme **hommage de fans, sans but lucratif** (voir le pied de page
du site). Les noms d'utilisateurs ci-dessus sont ceux qui ont téléversé les images sur le wiki, pas des titulaires de droits.
Si le site devait devenir public ou commercial, remplacer ces silhouettes (ou demander l'accord de Square Enix).

Alternative 100 % libre explorée mais écartée (formes peu lisibles : costumes de cosplay, jambes humaines, fonds chargés) :
photos Wikimedia Commons *Moogle.jpg* (Andrew Evans, CC BY 2.0), *Moogle (203944119).jpg* (CC BY 2.0),
*Chocobo Costume.jpg* (Calvin Walton, CC BY-SA 2.0), *Chocobo! (5755131629).jpg* (CC BY 2.0).

## Logos des extensions (`public/img/exp/*.webp`) — Blind test uniquement

Seule exception à la règle « pas d'image du jeu, que des silhouettes » : les logos servent à choisir les extensions à la création d'une room.
Fichiers redimensionnés (≤ 360×220, WebP) à partir du Final Fantasy Wiki (Fandom) :

| Fichier | Image d'origine | Téléversée par |
|---|---|---|
| `arr.webp` | [`ARR FFXIV Logo.png`](https://finalfantasy.fandom.com/wiki/File:ARR_FFXIV_Logo.png) | Monterossa |
| `hw.webp` | [`FFXIV Heavensward.png`](https://finalfantasy.fandom.com/wiki/File:FFXIV_Heavensward.png) | Monterossa |
| `sb.webp` | [`FFXIV Stormblood.png`](https://finalfantasy.fandom.com/wiki/File:FFXIV_Stormblood.png) | Monterossa |
| `shb.webp` | [`FFXIV Shadowbringers EN.png`](https://finalfantasy.fandom.com/wiki/File:FFXIV_Shadowbringers_EN.png) | Monterossa |
| `ew.webp` | [`FFXIV Endwalker.png`](https://finalfantasy.fandom.com/wiki/File:FFXIV_Endwalker.png) | Zero-ELEC |
| `dt.webp` | [`FFXIV Dawntrail.png`](https://finalfantasy.fandom.com/wiki/File:FFXIV_Dawntrail.png) | Zero-ELEC |

Logos © SQUARE ENIX CO., LTD. (les noms ci-dessus sont ceux des personnes qui les ont mis sur le wiki, pas des titulaires de droits).

## Musiques du Blind test (`data/blindtest-tracks.json`)

**Rien n'est hébergé** : le jeu lit les vidéos via l'API YouTube IFrame. Vidéos des chaînes officielles
« Masayoshi Soken - Topic » (distribution YouTube des albums Square Enix Music), « SQUARE ENIX MUSIC Channel » et « 【公式】植松伸夫TV ».
Titres anglais officiels et correspondance des titres japonais : pages des albums sur le Final Fantasy Wiki.
Musiques © SQUARE ENIX CO., LTD. ; compositeurs principaux Masayoshi Soken et Nobuo Uematsu.

## Polices (auto-hébergées dans `public/fonts/`)
- **Lilita One** — Juan Montoreano, SIL Open Font License 1.1
- **Nunito** — Vernon Adams, Jacques Le Bailly, Manvel Shmavonyan, Alexei Vanyashin, SIL Open Font License 1.1

## Mention
Projet de fans, non affilié à Square Enix. FINAL FANTASY est une marque de SQUARE ENIX CO., LTD.
