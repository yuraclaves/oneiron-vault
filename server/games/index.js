'use strict';
/**
 * Registre des jeux. Pour ajouter un jeu :
 *  1. créer server/games/<id>.js qui exporte l'interface décrite dans undercover.js
 *  2. l'ajouter dans `games` ci-dessous
 *  3. créer public/js/games/<id>.js et l'enregistrer dans public/js/games/index.js
 */
const undercover = require('./undercover');
const blindtest = require('./blindtest');

const games = { [undercover.id]: undercover, [blindtest.id]: blindtest };

// Jeux annoncés dans le salon mais pas encore disponibles.
const comingSoon = [];

function listForClient() {
  return [
    ...Object.values(games).map((g) => ({ id: g.id, name: g.name, description: g.description, available: true })),
    ...comingSoon.map((g) => ({ ...g, available: false })),
  ];
}

module.exports = { games, listForClient, defaultGameId: undercover.id };
