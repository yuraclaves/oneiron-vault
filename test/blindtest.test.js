'use strict';
/**
 * Blind test : données des musiques, règles de points, parties complètes (vrais clients socket.io).
 * Les durées sont réduites (btTimeScale, btRevealMs…) pour que les parties tiennent en quelques secondes.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { io } = require('socket.io-client');
const { start } = require('../server');
const { MemoryStore } = require('../server/store');
const { blindtestAwards } = require('../server/scoring');
const DATA = require('../data/blindtest-tracks.json');
const SCORING = require('../data/scoring.json');

let ctx;
let url;
const open = [];

test.before(async () => {
  ctx = await start(0, {
    hostGraceMs: 150, lobbyGraceMs: 600, botDelayMs: [10, 40],
    btLoadTimeoutMs: 400, btLeadMs: 20, btRevealMs: 250, btTimeScale: 0.05,
    store: new MemoryStore(), sessionSecret: 'test-secret', secureCookies: false,
    limits: { loginMax: 1000, ipMax: 1000, signupMax: 1000 },
  });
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
    this.waiters = [];
    this.socket.on('room:state', (s) => {
      this.state = s;
      this.waiters = this.waiters.filter((w) => !w.check());
    });
    open.push(this);
  }
  connected() { return this.socket.connected ? Promise.resolve() : new Promise((r) => this.socket.once('connect', r)); }
  emit(ev, data) { return new Promise((resolve) => this.socket.emit(ev, data, resolve)); }
  async create(name, opts = {}) {
    await this.connected();
    const res = await this.emit('room:create', { name, ...opts });
    assert.ok(res.ok, res.error);
    this.code = res.code;
    await this.waitFor((s) => !!s);
    return res.code;
  }
  async join(code, name) {
    await this.connected();
    const res = await this.emit('room:join', { code, name });
    assert.ok(res.ok, res.error);
    await this.waitFor((s) => !!s && s.code === code);
    return res;
  }
  act(type, payload) { return this.emit('game:action', { type, payload }); }
  waitFor(pred, ms = 4000) {
    return new Promise((resolve, reject) => {
      const check = () => {
        if (this.state && pred(this.state)) { resolve(this.state); return true; }
        return false;
      };
      if (check()) return;
      const w = { check };
      this.waiters.push(w);
      setTimeout(() => {
        if (this.waiters.includes(w)) {
          this.waiters = this.waiters.filter((x) => x !== w);
          reject(new Error(`[${this.label}] timeout, phase: ${this.state && this.state.game.phase}`));
        }
      }, ms);
    });
  }
  get g() { return this.state.game; }
}

const room = (code) => ctx.manager.getRoom(code);
const phase = (p, round) => (s) => s.game.phase === p && (round == null || (s.game.song && s.game.song.round === round));

// ------------------------------------------------------------------ données
test('données : 6 extensions, ids uniques, vidéos YouTube valides', () => {
  const ids = DATA.expansions.map((e) => e.id);
  assert.deepEqual(ids, ['arr', 'hw', 'sb', 'shb', 'ew', 'dt']);
  const seen = new Set();
  const seenYt = new Set();
  for (const t of DATA.tracks) {
    assert.ok(ids.includes(t.exp), t.id);
    assert.match(t.yt, /^[A-Za-z0-9_-]{11}$/, t.id);
    assert.ok(t.title && t.context, t.id);
    assert.ok(t.duration > 30, t.id);
    assert.ok(!seen.has(t.id), `id en double ${t.id}`);
    assert.ok(!seenYt.has(t.yt), `vidéo en double ${t.yt}`);
    seen.add(t.id); seenYt.add(t.yt);
  }
  for (const e of ids) {
    const n = DATA.tracks.filter((t) => t.exp === e).length;
    assert.ok(n >= 15 && n <= 25, `${e}: ${n}`);
  }
});

test('règles : +3 au meilleur score, comptes seulement, 2 humains et 10 musiques minimum', () => {
  assert.deepEqual(SCORING.blindtest, { minHumans: 2, minSongs: 10, win: 3 });
  const ps = [
    { userId: 'a', score: 7 }, { userId: null, score: 7 }, { userId: 'b', score: 3 }, { bot: true, score: 2 },
  ];
  assert.deepEqual(blindtestAwards(ps, 10), [{ userId: 'a', points: 3, score: 7 }]);
  assert.deepEqual(blindtestAwards(ps, 9), [], 'trop peu de musiques');
  assert.deepEqual(blindtestAwards([...ps, { bot: true, score: 9 }], 10), [], 'un bot a gagné : personne ne marque');
  assert.deepEqual(blindtestAwards([{ userId: 'a', score: 5 }, { bot: true, score: 1 }], 15), [], 'un seul humain');
  assert.deepEqual(blindtestAwards([{ userId: 'a', score: 0 }, { userId: 'b', score: 0 }], 15), [], 'personne n\'a marqué');
  const tie = blindtestAwards([{ userId: 'a', score: 4 }, { userId: 'b', score: 4 }], 10);
  assert.equal(tie.length, 2, 'égalité : les deux gagnent');
});

test('API /api/blindtest/tracks : la liste publique ne contient pas les vidéos', async () => {
  const res = await fetch(`${url}/api/blindtest/tracks`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.tracks.length, DATA.tracks.length);
  for (const t of body.tracks) assert.ok(!('yt' in t), 'pas d\'identifiant YouTube');
  assert.equal(body.expansions.length, 6);
});

// ------------------------------------------------------------------ salon
test('création : jeu et extensions choisis dès la room, réglages validés', async () => {
  const host = new Client('host');
  await host.create('Krile', { game: 'blindtest', exps: ['hw', 'dt', 'zz'] });
  assert.equal(host.state.gameId, 'blindtest');
  assert.deepEqual(host.g.config.exps, ['hw', 'dt']);
  assert.equal(host.g.poolSize, DATA.tracks.filter((t) => ['hw', 'dt'].includes(t.exp)).length);

  assert.equal((await host.act('config', { songs: 7 })).ok, false);
  assert.equal((await host.act('config', { guessSec: 12 })).ok, false);
  assert.equal((await host.act('config', { exp: 'xx' })).ok, false);
  assert.ok((await host.act('config', { songs: 10, guessSec: 15, sample: 'start' })).ok);
  assert.ok((await host.act('config', { exp: 'hw' })).ok); // retire HW
  await host.waitFor((s) => s.game.config.exps.length === 1);
  assert.equal((await host.act('config', { exp: 'dt' })).ok, false, 'au moins une extension');
  assert.ok((await host.act('config', { exp: 'arr' })).ok);
  const s = await host.waitFor((st) => st.game.config.exps.length === 2);
  assert.deepEqual(s.game.config.exps, ['arr', 'dt'], 'ordre des extensions conservé');
  assert.equal(s.game.config.songs, 10);

  const guest = new Client('guest');
  await guest.join(host.code, 'Tataru');
  assert.equal((await guest.act('config', { songs: 5 })).ok, false, 'seul l\'hôte règle');
  assert.equal((await guest.act('start')).ok, false);
});

test('partie : chargement synchronisé, bonne réponse +1, passer, fin et classement', async () => {
  const a = new Client('a');
  const b = new Client('b');
  const code = await a.create('Alisaie', { game: 'blindtest', exps: ['ew'] });
  await b.join(code, 'Alphinaud');
  assert.ok((await a.emit('room:addBot', {})).ok);
  assert.ok((await a.act('config', { songs: 5, guessSec: 30 })).ok);
  assert.ok((await a.act('start')).ok);

  // chargement : on attend que tous les humains aient chargé la vidéo
  let s = await a.waitFor(phase('loading', 1));
  assert.match(s.game.song.yt, /^[A-Za-z0-9_-]{11}$/);
  assert.equal(s.game.song.track, null, 'titre caché pendant le chargement');
  await a.act('ready', { round: 1 });
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(room(code).game.phase, 'loading', 'attend le 2e joueur');
  await b.act('ready', { round: 1 });
  s = await a.waitFor(phase('guess', 1));
  assert.ok(s.game.song.startsAt && s.game.song.endsAt > s.game.song.startsAt);
  assert.equal(s.game.song.track, null, 'titre caché pendant l\'écoute');

  // a répond juste (par le texte, sans tenir compte des accents/majuscules), b se trompe
  const st = room(code).game;
  const right = DATA.tracks.find((t) => t.id === st.cur.trackId);
  const wrong = DATA.tracks.find((t) => t.id !== right.id);
  assert.equal((await a.act('answer', { text: 'nope nope' })).ok, false);
  assert.ok((await a.act('answer', { text: right.title.toUpperCase() })).ok);
  assert.ok((await b.act('answer', { track: wrong.id })).ok);
  // les deux humains passent → révélation immédiate (le bot passe toujours)
  await a.act('skip');
  await b.act('skip');
  s = await a.waitFor(phase('reveal', 1));
  assert.equal(s.game.song.track.id, right.id);
  const pa = s.game.players.find((p) => p.name === 'Alisaie');
  const pb = s.game.players.find((p) => p.name === 'Alphinaud');
  assert.equal(pa.correct, true);
  assert.equal(pa.score, 1);
  assert.equal(pb.correct, false);
  assert.equal(pb.answer, wrong.title);
  assert.equal((await a.act('answer', { track: right.id })).ok, false, 'trop tard');

  // les manches suivantes : personne ne répond, délais réduits
  for (let r = 2; r <= 5; r++) {
    await a.waitFor(phase('loading', r));
    await a.act('ready', { round: r });
    await b.act('ready', { round: r });
  }
  s = await a.waitFor(phase('end'), 6000);
  assert.equal(s.game.end.played, 5);
  assert.equal(s.game.end.songs.length, 5);
  assert.ok(s.game.end.songs.every((x) => x.exp === 'ew' && x.yt));
  const top = s.game.end.ranking[0];
  assert.ok(top.score >= 1);
  assert.equal(s.game.end.ranking.find((r) => r.id === pa.id).score, 1);

  // rejouer : retour en écoute avec les scores remis à zéro
  assert.equal((await b.act('replay')).ok, false);
  assert.ok((await a.act('replay')).ok);
  s = await a.waitFor(phase('loading', 1));
  assert.ok(s.game.players.every((p) => p.score === 0));
  assert.ok((await a.act('stop')).ok);
  await a.waitFor(phase('end'));
});

test('vidéo illisible chez tout le monde : la musique est remplacée, puis arrêt après 3 échecs', async () => {
  const a = new Client('solo');
  const code = await a.create('Urianger', { game: 'blindtest' });
  assert.ok((await a.act('config', { songs: 5 })).ok);
  assert.ok((await a.act('start')).ok);
  let s = await a.waitFor(phase('loading', 1));
  const first = s.game.song.yt;
  await a.act('loadFail', { round: 1 });
  s = await a.waitFor((x) => phase('loading', 1)(x) && x.game.song.yt !== first);
  assert.match(s.game.notice, /ne se lance pas/);
  assert.equal(room(code).game.playlist.length, 5);
  // un succès remet le compteur d'échecs à zéro
  await a.act('ready', { round: 1 });
  s = await a.waitFor(phase('guess', 1));
  assert.equal(s.game.notice, null);
  await a.act('skip');
  await a.waitFor(phase('loading', 2));
  for (let i = 0; i < 3; i++) {
    const yt = a.g.song.yt;
    await a.act('loadFail', { round: 2 });
    if (i < 2) await a.waitFor((x) => x.game.song && x.game.song.yt !== yt);
  }
  s = await a.waitFor(phase('end'));
  assert.match(s.game.notice, /YouTube ne répond pas/);
});

test('sans réponse du lecteur, la partie démarre quand même après le délai de chargement', async () => {
  const a = new Client('lent');
  const b = new Client('rapide');
  const code = await a.create('Lyse', { game: 'blindtest' });
  await b.join(code, 'Pipin');
  assert.ok((await a.act('config', { songs: 5 })).ok);
  assert.ok((await a.act('start')).ok);
  await b.waitFor(phase('loading', 1));
  await b.act('ready', { round: 1 });
  const s = await a.waitFor(phase('guess', 1), 2000); // a ne répond jamais "ready"
  assert.ok(s.game.song.endsAt);
  // un spectateur (arrivé en cours) ne peut pas répondre
  const c = new Client('spect');
  await c.join(code, 'Raubahn');
  await c.waitFor((x) => x.game.players && !!x.game.me);
  assert.equal(c.g.me.isPlayer, false);
  const t = room(code).game.cur.trackId;
  assert.equal((await c.act('answer', { track: t })).ok, false);
  await a.act('stop');
});

test('bots : ils répondent pendant l\'écoute avec un vrai titre ou rien', async () => {
  const a = new Client('botfan');
  const code = await a.create('Estinien', { game: 'blindtest', exps: ['sb'] });
  for (let i = 0; i < 3; i++) assert.ok((await a.emit('room:addBot', {})).ok);
  assert.ok((await a.act('config', { songs: 5, guessSec: 10 })).ok);
  assert.ok((await a.act('start')).ok);
  await a.waitFor(phase('loading', 1));
  await a.act('ready', { round: 1 });
  const s = await a.waitFor(phase('reveal', 1), 3000);
  const titles = new Set(DATA.tracks.map((t) => t.title));
  for (const p of s.game.players.filter((x) => x.bot)) {
    if (p.answer) assert.ok(titles.has(p.answer));
    assert.equal(p.score, p.correct ? 1 : 0);
  }
  assert.ok(room(code).game.participants.length === 4);
  await a.act('stop');
});
