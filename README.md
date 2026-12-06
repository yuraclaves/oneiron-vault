# Taverne d'Eorzéa — jeux à la con autour de FFXIV

Petit site de mini-jeux entre potes, **sans compte** : on crée une room, on partage le lien (ou le code à 4 lettres), chacun met son pseudo et c'est parti.
Premier jeu : **Undercover FFXIV**. D'autres (Wordle, etc.) pourront s'ajouter facilement.

> Projet de fans, non affilié à Square Enix. Aucune image du jeu n'est utilisée.

## Lancer en local

Il faut [Node.js](https://nodejs.org) 18 ou plus.

```bash
npm install
npm start          # http://localhost:3000
```

- Autre port : `PORT=8080 npm start`
- Tester sur le réseau local (téléphones, TV) : ouvre `http://<ip-de-ton-pc>:3000`.
- Lancer les tests automatiques : `npm test` (des faux joueurs jouent des parties complètes).

## Comment on joue (Undercover)

1. **Accueil** : écris ton pseudo, puis « Créer une room » (mot de passe facultatif) ou « Rejoindre une room » (code à 4 lettres).
2. **Salon** : partage le lien `/room/ABCD` ou le code. L'hôte règle le nombre d'**Undercover** et active (ou non) **Mr. White**, puis lance. Il faut 3 joueurs minimum.
3. **Ton mot** s'affiche en haut de l'écran pendant toute la partie (bouton « Masquer » si tu es en stream). Civils : même mot. Undercover : un mot proche. Mr. White : aucun mot, il le sait.
4. **Indices** : l'ordre de parole est affiché. À ton tour, tape un indice (visible par tous) ou clique « Je l'ai dit à l'oral » si vous jouez sur Discord. L'hôte peut passer un joueur ou sauter au vote.
5. **Vote** : chacun vote pour un suspect (modifiable tant que tout le monde n'a pas voté). Égalité : revote entre les ex æquo, puis tirage au sort.
6. **Élimination** : le rôle est révélé. Si c'est Mr. White, il a une dernière chance de deviner le mot des Civils.
7. **Victoire** : les Civils gagnent quand tous les imposteurs sont éliminés ; les imposteurs gagnent quand ils sont au moins aussi nombreux que les Civils (ou si Mr. White devine le mot).
8. **Rejouer** garde la room, les joueurs et les réglages (nouvelle paire de mots).

Détails utiles : pas de compte (un jeton est gardé dans le navigateur, donc un rafraîchissement ou une coupure ramène au même joueur) ; si l'hôte part, un autre joueur devient hôte ; un joueur qui arrive en pleine partie regarde et joue la suivante ; un joueur déconnecté voit son tour passé automatiquement après 20 s.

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
  rooms.js            Rooms, joueurs, jetons, hôte, déconnexions (en mémoire)
  games/index.js      Registre des jeux côté serveur
  games/undercover.js Règles d'Undercover
public/
  index.html, css/style.css, img/sil/, fonts/ (Lilita One + Nunito, hébergées ici)
  js/main.js          Accueil, salon, connexion temps réel
  js/games/           Interface de chaque jeu
data/undercover-words.json
test/undercover.test.js
docs/shoot.py         captures d'écran de contrôle (Playwright)
```

### Ajouter un jeu

1. `server/games/<id>.js` : exporte `id, name, createState, view, action, onLeave, onDisconnect, onReconnect, inProgress` (voir le commentaire en tête de `undercover.js`), puis l'ajouter dans `server/games/index.js`.
2. `public/js/games/<id>.js` : exporte `{ id, render(view, ctx) }` qui renvoie du HTML (boutons `data-act="game:<action>"`, formulaires `data-form="game:<action>"`), puis l'ajouter dans `public/js/games/index.js`.

## Déployer gratuitement sur Render

1. Mets le dossier sur GitHub (dépôt public ou privé).
2. Sur [render.com](https://render.com) : **New → Web Service** → connecte le dépôt.
3. Réglages : *Runtime* Node · *Build Command* `npm install --omit=dev` · *Start Command* `npm start` · *Instance Type* **Free**.
   (Ou **New → Blueprint** : le fichier `render.yaml` fait tout ça.)
4. Pas de variable à ajouter : Render fournit `PORT` tout seul. Les WebSockets fonctionnent sans réglage.
5. Une fois déployé, tu obtiens une URL `https://….onrender.com` à partager.

À savoir sur l'offre gratuite : le service **s'endort après ~15 min sans visite** (le premier chargement peut prendre ~30-60 s) et les rooms vivent en mémoire, donc elles sont perdues si le service redémarre. Pour une soirée entre potes, ouvrez le site quelques minutes avant pour le réveiller.
