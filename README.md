# Oneiron Vault — mini-jeux entre potes autour de FFXIV

On crée une room, on partage le lien (ou le code à 4 lettres) et c'est parti. **Le compte est facultatif** : un pseudo suffit pour jouer ; le compte (pseudo + mot de passe, sans e-mail) sert à garder son pseudo et sa photo de profil.
Jeux : **Undercover FFXIV** et **Blind test** (en room, entre potes) et **Eorzéadle** (solo, devine le perso du jour façon LoLdle).

> Projet de fans, non affilié à Square Enix. Pas d'image du jeu, sauf les logos des extensions dans le Blind test (voir `docs/CREDITS.md`). Aucune musique n'est hébergée : le Blind test lit les vidéos YouTube officielles.

## Lancer en local

Il faut [Node.js](https://nodejs.org) 18 ou plus.

```bash
npm install
npm start          # http://localhost:3000
```

- Autre port : `PORT=8080 npm start`
- Tester sur le réseau local (téléphones, TV) : ouvre `http://<ip-de-ton-pc>:3000`.
- Lancer les tests automatiques : `npm test` (des faux joueurs et des bots jouent des parties complètes, les comptes sont testés en mémoire).
- Sans variables d'environnement, les comptes sont gardés **en mémoire** (perdus au redémarrage) : parfait pour développer.

## Comment on joue (Undercover)

1. **Accueil** : écris ton pseudo (ou connecte-toi), puis « Créer une room » (mot de passe facultatif, **2 ou 3 tours d'indices**) ou « Rejoindre une room ».
2. **Salon** : partage le lien `/room/ABCD` ou le code. L'hôte règle le nombre d'**Undercover** et de **tours**, peut **ajouter des bots**, puis lance. Il faut 3 joueurs minimum (bots compris : on peut tester seul avec 2 bots).
3. **Ton mot** s'affiche en haut de l'écran pendant toute la partie (bouton « Masquer » si tu es en stream). Civils : même mot. Undercover : un mot proche.
4. **Indices** : chacun écrit son indice à son tour — joueur 1, 2, 3… puis retour au joueur 1 — pendant N tours. Tous les indices restent affichés dans un tableau (une ligne par joueur, une colonne par tour). Un joueur déconnecté est passé automatiquement après 20 s (l'hôte peut le passer tout de suite).
5. **Vote** : clique sur la tuile (avatar + pseudo) du joueur le plus suspect ; tu peux changer d'avis tant que tout le monde n'a pas voté. Égalité : revote entre les ex æquo, puis tirage au sort.
6. **Élimination** : le rôle du joueur éliminé est révélé. Si la partie continue, nouvelle manche de N tours avec les survivants, puis nouveau vote.
7. **Victoire** : les Civils gagnent quand tous les Undercover sont éliminés ; les Undercover gagnent quand ils sont au moins aussi nombreux que les Civils.
8. **Rejouer** garde la room, les joueurs et les réglages (nouvelle paire de mots).

**Bots** : ils ont des noms de PNJ, un avatar par défaut et l'étiquette BOT. Ils écrivent un indice lié à leur mot secret après 1,5 à 3 s (liste `data/undercover-hints.json`, sinon un indice générique) et votent tout seuls (au hasard, avec un penchant pour les indices qui collent le moins à leur mot).

Détails utiles : un jeton est gardé dans le navigateur, donc un rafraîchissement ou une coupure ramène au même joueur ; si l'hôte part, un autre joueur devient hôte ; un joueur qui arrive en pleine partie regarde et joue la suivante.

## Blind test (OST, façon AMQ)

Carte « Blind test » de l'accueil, ou choix du jeu à la création de la room. À la création (et dans le salon), l'hôte choisit les **extensions** en cliquant sur leurs logos (en couleur = activée, grisé = désactivée).
1. **Écoute** : un extrait d'OST se lance, la vidéo est cachée. Tout le monde répond en même temps pendant le temps imparti : on tape, la liste propose les musiques (titre officiel + lieu/boss en français) et on en choisit une. On peut changer d'avis jusqu'à la fin.
2. **Révélation** : la vidéo YouTube apparaît, avec le titre, la réponse de chacun et qui a trouvé. **+1 point** par bonne réponse ; scores à gauche.
3. **Passer** : quand tous les humains ont cliqué, on passe à la suite (pendant l'écoute ou la révélation).
4. Réglages de l'hôte : nombre de musiques (5 à 40), temps de réponse (10/15/20/30 s), extrait **au hasard** ou **au début** du morceau.

Synchro : le serveur choisit la musique, chaque navigateur la précharge en muet (API YouTube IFrame) et dit « prêt » ; l'extrait démarre pour tout le monde à la même heure serveur (10 s d'attente max). Si la vidéo ne se lance chez aucun joueur, une autre musique la remplace (arrêt après 3 échecs de suite). Si le navigateur bloque le son, un bouton « Activer le son » s'affiche.
Bots : chacun a un niveau (30 à 65 % de bonnes réponses), répond au hasard pendant l'écoute et passe toujours.
Données : `data/blindtest-tracks.json` (147 musiques, ~25 par extension, vidéos des chaînes officielles « Masayoshi Soken - Topic », SQUARE ENIX MUSIC et Nobuo Uematsu). Vérifier qu'elles sont toujours lisibles en intégré : `python3 tools/check_blindtest_tracks.py` (yt-dlp). Liste publique sans les vidéos : `GET /api/blindtest/tracks`.
Limite connue : comme sur AMQ, l'identifiant de la vidéo passe par le navigateur pendant l'écoute (un tricheur motivé peut le lire dans les outils de dev).

## Eorzéadle (devine le perso)

Page `/eorzeadle`, accessible depuis la carte de l'accueil. Jeu solo, sans room.
- Tape un nom (autocomplétion), chaque essai ajoute une ligne : Genre, Race, Classes, Groupes, Région, Apparition.
  Vert = juste, orange = en partie (même famille de race, une classe/un groupe en commun, même continent), rouge = faux.
  Apparition : flèche ↑ si le perso cherché est plus récent (ARR < HW < SB < ShB < EW < DT), ↓ s'il est plus ancien.
- Essais illimités, indice (première lettre) à partir de 5 essais, résultat à copier en emojis.
- **Du jour** : même perso pour tout le monde, change à minuit (heure de Paris), progression gardée dans le navigateur ;
  série et victoires enregistrées sur le compte si on est connecté (table privée `app.dle_stats`, voir `supabase/dle.sql`).
- **Partie libre** : perso au hasard, rejouable. La cible voyage dans un jeton chiffré : le navigateur ne la connaît jamais.
- Données : `data/ffxivdle-characters.json` (sources et règles dans `docs/ffxivdle-sources.md`, script `tools/research/build_dataset.py`).
- Captures : `python3 docs/shoot_dle.py` (serveur local sur le port 3112).

## Classement

Panneau à droite de l'accueil (sous les menus sur mobile). Onglets **Cette semaine** (lundi–dimanche, heure de Paris) et **Total**, top 10, plus ta place si tu es connecté. Seuls les comptes apparaissent.
Les règles (modifiables dans `data/scoring.json`) :
- Undercover : +3 par victoire, +5 si tu gagnes en Undercover. Parties d'au moins 3 joueurs dont 2 humains (bots et invités ne marquent pas).
- Blind test : +3 au meilleur score de la partie (égalité : tous les premiers). Au moins 10 musiques jouées et 2 humains ; il faut au moins 1 bonne réponse, et rien si un bot finit premier.
- Eorzéadle du jour : 10 pts au 1er essai, −1 par essai en plus, minimum 1. Une fois par jour.
Les points sont des événements dans la table privée `app.score_events` (voir `supabase/scores.sql` ; `supabase/blindtest.sql` ajoute le jeu `blindtest` sur une base existante).

## Comptes et photos de profil

- Inscription / connexion : pseudo (unique, sans tenir compte des majuscules) + mot de passe (6 caractères min.). Mot de passe haché avec **bcrypt** sur notre serveur ; session = **cookie httpOnly signé** (30 jours). Connexions limitées (8 essais ratés / 15 min par pseudo, 30 par IP).
- Photo : JPG, PNG ou WEBP de 2 Mo max, recadrée en carré et réduite à 256 px dans le navigateur, puis servie par `/avatar/<id>`.
- Invités : avatar par défaut (silhouette de mog ou de chocobo sur un rond coloré).
- Stockage en production : projet **Supabase** `oneiron-vault` (Francfort). Les tables sont dans un schéma privé `app` (RLS activée, aucune policy) ; le serveur passe uniquement par des fonctions `public.ov_*` qui exigent le secret serveur. Schéma : [`supabase/schema.sql`](supabase/schema.sql).

Variables d'environnement (sur Render, jamais dans le dépôt) — voir `.env.example` :

| Variable | Rôle |
| --- | --- |
| `SUPABASE_URL` | URL du projet Supabase |
| `SUPABASE_KEY` | clé *publishable* du projet (ne donne accès à rien sans le secret) |
| `APP_DB_SECRET` | secret serveur exigé par les fonctions `ov_*` (la base n'en garde que l'empreinte SHA-256) |
| `SESSION_SECRET` | clé de signature des cookies de session |

## Modifier les mots

Les paires sont dans [`data/undercover-words.json`](data/undercover-words.json) :

```json
{ "a": "Moogle", "b": "Carbuncle", "cat": "Créatures" }
```

`a` et `b` doivent être proches mais différents (l'ordre est tiré au hasard à chaque partie). `cat` est facultatif. Redémarre le serveur après modification.

## Style visuel
- Fond violet GameCube + silhouettes de mogs et de chocobos, petites, un peu floues, en arrière-plan (`public/img/sil/` ; extraction et licences dans `docs/CREDITS.md`).
- Interface « Pastilles » : panneaux indigo aux coins arrondis, onglets-pastilles colorés, boutons en pilule.

## Structure

```
server/
  index.js            Express + Socket.IO (PORT, fichiers statiques, /healthz, /api/room/:code)
  rooms.js            Rooms, joueurs, bots, jetons, hôte, déconnexions (en mémoire)
  accounts.js         Comptes : inscription, connexion, cookie signé, limite d'essais, avatars
  store.js            Stockage des comptes : mémoire (dev/tests) ou Supabase (production)
  games/index.js      Registre des jeux côté serveur
  games/undercover.js Règles d'Undercover
  games/blindtest.js  Blind test : manches, synchro, réponses, bots
public/
  index.html, css/style.css, img/sil/, fonts/ (Lilita One + Nunito, hébergées ici)
  js/main.js          Accueil, salon, connexion temps réel
  js/games/           Interface de chaque jeu
data/undercover-words.json   paires de mots
data/undercover-hints.json   indices liés à chaque mot (bots)
data/blindtest-tracks.json   musiques du Blind test (YouTube)
supabase/schema.sql          schéma de la base des comptes
test/undercover.test.js, test/blindtest.test.js
docs/shoot_v3.py             captures d'écran de contrôle (Playwright)
docs/shoot_blindtest.py      captures du Blind test
```

### Ajouter un jeu

1. `server/games/<id>.js` : exporte `id, name, createState, view, action, onLeave, onDisconnect, onReconnect, inProgress` (voir le commentaire en tête de `undercover.js`), puis l'ajouter dans `server/games/index.js`.
2. `public/js/games/<id>.js` : exporte `{ id, render(view, ctx) }` qui renvoie du HTML (boutons `data-act="game:<action>"`, formulaires `data-form="game:<action>"`), puis l'ajouter dans `public/js/games/index.js`.

## Déployer gratuitement sur Render

1. Mets le dossier sur GitHub (dépôt public ou privé).
2. Sur [render.com](https://render.com) : **New → Web Service** → connecte le dépôt.
3. Réglages : *Runtime* Node · *Build Command* `npm install --omit=dev` · *Start Command* `npm start` · *Instance Type* **Free**.
   (Ou **New → Blueprint** : le fichier `render.yaml` fait tout ça.)
4. Ajoute les variables `SUPABASE_URL`, `SUPABASE_KEY`, `APP_DB_SECRET`, `SESSION_SECRET` (sinon les comptes restent en mémoire). Render fournit `PORT` tout seul. Les WebSockets fonctionnent sans réglage.
5. Une fois déployé, tu obtiens une URL `https://….onrender.com` à partager.

À savoir sur l'offre gratuite : le service **s'endort après ~15 min sans visite** (le premier chargement peut prendre ~30-60 s) et les rooms vivent en mémoire, donc elles sont perdues si le service redémarre (les comptes, eux, sont dans Supabase). Pour une soirée entre potes, ouvrez le site quelques minutes avant pour le réveiller.
