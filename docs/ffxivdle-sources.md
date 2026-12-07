# Eorzéadle — sources et choix des données

Fichier : `data/ffxivdle-characters.json` (92 personnages, d'ARR à Dawntrail), généré par `tools/research/build_dataset.py`.

## Sources
- **consolegameswiki** (https://ffxiv.consolegameswiki.com, infobox des PNJ) : genre, race, clan, classe, job, patch d'ajout du PNJ.
  Récupération : `tools/research/cgw_patch.py` → `tools/research/cgw_all.json`.
- **Final Fantasy Wiki (Fandom)** (https://finalfantasy.fandom.com, infobox des personnages de FFXIV) : domicile (home), affiliations, jobs supplémentaires.
  Récupération : `tools/research/fetch_infobox.py` → `tools/research/infobox1.json`, `infobox2.json`.

## Règles de normalisation
| Catégorie | Règle | Vert / Orange / Rouge |
|---|---|---|
| Genre | `gender` cgw (Fandom si vide sur cgw) | identique / — / différent |
| Race | `race` cgw traduite (Elezen → Élézen, Garlean → Garlemaldais, Ascian/Amaurotine → Ancien, Voidsent → Démon du Néant, Hyune / Eldite / Milalla = Hyur / Élézen / Lalafell de la Neuvième…). Famille jouable déduite de la race (Hume / Hyune → Hyur, Eldite → Élézen, Milalla → Lalafell, Mystel → Miqo'te, Viis → Viéra, Ronso → Hrothgar) ou du clan cgw (Rava → Viéra, Seeker of the Sun → Miqo'te, Helion → Hrothgar, Plainsfolk → Lalafell, Duskwight → Élézen…) | même race / même famille / sinon |
| Classes | union des `class` + `job` cgw et des jobs de l'infobox Fandom, traduits en français. Titres non jouables ignorés (« Bastion », « Champion Gladiator », « oracle of light », « musketeer », « Zoemancer »…). Liste vide = « — » (aucune classe connue des sources) | même ensemble / au moins une commune / aucune |
| Groupes | affiliations Fandom regroupées dans 27 valeurs fixes (Scions, Empire garlemaldais, Asciens, Convocation des Quatorze, Télophoroï, Ishgard, Ul'dah, …, Oblivion, Preservation, Aucun). Le Cercle du Savoir compte comme Scions ; les anciennes affiliations sont gardées | même ensemble / au moins un commun / aucun |
| Région | domicile Fandom (dernier listé quand il y en a plusieurs : ex. « Ferndale (naissance) / Ishgard » → Coerthas). Domicile vide : nation d'origine pour les Garlemaldais et rôles sans ambiguïté (archevêque d'Ishgard…), sinon **Inconnue**. Alexandria, Solution Nine et Treno sont sur le continent **Neuvième** (partiel orange entre elles) | identique / même continent (Eorzéa, Othard, Neuvième…) / sinon. « Inconnue » ne donne jamais d'orange |
| Apparition | extension du patch cgw (1.x/2.x ARR, 3.x HW, 4.x SB, 5.x ShB, 6.x EW, 7.x DT), y compris les patchs entre deux extensions | identique / — / flèche ↑ (le perso cherché est plus récent) ou ↓ |

## Personnages retirés d'ARR et Heavensward (trop peu mémorables)
Retirés parce qu'un joueur « normal » a peu de chances de s'en souvenir, par rapport aux icônes conservées (Scions, antagonistes principaux, alliés majeurs, Alliance, Fortemps, dragons, Manderville, etc.).

- **ARR (4)** : Jessie, Rhitahtyn, Rammbroes, Arenvald.
- **Heavensward (9)** : Honoroit, Charibert, Zéphirin, Regula, Sidurgu, Rielle, M'naago, Lamitt, Igeyorhm.

## Personnages écartés (données incertaines ou contradictoires)
- **Nael van Darnus** : genre contradictoire (Fandom : femme, cgw : homme).
- **Hilda** (race métisse Hyur/Élézen, pas de valeur fixe), **Otis** (Hyune aussi machine / Endless, affiliations et nature ambiguës), **Cahciua** (affiliations floues ; apparition 7.0, hors transi à proprement parler).
- **Gerolt, Tsuyu, Conrad, Pelupelu, Biggs/Wedge sur Fandom** : infobox absente ou vide sur une des deux sources (Biggs et Wedge sont gardés : infobox cgw complète, groupe d'après leur métier d'ingénieur des Ateliers Garlond). Sphene est désormais sourcée (page cgw « Sphene (NPC) », Fandom « Sphene Alexandros XIV ») et ajoutée.
- **Beq Lugg, Feo Ul** : pas de genre ; **Vrtra** : race double (dragon / Au Ra) ; **Kotokaze, Kai-Shirr, Alka Zolka, Unukalhai** : trop mineurs, groupes non normalisables.
- **Transi Dawntrail non ajoutés (incertain ou trop secondaires)** :
  - **Visna** (7.56) : job « Zephyr » hors classes jouables, affiliation Glaðr et domicile Naglfar non normalisables de façon fiable.
  - **Zelenia** (7.2) : race Forgekin (chevalier mémoriel / machine), pas une personne au sens du jeu.
  - **Wayakkwe**, **Geode** : PNJ secondaires de Solution Nine / Oblivion, trop peu marquants.
  - **Livingway** : apparition EW (6.0), hors transi Dawntrail.

## Points à savoir (choix assumés)
- « Apparition » = patch où le PNJ est ajouté selon cgw : Lyse = HW (3.56, sous son vrai nom ; elle se faisait passer pour Yda en ARR), Emet-Selch = ShB (5.0, alors qu'il apparaît en Solus en 4.5), Wuk Lamat = EW (6.5), Krile = HW (3.1), Estinien = ARR (2.0, quêtes de Chevalier dragon). Sphene, Shale et Gulool Ja ont une première apparition cgw en 7.0, mais sont des figures centrales de la transi post-7.0 (7.1+).
- Krile : cgw (et la lore 7.4) indiquent la race **Milalla** (Lalafell de la Neuvième, clan Plainsfolk), plus une coquille. Domicile Fandom toujours vide → Inconnue (naissance cgw : Alexandria sur la Neuvième).
- Hyune = Hyur de la Neuvième, Eldite = Élézen de la Neuvième, Milalla = Lalafell de la Neuvième (pages races cgw).
- Les compléments faits à la main (affiliation ou région vide dans l'infobox mais énoncée dans l'article) sont listés ci-dessous dans la colonne Note.

## Table complète
| Perso | Genre | Race | Classes | Groupes | Région | Apparition (patch) | Pages sources (cgw · Fandom) | Note |
|---|---|---|---|---|---|---|---|---|
| Alphinaud | Homme | Élézen | Arcaniste, Érudit, Sage | Scions | Sharlayan | ARR (2.0) | Alphinaud · Alphinaud Leveilleur |  |
| Alisaie | Femme | Élézen | Mage rouge, Arcaniste | Scions | Sharlayan | ARR (2.0) | Alisaie · Alisaie Leveilleur |  |
| Y'shtola | Femme | Miqo'te | Élémentaliste, Occultiste, Mage noir | Scions, Bénis de la Nuit | Sharlayan | ARR (2.0) | Y'shtola · Y'shtola Rhul | Domicile Fandom : Arrière-pays dravanien / Sharlayan → dernier listé. |
| Thancred | Homme | Hyur | Gladiateur, Surineur, Pistosabreur | Scions | La Noscea | ARR (2.0) | Thancred · Thancred Waters | Domicile Fandom : Limsa Lominsa. |
| Urianger | Homme | Élézen | Arcaniste, Astromancien | Scions | Sharlayan | ARR (2.0) | Urianger · Urianger Augurelt | Affiliation absente de l’infobox Fandom ; Scions d’après l’intro de l’article. |
| Tataru | Femme | Lalafell | Couturier, Arcaniste | Scions | Inconnue | ARR (2.0) | Tataru · Tataru Taru | Domicile non renseigné. |
| Krile | Femme | Milalla | Élémentaliste, Pictomancien | Scions | Inconnue | HW (3.1) | Krile · Krile (consolegameswiki) | Race cgw : Milalla (Lalafell de la Neuvième, révélée en 7.4 ; clan Plainsfolk). Domicile non renseigné (naissance : Alexandria sur la Neuvième). |
| Estinien | Homme | Élézen | Chevalier dragon | Ishgard, Scions | Coerthas | ARR (2.0) | Estinien · Estinien Varlineau | Domicile : Ferndale (naissance) / Ishgard. |
| G'raha Tia | Homme | Miqo'te | Archer, Mage noir, Paladin, Mage blanc | Scions, Sharlayan, Fils de Saint-Coinach | Sharlayan | ARR (2.1) | G'raha Tia · G'raha Tia | Domicile : Corvos (naissance) / Sharlayan → dernier listé. « Étudiants de Baldesion » rangé sous Sharlayan. |
| Minfilia | Femme | Hyur | Mineur | Scions | Inconnue | ARR (2.0) | Minfilia Warde · Minfilia Warde | Infobox Fandom sans affiliation ; dirigeante des Scions d’après l’intro. |
| Papalymo | Homme | Lalafell | Occultiste | Scions, Ala Mhigo | Inconnue | ARR (2.0) | Papalymo · Papalymo Totolymo |  |
| Lyse | Femme | Hyur | Pugiliste | Scions, Ala Mhigo | Gyr Abania | HW (3.56) | Lyse · Lyse Hext | Patch cgw 3.56 = apparition sous le nom de Lyse (elle se faisait passer pour Yda avant). |
| Moenbryda | Femme | Roegadyn | Maraudeur | Scions | Sharlayan | ARR (2.4) | Moenbryda · Moenbryda Wilfsunnwyn | Cercle du Savoir compté comme Scions. |
| Louisoix | Homme | Élézen | Élémentaliste | Scions | Sharlayan | ARR (2.2) | Louisoix Leveilleur · Louisoix Leveilleur | Cercle du Savoir (prédécesseur des Scions) compté comme Scions. |
| Cid | Homme | Garlemaldais | Gladiateur | Ateliers Garlond | Garlemald | ARR (2.0) | Cid · Cid Garlond | Domicile vide sur Fandom ; Garlemald = nation d’origine (Garlemaldais). |
| Biggs | Homme | Roegadyn | — | Ateliers Garlond | Inconnue | ARR (2.0) | Biggs · Biggs (consolegameswiki) | Ingénieur des Ateliers Garlond (cgw : profession Engineer). |
| Wedge | Homme | Lalafell | — | Ateliers Garlond | Inconnue | ARR (2.0) | Wedge · Wedge (consolegameswiki) | Ingénieur des Ateliers Garlond (cgw : profession Engineer). |
| Nero | Homme | Garlemaldais | Maraudeur, Gladiateur | Empire garlemaldais, Ateliers Garlond | Garlemald | ARR (2.1) | Nero tol Scaeva · Nero tol Scaeva | Garlemald = nation d’origine. |
| Gaius | Homme | Garlemaldais | — | Empire garlemaldais | Garlemald | ARR (2.0) | Gaius van Baelsar · Gaius van Baelsar | Garlemald = nation d’origine. |
| Livia | Femme | Garlemaldais | Pugiliste | Empire garlemaldais | Garlemald | ARR (2.0) | Livia sas Junius · Livia sas Junius | Garlemald = nation d’origine. |
| Varis | Homme | Garlemaldais | — | Empire garlemaldais | Garlemald | ARR (2.4) | Varis zos Galvus · Varis zos Galvus |  |
| Zenos | Homme | Garlemaldais | Samouraï, Faucheur | Empire garlemaldais, Télophoroï | Garlemald | SB (4.0) | Zenos · Zenos yae Galvus |  |
| Asahi | Homme | Hyur | Samouraï | Empire garlemaldais | Doma | SB (4.2) | Asahi · Asahi sas Brutus | Domicile vide sur Fandom ; Doma d’après l’article (Doman, frère adoptif de Yotsuyu). |
| Yotsuyu | Femme | Hyur | — | Empire garlemaldais | Doma | SB (4.0) | Yotsuyu · Yotsuyu goe Brutus |  |
| Fordola | Femme | Hyur | Gladiateur | Empire garlemaldais, Ala Mhigo | Gyr Abania | SB (4.0) | Fordola · Fordola rem Lupis |  |
| Emet-Selch | Homme | Ancien | Mage noir, Chevalier noir | Asciens, Convocation des Quatorze, Empire garlemaldais | Étheirys antique | ShB (5.0) | Emet-Selch · Emet-Selch | Patch cgw 5.0 (il apparaît déjà sous les traits de Solus en 4.5). |
| Lahabrea | Homme | Ancien | — | Asciens, Convocation des Quatorze | Étheirys antique | ARR (2.0) | Lahabrea · Lahabrea |  |
| Elidibus | Homme | Ancien | — | Asciens, Convocation des Quatorze | Étheirys antique | ARR (2.1) | Elidibus · Elidibus (Final Fantasy XIV) |  |
| Fandaniel | Homme | Ancien | — | Asciens, Télophoroï | Étheirys antique | ShB (5.1) | Fandaniel · Fandaniel |  |
| Hythlodaeus | Homme | Ancien | Barde | Aucun | Étheirys antique | ShB (5.0) | Hythlodaeus · Hythlodaeus | Domicile : Amaurot. |
| Venat | Femme | Ancien | Danseur, Paladin, Mage blanc | Convocation des Quatorze | Étheirys antique | EW (6.0) | Venat · Venat (Final Fantasy XIV) |  |
| Hermès | Homme | Ancien | — | Convocation des Quatorze | Étheirys antique | EW (6.0) | Hermes · Hermes (Final Fantasy XIV) |  |
| Météion | Femme | Entéléchie | — | Aucun | Étheirys antique | EW (6.0) | Meteion · Meteion | Domicile : Elpis / Ultima Thulé. |
| Nanamo Ul Namo | Femme | Lalafell | — | Ul'dah | Thanalan | ARR (2.0) | Nanamo Ul Namo · Nanamo Ul Namo |  |
| Raubahn | Homme | Hyur | Gladiateur | Ul'dah, Ala Mhigo | Thanalan | ARR (2.0) | Raubahn · Raubahn Aldynn | Domicile : Coldhearth (Gyr Abania) / Ul’dah → dernier listé. |
| Merlwyb | Femme | Roegadyn | — | Limsa Lominsa | La Noscea | ARR (2.0) | Merlwyb · Merlwyb Bloefhiswyn |  |
| Kan-E-Senna | Femme | Hyur | Mage blanc | Gridania | Sombrelinceul | ARR (2.0) | Kan-E-Senna · Kan-E-Senna | Affiliation vide sur Fandom ; Gridania d’après l’intro (Élue des Sylphes / Elder Seedseer). |
| Lolorito | Homme | Lalafell | — | Ul'dah | Thanalan | ARR (2.0) | Lolorito · Lolorito Nanarito |  |
| Teledji | Homme | Lalafell | — | Ul'dah | Thanalan | ARR (2.2) | Teledji Adeledji · Teledji Adeledji |  |
| Pipin | Homme | Lalafell | Gladiateur, Chevalier noir | Ul'dah | Thanalan | ARR (2.55) | Pipin · Pipin Tarupin |  |
| Aymeric | Homme | Élézen | Paladin | Ishgard | Coerthas | ARR (2.4) | Aymeric · Aymeric de Borel |  |
| Haurchefant | Homme | Élézen | — | Ishgard | Coerthas | ARR (2.0) | Haurchefant · Haurchefant Greystone |  |
| Edmont | Homme | Élézen | — | Ishgard | Coerthas | HW (3.0) | Count Edmont de Fortemps · Edmont de Fortemps |  |
| Artoirel | Homme | Élézen | Gladiateur | Ishgard | Coerthas | HW (3.0) | Artoirel · Artoirel de Fortemps |  |
| Emmanellain | Homme | Élézen | Gladiateur | Ishgard | Coerthas | HW (3.0) | Emmanellain · Emmanellain de Fortemps |  |
| Ysayle | Femme | Élézen | — | Hérétiques | Dravania | ARR (2.4) | Ysayle · Ysayle Dangoulain |  |
| Thordan VII | Homme | Élézen | — | Ishgard | Coerthas | HW (3.0) | Thordan VII · Thordan VII | Domicile vide ; archevêque d’Ishgard (affiliation Ishgard). |
| Lucia | Femme | Garlemaldais | Gladiateur | Ishgard, Empire garlemaldais | Coerthas | ARR (2.4) | Lucia · Lucia goe Junius | Domicile : Garlemald (avant) / Ishgard. Empire = ancienne affiliation. |
| Ilberd | Homme | Hyur | Gladiateur | Ala Mhigo | Gyr Abania | ARR (2.3) | Ilberd · Ilberd Feare |  |
| Hien | Homme | Hyur | Samouraï | Doma | Doma | SB (4.0) | Hien · Hien Rijin |  |
| Yugiri | Femme | Au Ra | Ninja | Doma | Doma | ARR (2.2) | Yugiri · Yugiri Mistwalker |  |
| Gosetsu | Homme | Roegadyn | Élémentaliste, Samouraï | Doma | Doma | HW (3.56) | Gosetsu · Gosetsu Everfall | Affiliation vide ; samouraï au service de Doma d’après l’article. |
| Sadu | Femme | Au Ra | Occultiste | Steppe d'Azim | Steppe d'Azim | SB (4.0) | Sadu · Sadu Dotharl |  |
| Magnai | Homme | Au Ra | Guerrier, Maraudeur | Steppe d'Azim | Steppe d'Azim | SB (4.0) | Magnai · Magnai Oronir |  |
| Cirina | Femme | Au Ra | Archer | Steppe d'Azim | Steppe d'Azim | SB (4.0) | Cirina · Cirina Mol |  |
| Ryne | Femme | Hume | Surineur | Scions, Eulmore | Premier Monde | ShB (5.0) | Ryne · Ryne Waters | Eulmore = ancienne affiliation (armée d’Eulmore). |
| Gaïa | Femme | Hume | — | Aucun | Premier Monde | ShB (5.2) | Gaia · Gaia (Final Fantasy XIV) | Domicile : Eulmore (pas d’affiliation). |
| Ardbert | Homme | Hume | Guerrier | Guerriers des Ténèbres | Premier Monde | HW (3.1) | Ardbert · Ardbert Hylfyst | Genre vide sur cgw ; Homme selon Fandom. |
| Lyna | Femme | Viis | Danseur | Cristarium | Premier Monde | ShB (5.0) | Lyna · Lyna |  |
| Vauthry | Homme | Hume | — | Eulmore | Premier Monde | ShB (5.0) | Lord Vauthry · Vauthry | Hybride hume/mangeur de péché : race cgw = Hume. Affiliation vide ; seigneur d’Eulmore. |
| Chai-Nuzz | Homme | Mystel | — | Eulmore | Premier Monde | ShB (5.0) | Chai-Nuzz · Chai-Nuzz | Affiliation vide ; domicile Eulmore. |
| Ran'jit | Homme | Hume | — | Eulmore | Premier Monde | ShB (5.0) | Ran'jit · Ran'jit | Affiliation vide ; domicile Eulmore. |
| Runar | Homme | Ronso | — | Bénis de la Nuit | Premier Monde | ShB (5.0) | Runar · Runar |  |
| Seto | Homme | Amaro | — | Aucun | Premier Monde | ShB (5.0) | Seto · Seto (Final Fantasy XIV) | Genre vide sur cgw ; Homme selon Fandom. Domicile Wolekdorf (Il Mheg). |
| Fourchenault | Homme | Élézen | Sage | Sharlayan | Sharlayan | ShB (5.55) | Fourchenault · Fourchenault Leveilleur |  |
| Ameliance | Femme | Élézen | — | Sharlayan | Sharlayan | EW (6.0) | Ameliance · Ameliance Leveilleur |  |
| Matoya | Femme | Hyur | — | Sharlayan | Dravania | HW (3.0) | Matoya · Matoya (Final Fantasy XIV) | Domicile : Sharlayan / grotte de l’Arrière-pays dravanien → dernier listé. Sharlayan = ancienne affiliation. |
| Zéro | Femme | Démon du Néant | Faucheur, Paladin | Aucun | Treizième | EW (6.2) | Zero (NPC) · Zero (Final Fantasy XIV) | Race cgw : Voidsent (Fandom : hybride hyur/démon) → Démon du Néant. |
| Golbez | Homme | Démon du Néant | Chevalier noir | Aucun | Treizième | EW (6.1) | Golbez · Golbez (Final Fantasy XIV) | Race cgw : Voidsent (ancien Hyur) → Démon du Néant. |
| Wuk Lamat | Femme | Xbr'aal | Guerrier | Tuliyollal | Tural | EW (6.5) | Wuk Lamat · Wuk Lamat | Domicile : Iq Br’aax (naissance) / Tuliyollal. |
| Koana | Homme | Hhetsarro | Machiniste | Tuliyollal | Tural | DT (7.0) | Koana · Koana |  |
| Zoraal Ja | Homme | Mamool Ja | Rôdeur vipère | Tuliyollal, Alexandria | Tural | DT (7.0) | Zoraal Ja · Zoraal Ja (Final Fantasy XIV) |  |
| Bakool Ja Ja | Homme | Mamool Ja | — | Tuliyollal | Tural | DT (7.0) | Bakool Ja Ja · Bakool Ja Ja |  |
| Gulool Ja Ja | Homme | Mamool Ja | Rôdeur vipère | Tuliyollal | Tural | DT (7.0) | Gulool Ja Ja · Gulool Ja Ja (Final Fantasy XIV) | Affiliation vide ; Dawnservant de Tuliyollal. |
| Erenville | Homme | Shetona | — | Sharlayan | Tural | EW (6.0) | Erenville · Erenville | Affiliation : Guilde des glaneurs de Vieille Sharlayan → Sharlayan. |
| Hildibrand | Homme | Hyur | — | Aucun | Inconnue | ARR (2.1) | Hildibrand · Hildibrand Manderville |  |
| Godbert | Homme | Hyur | Orfèvre | Aucun | Inconnue | ARR (2.0) | Godbert · Godbert Manderville |  |
| Nashu | Femme | Miqo'te | — | Aucun | Inconnue | ARR (2.1) | Nashu · Nashu Mhakaracca |  |
| Rowena | Femme | Hyur | — | Guildes & commerces | Inconnue | ARR (2.0) | Rowena · Rowena |  |
| Momodi | Femme | Lalafell | — | Guildes & commerces | Thanalan | ARR (2.0) | Momodi · Momodi Modi | Domicile vide ; tient la Guilde des aventuriers à Ul’dah (Les Sables Mouvants). |
| Hraesvelgr | Homme | Dragon | — | Dragons | Dravania | HW (3.0) | Hraesvelgr · Hraesvelgr | Domicile : Brumes de Churning (Dravania). |
| Nidhogg | Homme | Dragon | — | Dragons | Dravania | HW (3.0) | Nidhogg · Nidhogg (Final Fantasy XIV) |  |
| Midgardsormr | Homme | Dragon | — | Dragons | Inconnue | ARR (2.5) | Midgardsormr · Midgardsormr (Final Fantasy XIV) | Domicile : l’Étoile des dragons (hors Étheirys) → Inconnue. |
| Valens | Homme | Garlemaldais | — | Empire garlemaldais | Garlemald | ShB (5.2) | Valens van Varro · Valens van Varro |  |
| Jullus | Homme | Garlemaldais | — | Empire garlemaldais | Garlemald | EW (6.0) | Jullus · Jullus pyr Norbanus |  |
| Sphene | Femme | Hyune | — | Alexandria | Alexandria | DT (7.0) | Sphene (NPC) · Sphene Alexandros XIV | Apparition cgw 7.0 (reine sans-fin de Dawntrail) ; figure centrale de la transi 7.1+. Job Fandom « Zoemancer » ignoré (pas une classe jouable). |
| Calyx | Homme | Hyune | — | Alexandria, Preservation | Alexandria | DT (7.2) | Calyx · Calyx | Antagoniste principal de la transi (7.2). Race Hyune = Hyur de la Neuvième. Affiliation Fandom : Alexandria / Preservation / Winterers → Alexandria, Preservation. |
| Shale | Femme | Eldite | — | Oblivion | Solution Nine | DT (7.0) | Shale · Shale | Alliée majeure de la transi 7.1–7.3 ; apparition cgw 7.0. Race Eldite = Élézen de la Neuvième (clan Duskwight). Domicile Fandom : Solution Nine. Cheffe d’Oblivion. |
| Gulool Ja | Homme | Mamool Ja | — | Alexandria | Alexandria | DT (7.0) | Gulool Ja · Gulool Ja | Fils de Zoraal Ja, roi d’Alexandria dans la transi ; apparition cgw 7.0, domicile Fandom Alexandria. |
| Halmarut | Femme | Ancien | — | Asciens, Convocation des Quatorze | Étheirys antique | DT (7.4) | Halmarut · Halmarut | Antagoniste de la transi (7.4). Ascian / Convocation ; affiliation Fandom Winterers non reprise (pas de nom FR sourcé). |
| Lumull | Homme | Milalla | — | Aucun | Treno | DT (7.4) | Lumull · Lumull | Cousin de Krile, transi 7.4. Race Milalla (Lalafell de la Neuvième). Domicile Fandom : Treno. Affiliation vide → Aucun. |
| Eyaney | Femme | Milalla | — | Aucun | Treno | DT (7.4) | Eyaney · Eyaney | Cousine de Krile, transi 7.4. Race Milalla. Domicile Fandom : Treno. Profession « Electrope Engineer » ignorée (pas une classe jouable). Affiliation vide → Aucun. |
