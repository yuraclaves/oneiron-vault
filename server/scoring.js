'use strict';
/**
 * Classement : règles, attribution des points, API de lecture (cache court).
 * Les événements sont écrits uniquement par le serveur (jamais par le navigateur).
 */
const express = require('express');
const { parisDate } = require('./games/dle');
const SCORING = require('../data/scoring.json');

function dlePoints(tries) {
  const n = Math.max(1, Math.floor(Number(tries) || 1));
  return Math.max(SCORING.dle.min, SCORING.dle.firstGuess - SCORING.dle.perExtraGuess * (n - 1));
}

/**
 * Calcule les points d'une partie d'Undercover.
 * players : { id, userId, bot, role } (role = 'civil' | 'undercover')
 * winnerSide : 'civilians' | 'impostors'
 */
function undercoverAwards(players, winnerSide) {
  const list = Array.isArray(players) ? players : [];
  if (list.length < SCORING.undercover.minPlayers) return [];
  if (list.filter((p) => !p.bot).length < SCORING.undercover.minHumans) return [];
  const undercoverWin = winnerSide === 'impostors';
  const winningRole = undercoverWin ? 'undercover' : 'civil';
  const points = undercoverWin ? SCORING.undercover.winAsUndercover : SCORING.undercover.win;
  const seen = new Set();
  const out = [];
  for (const p of list) {
    if (p.bot || !p.userId || p.role !== winningRole) continue;
    if (seen.has(p.userId)) continue;
    seen.add(p.userId);
    out.push({ userId: p.userId, points, role: winningRole });
  }
  return out;
}

/**
 * Points d'une partie de Blind test : +win pour le ou les premiers (ex æquo compris, score > 0),
 * seulement avec au moins minHumans humains et minSongs musiques jouées. Bots et invités ne marquent pas.
 * players : { id, userId, bot, score }
 */
function blindtestAwards(players, songsPlayed) {
  const R = SCORING.blindtest;
  const list = Array.isArray(players) ? players : [];
  if (!R || (Number(songsPlayed) || 0) < R.minSongs) return [];
  if (list.filter((p) => !p.bot).length < R.minHumans) return [];
  const top = Math.max(0, ...list.map((p) => p.score || 0));
  if (top <= 0) return [];
  const seen = new Set();
  const out = [];
  for (const p of list) {
    if (p.bot || !p.userId || (p.score || 0) !== top || seen.has(p.userId)) continue;
    seen.add(p.userId);
    out.push({ userId: p.userId, points: R.win, score: top });
  }
  return out;
}

function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
/** Lundi 00:00 → lundi suivant (dates calendaires de Paris). `to` est exclusif. */
function weekRange(date) {
  const [y, m, d] = date.split('-').map(Number);
  const mon0 = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
  const from = addDays(date, -mon0);
  return { from, to: addDays(from, 7) };
}

function rulesText() {
  const u = SCORING.undercover, d = SCORING.dle, b = SCORING.blindtest;
  const bt = b ? ` Blind test : +${b.win} pour la 1re place (ex æquo compris), parties d'au moins ${b.minSongs} musiques avec ${b.minHumans} humains.` : '';
  return `Undercover : +${u.win} par victoire, +${u.winAsUndercover} si tu gagnes en Undercover. Seulement les parties d'au moins ${u.minPlayers} joueurs dont ${u.minHumans} humains (bots et invités ne marquent pas).${bt} Eorzéadle du jour : ${d.firstGuess} pts au 1er essai, −${d.perExtraGuess} par essai en plus, minimum ${d.min}. Une fois par jour. Cette semaine : lundi–dimanche, heure de Paris.`;
}

function rankRows(rows) {
  return rows.map((r, i) => ({ rank: i + 1, id: r.id, pseudo: r.pseudo, avatar: r.avatar_url || r.avatar || null, points: r.points }));
}

function createScoring({ store, accounts, now = () => new Date(), cacheMs = 15000 } = {}) {
  const cache = new Map(); // key -> { at, payload }
  const invalidate = () => cache.clear();

  async function add(userId, game, points, day, meta) {
    const r = await store.addScoreEvent({ userId, game, points, day, meta: meta || {} });
    if (r && r.added !== false) invalidate();
    return r;
  }

  async function awardDle(userId, date, tries) {
    if (!userId) return { added: false };
    return add(userId, 'dle', dlePoints(tries), date, { tries });
  }

  async function awardUndercover(room, st, winner) {
    if (!winner || !winner.side) return;
    const players = (st.participants || []).map((id) => {
      const p = room.players.get(id) || {};
      const role = st.roles && st.roles[id] ? st.roles[id].role : null;
      return { id, userId: p.userId || null, bot: !!p.bot, role };
    });
    const awards = undercoverAwards(players, winner.side);
    const day = parisDate(now());
    for (const a of awards) {
      try { await add(a.userId, 'undercover', a.points, day, { role: a.role, side: winner.side }); }
      catch (e) { console.error('[score]', e.message); }
    }
  }

  async function awardBlindtest(room, st) {
    const players = (st.participants || []).map((id) => {
      const p = room.players.get(id) || {};
      return { id, userId: p.userId || null, bot: !!p.bot, score: (st.scores && st.scores[id]) || 0 };
    });
    const played = st.history ? st.history.length : 0;
    const awards = blindtestAwards(players, played);
    const day = parisDate(now());
    for (const a of awards) {
      try { await add(a.userId, 'blindtest', a.points, day, { score: a.score, songs: played }); }
      catch (e) { console.error('[score]', e.message); }
    }
  }

  async function board(period, userId) {
    const today = parisDate(now());
    const week = period === 'week' ? weekRange(today) : null;
    const key = (period === 'week' ? `w:${week.from}` : 't') + (userId ? ':' + userId : '');
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < cacheMs) return hit.payload;
    const rows = await store.scoreBoard(week ? { from: week.from, to: week.to } : {});
    const ranked = rankRows(Array.isArray(rows) ? rows : []);
    const top = ranked.slice(0, 10);
    let me = null;
    if (userId) {
      me = ranked.find((r) => r.id === userId) || { rank: null, id: userId, points: 0 };
      if (me.rank && me.rank <= 10) me = { ...me, inTop: true };
    }
    const payload = {
      ok: true, period: period === 'week' ? 'week' : 'total',
      from: week ? week.from : null, to: week ? week.to : null,
      date: today, entries: top, me, rules: SCORING, rulesText: rulesText(),
    };
    cache.set(key, { at: Date.now(), payload });
    return payload;
  }

  const router = express.Router();
  router.get('/', (req, res, next) => {
    Promise.resolve((async () => {
      const period = req.query.period === 'total' ? 'total' : 'week';
      const user = accounts ? await accounts.userFromCookieHeader(req.headers.cookie) : null;
      const payload = await board(period, user && user.id);
      res.set('Cache-Control', 'no-store');
      res.json(payload);
    })()).catch((e) => {
      console.error('[score]', e.message);
      if (!res.headersSent) res.status(500).json({ ok: false, error: 'Erreur du serveur, réessaie.' });
    });
  });

  return { router, awardDle, awardUndercover, awardBlindtest, invalidate, board, add };
}

module.exports = { SCORING, dlePoints, undercoverAwards, blindtestAwards, weekRange, addDays, rulesText, createScoring };
