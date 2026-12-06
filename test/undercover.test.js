'use strict';
/**
 * Tests d'intégration : serveur réel (stockage des comptes en mémoire) + vrais clients socket.io
 * qui jouent des parties complètes (indices en N tours, vote par clic, bots, comptes).
 * Lancer :  npm test
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { io } = require('socket.io-client');
const { start } = require('../server');
const { MemoryStore } = require('../server/store');

let ctx;
let url;
const open = [];

test.before(async () => {
  ctx = await start(0, {
    hostGraceMs: 150, turnGraceMs: 250, lobbyGraceMs: 600, botDelayMs: [10, 40],
    store: new MemoryStore(), sessionSecret: 'test-secret', secureCookies: false,
    limits: { loginMax: 3, ipMax: 1000, signupMax: 1000 },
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
  constructor(label, cookie) {
    this.label = label;
    this.socket = io(url, { forceNew: true, transports: ['websocket'], reconnection: false, extraHeaders: cookie ? { cookie } : undefined });
    this.state = null;
    this.events = [];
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
  async create(name, opts = {}) {
    await this.connected();
    const res = await this.emit('room:create', { name, ...opts });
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
      await this.waitFor((s) => !!s && s.code === code);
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
          reject(new Error(`[${this.label}] timeout, phase: ${this.state && this.state.game.phase}`));
        }
      }, ms);
    });
  }
  get id() { return this.state.me.id; }
  get g() { return this.state.game; }
}

async function makeRoom(names, opts = {}) {
  const [host, ...rest] = names.map((n) => new Client(n));
  const code = await host.create(names[0], opts);
  for (let i = 0; i < rest.length; i++) {
    const r = await rest[i].join(code, names[i + 1], opts.password);
    assert.ok(r.ok, r.error);
  }
  await host.waitFor((s) => s.players.length === names.length);
  return { code, clients: [host, ...rest], host };
}

const serverRoom = (code) => ctx.manager.getRoom(code);
const roleOf = (code, id) => serverRoom(code).game.roles[id].role;

/** Joue tous les tours d'indices de la manche (les humains écrivent, les bots jouent seuls). */
async function playClues(clients, host) {
  const byId = new Map(clients.map((c) => [c.id, c]));
  let n = 0;
  while (host.g.phase === 'clues') {
    const before = host.g.clues.length;
    const cur = byId.get(host.g.turn.id);
    if (cur) {
      const r = await cur.act('clue', { text: `indice ${++n}` });
      assert.ok(r.ok, r.error);
    }
    await host.waitFor((s) => s.game.phase !== 'clues' || s.game.clues.length > before);
  }
}

// ---------------------------------------------------------------------------------------------
test('création, mot de passe, pseudos, nombre de tours choisi à la création', async () => {
  const a = new Client('A');
  const code = await a.create('Alphinaud', { password: 'kupo', tours: 3 });
  assert.equal(a.g.config.tours, 3);
  assert.equal('mrwhite' in a.g.config, false);
  const info = await (await fetch(`${url}/api/room/${code}`)).json();
  assert.deepEqual([info.exists, info.hasPassword, info.players], [true, true, 1]);

  const b = new Client('B');
  assert.equal((await b.join(code, 'Alisaie')).needsPassword, true);
  assert.match((await b.join(code, 'Alisaie', 'nope')).error, /incorrect/);
  assert.match((await b.join(code, 'alphinaud', 'kupo')).error, /déjà pris/);
  assert.ok((await b.join(code, 'Alisaie', 'kupo')).ok);

  const c = new Client('C');
  await c.create('Tataru', { tours: 7 });
  assert.equal(c.g.config.tours, 2, 'valeur invalide → 2 tours par défaut');
});

test('réglages : hôte seulement, 2 ou 3 tours, Undercover ≥ 1', async () => {
  const { host, clients } = await makeRoom(['H', 'P2', 'P3', 'P4', 'P5']);
  assert.match((await clients[1].act('config', { tours: 3 })).error, /hôte/);
  assert.ok((await host.act('config', { tours: 3 })).ok);
  await host.waitFor((s) => s.game.config.tours === 3);
  assert.match((await host.act('config', { tours: 4 })).error, /2 ou 3/);
  await host.act('config', { undercovers: 0 });
  await host.waitFor(() => true);
  assert.equal(host.g.config.undercovers, 1, 'au moins un Undercover');
  await host.act('config', { undercovers: 2 });
  await host.waitFor((s) => s.game.config.undercovers === 2);
  assert.equal(host.g.problem, null);
  await host.act('config', { undercovers: 3 });
  await host.waitFor((s) => s.game.config.undercovers === 3);
  assert.match(host.g.problem, /Trop d'Undercover/);
});

test('partie complète : indices J1→J2→J3→J4 puis retour à J1 sur N tours, vote par clic, manches suivantes', async () => {
  const { code, host, clients } = await makeRoom(['Haurchefant', 'Ysayle', 'Estinien', 'Aymeric'], { tours: 2 });
  assert.ok((await host.act('start')).ok);
  await Promise.all(clients.map((c) => c.waitFor((s) => s.game.phase === 'clues')));

  // pas de fuite : chacun voit son mot, aucun rôle des vivants
  for (const c of clients) {
    assert.ok(c.g.me.word);
    assert.ok(c.g.players.every((p) => p.role === null));
    assert.equal(JSON.stringify(c.g).includes('mrwhite'), false);
  }
  const order = host.g.order.slice();
  assert.equal(order.length, 4);
  const byId = new Map(clients.map((c) => [c.id, c]));

  // le mauvais joueur ne peut pas écrire ; le bouton « à l'oral » n'existe plus
  const notCur = clients.find((c) => c.id !== order[0]);
  assert.match((await notCur.act('clue', { text: 'tricheur' })).error, /pas ton tour/);
  assert.match((await byId.get(order[0]).act('next')).error, /inconnue/);
  // on ne peut pas écrire son propre mot
  const first = byId.get(order[0]);
  assert.match((await first.act('clue', { text: first.g.me.word })).error, /propre mot/);

  const seen = [];
  for (let t = 1; t <= 2; t++) {
    for (let i = 0; i < 4; i++) {
      await host.waitFor((s) => s.game.turn && s.game.turn.tour === t && s.game.turn.index === i);
      assert.equal(host.g.turn.id, order[i], `tour ${t}, joueur ${i + 1}`);
      const r = await byId.get(order[i]).act('clue', { text: `t${t}-j${i + 1}` });
      assert.ok(r.ok, r.error);
      seen.push(order[i]);
    }
  }
  assert.deepEqual(seen, [...order, ...order]);
  await Promise.all(clients.map((c) => c.waitFor((s) => s.game.phase === 'vote')));

  // tous les indices sont visibles par tous, avec leur tour
  for (const c of clients) {
    assert.equal(c.g.clues.length, 8);
    assert.deepEqual(c.g.clues.map((x) => x.tour), [1, 1, 1, 1, 2, 2, 2, 2]);
  }

  // vote : on peut changer d'avis tant que tout le monde n'a pas voté
  const u = clients.find((c) => roleOf(code, c.id) === 'undercover');
  const civils = clients.filter((c) => c !== u);
  assert.match((await civils[0].act('vote', { target: civils[0].id })).error, /toi-même/);
  await civils[0].act('vote', { target: civils[1].id });
  await host.waitFor((s) => s.game.vote.voted.length === 1);
  assert.ok((await civils[0].act('vote', { target: u.id })).ok, 'changement de vote');
  await civils[0].waitFor((s) => s.game.vote.myVote === u.id);
  await civils[1].act('vote', { target: u.id });
  await civils[2].act('vote', { target: u.id });
  await u.act('vote', { target: civils[0].id });
  await host.waitFor((s) => s.game.phase === 'result');
  assert.equal(host.g.result.id, u.id);
  assert.equal(host.g.result.role, 'undercover');
  assert.equal(host.g.result.next, 'end');
  await host.act('continue');
  await host.waitFor((s) => s.game.phase === 'end');
  assert.equal(host.g.end.winner.side, 'civilians');
  assert.ok(host.g.end.roles.every((r) => r.role === 'civil' || r.role === 'undercover'));
});

test('élimination d\'un civil : nouvelle manche de N tours avec les survivants', async () => {
  const { code, host, clients } = await makeRoom(['A1', 'A2', 'A3', 'A4', 'A5'], { tours: 3 });
  await host.act('start');
  await host.waitFor((s) => s.game.phase === 'clues');
  await playClues(clients, host);
  await host.waitFor((s) => s.game.phase === 'vote');
  assert.equal(host.g.clues.length, 15, '5 joueurs × 3 tours');
  const civils = clients.filter((c) => roleOf(code, c.id) === 'civil');
  const victim = civils[0];
  for (const c of clients) await c.act('vote', { target: c === victim ? civils[1].id : victim.id });
  await host.waitFor((s) => s.game.phase === 'result');
  assert.equal(host.g.result.id, victim.id);
  assert.equal(host.g.result.next, 'round');
  assert.match((await clients[1].act('continue')).error, /hôte/);
  await host.act('continue');
  await host.waitFor((s) => s.game.phase === 'clues' && s.game.round === 2);
  assert.equal(host.g.order.length, 4);
  assert.ok(!host.g.order.includes(victim.id));
  assert.deepEqual([host.g.turn.tour, host.g.turn.index], [1, 0]);
  assert.match((await victim.act('vote', { target: host.id })).error, /moment/);
  await playClues(clients, host);
  await host.waitFor((s) => s.game.phase === 'vote');
  assert.equal(host.g.clues.filter((c) => c.round === 2).length, 12);
  assert.equal(victim.g.vote.canVote, false);
});

test('égalité : second vote entre ex æquo', async () => {
  const { host, clients } = await makeRoom(['T1', 'T2', 'T3', 'T4']);
  await host.act('start');
  await host.waitFor((s) => s.game.phase === 'clues');
  await playClues(clients, host);
  await host.waitFor((s) => s.game.phase === 'vote');
  const [a, b, c, d] = clients;
  await a.act('vote', { target: b.id });
  await b.act('vote', { target: a.id });
  await c.act('vote', { target: a.id });
  await d.act('vote', { target: b.id });
  await host.waitFor((s) => s.game.vote && s.game.vote.attempt === 1);
  assert.deepEqual(new Set(host.g.vote.tie.candidates), new Set([a.id, b.id]));
  assert.match((await c.act('vote', { target: d.id })).error, /invalide/);
});

test('déconnexion : passage auto après délai ; l\'hôte ne peut passer qu\'un joueur déconnecté', async () => {
  const { host, clients } = await makeRoom(['D1', 'D2', 'D3', 'D4']);
  await host.act('start');
  await host.waitFor((s) => s.game.phase === 'clues');
  const byId = new Map(clients.map((c) => [c.id, c]));
  // avance jusqu'à un joueur qui n'est pas l'hôte
  while (host.g.turn.id === host.id) {
    await host.act('clue', { text: 'hôte' });
    await host.waitFor((s) => s.game.turn.id !== host.id);
  }
  const cur = byId.get(host.g.turn.id);
  assert.match((await host.act('skip')).error, /connecté/);
  assert.match((await clients.find((c) => c !== host && c !== cur).act('skip')).error, /hôte|connecté/);
  const n = host.g.clues.length;
  cur.socket.close();
  await host.waitFor((s) => s.game.clues.length > n, 2000);
  const skipped = host.g.clues[host.g.clues.length - 1];
  assert.equal(skipped.id, cur.id);
  assert.equal(skipped.text, null);
});

test('départ volontaire en pleine partie', async () => {
  const { host, clients } = await makeRoom(['L1', 'L2', 'L3', 'L4', 'L5']);
  await host.act('start');
  await host.waitFor((s) => s.game.phase === 'clues');
  const leaver = clients.find((c) => c.id === host.g.turn.id && c !== host) || clients[4];
  await leaver.emit('room:leave', {});
  await host.waitFor((s) => !s.players.some((p) => p.id === leaver.id));
  assert.ok(host.g.phase === 'end' || !host.g.order.includes(leaver.id));
});

test('expulsion et transfert d\'hôte', async () => {
  const { host, clients } = await makeRoom(['K1', 'K2', 'K3']);
  assert.match((await clients[1].emit('room:kick', { id: clients[2].id })).error, /hôte/);
  assert.ok((await host.emit('room:kick', { id: clients[2].id })).ok);
  await host.waitFor((s) => s.players.length === 2);
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(clients[2].events, ['room:kicked']);
  assert.ok((await host.emit('room:transferHost', { id: clients[1].id })).ok);
  await clients[1].waitFor((s) => s.me.isHost);
  host.socket.close();
  await clients[1].waitFor((s) => s.players.find((p) => p.id === s.me.id).isHost);
});

test('bots : une partie complète en solo (1 humain + 2 bots)', async () => {
  const solo = new Client('Solo');
  const code = await solo.create('Solo', { tours: 2 });
  assert.match(solo.g.problem, /au moins 3/);
  assert.ok((await solo.emit('room:addBot', {})).ok);
  assert.ok((await solo.emit('room:addBot', {})).ok);
  await solo.waitFor((s) => s.players.length === 3);
  const bots = solo.state.players.filter((p) => p.bot);
  assert.equal(bots.length, 2);
  assert.ok(bots.every((b) => b.connected && b.name && !b.account));
  assert.equal(solo.g.problem, null);
  assert.equal((await (await fetch(`${url}/api/room/${code}`)).json()).players, 1, 'les bots ne comptent pas comme humains');

  // un invité ne peut pas gérer les bots
  const guest = new Client('Guest');
  await guest.join(code, 'Invité');
  assert.match((await guest.emit('room:addBot', {})).error, /hôte/);
  assert.match((await guest.emit('room:removeBot', { id: bots[0].id })).error, /hôte/);
  await guest.emit('room:leave', {});
  await solo.waitFor((s) => s.players.length === 3);

  for (let game = 0; game < 1; game++) {
    assert.ok((await solo.act('start')).ok);
    await solo.waitFor((s) => s.game.phase === 'clues');
    const room = serverRoom(code);
    const st = room.game;
    let guard = 0;
    while (solo.g.phase !== 'end' && guard++ < 20) {
      if (solo.g.phase === 'clues') {
        await playClues([solo], solo);
      } else if (solo.g.phase === 'vote') {
        if (solo.g.vote.canVote && !solo.g.vote.myVote) {
          const target = solo.g.vote.candidates.find((id) => id !== solo.id);
          await solo.act('vote', { target });
        }
        await solo.waitFor((s) => s.game.phase !== 'vote' || (s.game.vote.attempt === 1 && !s.game.vote.myVote), 3000);
      } else if (solo.g.phase === 'result') {
        await solo.act('continue');
        await solo.waitFor((s) => s.game.phase !== 'result');
      }
    }
    assert.equal(solo.g.phase, 'end');
    // indices des bots : liés à leur mot secret (liste d'indices) ou génériques, jamais leur mot, sans doublon
    const { HINTS } = require('../server/games/undercover')._internals;
    const botClues = st.clues.filter((c) => room.isBot(c.id));
    assert.ok(botClues.length >= 2, 'les bots ont joué');
    const texts = new Set();
    for (const c of botClues) {
      assert.ok(c.text, 'un bot écrit toujours un indice');
      const word = st.roles[c.id].word;
      assert.notEqual(c.text.toLowerCase(), word.toLowerCase());
      assert.ok(!texts.has(c.text), 'pas de doublon');
      texts.add(c.text);
    }
    assert.ok(botClues.some((c) => (HINTS[st.roles[c.id].word] || []).includes(c.text)), 'indices tirés de la liste du mot');
  }

  await solo.act('lobby');
  await solo.waitFor((s) => s.game.phase === 'lobby');
  const botId = solo.state.players.find((p) => p.bot).id;
  assert.ok((await solo.emit('room:removeBot', { id: botId })).ok);
  await solo.waitFor((s) => s.players.length === 2);
  // quand le dernier humain part, la room disparaît (même s'il reste des bots)
  await solo.emit('room:leave', {});
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(serverRoom(code), undefined);
});

test('pages statiques et nouveau nom', async () => {
  for (const p of ['/', '/room/ABCD', '/css/style.css', '/js/main.js', '/js/util.js', '/healthz']) {
    const r = await fetch(url + p);
    assert.equal(r.status, 200, p);
  }
  const html = await (await fetch(url + '/')).text();
  assert.match(html, /<title>Oneiron Vault/);
  const js = await (await fetch(url + '/js/main.js')).text();
  assert.match(js, /Oneiron Vault/);
  assert.doesNotMatch(js, /Petits jeux entre potes, sans compte|Taverne/);
  assert.equal((await (await fetch(url + '/healthz')).json()).store, 'memory');
});

test('liste de mots et indices des bots', () => {
  const { WORDS, HINTS } = require('../server/games/undercover')._internals;
  assert.ok(WORDS.length >= 60);
  for (const p of WORDS) for (const w of [p.a, p.b]) assert.ok((HINTS[w] || []).length >= 2, `indices pour ${w}`);
});

// ------------------------------------------------------------------ comptes (stockage mémoire)
async function http(method, path, { body, cookie, raw, type } = {}) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  if (body !== undefined) headers['content-type'] = raw ? type || 'application/octet-stream' : 'application/json';
  const res = await fetch(url + path, { method, headers, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
  const setCookie = res.headers.get('set-cookie');
  let data = null;
  const ct = res.headers.get('content-type') || '';
  data = ct.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
  return { status: res.status, data, cookie: setCookie ? setCookie.split(';')[0] : null, headers: res.headers, setCookie };
}
// PNG 1×1 valide
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

test('comptes : inscription, connexion, limite d\'essais, avatar, profil, room avec avatar, suppression', async () => {
  let r = await http('POST', '/api/auth/signup', { body: { pseudo: 'Y\'shtola', password: 'abc' } });
  assert.equal(r.status, 400);
  r = await http('POST', '/api/auth/signup', { body: { pseudo: 'Y\'shtola', password: 'matoya123' } });
  assert.equal(r.status, 201);
  assert.ok(r.cookie && r.cookie.startsWith('ov_session='));
  assert.match(r.setCookie, /HttpOnly/i);
  assert.equal(r.data.user.pseudo, 'Y\'shtola');
  assert.equal('password_hash' in r.data.user, false);
  const stored = ctx.store.findByPseudo('y\'shtola');
  assert.match(stored.password_hash, /^\$2[aby]\$10\$/, 'hash bcrypt');
  const cookie = r.cookie;

  r = await http('POST', '/api/auth/signup', { body: { pseudo: 'Y\'SHTOLA', password: 'autre123' } });
  assert.equal(r.status, 409, 'pseudo unique sans tenir compte de la casse');

  assert.equal((await http('GET', '/api/me', { cookie })).data.user.pseudo, 'Y\'shtola');
  assert.equal((await http('GET', '/api/me', { cookie: cookie + 'x' })).data.user, null, 'cookie falsifié');
  assert.equal((await http('GET', '/api/me')).data.user, null);

  // connexion + limite d'essais (3 dans ce test)
  assert.equal((await http('POST', '/api/auth/login', { body: { pseudo: 'y\'shtola', password: 'matoya123' } })).status, 200);
  for (let i = 0; i < 3; i++) assert.equal((await http('POST', '/api/auth/login', { body: { pseudo: 'Y\'shtola', password: 'faux' } })).status, 401);
  r = await http('POST', '/api/auth/login', { body: { pseudo: 'Y\'shtola', password: 'matoya123' } });
  assert.equal(r.status, 429, 'trop de tentatives');

  // avatar
  assert.equal((await http('PUT', '/api/me/avatar', { body: PNG, raw: true, type: 'image/png' })).status, 401);
  assert.equal((await http('PUT', '/api/me/avatar', { cookie, body: Buffer.from('<svg></svg>'), raw: true, type: 'image/svg+xml' })).status, 415);
  assert.equal((await http('PUT', '/api/me/avatar', { cookie, body: Buffer.alloc(2 * 1024 * 1024 + 10, 1), raw: true })).status, 413);
  r = await http('PUT', '/api/me/avatar', { cookie, body: PNG, raw: true, type: 'image/png' });
  assert.equal(r.status, 200);
  const avatarUrl = r.data.user.avatar;
  assert.match(avatarUrl, /^\/avatar\/[0-9a-f-]{36}\?v=/);
  const img = await http('GET', avatarUrl);
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('content-type'), 'image/png');
  assert.ok(img.data.equals(PNG));

  // profil : changement de pseudo
  await http('POST', '/api/auth/signup', { body: { pseudo: 'Urianger', password: 'astro123' } });
  assert.equal((await http('PATCH', '/api/me', { cookie, body: { pseudo: 'urianger' } })).status, 409);
  r = await http('PATCH', '/api/me', { cookie, body: { pseudo: 'Shtola' } });
  assert.equal(r.data.user.pseudo, 'Shtola');

  // room : le compte impose son pseudo et son avatar ; un invité n'a pas d'avatar
  const acc = new Client('Compte', cookie);
  const code = await acc.create('ignoré');
  assert.equal(acc.state.me.name, 'Shtola');
  assert.equal(acc.state.players[0].avatar, avatarUrl);
  assert.equal(acc.state.players[0].account, true);
  const guest = new Client('Invité');
  await guest.join(code, 'Invité');
  const gp = guest.state.players.find((p) => p.name === 'Invité');
  assert.equal(gp.avatar, null);
  assert.equal(gp.account, false);
  // nouvel avatar : mis à jour en direct dans la room
  r = await http('PUT', '/api/me/avatar', { cookie, body: PNG, raw: true, type: 'image/png' });
  await guest.waitFor((s) => s.players.find((p) => p.name === 'Shtola').avatar === r.data.user.avatar);

  // déconnexion et suppression
  r = await http('POST', '/api/auth/logout', { cookie });
  assert.match(r.setCookie, /ov_session=;/);
  assert.equal((await http('DELETE', '/api/me', { cookie })).status, 200);
  assert.equal((await http('GET', '/api/me', { cookie })).data.user, null);
  assert.equal((await http('GET', avatarUrl)).status, 404);
});
