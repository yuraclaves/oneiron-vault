'use strict';
/**
 * Undercover FFXIV.
 *
 * Interface d'un jeu (utilisée par server/rooms.js) :
 *   id, name, description
 *   createState(room, prevState)          -> état du jeu (stocké dans room.game)
 *   applyRoomOptions(state, opts)         -> options choisies à la création de la room (nombre de tours)
 *   view(room, state, player)             -> objet JSON envoyé à CE joueur (jamais de fuite des rôles)
 *   action(room, state, player, type, p)  -> renvoie un message d'erreur (string) ou undefined
 *   onDisconnect / onReconnect / onLeave(room, state, player)
 *   inProgress(state)                     -> bool
 *
 * Déroulé d'une manche : chaque joueur vivant écrit un indice à son tour (J1, J2, J3… puis retour à J1)
 * pendant N tours (2 ou 3), puis tout le monde vote en cliquant sur un joueur. Le plus voté est éliminé
 * et son rôle révélé ; si la partie n'est pas finie, nouvelle manche de N tours avec les survivants.
 */
const fs = require('fs');
const path = require('path');
const { shuffle, pick, cleanText, normalizeWord } = require('../util');

const MIN_PLAYERS = 3;
const MAX_CLUE_LEN = 40;
const TOUR_CHOICES = [2, 3];
const DEFAULT_TOURS = 2;

function loadWords(file = path.join(__dirname, '..', '..', 'data', 'undercover-words.json')) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(raw)) throw new Error('undercover-words.json doit être un tableau');
  const pairs = raw.filter((p) => p && typeof p.a === 'string' && typeof p.b === 'string' && p.a.trim() && p.b.trim());
  if (pairs.length < 1) throw new Error('undercover-words.json ne contient aucune paire valide');
  return pairs;
}
const WORDS = loadWords();
// indices liés à chaque mot (utilisés par les bots)
const HINTS = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'data', 'undercover-hints.json'), 'utf8'));
  } catch {
    return {};
  }
})();
const GENERIC_CLUES = ['Eorzéa', 'aventure', 'classique', 'connu', 'mystère', 'quête', 'souvenir', 'lore'];

function maxImpostors(n) {
  return Math.max(0, Math.floor((n - 1) / 2));
}

function parseTours(v) {
  const n = Math.floor(Number(v));
  return TOUR_CHOICES.includes(n) ? n : null;
}

function createState(room, prev) {
  return {
    phase: 'lobby',
    config: prev ? { ...prev.config } : { undercovers: 1, tours: DEFAULT_TOURS },
    usedPairs: prev ? prev.usedPairs : new Set(),
    participants: [],
    names: {},
    roles: {},
    alive: new Set(),
    left: new Set(),
    pair: null,
    round: 0,
    order: [],
    tour: 1,
    turn: 0,
    clues: [],
    vote: null,
    result: null,
    end: null,
  };
}

function applyRoomOptions(st, { tours } = {}) {
  const t = parseTours(tours);
  if (t) st.config.tours = t;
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
  const { civil, impostors } = countAlive(st);
  if (impostors === 0) return { side: 'civilians', reason: 'allOut' };
  if (impostors >= civil) return { side: 'impostors', reason: 'majority' };
  return null;
}

function configProblem(config, n) {
  if (n < MIN_PLAYERS) return `Il faut au moins ${MIN_PLAYERS} joueurs (vous êtes ${n}).`;
  if (config.undercovers < 1) return 'Ajoute au moins un Undercover.';
  if (config.undercovers > maxImpostors(n)) return `Trop d'Undercover pour ${n} joueurs (maximum ${maxImpostors(n)}).`;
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

  st.participants = shuffle(ids); // ordre de parole de la partie
  st.names = {};
  st.roles = {};
  st.alive = new Set(ids);
  st.left = new Set();
  st.round = 0;
  st.clues = [];
  st.vote = null;
  st.result = null;
  st.end = null;
  for (const id of ids) st.names[id] = room.players.get(id).name;

  const shuffled = shuffle(ids);
  let i = 0;
  for (let k = 0; k < st.config.undercovers; k++) st.roles[shuffled[i++]] = { role: 'undercover', word: st.pair.undercover };
  for (; i < shuffled.length; i++) st.roles[shuffled[i]] = { role: 'civil', word: st.pair.civil };

  startRound(room, st);
}

function startRound(room, st) {
  st.round += 1;
  st.result = null;
  st.vote = null;
  // ordre fixe (celui des plaques à l'écran, de gauche à droite) : les survivants dans l'ordre de la partie
  st.order = aliveIds(st);
  st.tour = 1;
  st.turn = 0;
  st.phase = 'clues';
  armTurnTimer(room, st);
}

function botDelay(room) {
  const [min, max] = room.opts.botDelayMs || [1500, 3000];
  return min + Math.floor(Math.random() * Math.max(1, max - min));
}
const isBot = (room, id) => !!(room.isBot && room.isBot(id));

/** Indice d'un bot : un mot lié à son mot secret, pas encore utilisé dans la partie. */
function botClue(st, id) {
  const word = wordOf(st, id);
  const used = new Set(st.clues.filter((c) => c.text).map((c) => normalizeWord(c.text)));
  const forbidden = new Set([normalizeWord(st.pair.civil), normalizeWord(st.pair.undercover)]);
  const ok = (w) => !used.has(normalizeWord(w)) && !forbidden.has(normalizeWord(w));
  const own = shuffle(HINTS[word] || []).filter(ok);
  if (own.length) return own[0];
  const generic = shuffle(GENERIC_CLUES).filter(ok);
  return generic[0] || `indice ${st.clues.length + 1}`;
}

/** Vote d'un bot : au hasard parmi les autres, avec un penchant pour celui dont les indices collent le moins à son mot. */
function botVoteTarget(st, id) {
  const options = st.vote.candidates.filter((c) => c !== id);
  if (!options.length) return null;
  const mine = new Set((HINTS[wordOf(st, id)] || []).map(normalizeWord));
  const score = (c) => {
    const texts = st.clues.filter((x) => x.id === c && x.round === st.round && x.text).map((x) => normalizeWord(x.text));
    return texts.length ? texts.filter((t) => mine.has(t)).length / texts.length : 0.5;
  };
  const weights = options.map((c) => 1.5 - score(c)); // 0.5 (très lié) … 1.5 (pas lié du tout)
  let r = Math.random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < options.length; i++) if ((r -= weights[i]) <= 0) return options[i];
  return options[options.length - 1];
}

function armBotVotes(room, st) {
  const vote = st.vote;
  for (const id of vote.candidates.concat(aliveIds(st))) {
    if (!isBot(room, id) || !st.alive.has(id)) continue;
    room.setTimer('botvote:' + id, botDelay(room), () => {
      if (st.phase !== 'vote' || st.vote !== vote || !st.alive.has(id) || vote.votes.has(id)) return;
      const target = botVoteTarget(st, id);
      if (target) vote.votes.set(id, target);
      maybeResolve(room, st);
    });
  }
}

function armTurnTimer(room, st) {
  room.clearTimer('turn');
  if (st.phase !== 'clues') return;
  const cur = st.order[st.turn];
  if (cur && isBot(room, cur)) {
    const key = `${st.round}:${st.tour}:${st.turn}`;
    room.setTimer('turn', botDelay(room), () => {
      if (st.phase === 'clues' && `${st.round}:${st.tour}:${st.turn}` === key && st.order[st.turn] === cur) {
        st.clues.push({ round: st.round, tour: st.tour, id: cur, text: botClue(st, cur) });
        advanceTurn(room, st);
      }
    });
    return;
  }
  if (cur && !room.isConnected(cur)) {
    const key = `${st.round}:${st.tour}:${st.turn}`;
    room.setTimer('turn', room.opts.turnGraceMs, () => {
      if (st.phase === 'clues' && `${st.round}:${st.tour}:${st.turn}` === key && st.order[st.turn] === cur && !room.isConnected(cur)) {
        skipCurrent(room, st);
      }
    });
  }
}

function skipCurrent(room, st) {
  st.clues.push({ round: st.round, tour: st.tour, id: st.order[st.turn], text: null });
  advanceTurn(room, st);
}

/** Passe au joueur suivant ; après le dernier joueur, tour suivant ; après le dernier tour, vote. */
function advanceTurn(room, st) {
  st.turn += 1;
  normalizeTurn(room, st);
}

function normalizeTurn(room, st) {
  if (st.turn >= st.order.length) {
    st.turn = 0;
    st.tour += 1;
  }
  if (st.tour > st.config.tours || st.order.length === 0) startVote(room, st);
  else armTurnTimer(room, st);
}

function startVote(room, st) {
  room.clearTimer('turn');
  st.phase = 'vote';
  st.vote = { candidates: aliveIds(st), votes: new Map(), attempt: 0, tie: null };
  armBotVotes(room, st);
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
    armBotVotes(room, st);
    return;
  }
  const random = tied.length > 1;
  const eliminated = random ? pick(tied) : tied[0];
  const votes = [...v.votes.entries()].map(([voter, target]) => ({ voter, target }));
  st.alive.delete(eliminated);
  st.result = { id: eliminated, role: roleOf(st, eliminated), word: wordOf(st, eliminated), random, counts, votes, round: st.round };
  st.phase = 'result';
}

function finishGame(room, st, winner) {
  room.clearTimer('turn');
  st.phase = 'end';
  st.end = { winner };
  if (st.awarded) return;
  st.awarded = true;
  const fn = room.opts && room.opts.onGameEnd;
  if (typeof fn === 'function') {
    Promise.resolve(fn(room, st, winner)).catch((e) => console.error('[score]', e.message));
  }
}

function leaveGame(room, st, player) {
  const id = player.id;
  if (!st.participants.includes(id) || st.phase === 'lobby' || st.phase === 'end') return;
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
    normalizeTurn(room, st);
  } else if (st.phase === 'vote') {
    const w = computeWinner(st);
    if (w) return finishGame(room, st, w);
    const v = st.vote;
    v.votes.delete(id);
    for (const [voter, target] of [...v.votes]) if (target === id) v.votes.delete(voter);
    v.candidates = v.candidates.filter((c) => c !== id);
    if (v.candidates.length < 2) {
      st.vote = { candidates: aliveIds(st), votes: new Map(), attempt: 0, tie: null };
      armBotVotes(room, st);
    }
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
        st.config.undercovers = Math.max(1, Math.min(8, n));
      }
      if (payload.tours !== undefined) {
        const t = parseTours(payload.tours);
        if (!t) return 'Choisis 2 ou 3 tours.';
        st.config.tours = t;
      }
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
      if (!text) return 'Écris un indice.';
      const mine = wordOf(st, player.id);
      if (mine && normalizeWord(text) === normalizeWord(mine)) return 'Tu ne peux pas écrire ton propre mot !';
      st.clues.push({ round: st.round, tour: st.tour, id: player.id, text });
      advanceTurn(room, st);
      return;
    }
    case 'skip': {
      // l'hôte peut passer le tour d'un joueur déconnecté (sinon passage auto après le délai)
      if (st.phase !== 'clues') return 'Ce n\'est pas le moment des indices.';
      if (!isHost) return 'Seul l\'hôte peut passer un tour.';
      const cur = st.order[st.turn];
      if (room.isConnected(cur)) return 'Ce joueur est connecté : laisse-le écrire.';
      skipCurrent(room, st);
      return;
    }
    case 'vote': {
      if (st.phase !== 'vote') return 'Ce n\'est pas le moment de voter.';
      if (!isPlayer || !st.alive.has(player.id)) return 'Tu ne peux plus voter.';
      const target = payload.target;
      if (target === player.id) return 'Tu ne peux pas voter pour toi-même.';
      if (!st.vote.candidates.includes(target)) return 'Joueur invalide.';
      st.vote.votes.set(player.id, target); // on peut changer d'avis tant que tout le monde n'a pas voté
      maybeResolve(room, st);
      return;
    }
    case 'closeVote': {
      if (!isHost) return 'Seul l\'hôte peut clôturer le vote.';
      if (st.phase !== 'vote') return 'Ce n\'est pas le moment de voter.';
      return resolveVote(room, st);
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
      Object.assign(st, createState(room, st));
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
    config: { ...st.config },
    tourChoices: TOUR_CHOICES,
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
      avatar: live ? live.avatar || null : null,
      bot: !!(live && live.bot),
      alive,
      left,
      connected: !!(live && live.connected),
      role: reveal ? roleOf(st, id) : null,
    };
  });

  const me = isPlayer
    ? { isPlayer: true, alive: st.alive.has(player.id), word: wordOf(st, player.id) }
    : { isPlayer: false, alive: false, word: null };

  const composition = { civil: 0, undercover: 0 };
  for (const id of st.participants) composition[roleOf(st, id)] += 1;

  const out = {
    ...base,
    round: st.round,
    tours: st.config.tours,
    players,
    me,
    composition,
    order: st.order.slice(),
    clues: st.clues.map((c) => ({ round: c.round, tour: c.tour, id: c.id, text: c.text })),
  };

  if (st.phase === 'clues') {
    out.turn = { tour: st.tour, index: st.turn, id: st.order[st.turn] };
  }
  if (st.phase === 'vote') {
    const v = st.vote;
    out.vote = {
      candidates: v.candidates.slice(),
      voted: [...v.votes.keys()],
      myVote: v.votes.get(player.id) || null,
      attempt: v.attempt,
      tie: v.tie ? { candidates: v.tie.candidates.slice() } : null,
      expected: eligibleVoters(room, st).length,
      canVote: isPlayer && st.alive.has(player.id),
    };
  }
  if (st.phase === 'result') {
    const r = st.result;
    out.result = {
      id: r.id, role: r.role, word: r.word, random: r.random, counts: r.counts, votes: r.votes,
      next: computeWinner(st) ? 'end' : 'round',
    };
  }
  if (st.phase === 'end') {
    out.end = {
      winner: st.end.winner,
      civilWord: st.pair.civil,
      undercoverWord: st.pair.undercover,
      cat: st.pair.cat,
      roles: st.participants.map((id) => ({ id, role: roleOf(st, id), word: wordOf(st, id) })),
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
  description: 'Un mot proche pour les Undercover. Indices à tour de rôle, puis vote : trouve les imposteurs !',
  minPlayers: MIN_PLAYERS,
  createState,
  applyRoomOptions,
  view,
  action,
  onDisconnect,
  onReconnect,
  onLeave: leaveGame,
  inProgress,
  // exposé pour les tests
  _internals: { WORDS, HINTS, botClue, maxImpostors, configProblem, computeWinner, TOUR_CHOICES, DEFAULT_TOURS },
};
