'use strict';
/** Serveur local avec un classement prérempli (captures). PORT=3112 node docs/preview-server.js */
const { MemoryStore } = require('../server/store');
const { start } = require('../server');

async function seed() {
  const store = new MemoryStore();
  const people = [
    ['Estinien', 18], ["Y'shtola", 15], ['Alphinaud', 12],
    ['Thancred', 9], ['Krile', 6], ['Tataru', 5], ['Hildibrand', 3],
  ];
  for (const [name, pts] of people) {
    const u = await store.createUser(name, 'x');
    let left = pts;
    while (left > 0) {
      const points = left >= 5 ? 5 : (left >= 3 ? 3 : left);
      const game = points === 5 || points === 3 ? 'undercover' : 'dle';
      await store.addScoreEvent({ userId: u.id, game, points, day: '2026-12-06', meta: {} });
      left -= points;
    }
  }
  return store;
}

seed().then((store) => start(process.env.PORT || 3112, { store, sessionSecret: 'preview', secureCookies: false }))
  .then((ctx) => console.log(`preview → http://localhost:${ctx.port}`));
