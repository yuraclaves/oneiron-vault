'use strict';
/**
 * Eorzéadle : devine le personnage FFXIV (façon LoLdle).
 * Logique pure : chargement des données, comparaison d'un essai avec la cible, perso du jour.
 */
const fs = require('fs');
const path = require('path');

const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'data', 'ffxivdle-characters.json'), 'utf8'));
const CHARACTERS = DATA.characters;
const BY_ID = new Map(CHARACTERS.map((c) => [c.id, c]));
const EXPANSIONS = DATA.vocab.apparition; // ordre chronologique
const REGION_ZONE = DATA.vocab.regions; // région → zone (null = pas de partiel)

const CATEGORIES = [
  { key: 'genre', label: 'Genre', tip: 'Homme ou Femme.' },
  { key: 'race', label: 'Race', tip: 'Orange : même famille de race jouable (ex. Hume ≈ Hyur, Viis ≈ Viéra).' },
  { key: 'classes', label: 'Classes', tip: 'Classes et jobs connus. Orange : au moins un en commun. « — » : aucune classe connue.' },
  { key: 'groupes', label: 'Groupes', tip: 'Affiliations (Scions, Empire, Ishgard…). Orange : au moins un groupe en commun.' },
  { key: 'region', label: 'Région', tip: 'Région d\'attache (domicile indiqué par le wiki). Orange : même continent.' },
  { key: 'apparition', label: 'Apparition', tip: 'Extension de la 1re apparition (ARR → HW → SB → ShB → EW → DT). La flèche indique si le perso cherché est apparu avant ou après.' },
];

const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

/** Compare un essai à la cible. Statuts : 'ok' (vert), 'part' (orange), 'no' (rouge). */
function compare(guess, target) {
  const cells = {};
  cells.genre = { v: guess.genre, s: guess.genre === target.genre ? 'ok' : 'no' };

  let rs = 'no';
  if (guess.race === target.race) rs = 'ok';
  else if (guess.raceFamily && guess.raceFamily === target.raceFamily) rs = 'part';
  cells.race = { v: guess.race, s: rs };

  for (const k of ['classes', 'groupes']) {
    const a = guess[k], b = target[k];
    let s = 'no';
    if (sameSet(a, b)) s = 'ok';
    else if (a.some((x) => b.includes(x))) s = 'part';
    cells[k] = { v: a.length ? a : ['—'], s };
  }

  let gs = 'no';
  if (guess.region === target.region) gs = 'ok';
  else if (REGION_ZONE[guess.region] && REGION_ZONE[guess.region] === REGION_ZONE[target.region]) gs = 'part';
  cells.region = { v: guess.region, s: gs };

  const gi = EXPANSIONS.indexOf(guess.apparition), ti = EXPANSIONS.indexOf(target.apparition);
  cells.apparition = { v: guess.apparition, s: gi === ti ? 'ok' : 'no', dir: gi === ti ? null : ti > gi ? 'up' : 'down' };
  return cells;
}

/** Date du jour à Paris, format AAAA-MM-JJ. */
function parisDate(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

const EPOCH = Date.UTC(2026, 11, 1); // 1er décembre 2026 = jour 0
function dayNumber(date) {
  const [y, m, d] = date.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - EPOCH) / 86400000);
}

/** PRNG déterministe (mulberry32). */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Ordre mélangé (Fisher-Yates) propre à un « cycle » : chaque perso sort une fois par cycle. */
function cycleOrder(cycle, n) {
  const r = rng(0x0e1205 + cycle * 7919);
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

/** Personnage du jour : identique pour tout le monde, change à minuit (heure de Paris). */
function dailyCharacter(date = parisDate(), list = CHARACTERS) {
  const n = list.length;
  const day = dayNumber(date);
  const cycle = Math.floor(day / n);
  const idx = ((day % n) + n) % n;
  return list[cycleOrder(cycle, n)[idx]];
}

function randomCharacter(exceptId = null, list = CHARACTERS) {
  let c;
  do c = list[Math.floor(Math.random() * list.length)];
  while (list.length > 1 && c.id === exceptId);
  return c;
}

/** Normalise une saisie pour la recherche (minuscules, sans accents ni apostrophes). */
function norm(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['’\-\s]+/g, ' ').trim().toLowerCase();
}

/** Statistiques du mode « Du jour » après une victoire (série = jours consécutifs gagnés). */
function applyWin(stats, date, tries) {
  const s = { wins: 0, streak: 0, best: 0, last: null, dist: {}, ...(stats || {}) };
  s.dist = { ...(s.dist || {}) };
  if (s.last === date) return s; // déjà compté
  const prev = s.last ? dayNumber(date) - dayNumber(s.last) : null;
  s.streak = prev === 1 ? s.streak + 1 : 1;
  s.best = Math.max(s.best || 0, s.streak);
  s.wins += 1;
  s.last = date;
  const b = bucket(tries);
  s.dist[b] = (s.dist[b] || 0) + 1;
  return s;
}
function bucket(tries) {
  if (tries <= 5) return String(tries);
  if (tries <= 10) return '6-10';
  return '11+';
}
/** La série tombe à 0 si le dernier jour gagné n'est ni aujourd'hui ni hier. */
function liveStreak(stats, date = parisDate()) {
  if (!stats || !stats.last) return 0;
  return dayNumber(date) - dayNumber(stats.last) <= 1 ? stats.streak : 0;
}

module.exports = {
  CHARACTERS, BY_ID, CATEGORIES, EXPANSIONS, DATA,
  compare, parisDate, dayNumber, dailyCharacter, randomCharacter, cycleOrder, norm, applyWin, liveStreak, bucket,
};
