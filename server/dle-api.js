'use strict';
/**
 * API d'Eorzéadle (jeu solo, sans room).
 *  GET  /api/dle/meta         liste des persos (noms seulement) + catégories + date du jour (Paris)
 *  POST /api/dle/free         nouvelle partie libre → jeton chiffré (la cible n'est jamais lisible côté client)
 *  POST /api/dle/guess        { mode, date|token, ids[] } → lignes comparées, victoire, indice
 *  GET  /api/dle/stats        stats du compte connecté (série, victoires)
 */
const crypto = require('crypto');
const express = require('express');
const dle = require('./games/dle');

const MAX_GUESSES = 200;

function createDleApi({ accounts, store, secret, now = () => new Date(), awardDle } = {}) {
  const router = express.Router();
  const json = express.json({ limit: '16kb' });
  const key = crypto.createHash('sha256').update('eorzeadle:' + secret).digest();

  const seal = (id) => {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', key, iv);
    const enc = Buffer.concat([c.update(id, 'utf8'), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64url');
  };
  const unseal = (token) => {
    try {
      const b = Buffer.from(String(token || ''), 'base64url');
      const d = crypto.createDecipheriv('aes-256-gcm', key, b.subarray(0, 12));
      d.setAuthTag(b.subarray(12, 28));
      return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
    } catch {
      return null;
    }
  };

  const wrap = (fn) => (req, res) =>
    Promise.resolve(fn(req, res)).catch((e) => {
      console.error('[dle]', e.message);
      if (!res.headersSent) res.status(500).json({ ok: false, error: 'Erreur du serveur, réessaie.' });
    });
  router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

  const metaPayload = {
    characters: dle.CHARACTERS.map((c) => ({ id: c.id, name: c.name, aliases: c.aliases })),
    categories: dle.CATEGORIES,
  };
  router.get('/meta', (req, res) => {
    const date = dle.parisDate(now());
    res.json({ ok: true, date, number: dle.dayNumber(date) + 1, ...metaPayload });
  });

  router.post('/free', json, (req, res) => {
    const prev = unseal(req.body && req.body.token);
    res.json({ ok: true, token: seal(dle.randomCharacter(prev).id) });
  });

  router.post('/free/reveal', json, (req, res) => {
    const c = dle.BY_ID.get(unseal(req.body && req.body.token));
    if (!c) return res.status(400).json({ ok: false, error: 'Partie introuvable.' });
    res.json({ ok: true, answer: { id: c.id, name: c.name } });
  });

  router.post('/guess', json, wrap(async (req, res) => {
    const b = req.body || {};
    const today = dle.parisDate(now());
    let target;
    if (b.mode === 'daily') {
      if (b.date !== today) return res.json({ ok: true, expired: true, date: today });
      target = dle.dailyCharacter(today);
    } else if (b.mode === 'free') {
      target = dle.BY_ID.get(unseal(b.token));
      if (!target) return res.status(400).json({ ok: false, error: 'Partie introuvable, relance une partie libre.' });
    } else {
      return res.status(400).json({ ok: false, error: 'Mode inconnu.' });
    }
    const ids = Array.isArray(b.ids) ? b.ids.slice(0, MAX_GUESSES).map(String) : [];
    if (new Set(ids).size !== ids.length) return res.status(400).json({ ok: false, error: 'Perso déjà proposé.' });
    const rows = [];
    for (const id of ids) {
      const g = dle.BY_ID.get(id);
      if (!g) return res.status(400).json({ ok: false, error: 'Perso inconnu.' });
      rows.push({ id, name: g.name, cells: dle.compare(g, target) });
      if (id === target.id) break; // rien après la bonne réponse
    }
    const won = rows.length > 0 && rows[rows.length - 1].id === target.id;
    const out = { ok: true, date: today, rows, won };
    if (rows.length >= 5 && !won) out.hint = { letter: target.name[0].toUpperCase(), length: target.name.length };
    if (won) out.answer = { id: target.id, name: target.name };
    if (won && b.mode === 'daily') {
      const user = await accounts.userFromCookieHeader(req.headers.cookie);
      if (user) {
        const before = await store.getDleStats(user.id);
        const stats = dle.applyWin(before, today, rows.length);
        if (!before || before.last !== today) await store.putDleStats(user.id, stats);
        out.stats = { ...stats, streak: dle.liveStreak(stats, today) };
        if (awardDle) {
          const sc = await awardDle(user.id, today, rows.length);
          if (sc && sc.added) out.points = require('./scoring').dlePoints(rows.length);
        }
      }
    }
    res.json(out);
  }));

  router.get('/stats', wrap(async (req, res) => {
    const user = await accounts.userFromCookieHeader(req.headers.cookie);
    if (!user) return res.json({ ok: true, stats: null });
    const s = await store.getDleStats(user.id);
    res.json({ ok: true, stats: s ? { ...s, streak: dle.liveStreak(s, dle.parisDate(now())) } : null });
  }));

  router.use((err, req, res, next) => {
    if (err && (err.type === 'entity.parse.failed' || err.type === 'entity.too.large')) return res.status(400).json({ ok: false, error: 'Requête invalide.' });
    next(err);
  });
  return router;
}

module.exports = { createDleApi };
