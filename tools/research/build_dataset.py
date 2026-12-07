"""Construit data/ffxivdle-characters.json à partir de :
 - cgw_all.json  (ffxiv.consolegameswiki.com : gender, race, clan, class, job, patch)
 - la table TABLE ci-dessous (région = domicile indiqué par l'infobox Fandom, groupes = affiliations Fandom normalisées).
Les valeurs sont normalisées vers des vocabulaires fixes. Lancer : python3 build_dataset.py
"""
import json, re, sys, unicodedata

cgw = json.load(open('cgw_all.json'))
fandom_ib = {}
for f in ('infobox1.json', 'infobox2.json'):
    fandom_ib.update({k: v for k, v in json.load(open(f)).items() if isinstance(v, dict) and 'error' not in v})

# id, nom FR affiché, alias, clé cgw, région, groupes, page Fandom, note éventuelle
TABLE = [
 ('alphinaud','Alphinaud',['Alphinaud Leveilleur'],'Alphinaud Leveilleur','Sharlayan',['Scions'],'Alphinaud Leveilleur',None),
 ('alisaie','Alisaie',['Alisaie Leveilleur'],'Alisaie Leveilleur','Sharlayan',['Scions'],'Alisaie Leveilleur',None),
 ('yshtola',"Y'shtola",["Y'shtola Rhul",'Yshtola'],"Y'shtola Rhul",'Sharlayan',['Scions','Bénis de la Nuit'],"Y'shtola Rhul",'Domicile Fandom : Arrière-pays dravanien / Sharlayan → dernier listé.'),
 ('thancred','Thancred',['Thancred Waters'],'Thancred Waters','La Noscea',['Scions'],'Thancred Waters','Domicile Fandom : Limsa Lominsa.'),
 ('urianger','Urianger',['Urianger Augurelt'],'Urianger Augurelt','Sharlayan',['Scions'],'Urianger Augurelt','Affiliation absente de l’infobox Fandom ; Scions d’après l’intro de l’article.'),
 ('tataru','Tataru',['Tataru Taru'],'Tataru Taru','Inconnue',['Scions'],'Tataru Taru','Domicile non renseigné.'),
 ('krile','Krile',['Krile Mayer Baldesion','Krile Baldesion'],'Krile','Inconnue',['Scions'],'Krile (consolegameswiki)','Race cgw : Milalla (Lalafell de la Neuvième, révélée en 7.4 ; clan Plainsfolk). Domicile non renseigné (naissance : Alexandria sur la Neuvième).'),
 ('estinien','Estinien',['Estinien Varlineau'],'Estinien Varlineau','Coerthas',['Ishgard','Scions'],'Estinien Varlineau','Domicile : Ferndale (naissance) / Ishgard.'),
 ('graha',"G'raha Tia",['Graha Tia','Exarque de Cristal','Crystal Exarch'],"G'raha Tia",'Sharlayan',['Scions','Sharlayan','Fils de Saint-Coinach'],"G'raha Tia",'Domicile : Corvos (naissance) / Sharlayan → dernier listé. « Étudiants de Baldesion » rangé sous Sharlayan.'),
 ('minfilia','Minfilia',['Minfilia Warde'],'Minfilia Warde','Inconnue',['Scions'],'Minfilia Warde','Infobox Fandom sans affiliation ; dirigeante des Scions d’après l’intro.'),
 ('papalymo','Papalymo',['Papalymo Totolymo'],'Papalymo Totolymo','Inconnue',['Scions','Ala Mhigo'],'Papalymo Totolymo',None),
 ('lyse','Lyse',['Lyse Hext','Yda','Yda Hext'],'Lyse Hext','Gyr Abania',['Scions','Ala Mhigo'],'Lyse Hext','Patch cgw 3.56 = apparition sous le nom de Lyse (elle se faisait passer pour Yda avant).'),
 ('moenbryda','Moenbryda',['Moenbryda Wilfsunnwyn'],'Moenbryda Wilfsunnwyn','Sharlayan',['Scions'],'Moenbryda Wilfsunnwyn','Cercle du Savoir compté comme Scions.'),
 ('louisoix','Louisoix',['Louisoix Leveilleur'],'Louisoix Leveilleur','Sharlayan',['Scions'],'Louisoix Leveilleur','Cercle du Savoir (prédécesseur des Scions) compté comme Scions.'),
 ('cid','Cid',['Cid nan Garlond','Cid Garlond'],'Cid nan Garlond','Garlemald',['Ateliers Garlond'],'Cid Garlond','Domicile vide sur Fandom ; Garlemald = nation d’origine (Garlemaldais).'),
 ('biggs','Biggs',['Biggs III'],'Biggs','Inconnue',['Ateliers Garlond'],'Biggs (consolegameswiki)','Ingénieur des Ateliers Garlond (cgw : profession Engineer).'),
 ('wedge','Wedge',[],'Wedge','Inconnue',['Ateliers Garlond'],'Wedge (consolegameswiki)','Ingénieur des Ateliers Garlond (cgw : profession Engineer).'),
 ('nero','Nero',['Nero tol Scaeva'],'Nero tol Scaeva','Garlemald',['Empire garlemaldais','Ateliers Garlond'],'Nero tol Scaeva','Garlemald = nation d’origine.'),
 ('gaius','Gaius',['Gaius van Baelsar'],'Gaius van Baelsar','Garlemald',['Empire garlemaldais'],'Gaius van Baelsar','Garlemald = nation d’origine.'),
 ('livia','Livia',['Livia sas Junius'],'Livia sas Junius','Garlemald',['Empire garlemaldais'],'Livia sas Junius','Garlemald = nation d’origine.'),
 ('varis','Varis',['Varis zos Galvus'],'Varis zos Galvus','Garlemald',['Empire garlemaldais'],'Varis zos Galvus',None),
 ('zenos','Zenos',['Zenos yae Galvus'],'Zenos yae Galvus','Garlemald',['Empire garlemaldais','Télophoroï'],'Zenos yae Galvus',None),
 ('asahi','Asahi',['Asahi sas Brutus'],'Asahi sas Brutus','Doma',['Empire garlemaldais'],'Asahi sas Brutus','Domicile vide sur Fandom ; Doma d’après l’article (Doman, frère adoptif de Yotsuyu).'),
 ('yotsuyu','Yotsuyu',['Yotsuyu goe Brutus'],'Yotsuyu goe Brutus','Doma',['Empire garlemaldais'],'Yotsuyu goe Brutus',None),
 ('fordola','Fordola',['Fordola rem Lupis'],'Fordola rem Lupis','Gyr Abania',['Empire garlemaldais','Ala Mhigo'],'Fordola rem Lupis',None),
 ('emetselch','Emet-Selch',['Solus','Hadès','Hades'],'Emet-Selch','Étheirys antique',['Asciens','Convocation des Quatorze','Empire garlemaldais'],'Emet-Selch','Patch cgw 5.0 (il apparaît déjà sous les traits de Solus en 4.5).'),
 ('lahabrea','Lahabrea',[],'Lahabrea','Étheirys antique',['Asciens','Convocation des Quatorze'],'Lahabrea',None),
 ('elidibus','Elidibus',[],'Elidibus','Étheirys antique',['Asciens','Convocation des Quatorze'],'Elidibus (Final Fantasy XIV)',None),
 ('fandaniel','Fandaniel',[],'Fandaniel','Étheirys antique',['Asciens','Télophoroï'],'Fandaniel',None),
 ('hythlodaeus','Hythlodaeus',[],'Hythlodaeus','Étheirys antique',['Aucun'],'Hythlodaeus','Domicile : Amaurot.'),
 ('venat','Venat',[],'Venat','Étheirys antique',['Convocation des Quatorze'],'Venat (Final Fantasy XIV)',None),
 ('hermes','Hermès',['Hermes'],'Hermes','Étheirys antique',['Convocation des Quatorze'],'Hermes (Final Fantasy XIV)',None),
 ('meteion','Météion',['Meteion'],'Meteion','Étheirys antique',['Aucun'],'Meteion','Domicile : Elpis / Ultima Thulé.'),
 ('nanamo','Nanamo Ul Namo',['Nanamo'],'Nanamo Ul Namo','Thanalan',["Ul'dah"],'Nanamo Ul Namo',None),
 ('raubahn','Raubahn',['Raubahn Aldynn'],'Raubahn Aldynn','Thanalan',["Ul'dah",'Ala Mhigo'],'Raubahn Aldynn','Domicile : Coldhearth (Gyr Abania) / Ul’dah → dernier listé.'),
 ('merlwyb','Merlwyb',['Merlwyb Bloefhiswyn'],'Merlwyb Bloefhiswyn','La Noscea',['Limsa Lominsa'],'Merlwyb Bloefhiswyn',None),
 ('kanesenna','Kan-E-Senna',['Kan E Senna'],'Kan-E-Senna','Sombrelinceul',['Gridania'],'Kan-E-Senna','Affiliation vide sur Fandom ; Gridania d’après l’intro (Élue des Sylphes / Elder Seedseer).'),
 ('lolorito','Lolorito',['Lolorito Nanarito'],'Lolorito Nanarito','Thanalan',["Ul'dah"],'Lolorito Nanarito',None),
 ('teledji','Teledji',['Teledji Adeledji'],'Teledji Adeledji','Thanalan',["Ul'dah"],'Teledji Adeledji',None),
 ('pipin','Pipin',['Pipin Tarupin'],'Pipin Tarupin','Thanalan',["Ul'dah"],'Pipin Tarupin',None),
 ('aymeric','Aymeric',['Aymeric de Borel'],'Aymeric de Borel','Coerthas',['Ishgard'],'Aymeric de Borel',None),
 ('haurchefant','Haurchefant',['Haurchefant Greystone'],'Haurchefant Greystone','Coerthas',['Ishgard'],'Haurchefant Greystone',None),
 ('edmont','Edmont',['Edmont de Fortemps'],'Edmont de Fortemps','Coerthas',['Ishgard'],'Edmont de Fortemps',None),
 ('artoirel','Artoirel',['Artoirel de Fortemps'],'Artoirel de Fortemps','Coerthas',['Ishgard'],'Artoirel de Fortemps',None),
 ('emmanellain','Emmanellain',['Emmanellain de Fortemps'],'Emmanellain de Fortemps','Coerthas',['Ishgard'],'Emmanellain de Fortemps',None),
 ('ysayle','Ysayle',['Ysayle Dangoulain','Iceheart','Cœur-de-glace'],'Ysayle Dangoulain','Dravania',['Hérétiques'],'Ysayle Dangoulain',None),
 ('thordan','Thordan VII',['Thordan'],'Thordan VII','Coerthas',['Ishgard'],'Thordan VII','Domicile vide ; archevêque d’Ishgard (affiliation Ishgard).'),
 ('lucia','Lucia',['Lucia goe Junius','Lucia de Junius'],'Lucia goe Junius','Coerthas',['Ishgard','Empire garlemaldais'],'Lucia goe Junius','Domicile : Garlemald (avant) / Ishgard. Empire = ancienne affiliation.'),
 ('ilberd','Ilberd',['Ilberd Feare'],'Ilberd Feare','Gyr Abania',['Ala Mhigo'],'Ilberd Feare',None),
 ('hien','Hien',['Hien Rijin'],'Hien Rijin','Doma',['Doma'],'Hien Rijin',None),
 ('yugiri','Yugiri',['Yugiri Mistwalker'],'Yugiri Mistwalker','Doma',['Doma'],'Yugiri Mistwalker',None),
 ('gosetsu','Gosetsu',['Gosetsu Everfall'],'Gosetsu Everfall','Doma',['Doma'],'Gosetsu Everfall','Affiliation vide ; samouraï au service de Doma d’après l’article.'),
 ('sadu','Sadu',['Sadu Dotharl'],'Sadu Dotharl',"Steppe d'Azim",["Steppe d'Azim"],'Sadu Dotharl',None),
 ('magnai','Magnai',['Magnai Oronir'],'Magnai Oronir',"Steppe d'Azim",["Steppe d'Azim"],'Magnai Oronir',None),
 ('cirina','Cirina',['Cirina Mol'],'Cirina Mol',"Steppe d'Azim",["Steppe d'Azim"],'Cirina Mol',None),
 ('ryne','Ryne',['Ryne Waters'],'Ryne','Premier Monde',['Scions','Eulmore'],'Ryne Waters','Eulmore = ancienne affiliation (armée d’Eulmore).'),
 ('gaia','Gaïa',['Gaia'],'Gaia','Premier Monde',['Aucun'],'Gaia (Final Fantasy XIV)','Domicile : Eulmore (pas d’affiliation).'),
 ('ardbert','Ardbert',['Ardbert Hylfyst'],'Ardbert','Premier Monde',['Guerriers des Ténèbres'],'Ardbert Hylfyst','Genre vide sur cgw ; Homme selon Fandom.'),
 ('lyna','Lyna',[],'Lyna','Premier Monde',['Cristarium'],'Lyna',None),
 ('vauthry','Vauthry',[],'Vauthry','Premier Monde',['Eulmore'],'Vauthry','Hybride hume/mangeur de péché : race cgw = Hume. Affiliation vide ; seigneur d’Eulmore.'),
 ('chainuzz','Chai-Nuzz',['Chai Nuzz'],'Chai-Nuzz','Premier Monde',['Eulmore'],'Chai-Nuzz','Affiliation vide ; domicile Eulmore.'),
 ('ranjit',"Ran'jit",['Ranjit'],"Ran'jit",'Premier Monde',['Eulmore'],"Ran'jit",'Affiliation vide ; domicile Eulmore.'),
 ('runar','Runar',[],'Runar','Premier Monde',['Bénis de la Nuit'],'Runar',None),
 ('seto','Seto',[],'Seto','Premier Monde',['Aucun'],'Seto (Final Fantasy XIV)','Genre vide sur cgw ; Homme selon Fandom. Domicile Wolekdorf (Il Mheg).'),
 ('fourchenault','Fourchenault',['Fourchenault Leveilleur'],'Fourchenault Leveilleur','Sharlayan',['Sharlayan'],'Fourchenault Leveilleur',None),
 ('ameliance','Ameliance',['Ameliance Leveilleur'],'Ameliance Leveilleur','Sharlayan',['Sharlayan'],'Ameliance Leveilleur',None),
 ('matoya','Matoya',[],'Matoya','Dravania',['Sharlayan'],'Matoya (Final Fantasy XIV)','Domicile : Sharlayan / grotte de l’Arrière-pays dravanien → dernier listé. Sharlayan = ancienne affiliation.'),
 ('zero','Zéro',['Zero'],'Zero','Treizième',['Aucun'],'Zero (Final Fantasy XIV)','Race cgw : Voidsent (Fandom : hybride hyur/démon) → Démon du Néant.'),
 ('golbez','Golbez',[],'Golbez','Treizième',['Aucun'],'Golbez (Final Fantasy XIV)','Race cgw : Voidsent (ancien Hyur) → Démon du Néant.'),
 ('wuklamat','Wuk Lamat',[],'Wuk Lamat','Tural',['Tuliyollal'],'Wuk Lamat','Domicile : Iq Br’aax (naissance) / Tuliyollal.'),
 ('koana','Koana',[],'Koana','Tural',['Tuliyollal'],'Koana',None),
 ('zoraalja','Zoraal Ja',[],'Zoraal Ja','Tural',['Tuliyollal','Alexandria'],'Zoraal Ja (Final Fantasy XIV)',None),
 ('bakooljaja','Bakool Ja Ja',[],'Bakool Ja Ja','Tural',['Tuliyollal'],'Bakool Ja Ja',None),
 ('gulooljaja','Gulool Ja Ja',[],'Gulool Ja Ja','Tural',['Tuliyollal'],'Gulool Ja Ja (Final Fantasy XIV)','Affiliation vide ; Dawnservant de Tuliyollal.'),
 ('erenville','Erenville',[],'Erenville','Tural',['Sharlayan'],'Erenville','Affiliation : Guilde des glaneurs de Vieille Sharlayan → Sharlayan.'),
 ('hildibrand','Hildibrand',['Hildibrand Manderville'],'Hildibrand Manderville','Inconnue',['Aucun'],'Hildibrand Manderville',None),
 ('godbert','Godbert',['Godbert Manderville'],'Godbert Manderville','Inconnue',['Aucun'],'Godbert Manderville',None),
 ('nashu','Nashu',['Nashu Mhakaracca'],'Nashu Mhakaracca','Inconnue',['Aucun'],'Nashu Mhakaracca',None),
 ('rowena','Rowena',[],'Rowena','Inconnue',['Guildes & commerces'],'Rowena',None),
 ('momodi','Momodi',['Momodi Modi'],'Momodi Modi','Thanalan',['Guildes & commerces'],'Momodi Modi','Domicile vide ; tient la Guilde des aventuriers à Ul’dah (Les Sables Mouvants).'),
 ('hraesvelgr','Hraesvelgr',[],'Hraesvelgr','Dravania',['Dragons'],'Hraesvelgr','Domicile : Brumes de Churning (Dravania).'),
 ('nidhogg','Nidhogg',[],'Nidhogg','Dravania',['Dragons'],'Nidhogg (Final Fantasy XIV)',None),
 ('midgardsormr','Midgardsormr',[],'Midgardsormr','Inconnue',['Dragons'],'Midgardsormr (Final Fantasy XIV)','Domicile : l’Étoile des dragons (hors Étheirys) → Inconnue.'),
 ('valens','Valens',['Valens van Varro'],'Valens van Varro','Garlemald',['Empire garlemaldais'],'Valens van Varro',None),
 ('jullus','Jullus',['Jullus pyr Norbanus'],'Jullus pyr Norbanus','Garlemald',['Empire garlemaldais'],'Jullus pyr Norbanus',None),
 ('sphene','Sphene',['Sphene Alexandros XIV','Reine de la Raison','Queen of Reason'],'Sphene (NPC)','Alexandria',['Alexandria'],'Sphene Alexandros XIV','Apparition cgw 7.0 (reine sans-fin de Dawntrail) ; figure centrale de la transi 7.1+. Job Fandom « Zoemancer » ignoré (pas une classe jouable).'),
 ('calyx','Calyx',[],'Calyx','Alexandria',['Alexandria','Preservation'],'Calyx','Antagoniste principal de la transi (7.2). Race Hyune = Hyur de la Neuvième. Affiliation Fandom : Alexandria / Preservation / Winterers → Alexandria, Preservation.'),
 ('shale','Shale',[],'Shale','Solution Nine',['Oblivion'],'Shale','Alliée majeure de la transi 7.1–7.3 ; apparition cgw 7.0. Race Eldite = Élézen de la Neuvième (clan Duskwight). Domicile Fandom : Solution Nine. Cheffe d’Oblivion.'),
 ('guloolja','Gulool Ja',[],'Gulool Ja','Alexandria',['Alexandria'],'Gulool Ja','Fils de Zoraal Ja, roi d’Alexandria dans la transi ; apparition cgw 7.0, domicile Fandom Alexandria.'),
 ('halmarut','Halmarut',[],'Halmarut','Étheirys antique',['Asciens','Convocation des Quatorze'],'Halmarut','Antagoniste de la transi (7.4). Ascian / Convocation ; affiliation Fandom Winterers non reprise (pas de nom FR sourcé).'),
 ('lumull','Lumull',[],'Lumull','Treno',['Aucun'],'Lumull','Cousin de Krile, transi 7.4. Race Milalla (Lalafell de la Neuvième). Domicile Fandom : Treno. Affiliation vide → Aucun.'),
 ('eyaney','Eyaney',[],'Eyaney','Treno',['Aucun'],'Eyaney','Cousine de Krile, transi 7.4. Race Milalla. Domicile Fandom : Treno. Profession « Electrope Engineer » ignorée (pas une classe jouable). Affiliation vide → Aucun.'),
]
# Correctifs explicites quand cgw est vide/contredit Fandom (documentés dans les notes)
GENDER_FIX = {'ardbert': 'Homme', 'seto': 'Homme'}
RACE_FIX = {}

RACE = {'hyur':'Hyur','elezen':'Élézen','lalafell':'Lalafell',"miqo'te":"Miqo'te",'roegadyn':'Roegadyn','au ra':'Au Ra',
 'garlean':'Garlemaldais','ascian':'Ancien','amaurotine':'Ancien','hume':'Hume','mystel':'Mystel','viis':'Viis','ronso':'Ronso',
 'dwarf':'Nain','dragon':'Dragon','entelechy':'Entéléchie','amaro':'Amaro',"xbr'aal":"Xbr'aal",'hhetsarro':'Hhetsarro',
 'mamool ja':'Mamool Ja','shetona':'Shetona','voidsent':'Démon du Néant',
 'hyune':'Hyune','eldite':'Eldite','milalla':'Milalla'}
# famille jouable (pour le « partiel » orange) : race → famille, puis clan → famille
RACE_FAMILY = {'Hyur':'Hyur','Hume':'Hyur','Hyune':'Hyur','Élézen':'Élézen','Eldite':'Élézen','Lalafell':'Lalafell','Milalla':'Lalafell',"Miqo'te":"Miqo'te",'Mystel':"Miqo'te",
 'Roegadyn':'Roegadyn','Au Ra':'Au Ra','Viis':'Viéra','Ronso':'Hrothgar'}
CLAN_FAMILY = {'rava':'Viéra','veena':'Viéra','seeker of the sun':"Miqo'te",'seekers of the sun':"Miqo'te",'keepers of the moon':"Miqo'te",
 'helion':'Hrothgar','the lost':'Hrothgar','midlander':'Hyur','highlander':'Hyur','sea wolves':'Roegadyn','sea wolf':'Roegadyn','hellsguard':'Roegadyn',
 'wildwood':'Élézen','duskwight':'Élézen','plainsfolk':'Lalafell','dunesfolk':'Lalafell','raen':'Au Ra','xaela':'Au Ra'}
JOB = {'arcanist':'Arcaniste','scholar':'Érudit','sage':'Sage','red mage':'Mage rouge','conjurer':'Élémentaliste','thaumaturge':'Occultiste',
 'black mage':'Mage noir','gladiator':'Gladiateur','rogue':'Surineur','gunbreaker':'Pistosabreur','astrologian':'Astromancien','dragoon':'Chevalier dragon',
 'archer':'Archer','paladin':'Paladin','white mage':'Mage blanc','pictomancer':'Pictomancien','pugilist':'Pugiliste','marauder':'Maraudeur','miner':'Mineur',
 'weaver':'Couturier','goldsmith':'Orfèvre','samurai':'Samouraï','reaper':'Faucheur','ninja':'Ninja','dark knight':'Chevalier noir','bard':'Barde',
 'dancer':'Danseur','warrior':'Guerrier','viper':'Rôdeur vipère','machinist':'Machiniste'}
IGNORED_JOBS = {'bastion', 'zoemancer'}  # titres hors classes jouables (Bastion, Zoemancer)
REGIONS = {'La Noscea':'Eorzéa','Thanalan':'Eorzéa','Sombrelinceul':'Eorzéa','Coerthas':'Eorzéa','Dravania':'Eorzéa','Gyr Abania':'Eorzéa',
 'Doma':'Othard',"Steppe d'Azim":'Othard','Sharlayan':'Nord','Garlemald':'Ilsabard','Tural':'Tural','Premier Monde':'Premier Monde',
 'Treizième':'Treizième','Étheirys antique':'Étheirys antique',
 'Alexandria':'Neuvième','Solution Nine':'Neuvième','Treno':'Neuvième','Inconnue':None}
GROUPS = ['Scions','Empire garlemaldais','Asciens','Convocation des Quatorze','Télophoroï','Ishgard',"Ul'dah",'Limsa Lominsa','Gridania','Ala Mhigo',
 'Doma',"Steppe d'Azim",'Sharlayan','Fils de Saint-Coinach','Ateliers Garlond','Hérétiques','Cristarium','Eulmore','Guerriers des Ténèbres',
 'Bénis de la Nuit','Tuliyollal','Alexandria','Oblivion','Preservation','Dragons','Guildes & commerces','Aucun']
EXPANSIONS = ['ARR','HW','SB','ShB','EW','DT']

def expansion(patch):
    major = int(float(patch))
    return EXPANSIONS[max(0, min(5, major - 2))] if major >= 2 else 'ARR'

out, errors = [], []
for (cid, name, aliases, key, region, groups, fandom, note) in TABLE:
    src = cgw.get(key)
    if not src or not src.get('patch'):
        errors.append(f'{cid}: pas de données cgw ({key})'); continue
    g = (src.get('gender') or '').lower()
    gender = GENDER_FIX.get(cid) or {'male':'Homme','female':'Femme'}.get(g)
    if not gender: errors.append(f'{cid}: genre inconnu'); continue
    rk, clan = RACE_FIX.get(cid, (src.get('race',''), src.get('clan','')))
    race = RACE.get(rk.strip().lower())
    if not race: errors.append(f'{cid}: race inconnue {rk!r}'); continue
    family = RACE_FAMILY.get(race) or CLAN_FAMILY.get((clan or '').strip().lower())
    jobs = []
    fj = (fandom_ib.get(fandom) or {}).get('job') or ''
    fandom_jobs = [re.sub(r'\s*\(.*$', '', m).strip() for m in re.findall(r'discipline\|([^|/}]+)', fj, flags=re.I)]
    for part in re.split(r'[,/]', (src.get('class') or '') + ',' + (src.get('job') or '')) + fandom_jobs:
        p = part.strip().lower().rstrip('2')
        if p and p not in JOB and part in fandom_jobs: continue  # titre Fandom hors classes jouables (ex. « Champion Gladiator », « oracle of light »)
        if not p or p in IGNORED_JOBS: continue
        if p not in JOB: errors.append(f'{cid}: job inconnu {p!r}'); continue
        if JOB[p] not in jobs: jobs.append(JOB[p])
    assert region in REGIONS, (cid, region)
    for gr in groups: assert gr in GROUPS, (cid, gr)
    out.append({'id': cid, 'name': name, 'aliases': aliases, 'genre': gender, 'race': race, 'raceFamily': family,
                'classes': jobs, 'groupes': groups, 'region': region, 'apparition': expansion(src['patch']), 'patch': src['patch'],
                'src': {'cgw': src['_page'], 'fandom': fandom}, 'note': note})
if errors:
    print('\n'.join(errors)); sys.exit(1)
ids = [c['id'] for c in out]; assert len(ids) == len(set(ids))
data = {'version': 1, 'vocab': {'genre': ['Homme','Femme'], 'apparition': EXPANSIONS, 'regions': REGIONS, 'groupes': GROUPS},
        'characters': out}
json.dump(data, open('../../data/ffxivdle-characters.json','w'), ensure_ascii=False, indent=1)
from collections import Counter
print(len(out), 'persos'); print(Counter(c['apparition'] for c in out)); print(Counter(c['race'] for c in out))
print('sans classe:', [c['id'] for c in out if not c['classes']])
