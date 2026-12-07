'use strict';
const test = require('node:test');
const assert = require('node:assert');
const dle = require('../server/games/dle');
const { createApp } = require('../server');
const { MemoryStore } = require('../server/store');

const C = (id) => dle.BY_ID.get(id);

test('données : vocabulaire fixe, ids uniques, 80-150 persos', () => {
  const { characters, vocab } = dle.DATA;
  assert.ok(characters.length >= 80 && characters.length <= 150, `${characters.length} persos`);
  assert.strictEqual(new Set(characters.map((c) => c.id)).size, characters.length);
  assert.strictEqual(new Set(characters.map((c) => c.name.toLowerCase())).size, characters.length, 'noms en double');
  for (const c of characters) {
    assert.ok(vocab.genre.includes(c.genre), c.id);
    assert.ok(vocab.apparition.includes(c.apparition), c.id);
    assert.ok(c.region in vocab.regions, c.id);
    assert.ok(c.groupes.length && c.groupes.every((g) => vocab.groupes.includes(g)), c.id);
    assert.ok(Array.isArray(c.classes) && typeof c.race === 'string' && c.race, c.id);
    assert.ok(c.src && c.src.cgw && c.src.fandom, c.id);
  }
});

test('comparaison : identique = tout vert', () => {
  const cells = dle.compare(C('alphinaud'), C('alphinaud'));
  for (const k of Object.keys(cells)) assert.strictEqual(cells[k].s, 'ok', k);
  assert.strictEqual(cells.apparition.dir, null);
});

test('comparaison : partiels (famille de race, classes/groupes communs, même continent) et flèches', () => {
  const c = dle.compare(C('ryne'), C('thancred')); // Hume vs Hyur, Surineur commun, Scions commun
  assert.strictEqual(c.genre.s, 'no');
  assert.strictEqual(c.race.s, 'part');
  assert.strictEqual(c.classes.s, 'part');
  assert.strictEqual(c.groupes.s, 'part');
  assert.strictEqual(c.region.s, 'no');
  assert.strictEqual(c.apparition.s, 'no');
  assert.strictEqual(c.apparition.dir, 'down', 'Thancred (ARR) est apparu avant Ryne (ShB)');
  const d = dle.compare(C('thancred'), C('ryne'));
  assert.strictEqual(d.apparition.dir, 'up');
  // même continent (Eorzéa) : Coerthas vs Thanalan → orange
  assert.strictEqual(dle.compare(C('aymeric'), C('nanamo')).region.s, 'part');
  // Inconnue ne donne jamais de partiel
  assert.strictEqual(dle.compare(C('tataru'), C('nanamo')).region.s, 'no');
  // aucune classe des deux côtés = vert, affichage « — »
  const e = dle.compare(C('gaius'), C('varis'));
  assert.strictEqual(e.classes.s, 'ok');
  assert.deepStrictEqual(e.classes.v, ['—']);
  // classes disjointes = rouge ; ensembles différents mais qui se recoupent = orange
  assert.strictEqual(dle.compare(C('estinien'), C('kanesenna')).classes.s, 'no');
  assert.strictEqual(dle.compare(C('alphinaud'), C('urianger')).classes.s, 'part');
  // race différente sans famille commune = rouge
  assert.strictEqual(dle.compare(C('nanamo'), C('cid')).race.s, 'no');
});

test('perso du jour : déterministe, change à minuit heure de Paris, pas de doublon dans un cycle', () => {
  assert.strictEqual(dle.dailyCharacter('2026-12-24').id, dle.dailyCharacter('2026-12-24').id);
  // 23:30 UTC le 6 décembre = 00:30 le 7 à Paris (UTC+1)
  assert.strictEqual(dle.parisDate(new Date('2026-12-06T22:59:00Z')), '2026-12-06');
  assert.strictEqual(dle.parisDate(new Date('2026-12-06T23:00:00Z')), '2026-12-07');
  // heure d'été : minuit Paris = 22:00 UTC
  assert.strictEqual(dle.parisDate(new Date('2027-07-01T21:59:00Z')), '2027-07-01');
  assert.strictEqual(dle.parisDate(new Date('2027-07-01T22:00:00Z')), '2027-07-02');
  const n = dle.CHARACTERS.length;
  const seen = new Set();
  for (let i = 0; i < n; i++) {
    const dt = new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10);
    seen.add(dle.dailyCharacter(dt).id);
  }
  assert.strictEqual(seen.size, n, 'chaque perso sort une fois par cycle');
  let changes = 0;
  for (let i = 0; i < 30; i++) {
    const a = new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10);
    const b = new Date(Date.UTC(2027, 0, 2 + i)).toISOString().slice(0, 10);
    if (dle.dailyCharacter(a).id !== dle.dailyCharacter(b).id) changes++;
  }
  assert.strictEqual(changes, 30);
});

test('stats : série de jours consécutifs, pas de double comptage', () => {
  let s = dle.applyWin(null, '2026-12-06', 3);
  assert.deepStrictEqual([s.wins, s.streak, s.best, s.dist['3']], [1, 1, 1, 1]);
  s = dle.applyWin(s, '2026-12-06', 9);
  assert.strictEqual(s.wins, 1);
  s = dle.applyWin(s, '2026-12-07', 12);
  assert.deepStrictEqual([s.wins, s.streak, s.best, s.dist['11+']], [2, 2, 2, 1]);
  s = dle.applyWin(s, '2026-12-10', 7);
  assert.deepStrictEqual([s.streak, s.best, s.dist['6-10']], [1, 2, 1]);
  assert.strictEqual(dle.liveStreak(s, '2026-12-11'), 1);
  assert.strictEqual(dle.liveStreak(s, '2026-12-12'), 0);
});

test('autocomplétion (client) : accents, alias, exclusion des essais', async () => {
  const { suggest, norm } = await import('../public/js/dle.js');
  const list = dle.CHARACTERS.map((c) => ({ id: c.id, name: c.name, aliases: c.aliases }));
  assert.strictEqual(norm("Y'shtola"), 'y shtola');
  assert.strictEqual(suggest(list, 'hildib')[0].id, 'hildibrand');
  assert.strictEqual(suggest(list, 'Hermes')[0].id, 'hermes');
  assert.ok(suggest(list, 'leveilleur').some((c) => c.id === 'alisaie'));
  assert.ok(!suggest(list, 'al', ['alphinaud']).some((c) => c.id === 'alphinaud'));
  assert.deepStrictEqual(suggest(list, ''), []);
});

// ------------------------------------------------------------------ API
async function startApi(nowFn) {
  const store = new MemoryStore();
  const { server } = createApp({ store, sessionSecret: 'test-secret', secureCookies: false, limits: { loginMax: 50, ipMax: 1000, signupMax: 1000 }, now: nowFn });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const call = async (method, url, body) => {
    const res = await fetch(base + url, { method, headers: { 'content-type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = res.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    return { status: res.status, ...(await res.json()) };
  };
  return { server, call, base };
}

test('API : partie du jour complète, indice après 5 essais, stats du compte', async () => {
  let now = new Date('2026-12-06T10:00:00Z');
  const { server, call, base } = await startApi(() => now);
  try {
    const page = await fetch(base + '/eorzeadle');
    assert.strictEqual(page.status, 200);
    const meta = await call('GET', '/api/dle/meta');
    assert.strictEqual(meta.date, '2026-12-06');
    assert.strictEqual(meta.characters.length, dle.CHARACTERS.length);
    assert.ok(!('genre' in meta.characters[0]), 'les attributs ne sont pas envoyés à l\'avance');
    assert.strictEqual(meta.categories.length, 6);

    await call('POST', '/api/auth/signup', { pseudo: 'Testeur', password: 'secret123' });
    const target = dle.dailyCharacter('2026-12-06');
    const wrong = dle.CHARACTERS.filter((c) => c.id !== target.id).slice(0, 5).map((c) => c.id);

    let r = await call('POST', '/api/dle/guess', { mode: 'daily', date: meta.date, ids: wrong.slice(0, 4) });
    assert.strictEqual(r.rows.length, 4);
    assert.strictEqual(r.won, false);
    assert.ok(!r.hint, 'pas d\'indice avant 5 essais');
    assert.ok(!r.answer);

    r = await call('POST', '/api/dle/guess', { mode: 'daily', date: meta.date, ids: wrong });
    assert.strictEqual(r.hint.letter, target.name[0].toUpperCase());

    const dup = await call('POST', '/api/dle/guess', { mode: 'daily', date: meta.date, ids: [wrong[0], wrong[0]] });
    assert.strictEqual(dup.status, 400);
    const stale = await call('POST', '/api/dle/guess', { mode: 'daily', date: meta.date, ids: ['nimporte', wrong[0], 'jessie'] });
    assert.strictEqual(stale.status, 200);
    assert.deepStrictEqual(stale.rows.map((x) => x.id), [wrong[0]], 'les ids inconnus (perso retiré) sont ignorés');

    r = await call('POST', '/api/dle/guess', { mode: 'daily', date: meta.date, ids: [...wrong, target.id] });
    assert.strictEqual(r.won, true);
    assert.strictEqual(r.answer.id, target.id);
    assert.strictEqual(r.rows.length, 6);
    assert.ok(Object.values(r.rows[5].cells).every((c) => c.s === 'ok'));
    assert.deepStrictEqual([r.stats.wins, r.stats.streak], [1, 1]);

    // rejouer la même liste ne recompte pas
    r = await call('POST', '/api/dle/guess', { mode: 'daily', date: meta.date, ids: [...wrong, target.id] });
    assert.strictEqual(r.stats.wins, 1);

    // le lendemain : l'ancienne date est périmée, puis victoire → série 2
    now = new Date('2026-12-07T09:00:00Z');
    r = await call('POST', '/api/dle/guess', { mode: 'daily', date: '2026-12-06', ids: [target.id] });
    assert.strictEqual(r.expired, true);
    assert.strictEqual(r.date, '2026-12-07');
    const t2 = dle.dailyCharacter('2026-12-07');
    r = await call('POST', '/api/dle/guess', { mode: 'daily', date: '2026-12-07', ids: [t2.id] });
    assert.deepStrictEqual([r.stats.wins, r.stats.streak, r.stats.best], [2, 2, 2]);
    const st = await call('GET', '/api/dle/stats');
    assert.strictEqual(st.stats.wins, 2);

    // invité : pas de stats serveur
    await call('POST', '/api/auth/logout');
    const g = await call('GET', '/api/dle/stats');
    assert.strictEqual(g.stats, null);
  } finally {
    server.close();
  }
});

test('API : partie libre (jeton chiffré), abandon', async () => {
  const { server, call } = await startApi(() => new Date());
  try {
    const f = await call('POST', '/api/dle/free', {});
    assert.ok(f.token && !dle.CHARACTERS.some((c) => f.token.includes(c.id)), 'la cible n\'apparaît pas dans le jeton');
    const rev = await call('POST', '/api/dle/free/reveal', { token: f.token });
    const target = rev.answer.id;
    const other = dle.CHARACTERS.find((c) => c.id !== target).id;
    let r = await call('POST', '/api/dle/guess', { mode: 'free', token: f.token, ids: [other] });
    assert.strictEqual(r.won, false);
    r = await call('POST', '/api/dle/guess', { mode: 'free', token: f.token, ids: [other, target] });
    assert.strictEqual(r.won, true);
    assert.ok(!r.stats, 'la partie libre ne touche pas aux stats');
    const forged = await call('POST', '/api/dle/guess', { mode: 'free', token: f.token.slice(0, -2) + 'xx', ids: [other] });
    assert.strictEqual(forged.status, 400);
    const f2 = await call('POST', '/api/dle/free', { token: f.token });
    const rev2 = await call('POST', '/api/dle/free/reveal', { token: f2.token });
    assert.notStrictEqual(rev2.answer.id, target, 'nouvelle partie = autre perso');
  } finally {
    server.close();
  }
});
