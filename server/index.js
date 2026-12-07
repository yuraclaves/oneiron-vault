'use strict';
const http = require('http');
const path = require('path');
const express = require('express');
const { Server } = require('socket.io');
const { RoomManager } = require('./rooms');
const { createAccounts } = require('./accounts');
const { storeFromEnv } = require('./store');
const { createDleApi } = require('./dle-api');
const { createScoring } = require('./scoring');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');

function createApp(opts = {}) {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, { pingInterval: 10000, pingTimeout: 8000 });
  const manager = new RoomManager(io, opts);
  const store = opts.store || storeFromEnv();
  const accounts = createAccounts({
    store,
    sessionSecret: opts.sessionSecret || process.env.SESSION_SECRET,
    secureCookies: opts.secureCookies ?? (process.env.NODE_ENV === 'production' || !!process.env.RENDER),
    limits: opts.limits,
    onUserChange: (u) => manager.updateUser(u),
  });
  const scoring = createScoring({ store, accounts, now: opts.now, cacheMs: opts.scoreCacheMs });
  // les rooms lisent manager.opts (copie faite à la construction) : on y branche l'attribution des points
  manager.opts.onGameEnd = (room, st, winner) => scoring.awardUndercover(room, st, winner);
  manager.opts.onBlindtestEnd = (room, st) => scoring.awardBlindtest(room, st);

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.get('/healthz', (req, res) => res.json({ ok: true, rooms: manager.rooms.size, store: store.kind }));
  app.use('/api/dle', createDleApi({ accounts, store, secret: opts.sessionSecret || process.env.SESSION_SECRET || require('crypto').randomBytes(32).toString('hex'), now: opts.now, awardDle: scoring.awardDle }));
  app.use('/api/scores', scoring.router);
  app.use('/api', accounts.router);
  app.get('/avatar/:id', accounts.serveAvatar);
  const blindtestTracks = require('./games/blindtest').publicTracks();
  app.get('/api/blindtest/tracks', (req, res) => {
    res.set('Cache-Control', 'public, max-age=3600');
    res.json(blindtestTracks);
  });
  app.get('/api/room/:code', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(manager.publicInfo(req.params.code));
  });
  app.use(express.static(PUBLIC_DIR, {
    index: false,
    // JS/CSS/HTML revalidés à chaque chargement (ETag) pour que les mises à jour s'affichent tout de suite ;
    // polices et images gardent un cache long.
    setHeaders(res, filePath) {
      if (/\.(woff2?|ttf|otf|png|jpe?g|webp|svg|ico)$/i.test(filePath)) res.setHeader('Cache-Control', 'public, max-age=604800');
      else res.setHeader('Cache-Control', 'no-cache');
    },
  }));
  const page = (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
  app.get('/', page);
  app.get('/room/:code', page);
  app.get('/eorzeadle', page);
  app.use((req, res) => res.status(404).type('text').send('Page introuvable'));

  io.on('connection', (socket) => {
    const reply = (ack, payload) => typeof ack === 'function' && ack(payload);
    const guard = (fn) => (data, ack) => {
      try {
        const r = fn(data && typeof data === 'object' ? data : {}, ack);
        if (r && typeof r.catch === 'function') r.catch((e) => { console.error('[socket]', e); reply(ack, { ok: false, error: 'Erreur du serveur.' }); });
      } catch (e) {
        console.error('[socket]', e);
        reply(ack, { ok: false, error: 'Erreur du serveur.' });
      }
    };

    // le compte (facultatif) est relu depuis le cookie de session à chaque création / entrée
    const withUser = (fn) => guard(async (d, ack) => {
      const user = await accounts.userFromCookieHeader(socket.handshake.headers.cookie);
      try {
        reply(ack, fn(d, user && accounts.publicUser(user)));
      } catch (e) {
        console.error('[socket]', e);
        reply(ack, { ok: false, error: 'Erreur du serveur.' });
      }
    });
    socket.on('room:create', withUser((d, user) => manager.create(socket, d, user)));
    socket.on('room:join', withUser((d, user) => manager.join(socket, d, user)));
    socket.on('room:leave', guard((d, ack) => { manager.leave(socket); reply(ack, { ok: true }); }));
    socket.on('room:kick', guard((d, ack) => { const e = manager.kick(socket, d.id); reply(ack, e ? { ok: false, error: e } : { ok: true }); }));
    socket.on('room:transferHost', guard((d, ack) => { const e = manager.transferHost(socket, d.id); reply(ack, e ? { ok: false, error: e } : { ok: true }); }));
    socket.on('room:addBot', guard((d, ack) => { const e = manager.addBot(socket); reply(ack, e ? { ok: false, error: e } : { ok: true }); }));
    socket.on('room:removeBot', guard((d, ack) => { const e = manager.removeBot(socket, d.id); reply(ack, e ? { ok: false, error: e } : { ok: true }); }));
    socket.on('room:setGame', guard((d, ack) => { const e = manager.setGame(socket, d.gameId); reply(ack, e ? { ok: false, error: e } : { ok: true }); }));
    socket.on('game:action', guard((d, ack) => { const e = manager.gameAction(socket, d); reply(ack, e ? { ok: false, error: e } : { ok: true }); }));
    socket.on('disconnect', () => {
      try { manager.disconnect(socket); } catch (e) { console.error('[disconnect]', e); }
    });
  });

  return { app, server, io, manager, accounts, store };
}

function start(port = process.env.PORT || 3000, opts = {}) {
  const ctx = createApp(opts);
  return new Promise((resolve) => {
    ctx.server.listen(port, () => {
      ctx.port = ctx.server.address().port;
      resolve(ctx);
    });
  });
}

if (require.main === module) {
  start(process.env.PORT || 3000).then((ctx) => console.log(`Oneiron Vault → http://localhost:${ctx.port} (comptes : ${ctx.store.kind})`));
}

module.exports = { createApp, start };
