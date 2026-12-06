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

## Polices (auto-hébergées dans `public/fonts/`)
- **Lilita One** — Juan Montoreano, SIL Open Font License 1.1
- **Nunito** — Vernon Adams, Jacques Le Bailly, Manvel Shmavonyan, Alexei Vanyashin, SIL Open Font License 1.1

## Mention
Projet de fans, non affilié à Square Enix. FINAL FANTASY est une marque de SQUARE ENIX CO., LTD.
