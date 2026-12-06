'use strict';
/**
 * Registre des jeux. Pour ajouter un jeu :
 *  1. créer server/games/<id>.js qui exporte l'interface décrite dans undercover.js
 *  2. l'ajouter dans `games` ci-dessous
 *  3. créer public/js/games/<id>.js et l'enregistrer dans public/js/games/index.js
 */
const undercover = require('./undercover');

const games = { [undercover.id]: undercover };

// Jeux annoncés dans le salon mais pas encore disponibles.
const comingSoon = [
  { id: 'wordle', name: 'Wordle FFXIV', description: 'Devine le mot du jour (bientôt)' },
];

function listForClient() {
  return [
    ...Object.values(games).map((g) => ({ id: g.id, name: g.name, description: g.description, available: true })),
    ...comingSoon.map((g) => ({ ...g, available: false })),
  ];
}

module.exports = { games, listForClient, defaultGameId: undercover.id };
