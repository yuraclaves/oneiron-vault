'use strict';
const http = require('http');
const path = require('path');
const express = require('express');
const { Server } = require('socket.io');
const { RoomManager } = require('./rooms');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');

function createApp(opts = {}) {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, { pingInterval: 10000, pingTimeout: 8000 });
  const manager = new RoomManager(io, opts);

  app.disable('x-powered-by');
  app.get('/healthz', (req, res) => res.json({ ok: true, rooms: manager.rooms.size }));
  app.get('/api/room/:code', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(manager.publicInfo(req.params.code));
  });
  app.use(express.static(PUBLIC_DIR, { maxAge: '1h', index: false }));
  const page = (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
  app.get('/', page);
  app.get('/room/:code', page);
  app.use((req, res) => res.status(404).type('text').send('Page introuvable'));

  io.on('connection', (socket) => {
    const reply = (ack, payload) => typeof ack === 'function' && ack(payload);
    const guard = (fn) => (data, ack) => {
      try {
        fn(data && typeof data === 'object' ? data : {}, ack);
      } catch (e) {
        console.error('[socket]', e);
        reply(ack, { ok: false, error: 'Erreur du serveur.' });
      }
    };

    socket.on('room:create', guard((d, ack) => reply(ack, manager.create(socket, d))));
    socket.on('room:join', guard((d, ack) => reply(ack, manager.join(socket, d))));
    socket.on('room:leave', guard((d, ack) => { manager.leave(socket); reply(ack, { ok: true }); }));
    socket.on('room:kick', guard((d, ack) => { const e = manager.kick(socket, d.id); reply(ack, e ? { ok: false, error: e } : { ok: true }); }));
    socket.on('room:transferHost', guard((d, ack) => { const e = manager.transferHost(socket, d.id); reply(ack, e ? { ok: false, error: e } : { ok: true }); }));
    socket.on('room:setGame', guard((d, ack) => { const e = manager.setGame(socket, d.gameId); reply(ack, e ? { ok: false, error: e } : { ok: true }); }));
    socket.on('game:action', guard((d, ack) => { const e = manager.gameAction(socket, d); reply(ack, e ? { ok: false, error: e } : { ok: true }); }));
    socket.on('disconnect', () => {
      try { manager.disconnect(socket); } catch (e) { console.error('[disconnect]', e); }
    });
  });

  return { app, server, io, manager };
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
  start(process.env.PORT || 3000).then((ctx) => console.log(`Taverne d'Eorzéa → http://localhost:${ctx.port}`));
}

module.exports = { createApp, start };
