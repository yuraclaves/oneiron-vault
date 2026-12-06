'use strict';
/**
 * Tests d'intégration : serveur réel + vrais clients socket.io qui jouent des parties complètes.
 * Lancer :  npm test
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { io } = require('socket.io-client');
const { start } = require('../server');

let ctx;
let url;
const open = [];

test.before(async () => {
  ctx = await start(0, { hostGraceMs: 150, turnGraceMs: 250, lobbyGraceMs: 600 });
  url = `http://localhost:${ctx.port}`;
});
test.after(async () => {
  for (const c of open) c.socket.close();
  ctx.manager.close();
  ctx.io.close();
  await new Promise((r) => ctx.server.close(r));
});

class Client {
  constructor(label) {
    this.label = label;
    this.socket = io(url, { forceNew: true, transports: ['websocket'], reconnection: false });
    this.state = null;
    this.events = [];
    this.token = null;
    this.waiters = [];
    this.socket.on('room:state', (s) => {
      this.state = s;
      this.waiters = this.waiters.filter((w) => !w.check());
    });
    for (const ev of ['room:kicked', 'room:replaced']) this.socket.on(ev, () => this.events.push(ev));
    open.push(this);
  }
  connected() {
    return this.socket.connected ? Promise.resolve() : new Promise((r) => this.socket.once('connect', r));
  }
  emit(ev, data) {
    return new Promise((resolve) => this.socket.emit(ev, data, resolve));
  }
  async create(name, password) {
    await this.connected();
    const res = await this.emit('room:create', { name, password });
    assert.ok(res.ok, res.error);
    this.token = res.token;
    this.code = res.code;
    await this.waitFor((s) => !!s);
    return res.code;
  }
  async join(code, name, password, token) {
    await this.connected();
    const res = await this.emit('room:join', { code, name, password, token });
    if (res.ok) {
      this.token = res.token;
      this.code = res.code;
      await this.waitFor((s) => !!s);
    }
    return res;
  }
  act(type, payload) {
    return this.emit('game:action', { type, payload });
  }
  waitFor(pred, ms = 3000) {
    return new Promise((resolve, reject) => {
      const check = () => {
        if (this.state && pred(this.state)) {
          resolve(this.state);
          return true;
        }
        return false;
      };
      if (check()) return;
      const w = { check };
      this.waiters.push(w);
      setTimeout(() => {
        if (this.waiters.includes(w)) {
          this.waiters = this.waiters.filter((x) => x !== w);
          reject(new Error(`[${this.label}] timeout, état: ${this.state && this.state.game.phase}`));
        }
      }, ms);
    });
  }
  get id() { return this.state.me.id; }
  get g() { return this.state.game; }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function makeRoom(names, { password, config } = {}) {
  const clients = names.map((n) => new Client(n));
  const code = await clients[0].create(names[0], password);
  for (let i = 1; i < clients.length; i++) {
    const res = await clients[i].join(code, names[i], password);
    assert.ok(res.ok, res.error);
  }
  if (config) assert.equal((await clients[0].act('config', config)).ok, true);
  await clients[0].waitFor((s) => s.players.length === names.length);
  return { clients, code };
}

async function startGame(clients) {
  const res = await clients[0].act('start');
  assert.ok(res.ok, res.error);
  await Promise.all(clients.map((c) => c.waitFor((s) => s.game.phase === 'clues')));
}

/** Déduit les rôles à partir de ce que chaque client voit (comme le feraient les joueurs). */
function inferRoles(clients) {
  const roles = {};
  const wordCount = {};
  for (const c of clients) if (!c.g.me.isWhite) wordCount[c.g.me.word] = (wordCount[c.g.me.word] || 0) + 1;
  const civilWord = Object.entries(wordCount).sort((a, b) => b[1] - a[1])[0][0];
  for (const c of clients) {
    roles[c.id] = c.g.me.isWhite ? 'mrwhite' : c.g.me.word === civilWord ? 'civil' : 'undercover';
  }
  return { roles, civilWord };
}

const aliveClients = (clients) => clients.filter((c) => c.g.players.find((p) => p.id === c.id).alive);

/** Joue le tour de parole : alterne indice tapé / « à l'oral ». */
async function playClues(clients) {
  let i = 0;
  while (clients[0].g.phase === 'clues') {
    const cur = clients[0].g.turn.id;
    const c = clients.find((x) => x.id === cur);
    const res = i % 2 === 0 ? await c.act('clue', { text: `  indice ${i}  ` }) : await c.act('next');
    assert.ok(res.ok, res.error);
    i++;
    await sleep(5);
    await Promise.all(clients.map((x) => x.waitFor((s) => s.game.phase !== 'clues' || s.game.turn.id !== cur)));
  }
  await Promise.all(clients.map((x) => x.waitFor((s) => s.game.phase === 'vote')));
}

/** Tout le monde vote `targetId` (sauf lui-même qui vote pour quelqu'un d'autre). */
async function voteFor(clients, targetId, expectPhase = (p) => p === 'result' || p === 'whiteGuess' || p === 'end') {
  const alive = aliveClients(clients);
  for (const c of alive) {
    const t = c.id === targetId ? alive.find((x) => x.id !== targetId).id : targetId;
    const res = await c.act('vote', { target: t });
    assert.ok(res.ok, res.error);
  }
  await Promise.all(clients.map((c) => c.waitFor((s) => expectPhase(s.game.phase))));
}

// ---------------------------------------------------------------------------
test('création, mot de passe, pseudos et lien /api/room', async () => {
  const host = new Client('host');
  const code = await host.create('Alisaie', 'secret');
  assert.match(code, /^[A-HJ-KM-NP-Z]{4}$/);

  const info = await (await fetch(`${url}/api/room/${code.toLowerCase()}`)).json();
  assert.deepEqual({ exists: info.exists, hasPassword: info.hasPassword }, { exists: true, hasPassword: true });
  assert.equal((await (await fetch(`${url}/api/room/ZZZZ`)).json()).exists, false);

  const p = new Client('p');
  let res = await p.join(code, 'Thancred');
  assert.equal(res.ok, false);
  assert.equal(res.needsPassword, true);
  res = await p.join(code, 'Thancred', 'mauvais');
  assert.equal(res.ok, false);
  res = await p.join(code, 'alisaie', 'secret');
  assert.equal(res.ok, false, 'pseudo déjà pris (insensible à la casse)');
  res = await p.join(code, 'Thancred', 'secret');
  assert.ok(res.ok);
  assert.equal(p.state.me.isHost, false);
  assert.equal(host.state ? true : false, true);
  await host.waitFor((s) => s.players.length === 2);

  assert.equal((await p.join('QQQQ', 'X')).ok, false);
  const open1 = new Client('open');
  const c2 = await open1.create('Libre');
  const q = new Client('q');
  assert.ok((await q.join(c2, 'Invité')).ok, 'room sans mot de passe : accès direct');
});

test('seul l\'hôte configure/lance ; limites du nombre d\'imposteurs', async () => {
  const { clients } = await makeRoom(['A', 'B']);
  assert.equal((await clients[1].act('config', { undercovers: 2 })).ok, false);
  assert.equal((await clients[0].act('start')).ok, false, 'moins de 3 joueurs');
  const c = new Client('C');
  await c.join(clients[0].code, 'C');
  assert.equal((await clients[1].act('start')).ok, false, 'non-hôte');
  await clients[0].act('config', { undercovers: 2 });
  assert.equal((await clients[0].act('start')).ok, false, '2 imposteurs sur 3 joueurs : refusé');
  await clients[0].act('config', { undercovers: 1, mrwhite: true });
  assert.equal((await clients[0].act('start')).ok, false, 'Undercover + Mr. White sur 3 : refusé');
  await clients[0].act('config', { undercovers: 0, mrwhite: true });
  assert.ok((await clients[0].act('start')).ok, 'Mr. White seul sur 3 joueurs : ok');
});

test('partie complète à 5 joueurs (1 Undercover + Mr. White) : victoire des Civils', async () => {
  const { clients } = await makeRoom(['Aa', 'Bb', 'Cc', 'Dd', 'Ee'], { password: 'pw', config: { undercovers: 1, mrwhite: true } });
  await startGame(clients);
  const { roles, civilWord } = inferRoles(clients);
  const count = (r) => Object.values(roles).filter((x) => x === r).length;
  assert.deepEqual([count('civil'), count('undercover'), count('mrwhite')], [3, 1, 1]);

  // aucune fuite des rôles avant élimination
  for (const c of clients) {
    assert.ok(c.g.players.every((p) => p.role === null), 'rôles cachés');
    assert.equal(c.g.me.isWhite ? c.g.me.word : 'x', c.g.me.isWhite ? null : 'x');
    assert.equal(JSON.stringify(c.state).includes(civilWord) && c.g.me.isWhite, false, 'Mr. White ne voit jamais le mot');
  }
  assert.equal(clients.find((c) => roles[c.id] === 'mrwhite').g.order[0] !== undefined, true);
  assert.notEqual(roles[clients[0].g.order[0]], 'mrwhite', 'Mr. White ne parle pas en premier');

  // un joueur ne peut pas écrire son propre mot, ni parler hors de son tour
  const cur = clients.find((c) => c.id === clients[0].g.turn.id);
  const other = clients.find((c) => c !== cur);
  assert.equal((await other.act('clue', { text: 'coucou' })).ok, false);
  if (cur.g.me.word) assert.equal((await cur.act('clue', { text: cur.g.me.word.toUpperCase() })).ok, false);
  assert.equal((await cur.act('clue', { text: '   ' })).ok, false);

  await playClues(clients);
  const clues = clients[0].g.clues;
  assert.equal(clues.length, 5);
  assert.ok(clues.some((c) => c.text === 'indice 0') && clues.some((c) => c.text === null), 'indices tapés trimés + passages à l\'oral');
  assert.ok(clients[0].g.me.isPlayer);

  // vote : on ne peut pas voter pour soi
  assert.equal((await clients[0].act('vote', { target: clients[0].id })).ok, false);

  // manche 1 : élimination de l'Undercover
  const uc = clients.find((c) => roles[c.id] === 'undercover');
  await voteFor(clients, uc.id);
  assert.equal(clients[0].g.phase, 'result');
  assert.equal(clients[0].g.result.role, 'undercover');
  assert.equal(clients[0].g.result.next, 'round');
  assert.equal(clients[0].g.players.find((p) => p.id === uc.id).role, 'undercover');
  assert.equal((await clients[1].act('continue')).ok, false, 'seul l\'hôte continue');
  assert.ok((await clients[0].act('continue')).ok);
  await Promise.all(clients.map((c) => c.waitFor((s) => s.game.phase === 'clues' && s.game.round === 2)));
  assert.equal(clients[0].g.order.length, 4);

  // manche 2 : Mr. White éliminé -> devinette ratée -> victoire des Civils
  await playClues(clients);
  const mw = clients.find((c) => roles[c.id] === 'mrwhite');
  await voteFor(clients, mw.id);
  assert.equal(clients[0].g.phase, 'whiteGuess');
  assert.equal(mw.g.result.canGuess, true);
  assert.equal(clients[0].g.result.canGuess, false);
  const notWhite = clients.find((c) => c !== mw);
  assert.equal((await notWhite.act('guess', { text: civilWord })).ok, false, 'seul Mr. White devine');
  assert.ok((await mw.act('guess', { text: 'Mauvaise réponse' })).ok);
  await Promise.all(clients.map((c) => c.waitFor((s) => s.game.phase === 'result')));
  assert.equal(clients[0].g.result.guess.correct, false);
  assert.equal(clients[0].g.result.next, 'end');
  assert.ok((await clients[0].act('continue')).ok);
  await Promise.all(clients.map((c) => c.waitFor((s) => s.game.phase === 'end')));
  assert.equal(clients[0].g.end.winner.side, 'civilians');
  assert.equal(clients[0].g.end.civilWord, civilWord);
  assert.equal(clients[0].g.end.roles.length, 5);

  // Rejouer : la room est conservée, nouvelle paire de mots
  assert.equal((await clients[2].act('replay')).ok, false);
  assert.ok((await clients[0].act('replay')).ok);
  await Promise.all(clients.map((c) => c.waitFor((s) => s.game.phase === 'clues' && s.game.round === 1)));
  assert.equal(clients[0].g.config.mrwhite, true);
  assert.equal(clients[0].g.clues.length, 0);
});

test('victoire des imposteurs par supériorité numérique (4 joueurs, 1 Undercover)', async () => {
  const { clients } = await makeRoom(['W', 'X', 'Y', 'Z']);
  await startGame(clients);
  const { roles } = inferRoles(clients);
  assert.equal(Object.values(roles).filter((r) => r === 'undercover').length, 1);
  assert.equal(Object.values(roles).filter((r) => r === 'civil').length, 3);

  await playClues(clients);
  let civ = clients.find((c) => roles[c.id] === 'civil');
  await voteFor(clients, civ.id);
  assert.equal(clients[0].g.result.role, 'civil');
  assert.equal(clients[0].g.result.next, 'round');
  await clients[0].act('continue');
  await Promise.all(clients.map((c) => c.waitFor((s) => s.game.phase === 'clues' && s.game.round === 2)));
  // l'éliminé peut regarder mais plus voter
  const dead = clients.find((c) => c.id === civ.id);
  assert.equal(dead.g.me.alive, false);
  assert.equal((await dead.act('vote', { target: clients[0].id })).ok, false);
  await playClues(clients);
  civ = aliveClients(clients).find((c) => roles[c.id] === 'civil');
  await voteFor(clients, civ.id);
  assert.equal(clients[0].g.result.next, 'end');
  await clients[0].act('continue');
  await Promise.all(clients.map((c) => c.waitFor((s) => s.game.phase === 'end')));
  assert.deepEqual(clients[0].g.end.winner, { side: 'impostors', reason: 'majority' });
  // retour au salon
  assert.ok((await clients[0].act('lobby')).ok);
  await Promise.all(clients.map((c) => c.waitFor((s) => s.game.phase === 'lobby')));
});

test('Mr. White devine le bon mot (accents/casse/article ignorés) : imposteurs gagnent', async () => {
  const { clients } = await makeRoom(['M1', 'M2', 'M3', 'M4', 'M5'], { config: { undercovers: 1, mrwhite: true } });
  await startGame(clients);
  const { roles, civilWord } = inferRoles(clients);
  await playClues(clients);
  const mw = clients.find((c) => roles[c.id] === 'mrwhite');
  await voteFor(clients, mw.id);
  await mw.act('guess', { text: `  ${civilWord.toUpperCase()} ` });
  await Promise.all(clients.map((c) => c.waitFor((s) => s.game.phase === 'result')));
  assert.equal(clients[0].g.result.guess.correct, true);
  await clients[0].act('continue');
  await Promise.all(clients.map((c) => c.waitFor((s) => s.game.phase === 'end')));
  assert.deepEqual(clients[0].g.end.winner, { side: 'impostors', reason: 'guess' });
});

test('égalité : revote entre ex æquo puis tirage au sort', async () => {
  const { clients } = await makeRoom(['T1', 'T2', 'T3', 'T4']);
  await startGame(clients);
  await playClues(clients);
  const [A, B, C, D] = clients;
  const cast = async (list) => { for (const [c, t] of list) assert.ok((await c.act('vote', { target: t.id })).ok); };
  await cast([[A, B], [B, A], [C, A], [D, B]]);
  await Promise.all(clients.map((c) => c.waitFor((s) => s.game.phase === 'vote' && s.game.vote.attempt === 1)));
  assert.deepEqual([...A.g.vote.candidates].sort(), [A.id, B.id].sort());
  assert.ok(A.g.vote.tie);
  assert.equal((await C.act('vote', { target: D.id })).ok, false, 'hors candidats');
  await cast([[A, B], [B, A], [C, A], [D, B]]);
  await Promise.all(clients.map((c) => c.waitFor((s) => s.game.phase === 'result' || s.game.phase === 'whiteGuess')));
  assert.equal(A.g.result.random, true);
  assert.ok([A.id, B.id].includes(A.g.result.id));
});

test('déconnexion/reconnexion avec jeton, transfert d\'hôte, saut de tour auto, spectateur', async () => {
  const { clients, code } = await makeRoom(['H', 'P1', 'P2', 'P3']);
  const [H, P1, P2, P3] = clients;
  await startGame(clients);
  const hostId = H.id;

  // l'hôte coupe : après le délai, un autre joueur devient hôte
  H.socket.disconnect();
  await P1.waitFor((s) => s.hostId !== hostId && s.players.find((p) => p.id === hostId).connected === false, 2000);
  assert.ok(P1.state.hostId);

  // reconnexion de l'ancien hôte avec son jeton : même identité, mais plus hôte
  const H2 = new Client('H2');
  const res = await H2.join(code, 'peu importe', undefined, H.token);
  assert.ok(res.ok && res.rejoined);
  assert.equal(H2.id, hostId);
  assert.equal(H2.state.me.isHost, false);
  assert.ok(H2.g.me.word !== undefined && H2.g.phase === 'clues', 'retrouve sa partie et son mot');
  assert.equal(H2.g.me.word, H.g.me.word);

  // un joueur déconnecté qui devait parler est sauté automatiquement
  const clients2 = [H2, P1, P2, P3];
  const speaker = clients2.find((c) => c.id === H2.g.turn.id);
  const watcher = clients2.find((c) => c !== speaker);
  speaker.socket.disconnect();
  await watcher.waitFor((s) => s.game.phase !== 'clues' || s.game.turn.id !== speaker.id, 3000);
  assert.ok(watcher.g.clues.some((c) => c.id === speaker.id && c.text === null), 'tour sauté');

  // un nouveau venu en cours de partie est spectateur
  const late = new Client('late');
  assert.ok((await late.join(code, 'Retardataire')).ok);
  assert.equal(late.g.me.isPlayer, false);
  assert.equal(late.g.me.word, null);
  assert.equal((await late.act('vote', { target: watcher.id })).ok, false);
});

test('départ volontaire en pleine partie : le jeu continue / se termine correctement', async () => {
  const { clients } = await makeRoom(['L1', 'L2', 'L3', 'L4']);
  await startGame(clients);
  const { roles } = inferRoles(clients);
  // fait partir 2 civils : il reste 1 civil + 1 undercover -> imposteurs gagnent
  const civils = clients.filter((c) => roles[c.id] === 'civil');
  const stay = clients.filter((c) => !civils.slice(0, 2).includes(c));
  for (const c of civils.slice(0, 2)) await c.emit('room:leave', {});
  await Promise.all(stay.map((c) => c.waitFor((s) => s.game.phase === 'end')));
  assert.equal(stay[0].g.end.winner.side, 'impostors');
  assert.equal(stay[0].state.players.length, 2);
});

test('expulsion et départ de l\'hôte en salon', async () => {
  const { clients } = await makeRoom(['K1', 'K2', 'K3']);
  const [K1, K2, K3] = clients;
  assert.equal((await K2.emit('room:kick', { id: K3.id })).ok, false);
  assert.ok((await K1.emit('room:kick', { id: K3.id })).ok);
  await K3.waitFor(() => true).catch(() => {});
  assert.ok(K3.events.includes('room:kicked'));
  await K1.waitFor((s) => s.players.length === 2);
  await K1.emit('room:leave', {});
  await K2.waitFor((s) => s.players.length === 1 && s.me.isHost);
  assert.equal(K2.state.me.isHost, true);
});

test('pages statiques servies', async () => {
  for (const [p, type] of [['/', 'text/html'], ['/room/ABCD', 'text/html'], ['/css/style.css', 'text/css'], ['/js/main.js', 'javascript'], ['/healthz', 'json']]) {
    const r = await fetch(url + p);
    assert.equal(r.status, 200, p);
    assert.ok((r.headers.get('content-type') || '').includes(type), p);
  }
  assert.equal((await fetch(url + '/inconnu')).status, 404);
});

test('liste de mots : ≥ 60 paires valides, sans doublon', () => {
  const words = require('../data/undercover-words.json');
  assert.ok(words.length >= 60, `${words.length} paires`);
  const seen = new Set();
  for (const w of words) {
    assert.ok(w.a && w.b && w.a !== w.b, JSON.stringify(w));
    const k = [w.a, w.b].sort().join('|');
    assert.ok(!seen.has(k), 'doublon ' + k);
    seen.add(k);
  }
});
