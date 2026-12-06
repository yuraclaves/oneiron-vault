'use strict';
const crypto = require('crypto');

function randomToken() {
  return crypto.randomBytes(16).toString('hex');
}

function shortId() {
  return crypto.randomBytes(4).toString('hex');
}

function shuffle(arr, rnd = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function pick(arr, rnd = Math.random) {
  return arr[Math.floor(rnd() * arr.length)];
}

/** Nettoie un texte saisi : espaces, caractères de contrôle, longueur max. */
function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** Compare deux mots sans tenir compte des accents, de la casse, de la ponctuation ni de l'article initial. */
function normalizeWord(value) {
  let s = String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’`]/g, "'");
  s = s.replace(/^(le |la |les |l'|un |une |du |de la |des )/, '');
  return s.replace(/[^a-z0-9]/g, '');
}

function toBool(v) {
  return v === true || v === 'true' || v === 1 || v === '1' || v === 'on';
}

module.exports = { randomToken, shortId, shuffle, pick, cleanText, normalizeWord, toBool };
