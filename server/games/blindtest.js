'use strict';
/**
 * Blind test FFXIV, façon AMQ (Anime Music Quiz).
 *
 * Déroulé d'une musique :
 *   loading : chaque navigateur charge la vidéo YouTube (cachée), la met en pause au point de départ et répond « prêt ».
 *             Quand tous les humains connectés sont prêts (ou après un délai), le serveur fixe l'heure de départ.
 *   guess   : tout le monde entend l'extrait en même temps et choisit un titre dans la liste (autocomplétion),
 *             modifiable jusqu'à la fin du temps. On peut voter « passer » pour finir plus tôt.
 *   reveal  : la vidéo apparaît, avec le bon titre et la réponse de chacun. +1 point par bonne réponse.
 *             Passe à la suivante après quelques secondes (ou quand tout le monde vote « suivante »).
 *   end     : classement final.
 * Le serveur est seul maître du temps (startsAt / endsAt en heure serveur ; les clients corrigent leur décalage).
 * Rien n'est hébergé : on ne transmet qu'un identifiant de vidéo YouTube.
 */
const fs = require('fs');
const path = require('path');
const { shuffle, pick, normalizeWord } = require('../util');

const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'data', 'blindtest-tracks.json'), 'utf8'));
const EXPANSIONS = DATA.expansions.map((e) => ({ id: e.id, short: e.short, name: e.name }));
const EXP_IDS = EXPANSIONS.map((e) => e.id);
const TRACKS = DATA.tracks.filter((t) => t && t.id && t.yt && t.title && EXP_IDS.includes(t.exp));
const BY_ID = new Map(TRACKS.map((t) => [t.id, t]));
const BY_TITLE = new Map(TRACKS.map((t) => [normalizeWord(t.title), t]));

const SONG_CHOICES = [5, 10, 15, 20, 25, 30, 40];
const GUESS_CHOICES = [10, 15, 20, 30];
const SAMPLE_CHOICES = ['random', 'start'];
const DEFAULTS = { songs: 15, guessSec: 20, sample: 'random', exps: EXP_IDS.slice() };
const MAX_FAILS_IN_A_ROW = 3;

function o(room, key, def) {
  const v = room.opts && room.opts[key];
  return v === undefined ? def : v;
}
const scale = (room) => o(room, 'btTimeScale', 1);
const isBot = (room, id) => !!(room.isBot && room.isBot(id));

function poolFor(exps) {
  const set = new Set(exps);
  return TRACKS.filter((t) => set.has(t.exp));
}

function cleanExps(v) {
  if (!Array.isArray(v)) return null;
  const out = EXP_IDS.filter((id) => v.includes(id));
  return out.length ? out : null;
}

function createState(room, prev) {
  return {
    phase: 'lobby',
    config: prev ? { ...prev.config, exps: prev.config.exps.slice() } : { ...DEFAULTS, exps: DEFAULTS.exps.slice() },
    participants: [],
    names: {},
    left: new Set(),
    scores: {},
    playlist: [],
    spare: [],
    index: -1,
    cur: null,
    history: [],
    fails: 0,
    notice: null,
    end: null,
  };
}

function applyRoomOptions(st, { exps } = {}) {
  const e = cleanExps(exps);
  if (e) st.config.exps = e;
}

function inProgress(st) {
  return st.phase !== 'lobby';
}

function configProblem(config) {
  const n = poolFor(config.exps).length;
  if (!config.exps.length) return 'Choisis au moins une extension.';
  if (n === 0) return 'Aucune musique pour ces extensions.';
  return null;
}

// ---------------------------------------------------------------- déroulé
function startGame(room, st) {
  const problem = configProblem(st.config);
  if (problem) return problem;
  const ids = [...room.players.values()].filter((p) => p.connected).map((p) => p.id);
  if (!ids.some((id) => !isBot(room, id))) return 'Il faut au moins un joueur humain.';
  const pool = shuffle(poolFor(st.config.exps).map((t) => t.id));
  const total = Math.min(st.config.songs, pool.length);
  st.participants = ids;
  st.names = {};
  for (const id of ids) st.names[id] = room.players.get(id).name;
  st.left = new Set();
  st.scores = Object.fromEntries(ids.map((id) => [id, 0]));
  st.playlist = pool.slice(0, total);
  st.spare = pool.slice(total); // remplaçants si une vidéo ne marche pas
  st.total = total;
  st.index = -1;
  st.history = [];
  st.fails = 0;
  st.notice = null;
  st.end = null;
  st.awarded = false;
  // chaque bot a son niveau (taux de bonnes réponses)
  st.botSkill = {};
  for (const id of ids) if (isBot(room, id)) st.botSkill[id] = 0.3 + Math.random() * 0.35;
  nextSong(room, st);
}

function startPoint(st, track) {
  if (st.config.sample === 'start') return 0;
  const dur = Number(track.duration) || 0;
  const span = dur - st.config.guessSec - 20; // garde de la marge pour la révélation
  if (span <= 10) return 0;
  return Math.floor(5 + Math.random() * (span - 5));
}

function humansConnected(room, st) {
  return st.participants.filter((id) => !isBot(room, id) && !st.left.has(id) && room.isConnected(id));
}

function nextSong(room, st) {
  clearRoundTimers(room, st);
  st.index += 1;
  if (st.index >= st.playlist.length) return finishGame(room, st);
  const track = BY_ID.get(st.playlist[st.index]);
  st.cur = {
    round: st.index + 1,
    trackId: track.id,
    yt: track.yt,
    startSec: startPoint(st, track),
    ready: new Set(),
    failed: new Set(),
    answers: new Map(),
    skips: new Set(),
    startsAt: null,
    endsAt: null,
    revealEndsAt: null,
    correct: [],
  };
  st.phase = 'loading';
  const cur = st.cur;
  room.setTimer('bt:load', o(room, 'btLoadTimeoutMs', 10000), () => {
    if (st.cur === cur && st.phase === 'loading') afterLoading(room, st, true);
  });
}

/** Tout le monde a chargé (ou délai écoulé) : on lance l'extrait, ou on remplace la musique si personne ne peut la lire. */
function afterLoading(room, st, timedOut = false) {
  const cur = st.cur;
  const humans = humansConnected(room, st);
  const okCount = humans.filter((id) => cur.ready.has(id)).length;
  if (!timedOut && humans.some((id) => !cur.ready.has(id) && !cur.failed.has(id))) return; // on attend encore
  if (humans.length && okCount === 0) return replaceSong(room, st);
  st.fails = 0;
  room.clearTimer('bt:load');
  const now = Date.now();
  cur.startsAt = now + o(room, 'btLeadMs', 1200);
  cur.endsAt = cur.startsAt + Math.round(st.config.guessSec * 1000 * scale(room));
  st.phase = 'guess';
  st.notice = null;
  room.setTimer('bt:guess', cur.endsAt - now, () => {
    if (st.cur === cur && st.phase === 'guess') reveal(room, st);
  });
  armBots(room, st);
}

function replaceSong(room, st) {
  const bad = BY_ID.get(st.cur.trackId);
  st.fails += 1;
  st.notice = `« ${bad.title} » ne se lance pas (YouTube) : on passe à une autre musique.`;
  if (st.fails >= MAX_FAILS_IN_A_ROW || st.spare.length === 0) {
    st.notice = 'YouTube ne répond pas chez les joueurs : partie arrêtée.';
    return finishGame(room, st);
  }
  st.playlist[st.index] = st.spare.shift();
  st.index -= 1;
  nextSong(room, st);
}

function armBots(room, st) {
  const cur = st.cur;
  const guessMs = cur.endsAt - cur.startsAt;
  const lead = cur.startsAt - Date.now();
  const pool = poolFor(st.config.exps);
  for (const id of st.participants) {
    if (!isBot(room, id)) continue;
    const delay = Math.max(0, lead) + Math.floor(guessMs * (0.25 + Math.random() * 0.6));
    room.setTimer('bt:bot:' + id, delay, () => {
      if (st.cur !== cur || st.phase !== 'guess') return;
      const r = Math.random();
      const skill = st.botSkill[id] || 0.45;
      if (r < skill) cur.answers.set(id, cur.trackId);
      else if (r < skill + (1 - skill) * 0.75) cur.answers.set(id, pick(pool.filter((t) => t.id !== cur.trackId)).id);
      // sinon : pas de réponse
      cur.skips.add(id);
      maybeSkipGuess(room, st);
    });
  }
}

function clearRoundTimers(room, st) {
  for (const k of ['bt:load', 'bt:guess', 'bt:reveal']) room.clearTimer(k);
  for (const id of st.participants) room.clearTimer('bt:bot:' + id);
}

/** Tout le monde a voté « passer » : fin du temps de réponse. */
function maybeSkipGuess(room, st) {
  if (st.phase !== 'guess') return;
  const humans = humansConnected(room, st);
  if (humans.length && humans.every((id) => st.cur.skips.has(id))) reveal(room, st);
}

function reveal(room, st) {
  const cur = st.cur;
  clearRoundTimers(room, st);
  cur.correct = [];
  for (const id of st.participants) {
    if (cur.answers.get(id) === cur.trackId) {
      cur.correct.push(id);
      st.scores[id] = (st.scores[id] || 0) + 1;
    }
  }
  cur.skips = new Set();
  st.history.push({ round: cur.round, trackId: cur.trackId, correct: cur.correct.slice() });
  st.phase = 'reveal';
  const ms = Math.round(o(room, 'btRevealMs', 10000) * scale(room));
  cur.revealEndsAt = Date.now() + ms;
  room.setTimer('bt:reveal', ms, () => {
    if (st.cur === cur && st.phase === 'reveal') nextSong(room, st);
  });
}

function maybeSkipReveal(room, st) {
  if (st.phase !== 'reveal') return;
  const humans = humansConnected(room, st);
  if (humans.length && humans.every((id) => st.cur.skips.has(id))) nextSong(room, st);
}

function standings(st) {
  return st.participants
    .map((id) => ({ id, score: st.scores[id] || 0 }))
    .sort((a, b) => b.score - a.score)
    .map((r, i, arr) => ({ ...r, rank: arr.findIndex((x) => x.score === r.score) + 1 }));
}

function finishGame(room, st) {
  clearRoundTimers(room, st);
  st.phase = 'end';
  const ranking = standings(st);
  const top = ranking.length ? ranking[0].score : 0;
  st.end = { ranking, winners: top > 0 ? ranking.filter((r) => r.score === top).map((r) => r.id) : [], played: st.history.length };
  if (st.awarded) return;
  st.awarded = true;
  const fn = room.opts && room.opts.onBlindtestEnd;
  if (typeof fn === 'function') Promise.resolve(fn(room, st)).catch((e) => console.error('[score]', e.message));
}

function leaveGame(room, st, player) {
  const id = player.id;
  if (!st.participants.includes(id) || st.phase === 'lobby' || st.phase === 'end') return;
  st.left.add(id);
  if (st.phase === 'loading') afterLoading(room, st);
  else if (st.phase === 'guess') maybeSkipGuess(room, st);
  else if (st.phase === 'reveal') maybeSkipReveal(room, st);
}

function onDisconnect(room, st) {
  if (st.phase === 'loading') afterLoading(room, st);
  else if (st.phase === 'guess') maybeSkipGuess(room, st);
  else if (st.phase === 'reveal') maybeSkipReveal(room, st);
}

// ---------------------------------------------------------------- actions
function pickChoice(v, choices) {
  const n = Math.floor(Number(v));
  return choices.includes(n) ? n : null;
}

function action(room, st, player, type, p = {}) {
  const isHost = room.hostId === player.id;
  const isPlayer = st.participants.includes(player.id) && !st.left.has(player.id);
  const cur = st.cur;
  const sameRound = (r) => cur && Number(r) === cur.round;

  switch (type) {
    case 'config': {
      if (!isHost) return 'Seul l\'hôte peut régler la partie.';
      if (st.phase !== 'lobby') return 'La partie a déjà commencé.';
      if (p.songs !== undefined) {
        const n = pickChoice(p.songs, SONG_CHOICES);
        if (!n) return 'Nombre de musiques invalide.';
        st.config.songs = n;
      }
      if (p.guessSec !== undefined) {
        const n = pickChoice(p.guessSec, GUESS_CHOICES);
        if (!n) return 'Temps de réponse invalide.';
        st.config.guessSec = n;
      }
      if (p.sample !== undefined) {
        if (!SAMPLE_CHOICES.includes(p.sample)) return 'Point de départ invalide.';
        st.config.sample = p.sample;
      }
      if (p.exp !== undefined) {
        if (!EXP_IDS.includes(p.exp)) return 'Extension inconnue.';
        const has = st.config.exps.includes(p.exp);
        if (has && st.config.exps.length === 1) return 'Garde au moins une extension.';
        st.config.exps = has ? st.config.exps.filter((e) => e !== p.exp) : EXP_IDS.filter((e) => e === p.exp || st.config.exps.includes(e));
      }
      if (p.exps !== undefined) {
        const e = cleanExps(p.exps);
        if (!e) return 'Choisis au moins une extension.';
        st.config.exps = e;
      }
      return;
    }
    case 'start': {
      if (!isHost) return 'Seul l\'hôte peut lancer la partie.';
      if (st.phase !== 'lobby') return 'La partie a déjà commencé.';
      return startGame(room, st);
    }
    case 'ready': {
      if (st.phase !== 'loading' || !sameRound(p.round)) return;
      cur.ready.add(player.id);
      cur.failed.delete(player.id);
      afterLoading(room, st);
      return;
    }
    case 'loadFail': {
      if (!cur || !sameRound(p.round)) return;
      cur.failed.add(player.id);
      if (st.phase === 'loading') afterLoading(room, st);
      return;
    }
    case 'answer': {
      if (st.phase !== 'guess') return 'Ce n\'est pas le moment de répondre.';
      if (!isPlayer) return 'Tu regardes cette partie : tu joueras la suivante.';
      let t = p.track ? BY_ID.get(String(p.track)) : null;
      if (!t && p.text) t = BY_TITLE.get(normalizeWord(String(p.text).slice(0, 80)));
      if (!t) return 'Choisis un titre dans la liste.';
      cur.answers.set(player.id, t.id);
      return;
    }
    case 'clearAnswer': {
      if (st.phase !== 'guess' || !isPlayer) return;
      cur.answers.delete(player.id);
      return;
    }
    case 'skip': {
      if (!isPlayer) return;
      if (st.phase === 'guess') {
        if (cur.skips.has(player.id)) cur.skips.delete(player.id);
        else cur.skips.add(player.id);
        maybeSkipGuess(room, st);
      } else if (st.phase === 'reveal') {
        if (cur.skips.has(player.id)) cur.skips.delete(player.id);
        else cur.skips.add(player.id);
        maybeSkipReveal(room, st);
      }
      return;
    }
    case 'stop': {
      if (!isHost) return 'Seul l\'hôte peut arrêter la partie.';
      if (st.phase === 'lobby' || st.phase === 'end') return;
      st.notice = 'Partie arrêtée par l\'hôte.';
      finishGame(room, st);
      return;
    }
    case 'replay': {
      if (!isHost) return 'Seul l\'hôte peut relancer.';
      if (st.phase !== 'end') return 'La partie n\'est pas terminée.';
      Object.assign(st, createState(room, st));
      return startGame(room, st);
    }
    case 'lobby': {
      if (!isHost) return 'Seul l\'hôte peut revenir au salon.';
      if (st.phase !== 'end') return 'La partie n\'est pas terminée.';
      clearRoundTimers(room, st);
      Object.assign(st, createState(room, st));
      return;
    }
    default:
      return 'Action inconnue.';
  }
}

// ---------------------------------------------------------------- vue par joueur
const trackInfo = (t) => (t ? { id: t.id, title: t.title, context: t.context, exp: t.exp } : null);

function view(room, st, player) {
  const base = {
    id: 'blindtest',
    phase: st.phase,
    serverNow: Date.now(),
    config: { ...st.config, exps: st.config.exps.slice() },
    choices: { songs: SONG_CHOICES, guessSec: GUESS_CHOICES, sample: SAMPLE_CHOICES },
    expansions: EXPANSIONS.map((e) => ({ ...e, count: TRACKS.filter((t) => t.exp === e.id).length })),
    poolSize: poolFor(st.config.exps).length,
    problem: st.phase === 'lobby' ? configProblem(st.config) : null,
    notice: st.notice,
  };
  if (st.phase === 'lobby') return base;

  const cur = st.cur;
  const isPlayer = st.participants.includes(player.id) && !st.left.has(player.id);
  const reveal = st.phase === 'reveal' || st.phase === 'end';
  const players = st.participants.map((id) => {
    const live = room.players.get(id);
    const out = {
      id,
      name: st.names[id],
      avatar: live ? live.avatar || null : null,
      bot: !!(live && live.bot),
      left: st.left.has(id),
      connected: !!(live && live.connected),
      score: st.scores[id] || 0,
    };
    if (cur && (st.phase === 'guess' || st.phase === 'loading')) {
      out.answered = cur.answers.has(id);
      out.skipped = cur.skips.has(id);
      out.ready = isBot(room, id) || cur.ready.has(id);
      out.failed = cur.failed.has(id);
    }
    if (cur && st.phase === 'reveal') {
      const a = cur.answers.get(id);
      out.answer = a ? BY_ID.get(a).title : null;
      out.correct = cur.correct.includes(id);
      out.skipped = cur.skips.has(id);
    }
    return out;
  });
  const out = {
    ...base,
    total: st.total,
    round: cur ? cur.round : 0,
    players,
    me: { isPlayer, answer: cur && cur.answers.get(player.id) ? trackInfo(BY_ID.get(cur.answers.get(player.id))) : null, skipped: !!(cur && cur.skips.has(player.id)) },
  };
  if (cur && st.phase !== 'end') {
    out.song = {
      round: cur.round,
      yt: cur.yt,
      startSec: cur.startSec,
      startsAt: cur.startsAt,
      endsAt: cur.endsAt,
      revealEndsAt: cur.revealEndsAt,
      readyCount: humansConnected(room, st).filter((id) => cur.ready.has(id)).length,
      humans: humansConnected(room, st).length,
      track: reveal ? trackInfo(BY_ID.get(cur.trackId)) : null,
      correctCount: reveal ? cur.correct.length : null,
    };
  }
  if (st.phase === 'end') {
    out.end = {
      ...st.end,
      songs: st.history.map((h) => {
        const t = BY_ID.get(h.trackId);
        return { ...trackInfo(t), yt: t.yt, correct: h.correct };
      }),
    };
  }
  return out;
}

/** Liste publique (sans identifiants YouTube) pour l'autocomplétion. */
function publicTracks() {
  return { expansions: EXPANSIONS, tracks: TRACKS.map(trackInfo) };
}

module.exports = {
  id: 'blindtest',
  name: 'Blind test',
  description: 'Les OST de FFXIV façon AMQ : écoute l\'extrait, trouve le titre, découvre la vidéo.',
  minPlayers: 1,
  createState,
  applyRoomOptions,
  view,
  action,
  onDisconnect,
  onReconnect() {},
  onLeave: leaveGame,
  inProgress,
  publicTracks,
  _internals: { TRACKS, EXPANSIONS, BY_ID, poolFor, startPoint, standings, SONG_CHOICES, GUESS_CHOICES, DEFAULTS },
};
