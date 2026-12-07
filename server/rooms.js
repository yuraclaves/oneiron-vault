'use strict';
const { randomToken, shortId, cleanText } = require('./util');
const registry = require('./games');

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ'; // sans I, L, O (confusion avec 1/0)
const MAX_PLAYERS = 16;
const MAX_NAME = 16;
const MAX_BOTS = 8;
// noms de bots (PNJ d'Eorzéa)
const BOT_NAMES = ['Hildibrand', 'Godbert', 'Nashu', 'Gerolt', 'Rowena', 'Momodi', 'Wedge', 'Jessie', 'Lolorito',
  'Gibrillont', 'Rammbroes', 'Unukalhai', 'Lewena', 'Bartholomew', 'Mogoon', 'Kupka Kupp'];

class Room {
  constructor(manager, code, password) {
    this.manager = manager;
    this.opts = manager.opts;
    this.code = code;
    this.password = password || null;
    this.players = new Map(); // id public -> player
    this.hostId = null;
    this.gameId = registry.defaultGameId;
    this.game = registry.games[this.gameId].createState(this, null);
    this.timers = new Map();
    this.lastActivity = Date.now();
  }

  get gameModule() {
    return registry.games[this.gameId];
  }

  isConnected(id) {
    const p = this.players.get(id);
    return !!(p && p.connected);
  }

  /** Lance un minuteur nommé ; l'état est rediffusé après son exécution. */
  setTimer(key, ms, fn) {
    this.clearTimer(key);
    const t = setTimeout(() => {
      this.timers.delete(key);
      try {
        fn();
      } finally {
        this.manager.broadcast(this);
      }
    }, ms);
    if (t.unref) t.unref();
    this.timers.set(key, t);
  }

  clearTimer(key) {
    const t = this.timers.get(key);
    if (t) clearTimeout(t);
    this.timers.delete(key);
  }

  clearAllTimers() {
    for (const k of [...this.timers.keys()]) this.clearTimer(k);
  }

  touch() {
    this.lastActivity = Date.now();
  }

  /** Joueurs humains connectés (les bots ne comptent ni pour l'hôte ni pour garder la room en vie). */
  connectedPlayers() {
    return [...this.players.values()].filter((p) => p.connected && !p.bot);
  }

  isBot(id) {
    const p = this.players.get(id);
    return !!(p && p.bot);
  }

  humans() {
    return [...this.players.values()].filter((p) => !p.bot);
  }
}

class RoomManager {
  constructor(io, opts = {}) {
    this.io = io;
    this.opts = {
      hostGraceMs: 8000, // délai avant transfert d'hôte si l'hôte est déconnecté
      lobbyGraceMs: 60000, // en salon : retrait d'un joueur déconnecté
      turnGraceMs: 20000, // en partie : passage auto du tour d'un joueur déconnecté
      botDelayMs: [1500, 3000], // délai de réflexion des bots (min, max)
      roomTtlMs: 30 * 60 * 1000, // suppression d'une room vide depuis...
      ...opts,
    };
    this.rooms = new Map();
    this.sweeper = setInterval(() => this.sweep(), 60 * 1000);
    if (this.sweeper.unref) this.sweeper.unref();
  }

  close() {
    clearInterval(this.sweeper);
    for (const r of this.rooms.values()) r.clearAllTimers();
  }

  sweep() {
    const now = Date.now();
    for (const room of [...this.rooms.values()]) {
      if (room.connectedPlayers().length === 0 && now - room.lastActivity > this.opts.roomTtlMs) this.deleteRoom(room);
    }
  }

  deleteRoom(room) {
    room.clearAllTimers();
    this.rooms.delete(room.code);
  }

  // ------------------------------------------------------------ lookup
  normalizeCode(code) {
    return String(code || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  }

  getRoom(code) {
    return this.rooms.get(this.normalizeCode(code));
  }

  publicInfo(code) {
    const room = this.getRoom(code);
    if (!room) return { exists: false };
    return {
      exists: true,
      code: room.code,
      hasPassword: !!room.password,
      players: room.connectedPlayers().length,
      inProgress: room.gameModule.inProgress(room.game),
      gameId: room.gameId,
    };
  }

  makeCode() {
    for (let attempt = 0; attempt < 200; attempt++) {
      let c = '';
      for (let i = 0; i < 4; i++) c += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
      if (!this.rooms.has(c)) return c;
    }
    throw new Error('Plus de code disponible');
  }

  // ------------------------------------------------------------ rejoindre / créer
  validName(name, room) {
    const n = cleanText(name, MAX_NAME);
    if (n.length < 1) return { error: 'Choisis un pseudo.' };
    if (room) {
      const low = n.toLowerCase();
      for (const p of room.players.values()) if (p.name.toLowerCase() === low) return { error: 'Ce pseudo est déjà pris dans cette room.' };
    }
    return { name: n };
  }

  create(socket, { name, password, tours, game, exps }, user = null) {
    const v = this.validName(user ? user.pseudo : name, null);
    if (v.error) return { ok: false, error: v.error };
    const pwd = cleanText(password || '', 32) || null;
    const room = new Room(this, this.makeCode(), pwd);
    this.rooms.set(room.code, room);
    if (typeof game === 'string' && registry.games[game] && game !== room.gameId) {
      room.gameId = game;
      room.game = registry.games[game].createState(room, null);
    }
    if (room.gameModule.applyRoomOptions) room.gameModule.applyRoomOptions(room.game, { tours, exps });
    const player = this.addPlayer(room, v.name, user);
    room.hostId = player.id;
    this.bindSocket(room, player, socket);
    this.broadcast(room);
    return { ok: true, code: room.code, token: player.token };
  }

  join(socket, { code, name, password, token }, user = null) {
    const room = this.getRoom(code);
    if (!room) return { ok: false, error: 'Cette room n\'existe pas (ou elle a expiré).', notFound: true };

    // reconnexion avec le jeton gardé dans le navigateur
    if (token) {
      const existing = [...room.players.values()].find((p) => !p.bot && p.token === token);
      if (existing) {
        if (user && existing.userId === user.id) existing.avatar = user.avatar;
        this.bindSocket(room, existing, socket, true);
        this.broadcast(room);
        return { ok: true, code: room.code, token: existing.token, rejoined: true };
      }
    }

    if (room.password && cleanText(password || '', 32) !== room.password) {
      return { ok: false, error: password ? 'Mot de passe incorrect.' : 'Cette room est protégée par un mot de passe.', needsPassword: true };
    }
    if (room.players.size >= MAX_PLAYERS) return { ok: false, error: 'La room est pleine.' };
    const v = this.validName(user ? user.pseudo : name, room);
    if (v.error) return { ok: false, error: v.error };

    const player = this.addPlayer(room, v.name, user);
    this.bindSocket(room, player, socket);
    this.broadcast(room);
    return { ok: true, code: room.code, token: player.token };
  }

  addPlayer(room, name, user = null) {
    let id;
    do id = shortId();
    while (room.players.has(id));
    const player = {
      id, token: randomToken(), name, socketId: null, connected: false, joinedAt: Date.now(),
      userId: user ? user.id : null, avatar: user ? user.avatar : null,
    };
    room.players.set(id, player);
    room.touch();
    return player;
  }

  bindSocket(room, player, socket, isReconnect = false) {
    // un seul onglet actif par joueur
    if (player.socketId && player.socketId !== socket.id) {
      const old = this.io.sockets.sockets.get(player.socketId);
      if (old) {
        old.data = {};
        old.emit('room:replaced');
      }
    }
    player.socketId = socket.id;
    player.connected = true;
    room.clearTimer('lobby:' + player.id);
    if (room.hostId === player.id) room.clearTimer('host');
    socket.data = { code: room.code, playerId: player.id };
    socket.join(room.code);
    room.touch();
    if (isReconnect && room.gameModule.onReconnect) room.gameModule.onReconnect(room, room.game, player);
  }

  // ------------------------------------------------------------ départ / déconnexion
  disconnect(socket) {
    const { code, playerId } = socket.data || {};
    if (!code) return;
    const room = this.rooms.get(code);
    if (!room) return;
    const player = room.players.get(playerId);
    if (!player || player.socketId !== socket.id) return;
    player.connected = false;
    player.socketId = null;
    room.touch();

    const game = room.gameModule;
    const inGame = game.inProgress(room.game);

    if (room.hostId === player.id) {
      room.setTimer('host', this.opts.hostGraceMs, () => this.transferHostIfAbsent(room));
    }
    if (!inGame) {
      room.setTimer('lobby:' + player.id, this.opts.lobbyGraceMs, () => {
        const p = room.players.get(player.id);
        if (p && !p.connected) this.removePlayer(room, p);
      });
    }
    if (game.onDisconnect) game.onDisconnect(room, room.game, player);
    this.broadcast(room);
  }

  transferHostIfAbsent(room) {
    const host = room.players.get(room.hostId);
    if (host && host.connected) return;
    const next = room.connectedPlayers().sort((a, b) => a.joinedAt - b.joinedAt)[0];
    if (next) room.hostId = next.id;
  }

  /** Retire définitivement un joueur (départ volontaire, expulsion, timeout en salon). */
  removePlayer(room, player) {
    room.clearTimer('lobby:' + player.id);
    const game = room.gameModule;
    if (game.onLeave) game.onLeave(room, room.game, player);
    room.players.delete(player.id);
    if (player.socketId) {
      const s = this.io.sockets.sockets.get(player.socketId);
      if (s) {
        s.leave(room.code);
        s.data = {};
      }
    }
    if (room.humans().length === 0) {
      this.deleteRoom(room);
      return;
    }
    if (room.hostId === player.id) {
      room.clearTimer('host');
      const next = room.connectedPlayers().sort((a, b) => a.joinedAt - b.joinedAt)[0] || room.humans()[0];
      room.hostId = next.id;
    }
    this.broadcast(room);
  }

  // ------------------------------------------------------------ messages client
  context(socket) {
    const { code, playerId } = socket.data || {};
    if (!code) return null;
    const room = this.rooms.get(code);
    const player = room && room.players.get(playerId);
    if (!room || !player) return null;
    return { room, player };
  }

  leave(socket) {
    const ctx = this.context(socket);
    if (!ctx) return;
    this.removePlayer(ctx.room, ctx.player);
  }

  kick(socket, targetId) {
    const ctx = this.context(socket);
    if (!ctx) return 'Pas dans une room.';
    const { room, player } = ctx;
    if (room.hostId !== player.id) return 'Seul l\'hôte peut expulser.';
    if (room.gameModule.inProgress(room.game)) return 'Impossible d\'expulser pendant une partie.';
    const target = room.players.get(targetId);
    if (!target || target.id === player.id) return 'Joueur invalide.';
    const s = target.socketId && this.io.sockets.sockets.get(target.socketId);
    if (s) s.emit('room:kicked');
    this.removePlayer(room, target);
  }

  addBot(socket) {
    const ctx = this.context(socket);
    if (!ctx) return 'Pas dans une room.';
    const { room, player } = ctx;
    if (room.hostId !== player.id) return 'Seul l\'hôte peut ajouter un bot.';
    if (room.gameModule.inProgress(room.game)) return 'Une partie est en cours.';
    if (room.players.size >= MAX_PLAYERS) return 'La room est pleine.';
    const bots = [...room.players.values()].filter((p) => p.bot);
    if (bots.length >= MAX_BOTS) return `${MAX_BOTS} bots maximum.`;
    const taken = new Set([...room.players.values()].map((p) => p.name.toLowerCase()));
    let name = BOT_NAMES.find((n) => !taken.has(n.toLowerCase()));
    for (let i = 2; !name; i++) if (!taken.has(`bot ${i}`)) name = `Bot ${i}`;
    const bot = this.addPlayer(room, name, null);
    bot.bot = true;
    bot.token = null;
    bot.connected = true;
    this.broadcast(room);
  }

  removeBot(socket, targetId) {
    const ctx = this.context(socket);
    if (!ctx) return 'Pas dans une room.';
    const { room, player } = ctx;
    if (room.hostId !== player.id) return 'Seul l\'hôte peut retirer un bot.';
    if (room.gameModule.inProgress(room.game)) return 'Une partie est en cours.';
    const target = room.players.get(targetId);
    if (!target || !target.bot) return 'Bot introuvable.';
    this.removePlayer(room, target);
  }

  transferHost(socket, targetId) {
    const ctx = this.context(socket);
    if (!ctx) return 'Pas dans une room.';
    const { room, player } = ctx;
    if (room.hostId !== player.id) return 'Seul l\'hôte peut faire ça.';
    const target = room.players.get(targetId);
    if (!target || !target.connected || target.bot) return 'Joueur invalide.';
    room.hostId = target.id;
    room.clearTimer('host');
    this.broadcast(room);
  }

  setGame(socket, gameId) {
    const ctx = this.context(socket);
    if (!ctx) return 'Pas dans une room.';
    const { room, player } = ctx;
    if (room.hostId !== player.id) return 'Seul l\'hôte peut choisir le jeu.';
    if (room.gameModule.inProgress(room.game)) return 'Une partie est en cours.';
    const g = registry.games[gameId];
    if (!g) return 'Ce jeu n\'est pas encore disponible.';
    if (g.id !== room.gameId) {
      room.gameId = g.id;
      room.game = g.createState(room, null);
      this.broadcast(room);
    }
  }

  gameAction(socket, { type, payload }) {
    const ctx = this.context(socket);
    if (!ctx) return 'Pas dans une room.';
    const { room, player } = ctx;
    room.touch();
    const err = room.gameModule.action(room, room.game, player, String(type), payload && typeof payload === 'object' ? payload : {});
    this.broadcast(room);
    return err;
  }

  // ------------------------------------------------------------ diffusion
  viewFor(room, player) {
    return {
      code: room.code,
      hasPassword: !!room.password,
      me: { id: player.id, name: player.name, avatar: player.avatar, isHost: room.hostId === player.id },
      hostId: room.hostId,
      players: [...room.players.values()]
        .sort((a, b) => a.joinedAt - b.joinedAt)
        .map((p) => ({ id: p.id, name: p.name, avatar: p.avatar, account: !!p.userId, bot: !!p.bot, connected: p.connected, isHost: p.id === room.hostId })),
      gameId: room.gameId,
      games: registry.listForClient(),
      game: room.gameModule.view(room, room.game, player),
    };
  }

  /** Un compte a changé d'avatar : on met à jour les rooms où il joue (le pseudo reste celui de la room). */
  updateUser(user) {
    if (!user) return;
    for (const room of this.rooms.values()) {
      let changed = false;
      for (const p of room.players.values()) {
        if (p.userId === user.id && p.avatar !== user.avatar) {
          p.avatar = user.avatar;
          changed = true;
        }
      }
      if (changed) this.broadcast(room);
    }
  }

  broadcast(room) {
    for (const p of room.players.values()) {
      if (!p.connected || !p.socketId) continue;
      const s = this.io.sockets.sockets.get(p.socketId);
      if (s) s.emit('room:state', this.viewFor(room, p));
    }
  }
}

module.exports = { RoomManager, Room };
