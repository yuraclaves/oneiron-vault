# Eorzéadle — sources et choix des données

Fichier : `data/ffxivdle-characters.json` (98 personnages, d'ARR à Dawntrail), généré par `tools/research/build_dataset.py`.

## Sources
- **consolegameswiki** (https://ffxiv.consolegameswiki.com, infobox des PNJ) : genre, race, clan, classe, job, patch d'ajout du PNJ.
  Récupération : `tools/research/cgw_patch.py` → `tools/research/cgw_all.json`.
- **Final Fantasy Wiki (Fandom)** (https://finalfantasy.fandom.com, infobox des personnages de FFXIV) : domicile (home), affiliations, jobs supplémentaires.
  Récupération : `tools/research/fetch_infobox.py` → `tools/research/infobox1.json`, `infobox2.json`.

## Règles de normalisation
| Catégorie | Règle | Vert / Orange / Rouge |
|---|---|---|
| Genre | `gender` cgw (Fandom si vide sur cgw) | identique / — / différent |
| Race | `race` cgw traduite (Elezen → Élézen, Garlean → Garlemaldais, Ascian/Amaurotine → Ancien, Voidsent → Démon du Néant…). Famille jouable déduite de la race (Hume → Hyur, Mystel → Miqo'te, Viis → Viéra, Ronso → Hrothgar) ou du clan cgw (Rava → Viéra, Seeker of the Sun → Miqo'te, Helion → Hrothgar, Plainsfolk → Lalafell…) | même race / même famille / sinon |
| Classes | union des `class` + `job` cgw et des jobs de l'infobox Fandom, traduits en français. Titres non jouables ignorés (« Bastion », « Champion Gladiator », « oracle of light », « musketeer »…). Liste vide = « — » (aucune classe connue des sources) | même ensemble / au moins une commune / aucune |
| Groupes | affiliations Fandom regroupées dans 25 valeurs fixes (Scions, Empire garlemaldais, Asciens, Convocation des Quatorze, Télophoroï, Ishgard, Ul'dah, …, Aucun). Le Cercle du Savoir compte comme Scions ; les anciennes affiliations sont gardées | même ensemble / au moins un commun / aucun |
| Région | domicile Fandom (dernier listé quand il y en a plusieurs : ex. « Ferndale (naissance) / Ishgard » → Coerthas). Domicile vide : nation d'origine pour les Garlemaldais et rôles sans ambiguïté (archevêque d'Ishgard…), sinon **Inconnue** | identique / même continent (Eorzéa, Othard…) / sinon. « Inconnue » ne donne jamais d'orange |
| Apparition | extension du patch cgw (1.x/2.x ARR, 3.x HW, 4.x SB, 5.x ShB, 6.x EW, 7.x DT), y compris les patchs entre deux extensions | identique / — / flèche ↑ (le perso cherché est plus récent) ou ↓ |

## Personnages écartés (données incertaines ou contradictoires)
- **Nael van Darnus** : genre contradictoire (Fandom : femme, cgw : homme).
- **Hilda** (race métisse Hyur/Élézen, pas de valeur fixe), **Otis** (Hyune, machine), **Cahciua** (affiliations floues).
- **Sphene, Gerolt, Tsuyu, Conrad, Pelupelu, Biggs/Wedge sur Fandom** : infobox absente ou vide sur une des deux sources (Biggs et Wedge sont gardés : infobox cgw complète, groupe d'après leur métier d'ingénieur des Ateliers Garlond).
- **Beq Lugg, Feo Ul** : pas de genre ; **Vrtra** : race double (dragon / Au Ra) ; **Kotokaze, Kai-Shirr, Alka Zolka, Unukalhai** : trop mineurs, groupes non normalisables.

## Points à savoir (choix assumés)
- « Apparition » = patch où le PNJ est ajouté selon cgw : Lyse = HW (3.56, sous son vrai nom ; elle se faisait passer pour Yda en ARR), Emet-Selch = ShB (5.0, alors qu'il apparaît en Solus en 4.5), Wuk Lamat = EW (6.5), Krile = HW (3.1), Estinien = ARR (2.0, quêtes de Chevalier dragon).
- Krile : cgw indique la race « Milalla » (coquille) avec le clan Plainsfolk → Lalafell.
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
| Krile | Femme | Lalafell | Élémentaliste, Pictomancien | Scions | Inconnue | HW (3.1) | Krile · Krile (consolegameswiki) | cgw indique race « Milalla » (coquille) avec clan Plainsfolk = Lalafell. Domicile non renseigné. |
| Estinien | Homme | Élézen | Chevalier dragon | Ishgard, Scions | Coerthas | ARR (2.0) | Estinien · Estinien Varlineau | Domicile : Ferndale (naissance) / Ishgard. |
| G'raha Tia | Homme | Miqo'te | Archer, Mage noir, Paladin, Mage blanc | Scions, Sharlayan, Fils de Saint-Coinach | Sharlayan | ARR (2.1) | G'raha Tia · G'raha Tia | Domicile : Corvos (naissance) / Sharlayan → dernier listé. « Étudiants de Baldesion » rangé sous Sharlayan. |
| Minfilia | Femme | Hyur | Mineur | Scions | Inconnue | ARR (2.0) | Minfilia Warde · Minfilia Warde | Infobox Fandom sans affiliation ; dirigeante des Scions d’après l’intro. |
| Papalymo | Homme | Lalafell | Occultiste | Scions, Ala Mhigo | Inconnue | ARR (2.0) | Papalymo · Papalymo Totolymo |  |
| Lyse | Femme | Hyur | Pugiliste | Scions, Ala Mhigo | Gyr Abania | HW (3.56) | Lyse · Lyse Hext | Patch cgw 3.56 = apparition sous le nom de Lyse (elle se faisait passer pour Yda avant). |
| Moenbryda | Femme | Roegadyn | Maraudeur | Scions | Sharlayan | ARR (2.4) | Moenbryda · Moenbryda Wilfsunnwyn | Cercle du Savoir compté comme Scions. |
| Louisoix | Homme | Élézen | Élémentaliste | Scions | Sharlayan | ARR (2.2) | Louisoix Leveilleur · Louisoix Leveilleur | Cercle du Savoir (prédécesseur des Scions) compté comme Scions. |
| Cid | Homme | Garlemaldais | Gladiateur | Ateliers Garlond | Garlemald | ARR (2.0) | Cid · Cid Garlond | Domicile vide sur Fandom ; Garlemald = nation d’origine (Garlemaldais). |
| Jessie | Femme | Hyur | — | Ateliers Garlond | Inconnue | ARR (2.3) | Jessie · Jessie (Final Fantasy XIV) |  |
| Biggs | Homme | Roegadyn | — | Ateliers Garlond | Inconnue | ARR (2.0) | Biggs · Biggs (consolegameswiki) | Ingénieur des Ateliers Garlond (cgw : profession Engineer). |
| Wedge | Homme | Lalafell | — | Ateliers Garlond | Inconnue | ARR (2.0) | Wedge · Wedge (consolegameswiki) | Ingénieur des Ateliers Garlond (cgw : profession Engineer). |
| Nero | Homme | Garlemaldais | Maraudeur, Gladiateur | Empire garlemaldais, Ateliers Garlond | Garlemald | ARR (2.1) | Nero tol Scaeva · Nero tol Scaeva | Garlemald = nation d’origine. |
| Gaius | Homme | Garlemaldais | — | Empire garlemaldais | Garlemald | ARR (2.0) | Gaius van Baelsar · Gaius van Baelsar | Garlemald = nation d’origine. |
| Livia | Femme | Garlemaldais | Pugiliste | Empire garlemaldais | Garlemald | ARR (2.0) | Livia sas Junius · Livia sas Junius | Garlemald = nation d’origine. |
| Rhitahtyn | Homme | Roegadyn | — | Empire garlemaldais | Inconnue | ARR (2.0) | Rhitahtyn sas Arvina · Rhitahtyn sas Arvina |  |
| Regula | Homme | Garlemaldais | — | Empire garlemaldais | Garlemald | HW (3.0) | Regula van Hydrus · Regula van Hydrus |  |
| Varis | Homme | Garlemaldais | — | Empire garlemaldais | Garlemald | ARR (2.4) | Varis zos Galvus · Varis zos Galvus |  |
| Zenos | Homme | Garlemaldais | Samouraï, Faucheur | Empire garlemaldais, Télophoroï | Garlemald | SB (4.0) | Zenos · Zenos yae Galvus |  |
| Asahi | Homme | Hyur | Samouraï | Empire garlemaldais | Doma | SB (4.2) | Asahi · Asahi sas Brutus | Domicile vide sur Fandom ; Doma d’après l’article (Doman, frère adoptif de Yotsuyu). |
| Yotsuyu | Femme | Hyur | — | Empire garlemaldais | Doma | SB (4.0) | Yotsuyu · Yotsuyu goe Brutus |  |
| Fordola | Femme | Hyur | Gladiateur | Empire garlemaldais, Ala Mhigo | Gyr Abania | SB (4.0) | Fordola · Fordola rem Lupis |  |
| Emet-Selch | Homme | Ancien | Mage noir, Chevalier noir | Asciens, Convocation des Quatorze, Empire garlemaldais | Étheirys antique | ShB (5.0) | Emet-Selch · Emet-Selch | Patch cgw 5.0 (il apparaît déjà sous les traits de Solus en 4.5). |
| Lahabrea | Homme | Ancien | — | Asciens, Convocation des Quatorze | Étheirys antique | ARR (2.0) | Lahabrea · Lahabrea |  |
| Igeyorhm | Femme | Ancien | — | Asciens | Étheirys antique | HW (3.0) | Igeyorhm · Igeyorhm | Région : Ancienne (race), domicile non renseigné. |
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
| Honoroit | Homme | Élézen | — | Ishgard | Coerthas | HW (3.0) | Honoroit · Honoroit |  |
| Ysayle | Femme | Élézen | — | Hérétiques | Dravania | ARR (2.4) | Ysayle · Ysayle Dangoulain |  |
| Thordan VII | Homme | Élézen | — | Ishgard | Coerthas | HW (3.0) | Thordan VII · Thordan VII | Domicile vide ; archevêque d’Ishgard (affiliation Ishgard). |
| Zéphirin | Homme | Élézen | Chevalier noir | Ishgard | Coerthas | HW (3.0) | Ser Zephirin · Zephirin de Valhourdin |  |
| Charibert | Homme | Élézen | Occultiste | Ishgard | Coerthas | HW (3.0) | Ser Charibert · Charibert | Domicile vide ; membre de la Garde céleste d’Ishgard. |
| Lucia | Femme | Garlemaldais | Gladiateur | Ishgard, Empire garlemaldais | Coerthas | ARR (2.4) | Lucia · Lucia goe Junius | Domicile : Garlemald (avant) / Ishgard. Empire = ancienne affiliation. |
| Ilberd | Homme | Hyur | Gladiateur | Ala Mhigo | Gyr Abania | ARR (2.3) | Ilberd · Ilberd Feare |  |
| Hien | Homme | Hyur | Samouraï | Doma | Doma | SB (4.0) | Hien · Hien Rijin |  |
| Yugiri | Femme | Au Ra | Ninja | Doma | Doma | ARR (2.2) | Yugiri · Yugiri Mistwalker |  |
| Gosetsu | Homme | Roegadyn | Élémentaliste, Samouraï | Doma | Doma | HW (3.56) | Gosetsu · Gosetsu Everfall | Affiliation vide ; samouraï au service de Doma d’après l’article. |
| Sadu | Femme | Au Ra | Occultiste | Steppe d'Azim | Steppe d'Azim | SB (4.0) | Sadu · Sadu Dotharl |  |
| Magnai | Homme | Au Ra | Guerrier, Maraudeur | Steppe d'Azim | Steppe d'Azim | SB (4.0) | Magnai · Magnai Oronir |  |
| Cirina | Femme | Au Ra | Archer | Steppe d'Azim | Steppe d'Azim | SB (4.0) | Cirina · Cirina Mol |  |
| M'naago | Femme | Miqo'te | Archer | Ala Mhigo | Gyr Abania | HW (3.5) | M'naago · M'naago |  |
| Ryne | Femme | Hume | Surineur | Scions, Eulmore | Premier Monde | ShB (5.0) | Ryne · Ryne Waters | Eulmore = ancienne affiliation (armée d’Eulmore). |
| Gaïa | Femme | Hume | — | Aucun | Premier Monde | ShB (5.2) | Gaia · Gaia (Final Fantasy XIV) | Domicile : Eulmore (pas d’affiliation). |
| Ardbert | Homme | Hume | Guerrier | Guerriers des Ténèbres | Premier Monde | HW (3.1) | Ardbert · Ardbert Hylfyst | Genre vide sur cgw ; Homme selon Fandom. |
| Lyna | Femme | Viis | Danseur | Cristarium | Premier Monde | ShB (5.0) | Lyna · Lyna |  |
| Vauthry | Homme | Hume | — | Eulmore | Premier Monde | ShB (5.0) | Lord Vauthry · Vauthry | Hybride hume/mangeur de péché : race cgw = Hume. Affiliation vide ; seigneur d’Eulmore. |
| Chai-Nuzz | Homme | Mystel | — | Eulmore | Premier Monde | ShB (5.0) | Chai-Nuzz · Chai-Nuzz | Affiliation vide ; domicile Eulmore. |
| Ran'jit | Homme | Hume | — | Eulmore | Premier Monde | ShB (5.0) | Ran'jit · Ran'jit | Affiliation vide ; domicile Eulmore. |
| Runar | Homme | Ronso | — | Bénis de la Nuit | Premier Monde | ShB (5.0) | Runar · Runar |  |
| Lamitt | Femme | Nain | Mage blanc | Guerriers des Ténèbres | Premier Monde | HW (3.1) | Lamitt · Lamitt |  |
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
| Rammbroes | Homme | Roegadyn | — | Scions, Fils de Saint-Coinach | Inconnue | ARR (2.0) | Rammbroes · Rammbroes |  |
| Hraesvelgr | Homme | Dragon | — | Dragons | Dravania | HW (3.0) | Hraesvelgr · Hraesvelgr | Domicile : Brumes de Churning (Dravania). |
| Nidhogg | Homme | Dragon | — | Dragons | Dravania | HW (3.0) | Nidhogg · Nidhogg (Final Fantasy XIV) |  |
| Midgardsormr | Homme | Dragon | — | Dragons | Inconnue | ARR (2.5) | Midgardsormr · Midgardsormr (Final Fantasy XIV) | Domicile : l’Étoile des dragons (hors Étheirys) → Inconnue. |
| Sidurgu | Homme | Au Ra | Chevalier noir | Aucun | Inconnue | HW (3.0) | Sidurgu · Sidurgu Orl |  |
| Rielle | Femme | Élézen | Élémentaliste | Aucun | Coerthas | HW (3.0) | Rielle · Rielle |  |
| Arenvald | Homme | Hyur | Gladiateur | Scions | Inconnue | ARR (2.0) | Arenvald · Arenvald Lentinus |  |
| Valens | Homme | Garlemaldais | — | Empire garlemaldais | Garlemald | ShB (5.2) | Valens van Varro · Valens van Varro |  |
| Jullus | Homme | Garlemaldais | — | Empire garlemaldais | Garlemald | EW (6.0) | Jullus · Jullus pyr Norbanus |  |
