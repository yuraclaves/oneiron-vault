'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { dlePoints, undercoverAwards, weekRange, SCORING, createScoring } = require('../server/scoring');
const { createApp } = require('../server');
const { MemoryStore } = require('../server/store');
const dle = require('../server/games/dle');

test('points Eorzéadle : 10 au 1er essai, −1 ensuite, minimum 1', () => {
  assert.strictEqual(dlePoints(1), 10);
  assert.strictEqual(dlePoints(2), 9);
  assert.strictEqual(dlePoints(10), 1);
  assert.strictEqual(dlePoints(11), 1);
  assert.strictEqual(dlePoints(100), SCORING.dle.min);
});

test('Undercover : 3 joueurs dont 2 humains, +3 / +5, bots et invités exclus', () => {
  const civ = (id, userId, bot = false) => ({ id, userId, bot, role: 'civil' });
  const unc = (id, userId, bot = false) => ({ id, userId, bot, role: 'undercover' });
  assert.deepStrictEqual(undercoverAwards([civ('a', 'u1'), unc('b', 'u2')], 'civilians'), []);
  assert.deepStrictEqual(undercoverAwards([
    civ('a', 'u1'), unc('b', null, true), civ('c', null, true),
  ], 'civilians'), []);
  assert.deepStrictEqual(undercoverAwards([
    civ('a', 'u1'), civ('b', null), unc('c', null, true),
  ], 'civilians'), [{ userId: 'u1', points: 3, role: 'civil' }]);
  assert.deepStrictEqual(undercoverAwards([
    civ('a', 'u1'), unc('b', 'u2'), civ('c', null, true),
  ], 'impostors'), [{ userId: 'u2', points: 5, role: 'undercover' }]);
  // l'undercover qui gagne ne donne rien aux civils comptes
  const both = undercoverAwards([
    civ('a', 'u1'), unc('b', 'u2'), civ('c', 'u3'),
  ], 'civilians');
  assert.deepStrictEqual(new Set(both.map((x) => x.userId)), new Set(['u1', 'u3']));
  assert.ok(both.every((x) => x.points === 3));
});

test('semaine : lundi–dimanche, dates de Paris', () => {
  assert.deepStrictEqual(weekRange('2026-12-06'), { from: '2026-11-30', to: '2026-12-07' }); // dimanche
  assert.deepStrictEqual(weekRange('2026-11-30'), { from: '2026-11-30', to: '2026-12-07' }); // lundi
  assert.deepStrictEqual(weekRange('2026-12-07'), { from: '2026-12-07', to: '2026-12-14' });
});

async function start(nowFn) {
  const store = new MemoryStore();
  const { server, app } = createApp({
    store, sessionSecret: 'test-secret', secureCookies: false,
    limits: { loginMax: 50, ipMax: 1000, signupMax: 1000 }, now: nowFn, scoreCacheMs: 0,
  });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const cookies = {};
  const call = async (who, method, url, body) => {
    const res = await fetch(base + url, {
      method, headers: { 'content-type': 'application/json', cookie: cookies[who] || '' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const sc = res.headers.get('set-cookie');
    if (sc) cookies[who] = sc.split(';')[0];
    return { status: res.status, ...(await res.json()) };
  };
  return { server, store, call, base };
}

test('API classement : top, semaine / total, moi, dle une fois par jour, invité absent', async () => {
  let now = new Date('2026-12-06T10:00:00Z');
  const { server, store, call } = await start(() => now);
  try {
    const a = await call('a', 'POST', '/api/auth/signup', { pseudo: 'Alpha', password: 'secret123' });
    const b = await call('b', 'POST', '/api/auth/signup', { pseudo: 'Beta', password: 'secret123' });
    const c = await call('c', 'POST', '/api/auth/signup', { pseudo: 'Ceta', password: 'secret123' });
    assert.strictEqual(a.status, 201);

    const today = '2026-12-06';
    const target = dle.dailyCharacter(today);
    const other = dle.CHARACTERS.find((x) => x.id !== target.id).id;
    // Alpha trouve en 1 essai → 10 pts
    let r = await call('a', 'POST', '/api/dle/guess', { mode: 'daily', date: today, ids: [target.id] });
    assert.strictEqual(r.won, true);
    assert.strictEqual(r.points, 10);
    // 2e envoi le même jour : pas de points en plus
    r = await call('a', 'POST', '/api/dle/guess', { mode: 'daily', date: today, ids: [target.id] });
    assert.ok(!r.points);

    // Beta plus tard dans la semaine (sous le même now encore) : on ajoute à la main un événement d'une autre semaine
    await store.addScoreEvent({ userId: b.user.id, game: 'undercover', points: 5, day: '2026-11-29', meta: { role: 'undercover' } });
    await store.addScoreEvent({ userId: b.user.id, game: 'undercover', points: 5, day: today, meta: { role: 'undercover' } });
    await store.addScoreEvent({ userId: c.user.id, game: 'undercover', points: 3, day: today, meta: { role: 'civil' } });

    const week = await call('c', 'GET', '/api/scores?period=week');
    assert.strictEqual(week.period, 'week');
    assert.deepStrictEqual(week.from, '2026-11-30');
    assert.deepStrictEqual([week.entries[0].pseudo, week.entries[0].points], ['Alpha', 10]);
    assert.deepStrictEqual([week.entries[1].pseudo, week.entries[1].points], ['Beta', 5]);
    assert.deepStrictEqual([week.entries[2].pseudo, week.entries[2].points], ['Ceta', 3]);
    assert.ok(week.rules.undercover.winAsUndercover);
    assert.ok(week.me.inTop && week.me.pseudo === 'Ceta' && week.me.rank === 3);

    const total = await call('b', 'GET', '/api/scores?period=total');
    const beta = total.entries.find((e) => e.pseudo === 'Beta');
    assert.strictEqual(beta.points, 10); // 5 semaine dernière + 5 aujourd'hui
    assert.ok(!total.entries.some((e) => e.points === 0));

    // invité : pas de « me », les comptes seuls apparaissent
    const guest = await call('g', 'GET', '/api/scores?period=week');
    assert.strictEqual(guest.me, null);
    assert.ok(guest.entries.every((e) => e.pseudo));

    // faux hook Undercover : 2 comptes + 1 bot, victoire undercover
    const scoring = createScoring({ store, now: () => now });
    const room = { players: new Map([
      ['p1', { userId: a.user.id, bot: false }],
      ['p2', { userId: b.user.id, bot: false }],
      ['p3', { bot: true }],
    ]) };
    const st = {
      participants: ['p1', 'p2', 'p3'],
      roles: { p1: { role: 'civil' }, p2: { role: 'undercover' }, p3: { role: 'civil' } },
    };
    await scoring.awardUndercover(room, st, { side: 'impostors' });
    const after = await call('b', 'GET', '/api/scores?period=week');
    assert.strictEqual(after.entries.find((e) => e.pseudo === 'Beta').points, 10); // 5 + 5
    assert.strictEqual(after.entries.find((e) => e.pseudo === 'Alpha').points, 10); // civil n'a rien

    // 1 humain + 2 bots : rien
    const before = after.entries.find((e) => e.pseudo === 'Alpha').points;
    await scoring.awardUndercover({
      players: new Map([['h', { userId: a.user.id }], ['x', { bot: true }], ['y', { bot: true }]]),
    }, {
      participants: ['h', 'x', 'y'],
      roles: { h: { role: 'civil' }, x: { role: 'undercover' }, y: { role: 'civil' } },
    }, { side: 'civilians' });
    const still = await call('a', 'GET', '/api/scores?period=week');
    assert.strictEqual(still.entries.find((e) => e.pseudo === 'Alpha').points, before);
  } finally {
    server.close();
  }
});
