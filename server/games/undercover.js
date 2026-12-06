'use strict';
/**
 * Undercover FFXIV.
 *
 * Interface d'un jeu (utilisée par server/rooms.js) :
 *   id, name, description
 *   createState(room, prevState)          -> état du jeu (stocké dans room.game)
 *   view(room, state, player)             -> objet JSON envoyé à CE joueur (jamais de fuite des rôles)
 *   action(room, state, player, type, p)  -> renvoie un message d'erreur (string) ou undefined
 *   onDisconnect / onReconnect / onLeave(room, state, player)
 *   inProgress(state)                     -> bool
 *
 * `room` fournit : players (Map), hostId, isConnected(id), setTimer(key, ms, fn), clearTimer(key), opts.
 */
const fs = require('fs');
const path = require('path');
const { shuffle, pick, cleanText, normalizeWord, toBool } = require('../util');

const MIN_PLAYERS = 3;
const MAX_CLUE_LEN = 40;

function loadWords(file = path.join(__dirname, '..', '..', 'data', 'undercover-words.json')) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(raw)) throw new Error('undercover-words.json doit être un tableau');
  const pairs = raw.filter((p) => p && typeof p.a === 'string' && typeof p.b === 'string' && p.a.trim() && p.b.trim());
  if (pairs.length < 1) throw new Error('undercover-words.json ne contient aucune paire valide');
  return pairs;
}
const WORDS = loadWords();

function maxImpostors(n) {
  return Math.max(0, Math.floor((n - 1) / 2));
}

function createState(room, prev) {
  return {
    phase: 'lobby',
    config: prev ? { ...prev.config } : { undercovers: 1, mrwhite: false },
    usedPairs: prev ? prev.usedPairs : new Set(),
    participants: [],
    names: {},
    roles: {},
    alive: new Set(),
    left: new Set(),
    pair: null,
    round: 0,
    order: [],
    turn: 0,
    clues: [],
    vote: null,
    result: null,
    guess: null,
    end: null,
  };
}

function inProgress(st) {
  return st.phase !== 'lobby';
}

// ---------------------------------------------------------------- helpers
function roleOf(st, id) {
  return st.roles[id] ? st.roles[id].role : null;
}
function wordOf(st, id) {
  return st.roles[id] ? st.roles[id].word : null;
}
function aliveIds(st) {
  return st.participants.filter((id) => st.alive.has(id));
}
function countAlive(st) {
  let civil = 0;
  let impostors = 0;
  for (const id of st.alive) (roleOf(st, id) === 'civil' ? civil++ : impostors++);
  return { civil, impostors };
}

function computeWinner(st) {
  if (st.guess && st.guess.correct) return { side: 'impostors', reason: 'guess' };
  const { civil, impostors } = countAlive(st);
  if (impostors === 0) return { side: 'civilians', reason: 'allOut' };
  if (impostors >= civil) return { side: 'impostors', reason: 'majority' };
  return null;
}

function configProblem(config, n) {
  const total = config.undercovers + (config.mrwhite ? 1 : 0);
  if (n < MIN_PLAYERS) return `Il faut au moins ${MIN_PLAYERS} joueurs (vous êtes ${n}).`;
  if (total < 1) return 'Ajoute au moins un Undercover ou Mr. White.';
  if (total > maxImpostors(n)) {
    return `Trop d'imposteurs pour ${n} joueurs (maximum ${maxImpostors(n)}).`;
  }
  return null;
}

// ---------------------------------------------------------------- flow
function startGame(room, st) {
  const ids = [...room.players.values()].filter((p) => p.connected).map((p) => p.id);
  const problem = configProblem(st.config, ids.length);
  if (problem) return problem;

  // paire de mots (sans répétition tant que possible dans la room)
  let candidates = WORDS.map((_, i) => i).filter((i) => !st.usedPairs.has(i));
  if (candidates.length === 0) {
    st.usedPairs.clear();
    candidates = WORDS.map((_, i) => i);
  }
  const idx = pick(candidates);
  st.usedPairs.add(idx);
  const raw = WORDS[idx];
  const swap = Math.random() < 0.5;
  st.pair = { civil: swap ? raw.b : raw.a, undercover: swap ? raw.a : raw.b, cat: raw.cat || null };

  st.participants = shuffle(ids);
  st.names = {};
  st.roles = {};
  st.alive = new Set(ids);
  st.left = new Set();
  st.round = 0;
  st.clues = [];
  st.vote = null;
  st.result = null;
  st.guess = null;
  st.end = null;
  for (const id of ids) st.names[id] = room.players.get(id).name;

  const shuffled = shuffle(ids);
  let i = 0;
  for (let k = 0; k < st.config.undercovers; k++) st.roles[shuffled[i++]] = { role: 'undercover', word: st.pair.undercover };
  if (st.config.mrwhite) st.roles[shuffled[i++]] = { role: 'mrwhite', word: null };
  for (; i < shuffled.length; i++) st.roles[shuffled[i]] = { role: 'civil', word: st.pair.civil };

  startRound(room, st);
}

function startRound(room, st) {
  st.round += 1;
  st.guess = null;
  st.result = null;
  st.vote = null;
  let order = shuffle(aliveIds(st));
  // Mr. White ne parle jamais en premier (trop dur) si on peut l'éviter
  if (order.length > 1 && roleOf(st, order[0]) === 'mrwhite') {
    const j = 1 + Math.floor(Math.random() * (order.length - 1));
    [order[0], order[j]] = [order[j], order[0]];
  }
  st.order = order;
  st.turn = 0;
  st.phase = 'clues';
  armTurnTimer(room, st);
}

function armTurnTimer(room, st) {
  room.clearTimer('turn');
  if (st.phase !== 'clues') return;
  const cur = st.order[st.turn];
  if (cur && !room.isConnected(cur)) {
    room.setTimer('turn', room.opts.turnGraceMs, () => {
      if (st.phase === 'clues' && st.order[st.turn] === cur && !room.isConnected(cur)) {
        st.clues.push({ round: st.round, id: cur, text: null });
        advanceTurn(room, st);
      }
    });
  }
}

function advanceTurn(room, st) {
  st.turn += 1;
  if (st.turn >= st.order.length) startVote(room, st);
  else armTurnTimer(room, st);
}

function startVote(room, st) {
  room.clearTimer('turn');
  st.phase = 'vote';
  st.vote = { candidates: aliveIds(st), votes: new Map(), attempt: 0, tie: null };
}

function eligibleVoters(room, st) {
  return aliveIds(st).filter((id) => room.isConnected(id));
}

function maybeResolve(room, st) {
  if (st.phase !== 'vote') return;
  const voters = eligibleVoters(room, st);
  if (voters.length > 0 && voters.every((id) => st.vote.votes.has(id))) resolveVote(room, st);
}

function resolveVote(room, st) {
  const v = st.vote;
  const counts = {};
  for (const id of v.candidates) counts[id] = 0;
  for (const target of v.votes.values()) if (target in counts) counts[target] += 1;
  const max = Math.max(...Object.values(counts));
  if (max === 0) return 'Personne n\'a encore voté.';
  const tied = v.candidates.filter((id) => counts[id] === max);

  if (tied.length > 1 && v.attempt === 0) {
    // égalité : nouveau vote limité aux ex æquo
    st.vote = { candidates: tied, votes: new Map(), attempt: 1, tie: { candidates: tied, counts } };
    return;
  }
  const random = tied.length > 1;
  const eliminated = random ? pick(tied) : tied[0];
  const votes = [...v.votes.entries()].map(([voter, target]) => ({ voter, target }));
  st.alive.delete(eliminated);
  st.result = {
    id: eliminated,
    role: roleOf(st, eliminated),
    word: wordOf(st, eliminated),
    random,
    counts,
    votes,
    round: st.round,
  };
  if (st.result.role === 'mrwhite') {
    st.phase = 'whiteGuess';
    st.guess = { id: eliminated, text: null, correct: null };
  } else {
    st.phase = 'result';
  }
}

function finishGame(room, st, winner) {
  room.clearTimer('turn');
  st.phase = 'end';
  st.end = { winner };
}

function leaveGame(room, st, player) {
  const id = player.id;
  if (!st.participants.includes(id) || st.phase === 'lobby' || st.phase === 'end') return;

  // Mr. White éliminé qui part pendant sa devinette : devinette ratée
  if (st.phase === 'whiteGuess' && st.guess && st.guess.id === id) {
    st.guess.text = '';
    st.guess.correct = false;
    st.phase = 'result';
  }
  if (!st.alive.has(id)) {
    st.left.add(id);
    return;
  }
  st.alive.delete(id);
  st.left.add(id);

  if (st.phase === 'clues') {
    const idx = st.order.indexOf(id);
    if (idx >= 0) {
      st.order.splice(idx, 1);
      if (idx < st.turn) st.turn -= 1;
    }
    const w = computeWinner(st);
    if (w) return finishGame(room, st, w);
    if (st.turn >= st.order.length) startVote(room, st);
    else armTurnTimer(room, st);
  } else if (st.phase === 'vote') {
    const w = computeWinner(st);
    if (w) return finishGame(room, st, w);
    const v = st.vote;
    v.votes.delete(id);
    for (const [voter, target] of [...v.votes]) if (target === id) v.votes.delete(voter);
    v.candidates = v.candidates.filter((c) => c !== id);
    if (v.candidates.length < 2) st.vote = { candidates: aliveIds(st), votes: new Map(), attempt: 0, tie: null };
    maybeResolve(room, st);
  }
}

// ---------------------------------------------------------------- actions
function action(room, st, player, type, payload = {}) {
  const isHost = room.hostId === player.id;
  const isPlayer = st.participants.includes(player.id);

  switch (type) {
    case 'config': {
      if (!isHost) return 'Seul l\'hôte peut régler la partie.';
      if (st.phase !== 'lobby') return 'La partie a déjà commencé.';
      if (payload.undercovers !== undefined) {
        const n = Math.floor(Number(payload.undercovers));
        if (!Number.isFinite(n)) return 'Valeur invalide.';
        st.config.undercovers = Math.max(0, Math.min(8, n));
      }
      if (payload.mrwhite !== undefined) st.config.mrwhite = toBool(payload.mrwhite);
      return;
    }
    case 'start': {
      if (!isHost) return 'Seul l\'hôte peut lancer la partie.';
      if (st.phase !== 'lobby') return 'La partie a déjà commencé.';
      return startGame(room, st);
    }
    case 'clue': {
      if (st.phase !== 'clues') return 'Ce n\'est pas le moment des indices.';
      if (st.order[st.turn] !== player.id) return 'Ce n\'est pas ton tour.';
      const text = cleanText(payload.text, MAX_CLUE_LEN);
      if (!text) return 'Écris un indice (ou utilise « Je l\'ai dit à l\'oral »).';
      const mine = wordOf(st, player.id);
      if (mine && normalizeWord(text) === normalizeWord(mine)) return 'Tu ne peux pas écrire ton propre mot !';
      st.clues.push({ round: st.round, id: player.id, text });
      advanceTurn(room, st);
      return;
    }
    case 'next': {
      if (st.phase !== 'clues') return 'Ce n\'est pas le moment des indices.';
      const cur = st.order[st.turn];
      if (cur !== player.id && !isHost) return 'Seul le joueur en cours ou l\'hôte peut passer.';
      st.clues.push({ round: st.round, id: cur, text: null });
      advanceTurn(room, st);
      return;
    }
    case 'skipToVote': {
      if (!isHost) return 'Seul l\'hôte peut passer au vote.';
      if (st.phase !== 'clues') return 'Ce n\'est pas le moment des indices.';
      startVote(room, st);
      return;
    }
    case 'vote': {
      if (st.phase !== 'vote') return 'Ce n\'est pas le moment de voter.';
      if (!isPlayer || !st.alive.has(player.id)) return 'Tu ne peux plus voter.';
      const target = payload.target;
      if (target === player.id) return 'Tu ne peux pas voter pour toi-même.';
      if (!st.vote.candidates.includes(target)) return 'Joueur invalide.';
      st.vote.votes.set(player.id, target);
      maybeResolve(room, st);
      return;
    }
    case 'closeVote': {
      if (!isHost) return 'Seul l\'hôte peut clôturer le vote.';
      if (st.phase !== 'vote') return 'Ce n\'est pas le moment de voter.';
      return resolveVote(room, st);
    }
    case 'guess': {
      if (st.phase !== 'whiteGuess') return 'Pas de devinette en cours.';
      if (st.guess.id !== player.id) return 'Seul Mr. White peut deviner.';
      const text = cleanText(payload.text, 60);
      if (!text) return 'Écris ta réponse.';
      st.guess.text = text;
      st.guess.correct = normalizeWord(text) === normalizeWord(st.pair.civil);
      st.phase = 'result';
      return;
    }
    case 'skipGuess': {
      if (!isHost) return 'Seul l\'hôte peut passer.';
      if (st.phase !== 'whiteGuess') return 'Pas de devinette en cours.';
      st.guess.text = '';
      st.guess.correct = false;
      st.phase = 'result';
      return;
    }
    case 'continue': {
      if (!isHost) return 'Seul l\'hôte peut continuer.';
      if (st.phase !== 'result') return 'Rien à continuer.';
      const w = computeWinner(st);
      if (w) finishGame(room, st, w);
      else startRound(room, st);
      return;
    }
    case 'replay': {
      if (!isHost) return 'Seul l\'hôte peut relancer.';
      if (st.phase !== 'end') return 'La partie n\'est pas terminée.';
      const nConnected = [...room.players.values()].filter((p) => p.connected).length;
      const problem = configProblem(st.config, nConnected);
      if (problem) return problem;
      const fresh = createState(room, st);
      Object.assign(st, fresh);
      return startGame(room, st);
    }
    case 'lobby': {
      if (!isHost) return 'Seul l\'hôte peut revenir au salon.';
      if (st.phase !== 'end') return 'La partie n\'est pas terminée.';
      room.clearTimer('turn');
      Object.assign(st, createState(room, st));
      return;
    }
    default:
      return 'Action inconnue.';
  }
}

// ---------------------------------------------------------------- vue par joueur
function view(room, st, player) {
  const connected = [...room.players.values()].filter((p) => p.connected).length;
  const base = {
    id: 'undercover',
    phase: st.phase,
    config: st.config,
    problem: st.phase === 'lobby' ? configProblem(st.config, connected) : null,
    limits: { min: MIN_PLAYERS, maxImpostors: maxImpostors(connected) },
    wordPairs: WORDS.length,
  };
  if (st.phase === 'lobby') return base;

  const isPlayer = st.participants.includes(player.id);
  const revealAll = st.phase === 'end';
  const players = st.participants.map((id) => {
    const alive = st.alive.has(id);
    const left = st.left.has(id);
    const reveal = revealAll || (!alive && !left);
    const live = room.players.get(id);
    return {
      id,
      name: st.names[id],
      alive,
      left,
      connected: !!(live && live.connected),
      role: reveal ? roleOf(st, id) : null,
    };
  });

  const myRole = isPlayer ? roleOf(st, player.id) : null;
  const me = isPlayer
    ? { isPlayer: true, alive: st.alive.has(player.id), isWhite: myRole === 'mrwhite', word: myRole === 'mrwhite' ? null : wordOf(st, player.id) }
    : { isPlayer: false, alive: false, isWhite: false, word: null };

  const composition = { civil: 0, undercover: 0, mrwhite: 0 };
  for (const id of st.participants) composition[roleOf(st, id)] += 1;

  const out = {
    ...base,
    round: st.round,
    players,
    me,
    composition,
    clues: st.clues.map((c) => ({ round: c.round, id: c.id, text: c.text })),
  };

  if (st.phase === 'clues') {
    out.order = st.order.slice();
    out.turn = { index: st.turn, id: st.order[st.turn] };
  }
  if (st.phase === 'vote') {
    const v = st.vote;
    out.vote = {
      candidates: v.candidates.slice(),
      voted: [...v.votes.keys()],
      myVote: v.votes.get(player.id) || null,
      attempt: v.attempt,
      tie: v.tie ? { candidates: v.tie.candidates.slice() } : null,
      expected: aliveIds(st).length,
    };
  }
  if (st.phase === 'whiteGuess' || st.phase === 'result') {
    const r = st.result;
    out.result = {
      id: r.id,
      role: r.role,
      word: r.word,
      random: r.random,
      counts: r.counts,
      votes: r.votes,
      guess: st.guess ? { id: st.guess.id, text: st.guess.text, correct: st.guess.correct } : null,
      pending: st.phase === 'whiteGuess',
      next: st.phase === 'result' ? (computeWinner(st) ? 'end' : 'round') : null,
      canGuess: st.phase === 'whiteGuess' && st.guess.id === player.id,
    };
  }
  if (st.phase === 'end') {
    out.end = {
      winner: st.end.winner,
      civilWord: st.pair.civil,
      undercoverWord: st.pair.undercover,
      cat: st.pair.cat,
      roles: st.participants.map((id) => ({ id, role: roleOf(st, id), word: wordOf(st, id) })),
      guess: st.guess ? { id: st.guess.id, text: st.guess.text, correct: st.guess.correct } : null,
    };
  }
  return out;
}

// ---------------------------------------------------------------- connexion
function onDisconnect(room, st) {
  if (st.phase === 'clues') armTurnTimer(room, st);
  else if (st.phase === 'vote') maybeResolve(room, st);
}
function onReconnect(room, st) {
  if (st.phase === 'clues') armTurnTimer(room, st);
}

module.exports = {
  id: 'undercover',
  name: 'Undercover',
  description: 'Un mot proche pour les Undercover, aucun pour Mr. White. Trouve les imposteurs !',
  minPlayers: MIN_PLAYERS,
  createState,
  view,
  action,
  onDisconnect,
  onReconnect,
  onLeave: leaveGame,
  inProgress,
  // exposé pour les tests
  _internals: { WORDS, maxImpostors, configProblem, computeWinner },
};
