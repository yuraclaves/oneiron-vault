// Registre côté client. Chaque jeu exporte { id, render(view, ctx) } et renvoie du HTML.
// Les boutons ont data-act="game:<action>" (+ data-* = payload), les formulaires data-form="game:<action>".
import undercover from './undercover.js';

export const gameUIs = { [undercover.id]: undercover };
